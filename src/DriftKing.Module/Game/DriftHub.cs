using DriftKing.Business;
using DriftKing.Data;
using DriftKing.Web;
using MatGame.Sdk;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;

namespace DriftKing.Game;

/// <summary>
/// The hub of DriftKing (<c>/driftking/hub</c>): rooms (create, join, ready, configure, start), solo runs and competitions, and the run itself
/// (state relay, finishes, results). Signed in with MatGame's cookie (browser) or device token (apps); the version of an app is checked on connect.
/// The browsers simulate their cars (the host's the bots); the room checks who may send what (docs/PROTOCOL.md). DriftKing.Local has the same methods.
/// Messages to the clients: <c>Room</c>(RoomView), <c>State</c>(seat, state), <c>Left</c>(seat), <c>Duel</c>(DuelView, participants only),
/// <c>Finished</c>(seat), <c>Results</c>(ResultsView), <c>Closed</c>(reason).
/// </summary>
[Authorize(AuthenticationSchemes = GameAccounts.AnyScheme)]
public sealed class DriftHub(RoomRegistry registry, AppDbContext db) : Hub
{
    public override async Task OnConnectedAsync()
    {
        var http = Context.GetHttpContext();
        if (http is not null && GameApi.ClientProblem(http.Request, DriftKingModule.Information) is { } problem)
        {
            await Clients.Caller.SendAsync("Closed", problem);
            Context.Abort();
            return;
        }

        await base.OnConnectedAsync();
    }

    public override async Task OnDisconnectedAsync(Exception? exception)
    {
        await LeaveRoom();
        await base.OnDisconnectedAsync(exception);
    }

    /// <summary>Public lobbies and running cities with room for another driver.</summary>
    public IReadOnlyList<RoomListView> ListRooms()
        => registry.Rooms.OrderByDescending(r => r.CreatedAt).Select(r => r.PublicListing()).OfType<RoomListView>().ToList();

    /// <summary>Start a private city with the signed-in driver's selected car. Friends use the ordinary room code.</summary>
    public async Task<RoomView> OpenTokyo()
    {
        var me = await MeAsync();
        var car = await GarageLogic.SelectedCarAsync(db, me);
        var options = new RoomOptions(RoomSetup.CityKey, null, null, null, null, null, true, null);
        var settings = await MultiplayerSettingsAsync(me, options);
        await LeaveRoom();

        // Publish the code only after starting. Even a simultaneous JoinRoom cannot enter a
        // lobby between the host taking the first seat and the ready check.
        var room = registry.Add(code =>
        {
            var now = DateTime.UtcNow;
            var city = new DriftRoom(code, settings, now);
            city.Join(me.PlayerId, me.DisplayName, car, Context.ConnectionId, now);
            city.Start(Context.ConnectionId, now, _ => throw new InvalidOperationException());
            return city;
        });
        registry.Bind(Context.ConnectionId, room);
        return await EnterGroupAsync(room, me);
    }

    /// <summary>Direct entry to a starting or running city. Other codes still work in the regular lobby.</summary>
    public Task<RoomView> JoinTokyo(string code) => JoinByCodeAsync(code, cityOnly: true);

    /// <summary>Opens a room for others (code and invitation link); the caller hosts it.</summary>
    public async Task<RoomView> CreateRoom(RoomOptions options)
    {
        var me = await MeAsync();
        await LeaveRoom();
        var settings = await MultiplayerSettingsAsync(me, options);
        var room = registry.Add(code => new DriftRoom(code, settings, DateTime.UtcNow));
        return await JoinAsync(room, me);
    }

    /// <summary>A run alone (free play, score attack or race against bots, or a competition) that starts at once.</summary>
    public async Task<RoomView> Solo(RoomOptions options)
    {
        var me = await MeAsync();
        await LeaveRoom();
        RoomSettings roomSettings;
        if (options.CompetitionId is { } competitionId)
        {
            var competition = await CompetitionLogic.PlayableAsync(db, me, competitionId);
            roomSettings = RoomSetup.For(competition, competition.Map!);
        }
        else
        {
            var map = await ContentLogic.PlayableMapAsync(db, me, options.Map);
            roomSettings = RoomSetup.For(map, options, 1, solo: true);
        }

        var room = registry.Add(code => new DriftRoom(code, roomSettings, DateTime.UtcNow));
        await JoinAsync(room, me);
        await StartAsync(room);
        return room.View(me.PlayerId, DateTime.UtcNow);
    }

