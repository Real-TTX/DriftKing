using DriftKing.Business;
using DriftKing.Data;
using DriftKing.Game;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace DriftKing.Tests;

public sealed class CityTests
{
    private static readonly DateTime Now = new(2026, 12, 16, 20, 0, 0, DateTimeKind.Utc);
    private static readonly CarView Car = GarageRules.BotCar(SeedContent.Cars(), 0, 5, 1);
    private static readonly RoomOptions Options = new("tokyo", "score", 8, 320, 4, 5, false, 1);

    private static double[] State(double x = 0, double z = 0, double y = 0, int score = 0, int busy = 0)
        => [0, x, y, z, 0, 10, 1, 0, 1, 0, 0, 45, score, 0, 0, 0, 2, 0, busy];

    private static DriftRoom City(int drivers = 2)
    {
        var room = new DriftRoom("TOKYO", RoomSetup.City(Options, 8), Now);
        for (var i = 0; i < drivers; i++)
        {
            room.Join(i + 1, $"Driver {i}", Car, $"c{i}", Now);
            room.SetReady($"c{i}", true);
        }

        room.Start("c0", Now, _ => throw new InvalidOperationException());
        room.Tick(Now + DriftRoom.CountdownTime);
        for (var i = 0; i < drivers; i++)
        {
            Assert.True(room.AcceptState($"c{i}", i, State(x: i * 5), Now.AddSeconds(5)));
        }

        return room;
    }

    private static DuelView Update(DriftRoom room, string status)
    {
        var update = Assert.IsType<DuelUpdate>(room.NextDuelUpdate());
        Assert.Equal(status, update.View.Status);
        Assert.Equal([$"c{update.View.From}", $"c{update.View.To}"], update.Connections);
        return update.View;
    }

    private static DuelView Start(DriftRoom room, string mode)
    {
        room.Challenge("c0", 1, mode, Now.AddSeconds(5));
        var pending = Update(room, "pending");
        room.AnswerDuel("c1", pending.Id, true, Now.AddSeconds(6));
        var active = Update(room, "active");
        Assert.Equal(DriftRoom.ToUnixMs(Now.AddSeconds(10)), active.StartAt);
        Assert.Equal(pending.RouteId, active.RouteId);
        Assert.Equal(pending.Id, active.Id);
        return active;
    }

    [Fact]
    public async Task City_has_no_counted_results_prizes_or_database_runs()
    {
        var services = new ServiceCollection();
        services.AddLogging();
        services.AddSignalR();
        services.AddSingleton<RoomRegistry>();
        services.AddDbContext<AppDbContext>(o => o.UseInMemoryDatabase(nameof(City_has_no_counted_results_prizes_or_database_runs)));
        await using var provider = services.BuildServiceProvider();
        var registry = provider.GetRequiredService<RoomRegistry>();
        var room = City();
        Assert.True(room.Settings.IsCity);
        Assert.Equal(GameMode.Freeride, room.Settings.Mode);
        Assert.Equal(0, room.Settings.Laps);
        Assert.Equal(0, room.Settings.DurationS);
        Assert.Equal(0, room.Settings.Bots);
        Assert.Null(room.Settings.CompetitionId);
        await registry.StartedAsync(room);
        Assert.Equal(0, room.RunId);
        Assert.False(room.Finish("c0", 0, new FinishInput(5000, 2500, 1100, 2, 5000, 60, 200, 0), Now.AddSeconds(30)));
        Assert.Null(room.SeatOf(1)!.Result);
        Assert.Empty(RunRules.Outcomes(room, Now.AddMinutes(2), 8000, 100));
        Assert.False(room.Tick(Now.AddDays(1)));
        room.Leave("c0", Now.AddDays(1));
        Assert.Equal(RoomStatus.Running, room.Status);
        room.Leave("c1", Now.AddDays(1));
        Assert.Equal(RoomStatus.Closed, room.Status);
        Assert.False(room.TryEnd());
        await registry.EndAsync(room);
        Assert.Empty(await provider.GetRequiredService<AppDbContext>().Runs.ToListAsync());
    }

