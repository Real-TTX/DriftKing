using System.Security.Claims;
using DriftKing.Business;
using DriftKing.Data;
using DriftKing.Game;
using MatGame.Sdk;
using Microsoft.AspNetCore.Connections;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace DriftKing.Tests;

/// <summary>Exercise the authenticated hub with an isolated garage, registry and SignalR lifetime manager.</summary>
public sealed class TokyoHubTests : IAsyncLifetime
{
    private readonly ServiceProvider _services;
    private readonly AppDbContext _db;
    private readonly RoomRegistry _registry;

    public TokyoHubTests()
    {
        var services = new ServiceCollection();
        services.AddLogging();
        services.AddSignalR();
        services.AddSingleton<RoomRegistry>();
        var name = Guid.NewGuid().ToString();
        services.AddDbContext<AppDbContext>(o => o.UseInMemoryDatabase(name));
        _services = services.BuildServiceProvider();
        _registry = _services.GetRequiredService<RoomRegistry>();
        _db = _services.GetRequiredService<AppDbContext>();
    }

    public Task InitializeAsync() => SeedLogic.EnsureAsync(_db, Actor.System);
    public Task DisposeAsync() => _services.DisposeAsync().AsTask();

    [Fact]
    public async Task Private_drive_starts_with_selected_garage_car_and_accepts_friends_by_code_or_link()
    {
        await SettingLogic.SaveAsync(_db, Actor.System, GameSettings.Default with { MaxPlayers = 4 });
        var actor = new Actor(41, "Rin", false);
        await PlayerLogic.EnsureAsync(_db, actor, false);
        var model = await _db.Cars.SingleAsync(c => c.Key == "hotaru");
        var garage = await GarageLogic.BuyAsync(_db, actor, model.Id);
        await GarageLogic.SetLookAsync(_db, actor, garage.SelectedId!.Value, "#1177ee", null, null, "steel", 27, new Fitment(10, 25));
        using var host = Driver(41, "Rin");
        var opened = await host.OpenTokyo();
        Assert.Matches("^[A-HJ-NP-Z]{4}$", opened.Code);
        Assert.Equal("countdown", opened.Status);
        Assert.NotNull(opened.StartAt);
        Assert.True(opened.IsPrivate);
        Assert.False(opened.IsSolo);
        Assert.Equal("tokyo", opened.Map.Key);
        Assert.Equal("freeride", opened.Mode);
        Assert.Equal(4, opened.MaxPlayers);
        Assert.Equal(0, opened.Bots);
        Assert.Equal(opened.HostSeat, opened.MySeat);
        var own = Assert.Single(opened.Seats);
        Assert.Equal(actor.PlayerId, own.PlayerId);
        Assert.Equal(actor.DisplayName, own.Name);
        Assert.Equal(await GarageLogic.SelectedCarAsync(_db, actor), own.Car);
        Assert.Equal("hotaru", own.Car.Key);
        Assert.Equal("steel", own.Car.Decal);
        Assert.Empty(host.ListRooms());

        using var early = Driver(42, "Ken", device: true);
        var joined = await early.JoinTokyo($" {opened.Code.ToLowerInvariant()} ");
        Assert.Equal(opened.Token, joined.Token);
        Assert.Equal(opened.StartAt, joined.StartAt);
        Assert.Equal(1, joined.MySeat);
        Assert.Equal(42, joined.Seats[1].PlayerId);
        Assert.Equal("kaze", joined.Seats[1].Car.Key);
        var room = Assert.IsType<DriftRoom>(_registry.ByCode(opened.Code));
        room.Tick(room.StartAt!.Value);
        using var late = Driver(43, "Kei");
        using var link = Driver(44, "Akira");
        var running = await late.JoinTokyo(opened.Code);
        Assert.Equal("running", running.Status);
        Assert.Equal(opened.StartAt, running.StartAt);
        Assert.Empty(late.ListRooms());
        var viaLink = await link.JoinRoom(opened.Code);
        Assert.Equal(opened.Token, viaLink.Token);
        Assert.Equal(4, viaLink.Seats.Count);
        using var extra = Driver(45, "Hana");
        await Assert.ThrowsAsync<BusinessException>(() => extra.JoinTokyo(opened.Code));
        await host.OnDisconnectedAsync(null);
        Assert.Equal(1, room.HostSeat);
        Assert.Equal(0, (await extra.JoinTokyo(opened.Code)).MySeat);
        await extra.LeaveRoom();
        await early.LeaveRoom();
        await late.LeaveRoom();
        await link.LeaveRoom();
        Assert.Null(_registry.ByCode(opened.Code));
        Assert.Empty(await _db.Runs.ToListAsync());
    }