    public Task<RoomView> JoinRoom(string code) => JoinByCodeAsync(code, cityOnly: false);

    private async Task<RoomView> JoinByCodeAsync(string code, bool cityOnly)
    {
        var me = await MeAsync();
        var room = registry.ByCode(code) ?? throw new HubException("Diesen Raum gibt es nicht (mehr).");
        if (cityOnly && (!room.Settings.IsCity || room.Status is not (RoomStatus.Countdown or RoomStatus.Running)))
        {
            throw new HubException("Dieser Code gehört zu keiner laufenden Tokio-Fahrt.");
        }

        if (registry.OfConnection(Context.ConnectionId) is { } current && current != room)
        {
            await LeaveRoom();
        }

        return await JoinAsync(room, me);
    }

    public async Task LeaveRoom()
    {
        var room = registry.OfConnection(Context.ConnectionId);
        if (room is null)
        {
            return;
        }

        registry.Unbind(Context.ConnectionId);
        await Groups.RemoveFromGroupAsync(Context.ConnectionId, room.Code);
        var seat = room.Leave(Context.ConnectionId, DateTime.UtcNow);
        if (seat is null)
        {
            return;
        }

        await Clients.Group(room.Code).SendAsync("Left", seat.Number);
        await registry.SendDuelsAsync(room);
        if (room.Status == RoomStatus.Finished)
        {
            await registry.EndAsync(room);
        }
        else if (room.Status != RoomStatus.Closed)
        {
            await registry.BroadcastAsync(room);
        }
    }

    public async Task<RoomView> Ready(bool ready)
    {
        var (room, me) = await RoomAsync();
        room.SetReady(Context.ConnectionId, ready);
        await registry.BroadcastAsync(room);
        return room.View(me.PlayerId, DateTime.UtcNow);
    }

    /// <summary>The host changes map, mode, laps, time or bots (lobby only).</summary>
    public async Task<RoomView> Configure(RoomOptions options)
    {
        var (room, me) = await RoomAsync();
        room.Configure(Context.ConnectionId, await MultiplayerSettingsAsync(me, options));
        await registry.BroadcastAsync(room);
        return room.View(me.PlayerId, DateTime.UtcNow);
    }

    /// <summary>The player chose another car in the garage: the room takes it (lobby only).</summary>
    public async Task<RoomView> ChangeCar()
    {
        var (room, me) = await RoomAsync();
        room.SetCar(Context.ConnectionId, await GarageLogic.SelectedCarAsync(db, me));
        await registry.BroadcastAsync(room);
        return room.View(me.PlayerId, DateTime.UtcNow);
    }

    public async Task<RoomView> StartRoom()
    {
        var (room, me) = await RoomAsync();
        await StartAsync(room);
        return room.View(me.PlayerId, DateTime.UtcNow);
    }

    /// <summary>The state of a car (own seat, or a bot of the host), many times a second: passed on to the others in the room.</summary>
    public async Task State(int seat, double[] state)
    {
        var room = registry.OfConnection(Context.ConnectionId);
        if (room is null || !room.AcceptState(Context.ConnectionId, seat, state, DateTime.UtcNow, out var relay))
        {
            return;
        }

        await Clients.OthersInGroup(room.Code).SendAsync("State", seat, relay);
    }

    /// <summary>Reserves one of the shared Tokyo tuners. The owner drives the duel and the room relays its identity and clock.</summary>
    public TunerStart ChallengeTuner(int tunerId, int routeId, string mode)
        => CurrentRoom().ChallengeTuner(Context.ConnectionId, tunerId, routeId, mode, DateTime.UtcNow);

    /// <summary>Invites one nearby driver in the current city. Only the two drivers receive Duel events.</summary>
    public Task Challenge(int targetSeat, string mode)
    {
        var room = CurrentRoom();
        room.Challenge(Context.ConnectionId, targetSeat, mode, DateTime.UtcNow);
        return registry.SendDuelsAsync(room);
    }