    [Fact]
    public void Cities_support_ready_checks_privacy_late_joins_and_reusable_seats()
    {
        var room = new DriftRoom("ABC", RoomSetup.City(Options with { IsPrivate = true }, 3), Now);
        room.Join(1, "Ann", Car, "a", Now);
        room.Join(2, "Ben", Car, "b", Now);
        Assert.Null(room.PublicListing());
        room.Configure("a", RoomSetup.City(Options, 3));
        Assert.Throws<BusinessException>(() => room.Start("a", Now, _ => Car));
        room.SetReady("b", true);
        room.Start("a", Now, _ => Car);
        Assert.NotNull(room.PublicListing());
        room.Tick(Now.AddSeconds(5));
        Assert.NotNull(room.PublicListing());
        room.Join(3, "Cat", Car, "c", Now.AddSeconds(6));
        Assert.True(room.SeatOf(3)!.Ready);
        Assert.Null(room.PublicListing());
        Assert.Throws<BusinessException>(() => room.Join(4, "Dan", Car, "d", Now.AddSeconds(7)));
        room.Leave("a", Now.AddSeconds(8));
        Assert.Equal("Ben", room.PublicListing()!.Host);
        Assert.Equal(0, room.Join(4, "Dan", Car, "d", Now.AddSeconds(9)).Number);
        Assert.False(room.AcceptState("a", 0, State(), Now.AddSeconds(10)));
        Assert.True(room.AcceptState("d", 0, State(), Now.AddSeconds(10)));
    }

    [Fact]
    public void Challenges_require_a_fresh_nearby_available_human_and_valid_states()
    {
        var room = City();
        var t = Now.AddSeconds(5);
        Assert.Throws<BusinessException>(() => room.Challenge("c0", 0, "drift", t));
        Assert.Throws<BusinessException>(() => room.Challenge("c1", 0, "money", t));
        Assert.Throws<BusinessException>(() => room.Challenge("c0", 7, "race", t));
        Assert.Throws<BusinessException>(() => room.Challenge("other", 0, "race", t));
        Assert.False(room.AcceptState("c0", 1, State(), t));
        foreach (var invalid in new[] { new double[16], State(double.NaN), State(1200), State(z: -930), State(y: 46), State(score: -1), State(busy: 2) })
        {
            Assert.False(room.AcceptState("c1", 1, invalid, t));
        }

        Assert.True(room.AcceptState("c1", 1, State(-1070, -274, 43), t));
        Assert.True(room.AcceptState("c1", 1, State(0, 850, 13), t));
        foreach (var unavailable in new[] { State(51), State(y: 5), State(busy: 1) })
        {
            Assert.True(room.AcceptState("c1", 1, unavailable, t));
            Assert.Throws<BusinessException>(() => room.Challenge("c0", 1, "race", t));
        }

        Assert.True(room.AcceptState("c1", 1, State(), t));
        Assert.Throws<BusinessException>(() => room.Challenge("c0", 1, "race", t.AddSeconds(6)));
        Assert.Null(room.NextDuelUpdate());
    }

    [Fact]
    public void Parallel_duels_are_private_exclusive_and_expire_even_without_an_answer()
    {
        var room = City(4);
        var t = Now.AddSeconds(5);
        room.Challenge("c0", 1, "drift", t);
        var first = Update(room, "pending");
        Assert.Throws<BusinessException>(() => room.AnswerDuel("c0", first.Id, true, t));
        Assert.Throws<BusinessException>(() => room.AnswerDuel("c2", first.Id, true, t));
        Assert.Throws<BusinessException>(() => room.CancelDuel("c2", first.Id, t));
        Assert.Throws<BusinessException>(() => room.Challenge("c2", 1, "race", t));
        room.Challenge("c2", 3, "race", t);
        var second = Update(room, "pending");
        room.AnswerDuel("c3", second.Id, false, t);
        Assert.Equal(second.Id, Update(room, "declined").Id);
        Assert.Throws<BusinessException>(() => room.AnswerDuel("c3", second.Id, true, t));
        Assert.Throws<BusinessException>(() => room.AnswerDuel("c1", first.Id, true, t.AddSeconds(15)));
        room.Tick(t.AddSeconds(15));
        Assert.Equal(first.Id, Update(room, "expired").Id);
        Assert.Null(room.NextDuelUpdate());
    }

    [Fact]
    public void Leaving_or_replacing_a_connection_ends_its_duel_without_affecting_the_city()
    {
        var room = City();
        Start(room, "race");
        room.Join(1, "Driver 0", Car, "replacement", Now.AddSeconds(12), out var old);
        Assert.Equal("c0", old);
        Assert.False(room.MayDrive("c0", 0));
        Assert.True(room.MayDrive("replacement", 0));
        Assert.Null(Update(room, "left").Winner);
        Assert.Equal(RoomStatus.Running, room.Status);

        room = City();
        Start(room, "drift");
        room.Leave("c1", Now.AddSeconds(11));
        Assert.Null(Update(room, "left").Winner);
        Assert.Single(room.Seats);
        Assert.Equal(RoomStatus.Running, room.Status);
    }