    [Fact]
    public async Task Direct_join_rejects_non_city_and_waiting_rooms_without_disrupting_the_normal_lobby()
    {
        using var host = Driver(1, "Tomo");
        using var friend = Driver(2, "Sora");
        var city = await friend.OpenTokyo();
        var options = new RoomOptions("pass", "race", null, null, 0, null, false, null);
        var lobby = await host.CreateRoom(options);
        await Assert.ThrowsAsync<HubException>(() => friend.JoinTokyo(lobby.Code));
        await Assert.ThrowsAsync<HubException>(() => friend.JoinTokyo("invalid"));
        Assert.Equal(city.Token, _registry.OfConnection(friend.Context.ConnectionId)!.Token);
        var waiting = await host.Configure(options with { Map = "tokyo" });
        Assert.Equal("lobby", waiting.Status);
        Assert.Equal(lobby.Code, Assert.Single(friend.ListRooms()).Code);
        await Assert.ThrowsAsync<HubException>(() => friend.JoinTokyo(waiting.Code));
        Assert.Equal("lobby", (await friend.JoinRoom(waiting.Code)).Status);
        Assert.Null(_registry.ByCode(city.Code));
        await friend.Ready(true);
        Assert.Equal("countdown", (await host.StartRoom()).Status);
    }

    [Fact]
    public async Task Both_shortcuts_require_a_MatGame_identity()
    {
        using var anonymous = Driver(0, "");
        await Assert.ThrowsAsync<AccessDeniedException>(() => anonymous.OpenTokyo());
        using var host = Driver(9, "Rin");
        var city = await host.OpenTokyo();
        await Assert.ThrowsAsync<AccessDeniedException>(() => anonymous.JoinTokyo(city.Code));
        Assert.Single(Assert.Single(_registry.Rooms).Seats);
        Assert.Single(await _db.Players.ToListAsync());
    }

    private DriftHub Driver(long id, string name, bool device = false)
    {
        var user = id == 0 ? new ClaimsPrincipal(new ClaimsIdentity())
            : GameAccounts.ToPrincipal(new GameAccount(id, name, false, false),
                device ? GameAccounts.TokenScheme : GameAccounts.CookieScheme, device ? 17L : null);
        var signal = _services.GetRequiredService<IHubContext<DriftHub>>();
        return new DriftHub(_registry, _db)
        {
            Context = new Caller($"driver-{id}", user),
            Groups = signal.Groups,
            Clients = new GroupClients(signal.Clients),
        };
    }

    private sealed class Caller(string id, ClaimsPrincipal user) : HubCallerContext
    {
        public override string ConnectionId => id;
        public override string? UserIdentifier => null;
        public override ClaimsPrincipal User => user;
        public override IDictionary<object, object?> Items { get; } = new ConnectionItems();
        public override IFeatureCollection Features { get; } = new FeatureCollection();
        public override CancellationToken ConnectionAborted => CancellationToken.None;
        public override void Abort() => throw new NotSupportedException();
    }

    private sealed class GroupClients(IHubClients clients) : IHubCallerClients
    {
        public IClientProxy Group(string name) => clients.Group(name);
        public IClientProxy All => throw new NotSupportedException();
        public IClientProxy Caller => throw new NotSupportedException();
        public IClientProxy Others => throw new NotSupportedException();
        public IClientProxy OthersInGroup(string name) => throw new NotSupportedException();
        public IClientProxy AllExcept(IReadOnlyList<string> ids) => throw new NotSupportedException();
        public IClientProxy Client(string id) => throw new NotSupportedException();
        public IClientProxy Clients(IReadOnlyList<string> ids) => throw new NotSupportedException();
        public IClientProxy Groups(IReadOnlyList<string> names) => throw new NotSupportedException();
        public IClientProxy GroupExcept(string name, IReadOnlyList<string> ids) => throw new NotSupportedException();
        public IClientProxy User(string id) => throw new NotSupportedException();
        public IClientProxy Users(IReadOnlyList<string> ids) => throw new NotSupportedException();
    }
}
