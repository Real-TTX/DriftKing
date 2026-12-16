using System.Text.Json;
using DriftKing.Business;

namespace DriftKing.Game;

/// <summary>Embedded from the same route definitions the drivers see. Outer roads have individual gate elevations.</summary>
internal sealed record CityRoute(int Id, CityPoint[] Spawns, CityPoint[] Gates)
{
    public static readonly CityRoute[] All = Load("duels");
    public static readonly CityRoute[] Sprints = Load("sprints");

    public static CityRoute Choose(double[] state)
    {
        if (Math.Abs(state[1]) <= 371 && Math.Abs(state[3]) <= 311)
        {
            return All[Random.Shared.Next(All.Length)];
        }

        return Sprints.MinBy(r => r.Gates.Min(g => g.Distance(state[1], state[3])))!;
    }

    private static CityRoute[] Load(string name)
    {
        using var stream = typeof(CityRoute).Assembly.GetManifestResourceStream($"DriftKing.tokyo-{name}.json")!;
        return JsonSerializer.Deserialize<CityRoute[]>(stream, JsonSerializerOptions.Web)!;
    }
}

internal sealed record CityPoint(double X, double Z, double Y = 0)
{
    public double Distance(double x, double z) => double.Hypot(X - x, Z - z);
}

/// <summary>Only these two connections may receive this message. Never look them up by seat number after leaving the room lock.</summary>
internal sealed record DuelUpdate(string[] Connections, DuelView View);

internal sealed record TunerReservation(int Id, int Route, string Mode, DateTime ReleaseFrom, DateTime Start, DateTime End);

public sealed partial class DriftRoom
{
    private const int StateNpcDuel = 18;
    private const double GateRadius = 16;
    private readonly List<Duel> _duels = [];
    private readonly Queue<DuelUpdate> _duelUpdates = [];

    private sealed class Driver(Seat seat)
    {
        public Seat Seat { get; } = seat;
        public int Score { get; set; }
        public double Baseline { get; set; }
        public TimeSpan DriftTime { get; set; }
        public DateTime DriftUntil { get; set; }
        public DateTime GateAt { get; set; }
    }

    private sealed class Duel(Seat from, Seat to, string mode, DateTime now)
    {
        public Guid Id { get; } = Guid.NewGuid();
        public string Mode { get; } = mode;
        public Driver A { get; } = new(from);
        public Driver B { get; } = new(to);
        public CityRoute Route { get; } = CityRoute.Choose(from.LastState!);
        public DateTime? Start { get; set; }
        public DateTime End { get; set; } = now.AddSeconds(15);
        public bool Changed { get; set; }

        public bool Includes(Seat seat) => A.Seat == seat || B.Seat == seat;
    }

    // Bounds also protect remote interpolation from bogus yaw or coordinates. A city has no lap finishes.
    private static bool ValidCityState(double[] state)
        => state.Length >= 17 && Math.Abs(state[0]) <= 1e14 && Math.Abs(state[1]) <= 1130 && state[2] is >= -1 and <= 45 && Math.Abs(state[3]) <= 890
           && Math.Abs(state[4]) <= 100_000 && Math.Abs(state[5]) <= 150 && Math.Abs(state[6]) <= 150
           && Math.Abs(state[7]) <= 2 && state[8] is >= 0 and <= 1 && state[9] is >= 0 and <= 1 && state[10] is >= 0 and <= 1
           && Math.Abs(state[11]) <= 90 && state[16] is 0 or 2 or 4 or 6
           && state[StateScore] is >= 0 and <= 1_000_000_000_000 && state[13] >= 0 && state[13] <= state[StateScore]
           && (state.Length <= StateNpcDuel || state[StateNpcDuel] is 0 or 1);

    private Seat RequireCityDriver(string connectionId, string mode)
    {
        var seat = RequireSeat(connectionId);
        if (!Settings.IsCity || Status != RoomStatus.Running || mode is not ("race" or "drift"))
        {
            throw new BusinessException("Duelle gibt es nur in Tokio als Rennen oder Drift-Duell.");
        }

        return seat;
    }

    private static DateTime DuelEnd(DateTime start, string mode) => start.AddSeconds(mode == "race" ? 120 : 45);

    internal TunerStart ChallengeTuner(string connectionId, int tunerId, int routeId, string mode, DateTime now)
    {
        lock (_lock)
        {
            var driver = RequireCityDriver(connectionId, mode);
            if (tunerId is < 1 or > 8 || !CityRoute.All.Any(r => r.Id == routeId))
            {
                throw new BusinessException("Diesen Tuner oder diese Route gibt es nicht.");
            }

            TickDuels(now);
            if (driver.Tuner != null || _duels.Any(d => d.Includes(driver)) || BusyWithTuner(driver.LastState))
            {
                throw new BusinessException("Du bist bereits in einem Duell.");
            }

            if (_seats.Any(s => s.Tuner?.Id == tunerId))
            {
                throw new BusinessException("Dieser Tuner fährt bereits gegen einen anderen Fahrer.");
            }

            var start = now.AddSeconds(3);
            driver.Tuner = new TunerReservation(tunerId, routeId, mode, now.AddSeconds(2), start, DuelEnd(start, mode));
            return new TunerStart(ToUnixMs(start), ToUnixMs(now));
        }
    }