    public Task AnswerDuel(Guid id, bool accept)
    {
        var room = CurrentRoom();
        room.AnswerDuel(Context.ConnectionId, id, accept, DateTime.UtcNow);
        return registry.SendDuelsAsync(room);
    }

    public Task CancelDuel(Guid id)
    {
        var room = CurrentRoom();
        room.CancelDuel(Context.ConnectionId, id, DateTime.UtcNow);
        return registry.SendDuelsAsync(room);
    }

    /// <summary>A car crossed the line / the time ran out. The last one ends the run (results to everybody).</summary>
    public async Task Finish(int seat, FinishInput result)
    {
        var room = registry.OfConnection(Context.ConnectionId);
        if (room is null || room.Settings.IsCity || !room.MayDrive(Context.ConnectionId, seat))
        {
            return;
        }

        var last = room.Finish(Context.ConnectionId, seat, result, DateTime.UtcNow);
        await Clients.Group(room.Code).SendAsync("Finished", seat);
        if (last)
        {
            await registry.EndAsync(room);
        }
    }

    private async Task<RoomSettings> MultiplayerSettingsAsync(Actor me, RoomOptions options)
    {
        var settings = await SettingLogic.GetAsync(db);
        if (options.IsPrivate != true && Players.IsGuest(Context.User!) && !settings.GuestsCreateRooms)
        {
            throw new HubException("Gäste dürfen hier keine öffentlichen Räume eröffnen.");
        }

        if (options.Map == RoomSetup.CityKey)
        {
            return RoomSetup.City(options, settings.MaxPlayers);
        }

        var map = await ContentLogic.PlayableMapAsync(db, me, options.Map);
        return RoomSetup.For(map, options, settings.MaxPlayers, solo: false);
    }

    private async Task StartAsync(DriftRoom room)
    {
        var cars = room.Settings.Bots > 0 ? await ContentLogic.CarsAsync(db) : [];
        var seed = Random.Shared.Next();
        room.Start(Context.ConnectionId, DateTime.UtcNow, seat => GarageRules.BotCar(cars, seat, room.Settings.BotSkill, seed));
        await registry.StartedAsync(room);
        await registry.BroadcastAsync(room);
    }

    private async Task<RoomView> JoinAsync(DriftRoom room, Actor me)
    {
        var car = await GarageLogic.SelectedCarAsync(db, me);
        var seat = room.Join(me.PlayerId, me.DisplayName, car, Context.ConnectionId, DateTime.UtcNow, out var previous);
        registry.Bind(Context.ConnectionId, room);
        if (previous != null && registry.OfConnection(previous) == room)
        {
            registry.Unbind(previous);
            await Groups.RemoveFromGroupAsync(previous, room.Code);
            await Clients.Client(previous).SendAsync("Closed", "Du hast den Raum auf einem anderen Gerät geöffnet.");
            if (room.Settings.IsCity)
            {
                await Clients.Group(room.Code).SendAsync("Left", seat.Number);
                await registry.SendDuelsAsync(room);
            }
        }

        return await EnterGroupAsync(room, me);
    }

    private async Task<RoomView> EnterGroupAsync(DriftRoom room, Actor me)
    {
        await Groups.AddToGroupAsync(Context.ConnectionId, room.Code);
        await registry.BroadcastAsync(room);
        return room.View(me.PlayerId, DateTime.UtcNow);
    }

    private async Task<(DriftRoom Room, Actor Me)> RoomAsync()
    {
        var me = await MeAsync();
        return (CurrentRoom(), me);
    }

    private DriftRoom CurrentRoom()
        => registry.OfConnection(Context.ConnectionId) ?? throw new HubException("Du bist in keinem Raum.");

    private Task<Actor> MeAsync() => Players.RequireAsync(Context.User!, db);
}

/// <summary>The messages of the business layer become the German text of a <see cref="HubException"/> (the browser shows it).</summary>
public sealed class HubErrors : IHubFilter
{
    public async ValueTask<object?> InvokeMethodAsync(HubInvocationContext context, Func<HubInvocationContext, ValueTask<object?>> next)
    {
        try
        {
            return await next(context);
        }
        catch (BusinessException e)
        {
            throw new HubException(e.Message);
        }
        catch (AccessDeniedException e)
        {
            throw new HubException(e.Message);
        }
    }
}