    [Fact]
    public void Drift_scores_are_deltas_from_green_with_time_caps_lost_chains_and_a_fixed_deadline()
    {
        var room = City();
        var active = Start(room, "drift");
        Assert.Equal(DriftRoom.ToUnixMs(Now.AddSeconds(55)), active.EndsAt);
        room.AcceptState("c0", 0, State(score: 50_000), Now.AddSeconds(9));
        room.AcceptState("c0", 0, State(score: 52_500), Now.AddSeconds(11));
        room.AcceptState("c1", 1, State(score: int.MaxValue), Now.AddSeconds(11));
        room.Tick(Now.AddSeconds(11));
        var live = Update(room, "active");
        Assert.Equal(2500, live.ScoreA);
        Assert.Equal(Plausibility.DefaultMaxPointsPerSecond, live.ScoreB);
        room.AcceptState("c1", 1, State(score: 0), Now.AddSeconds(12));
        room.AcceptState("c1", 1, State(score: 5000), Now.AddSeconds(55));
        room.Tick(Now.AddSeconds(55));
        var result = Update(room, "finished");
        Assert.Equal(0, result.ScoreB);
        Assert.Equal(0, result.Winner);
        Assert.Equal(RoomStatus.Running, room.Status);
    }

    [Fact]
    public void Drifting_requires_motion_but_a_late_sample_during_a_slide_can_still_count()
    {
        var room = City();
        var duel = Start(room, "drift");
        var still = State(score: 4500);
        still[5] = still[6] = 0;
        var straight = State(score: 3000);
        straight[11] = 0;
        room.AcceptState("c0", 0, still, Now.AddSeconds(11));
        room.AcceptState("c1", 1, straight, Now.AddSeconds(11));
        room.Tick(Now.AddSeconds(11));
        Assert.Null(room.NextDuelUpdate());
        room.AcceptState("c0", 0, State(score: 5500), Now.AddSeconds(11.9));
        still[12] = 5800;
        room.AcceptState("c0", 0, still, Now.AddSeconds(12.1));
        room.Tick(Now.AddSeconds(12.1));
        Assert.Equal(1300, Update(room, "active").ScoreA);
        room.CancelDuel("c1", duel.Id, Now.AddSeconds(13));
        Assert.Null(Update(room, "cancelled").Winner);
    }

    [Fact]
    public void Duel_occupancy_is_reported_by_the_server_and_clears_after_cancellation()
    {
        var room = City();
        var duel = Start(room, "race");
        var state = State();
        var t = Now.AddSeconds(12);
        Assert.True(room.AcceptState("c0", 0, state, t, out var playing));
        Assert.Equal(8, (int)playing[16] & 8);
        Assert.Equal(0, (int)state[16] & 8);
        room.CancelDuel("c1", duel.Id, t);
        Assert.True(room.AcceptState("c0", 0, state, t, out var free));
        Assert.Equal(state[16], free[16]);
        Assert.False(room.AcceptState("c0", 0, playing, t));
    }

    [Fact]
    public void Reserved_tuner_identity_and_clock_are_server_owned_even_before_the_owner_receives_the_reply()
    {
        var room = City();
        var t = Now.AddSeconds(5);
        double[] forged = [.. State(), 5, 2, 0, 9999, 123];
        Assert.True(room.AcceptState("c0", 0, forged, t, out var free));
        Assert.Equal(23, free.Length);
        Assert.Equal([0d, 0, 0, 0], free[19..]);
        var clock = room.ChallengeTuner("c0", 6, 3, "drift", t);
        Assert.Equal(DriftRoom.ToUnixMs(t), clock.ServerNow);
        Assert.Equal(clock.ServerNow + 3000, clock.StartAt);
        Assert.True(room.AcceptState("c0", 0, forged, t.AddSeconds(1), out var reserved));
        Assert.Equal([6d, 3, 1, 4000], reserved[19..]);
        Assert.Equal([5d, 2, 0, 9999, 123], forged[19..]);
        Assert.Equal([0d, 0, 0, 0], free[19..]);
        Assert.Throws<BusinessException>(() => room.ChallengeTuner("c1", 6, 2, "race", t.AddSeconds(1)));
        Assert.Throws<BusinessException>(() => room.ChallengeTuner("c0", 4, 2, "race", t.AddSeconds(1)));
        Assert.Throws<BusinessException>(() => room.Challenge("c1", 0, "drift", t.AddSeconds(1)));
        Assert.Throws<BusinessException>(() => room.Challenge("c0", 1, "race", t.AddSeconds(1)));
        Assert.True(room.AcceptState("c0", 0, State(busy: 1), t.AddSeconds(3), out var active));
        Assert.Equal([6d, 3, 1, 4000], active[19..]);
        Assert.True(room.AcceptState("c0", 0, State(), t.AddSeconds(4), out var done));
        Assert.Equal([0d, 0, 0, 0], done[19..]);
        room.ChallengeTuner("c1", 6, 2, "race", t.AddSeconds(4));
        Assert.True(room.AcceptState("c1", 1, State(busy: 1), t.AddSeconds(5), out var next));
        Assert.Equal([6d, 2, 0, 8000], next[19..]);
    }