    private static bool BusyWithTuner(double[]? state) => state is { Length: > StateNpcDuel } && state[StateNpcDuel] == 1;

    // The client supplies indices 0..18. Never forward a client-supplied tuner identity or race clock.
    private double[] CityRelay(Seat seat, double[] state, DateTime now)
    {
        var packet = new double[23];
        Array.Copy(state, packet, Math.Min(state.Length, StateNpcDuel + 1));
        // Only reveal that a driver is occupied. Invites, scores and the rival stay between the two participants.
        if (_duels.Any(d => d.Includes(seat)))
        {
            packet[16] = (int)packet[16] | 8;
        }

        if (seat.Tuner is not { } tuner)
        {
            return packet;
        }

        // The reply may still be in transit when an older "free" state arrives.
        if (now >= tuner.End || (now >= tuner.ReleaseFrom && !BusyWithTuner(packet)))
        {
            seat.Tuner = null;
            return packet;
        }

        packet[19] = tuner.Id;
        packet[20] = tuner.Route;
        packet[21] = tuner.Mode == "drift" ? 1 : 0;
        packet[22] = ToUnixMs(tuner.Start) - ToUnixMs(StartAt!.Value);
        return packet;
    }

    internal void Challenge(string connectionId, int targetSeat, string mode, DateTime now)
    {
        lock (_lock)
        {
            var from = RequireCityDriver(connectionId, mode);
            var to = _seats.FirstOrDefault(s => s.Number == targetSeat && s.Connected && !s.IsBot);
            if (to is null || to == from)
            {
                throw new BusinessException("Wähle einen anderen Fahrer im selben Raum.");
            }

            if (now < from.NextChallenge)
            {
                throw new BusinessException("Warte kurz vor der nächsten Herausforderung.");
            }

            TickDuels(now);
            if (_duels.Any(d => d.Includes(from) || d.Includes(to)))
            {
                throw new BusinessException("Einer von euch ist schon in einem Duell.");
            }

            var a = RequireAvailable(from, now);
            var b = RequireAvailable(to, now);
            // The outer loop rises by over five metres within challenge range.
            var range = double.Hypot(a[1] - b[1], a[3] - b[3]);
            var onSlope = Math.Abs(a[1]) > 371 || Math.Abs(a[3]) > 311;
            if (Math.Abs(a[2] - b[2]) > (onSlope ? 3 + range * 0.12 : 3) || range > 50)
            {
                throw new BusinessException("Fahr näher heran, höchstens 50 m auf derselben Ebene.");
            }

            var duel = new Duel(from, to, mode, now);
            from.NextChallenge = now.AddSeconds(5);
            _duels.Add(duel);
            Notify(duel, "pending", now);
        }
    }

    internal void AnswerDuel(string connectionId, Guid id, bool accept, DateTime now)
    {
        lock (_lock)
        {
            var seat = RequireSeat(connectionId);
            var duel = RequireDuel(seat, id, now);
            if (seat != duel.B.Seat || duel.Start != null)
            {
                throw new BusinessException("Nur der herausgeforderte Fahrer kann antworten.");
            }

            if (!accept)
            {
                EndDuel(duel, "declined", now);
                return;
            }

            var a = RequireAvailable(duel.A.Seat, now);
            var b = RequireAvailable(duel.B.Seat, now);
            var start = now + CountdownTime;
            duel.Start = start;
            duel.End = DuelEnd(start, duel.Mode);
            duel.A.Baseline = a[StateScore];
            duel.B.Baseline = b[StateScore];
            duel.A.GateAt = duel.B.GateAt = start;
            Notify(duel, "active", now);
        }
    }

    internal void CancelDuel(string connectionId, Guid id, DateTime now)
    {
        lock (_lock)
        {
            var duel = RequireDuel(RequireSeat(connectionId), id, now);
            EndDuel(duel, "cancelled", now);
        }
    }

    internal DuelUpdate? NextDuelUpdate()
    {
        lock (_lock)
        {
            return _duelUpdates.TryDequeue(out var update) ? update : null;
        }
    }

    private static double[] RequireAvailable(Seat seat, DateTime now)
    {
        if (seat.LastState is not { } state || now - seat.StateAt > TimeSpan.FromSeconds(4))
        {
            throw new BusinessException("Beide Fahrer müssen in Tokio unterwegs sein.");
        }

        if (seat.Tuner != null || BusyWithTuner(state))
        {
            throw new BusinessException("Einer von euch fährt bereits gegen einen Tuner.");
        }

        return state;
    }

    private Duel RequireDuel(Seat seat, Guid id, DateTime now)
    {
        var duel = _duels.FirstOrDefault(d => d.Id == id && d.Includes(seat));
        if (duel == null || now >= duel.End || Status != RoomStatus.Running)
        {
            throw new BusinessException("Dieses Duell ist nicht mehr verfügbar.");
        }

        return duel;
    }

    private void LeaveDuel(Seat seat, DateTime now)
    {
        seat.Tuner = null;
        if (_duels.FirstOrDefault(d => d.Includes(seat)) is { } duel)
        {
            EndDuel(duel, "left", now);
        }
    }

    // Run under the room lock when a driver's own validated state arrives. Client time, progress and finish flags are ignored.
    private void RecordDuelState(Seat seat, double[] state, DateTime now)
    {
        if (_duels.Count == 0 || _duels.FirstOrDefault(d => d.Includes(seat)) is not { } duel || now >= duel.End)
        {
            return;
        }

        if (BusyWithTuner(state))
        {
            EndDuel(duel, "cancelled", now);
            return;
        }

        if (duel.Start is not { } start)
        {
            return;
        }

        var driver = seat == duel.A.Seat ? duel.A : duel.B;
        if (now < start)
        {
            // Cars move to the starting grid and drop their old chains during the countdown.
            driver.Baseline = state[StateScore];
            return;
        }

        if (duel.Mode == "drift")
        {
            // Samples straddle the client's 30 km/h and 12° thresholds. Allow a short tail and the whole interval
            // between samples, including network delays, but no points for an idle car reporting rising totals.
            if (Math.Abs(state[11]) >= 9 && double.Hypot(state[5], state[6]) >= 7)
            {
                driver.DriftUntil = now.AddMilliseconds(350);
            }

            var limit = driver.Score;
            if (now <= driver.DriftUntil)
            {
                var previousSample = seat.StateAt > start ? seat.StateAt : start;
                if (now > previousSample)
                {
                    driver.DriftTime += now - previousSample;
                }

                limit = (int)Plausibility.MaxScore(driver.DriftTime.TotalSeconds, Plausibility.DefaultMaxPointsPerSecond);
            }
            else if (state[StateScore] > driver.Baseline + driver.Score)
            {
                // Discard unexplained increases even if the driver starts a genuine drift later.
                driver.Baseline = state[StateScore] - driver.Score;
            }

            var points = (int)Math.Clamp(state[StateScore] - driver.Baseline, 0, limit);
            duel.Changed |= points != driver.Score;
            driver.Score = points;
            return;
        }

        var gate = duel.Route.Gates[driver.Score];
        if (Math.Abs(state[2] - gate.Y) > 2 || gate.Distance(state[1], state[3]) > GateRadius)
        {
            return;
        }

        // Even a car touching consecutive gates at their nearest edges must need time to cover the distance.
        var previous = driver.Score == 0 ? duel.Route.Spawns[driver == duel.A ? 0 : 1] : duel.Route.Gates[driver.Score - 1];
        var shortest = previous.Distance(gate.X, gate.Z) - GateRadius * (driver.Score == 0 ? 1 : 2);
        if ((now - driver.GateAt).TotalMilliseconds < Plausibility.MinRaceTimeMs(shortest, 1))
        {
            return;
        }

        driver.GateAt = now;
        driver.Score++;
        duel.Changed = true;
        if (driver.Score == duel.Route.Gates.Length)
        {
            EndDuel(duel, "finished", now);
        }
    }

    private void TickDuels(DateTime now)
    {
        foreach (var seat in _seats)
        {
            if (seat.Tuner is { } tuner && now >= tuner.End)
            {
                seat.Tuner = null;
            }
        }

        for (var i = _duels.Count - 1; i >= 0; i--)
        {
            var duel = _duels[i];
            if (now >= duel.End)
            {
                EndDuel(duel, duel.Start is null ? "expired" : "finished", now);
            }
            else if (duel.Changed)
            {
                Notify(duel, "active", now);
            }
        }
    }

    private void EndDuel(Duel duel, string status, DateTime now)
    {
        _duels.Remove(duel);
        Notify(duel, status, now);
    }

    private void Notify(Duel duel, string status, DateTime now)
    {
        duel.Changed = false;
        var a = duel.A;
        var b = duel.B;
        int? winner = status != "finished" || a.Score == b.Score ? null : a.Score > b.Score ? a.Seat.Number : b.Seat.Number;
        var view = new DuelView(duel.Id, duel.Mode, duel.Route.Id, a.Seat.Number, b.Seat.Number, status,
            duel.Start is { } start ? ToUnixMs(start) : null, ToUnixMs(duel.End), ToUnixMs(now), a.Score, b.Score, winner);
        _duelUpdates.Enqueue(new DuelUpdate([a.Seat.ConnectionId!, b.Seat.ConnectionId!], view));
    }
}