    [Theory]
    [InlineData("race", 123)]
    [InlineData("drift", 48)]
    public void Tuner_reservations_expire_or_end_on_disconnect(string mode, int duration)
    {
        var room = City(3);
        var t = Now.AddSeconds(5);
        room.ChallengeTuner("c0", 1, 0, mode, t);
        room.ChallengeTuner("c1", 2, 0, mode, t);
        room.Leave("c0", t.AddSeconds(5));
        room.ChallengeTuner("c2", 1, 0, mode, t.AddSeconds(5));
        Assert.Throws<BusinessException>(() => room.ChallengeTuner("c1", 3, 0, mode, t.AddSeconds(duration - 1)));
        room.Tick(t.AddSeconds(duration));
        room.ChallengeTuner("c1", 3, 0, mode, t.AddSeconds(duration));
        room.ChallengeTuner("c2", 2, 0, mode, t.AddSeconds(duration + 5));
    }

    [Fact]
    public void Tuner_reservations_require_a_valid_route_and_a_free_city_driver()
    {
        var room = City();
        var t = Now.AddSeconds(5);
        Assert.Throws<BusinessException>(() => room.ChallengeTuner("other", 1, 0, "race", t));
        Assert.Throws<BusinessException>(() => room.ChallengeTuner("c0", 1, 0, "score", t));
        Assert.Throws<BusinessException>(() => room.ChallengeTuner("c0", 0, 0, "race", t));
        Assert.Throws<BusinessException>(() => room.ChallengeTuner("c0", 9, 0, "drift", t));
        Assert.Throws<BusinessException>(() => room.ChallengeTuner("c0", 1, -1, "race", t));
        Assert.Throws<BusinessException>(() => room.ChallengeTuner("c0", 1, 4, "race", t));
        room.Challenge("c0", 1, "drift", t);
        var request = Update(room, "pending");
        Assert.Throws<BusinessException>(() => room.ChallengeTuner("c0", 1, 0, "race", t));
        room.AnswerDuel("c1", request.Id, true, t);
        Assert.Throws<BusinessException>(() => room.ChallengeTuner("c1", 1, 0, "race", t));
    }

    [Fact]
    public void Friends_on_the_mountain_start_a_pass_sprint_with_elevated_gates()
    {
        var room = City();
        var t = Now.AddSeconds(5);
        Assert.True(room.AcceptState("c0", 0, State(-745, 137, 25), t));
        Assert.True(room.AcceptState("c1", 1, State(-705, 137, 20), t));
        var active = Start(room, "race");
        Assert.Equal(4, active.RouteId);
        var gates = CityRoute.Sprints.Single(s => s.Id == 4).Gates;
        var first = gates[0];
        Assert.True(first.Y > 40);
        room.AcceptState("c0", 0, State(first.X, first.Z), t.AddSeconds(8));
        room.Tick(t.AddSeconds(8));
        Assert.Null(room.NextDuelUpdate());
        for (var i = 0; i < gates.Length; i++)
        {
            var now = t.AddSeconds(9 + i * 3);
            var point = gates[i];
            room.AcceptState("c0", 0, State(point.X, point.Z, point.Y), now);
            room.Tick(now);
            var update = Update(room, i == gates.Length - 1 ? "finished" : "active");
            Assert.Equal(i + 1, update.ScoreA);
        }
    }

    [Fact]
    public void Race_requires_ordered_street_level_gates_at_plausible_times_and_ends_on_first_finish()
    {
        var room = City();
        var active = Start(room, "race");
        var gates = CityRoute.All.Single(r => r.Id == active.RouteId).Gates;
        var first = gates[0];
        room.AcceptState("c0", 0, State(first.X, first.Z), Now.AddSeconds(10));
        room.AcceptState("c0", 0, State(first.X, first.Z, y: 5), Now.AddSeconds(14));
        room.AcceptState("c0", 0, State(gates[1].X, gates[1].Z), Now.AddSeconds(15));
        room.Tick(Now.AddSeconds(15));
        Assert.Null(room.NextDuelUpdate());
        foreach (var gate in gates.Select((point, index) => (point, index)))
        {
            var t = Now.AddSeconds(20 + 6 * gate.index);
            room.AcceptState("c1", 1, State(gate.point.X, gate.point.Z), t);
            room.Tick(t);
            var last = gate.index == gates.Length - 1;
            var view = Update(room, last ? "finished" : "active");
            Assert.Equal(gate.index + 1, view.ScoreB);
            Assert.Equal(last ? 1 : (int?)null, view.Winner);
        }

        Assert.Null(room.NextDuelUpdate());
        Assert.Equal(RoomStatus.Running, room.Status);
    }
}
