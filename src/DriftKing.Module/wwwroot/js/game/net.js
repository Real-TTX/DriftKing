// DriftKing · net.js – one run between the room (hub or the app's offline game) and the 3D run (run/run.js):
// the seats as the run sees them (me / bot / remote), the clock of the server, the states and finishes to the room, the states of the others into the run,
// and the room's end (Results) or loss (Closed) back to the menus.

import { api, session } from './api.js';
import { startRun } from './run/run.js';

/**
 * Starts the run of a room that is counting down. handlers: pause(), results(ResultsView), closed(reason), error(error).
 * Returns { room, mySeat, online, finishNow(), setPaused(bool), dispose() }.
 */
export async function launchRun(stage, room, handlers) {
    // The local city is independent of matchmaking and never submits race times, XP or scores.
    if (room.city) {
        const local = await startRun(stage, {
            map: room.map, mode: 'freeride', seats: room.seats, city: room.city,
            hud: document.getElementById('dk-hud'), events: { pause: handlers.pause },
        });
        return { room, city: local.city, setPaused: local.setPaused, dispose: local.dispose };
    }
    if (room.map.key === 'tokyo') return launchOnlineCity(stage, room, handlers);
    const me = session.player?.id;
    const mySeat = room.seats.find(s => s.playerId === me)?.seat ?? null;
    // the server's clock: startAt is server time, the run counts in this browser's Date.now()
    const offset = room.serverNow - Date.now();
    const countdownAt = room.startAt != null ? room.startAt - offset : null;
    const simulateBots = room.hostSeat === mySeat;
    const finished = new Set();
    const offs = [];

    const run = await startRun(stage, {
        map: room.map,
        mode: room.mode,
        laps: room.laps,
        durationS: room.durationS,
        seats: room.seats.map(s => ({
            seat: s.seat,
            name: s.name,
            kind: s.playerId != null && s.playerId === me ? 'me' : s.kind === 'bot' ? 'bot' : 'remote',
            car: s.car,
            skill: Math.max(0.05, Math.min(1, (s.skill || 5) / 10)),
        })),
        simulateBots,
        countdownAt,
        goals: room.goals ?? null,
        hud: document.getElementById('dk-hud'),
        events: {
            state: (seat, packed) => api.send('State', seat, packed),
            finish: (seat, result) => {
                if (finished.has(seat)) return;
                finished.add(seat);
                api.invoke('Finish', seat, toFinishInput(result)).catch(error => handlers.error?.(error));
            },
            pause: () => handlers.pause?.(),
        },
    });

    offs.push(api.on('State', (seat, packed) => run.remote(seat, packed)));
    offs.push(api.on('Left', seat => seat !== mySeat && run.leave(seat)));
    offs.push(api.on('Results', results => handlers.results?.(results)));
    offs.push(api.on('Closed', reason => handlers.closed?.(reason)));

    return {
        room,
        mySeat,
        online: !room.isSolo,
        finishNow: () => run.finishNow(),
        setPaused: paused => {
            if (room.isSolo) run.setPaused(paused);
        },
        dispose() {
            for (const off of offs) off();
            run.dispose();
        },
    };
}

// Room/State may arrive while the GLBs are loading, or during a player handover. Keep just the
// latest roster and position for each seat, then let the run update cars without rebuilding Tokyo.
const reconnects = new WeakMap();
function watchReconnect(connection, listener) {
    if (!connection) return () => {};
    if (!reconnects.has(connection)) {
        const listeners = new Set();
        reconnects.set(connection, listeners);
        connection.onreconnecting(() => listeners.forEach(fn => fn(false)));
        connection.onreconnected(() => listeners.forEach(fn => fn(true)));
    }
    const group = reconnects.get(connection);
    group.add(listener);
    return () => group.delete(listener);
}

async function launchOnlineCity(stage, room, handlers) {
    const channel = api;
    const transport = channel.transport();
    const pending = new Map();
    const offs = [];
    let roster = room, run, ended = false, closed, reconnecting = false, queuedDuel = null;
    const seats = () => roster.seats.filter(s => s.connected !== false).map(s => ({
        ...s, kind: s.playerId === session.player?.id ? 'me' : 'remote',
    }));
    const refresh = next => {
        if (next.token !== room.token || ended) return;
        roster = next;
        if (run) run.syncCity(seats());
    };
    const close = reason => {
        if (ended) return;
        closed = reason;
        if (run) handlers.closed(reason);
    };
    const dispose = () => {
        ended = true;
        for (const off of offs) off();
        run?.dispose();
    };
    offs.push(channel.on('Room', refresh));
    offs.push(channel.on('Left', seat => {
        pending.delete(seat);
        run?.leave(seat);
    }));
    offs.push(channel.on('State', (seat, packed) => {
        if (run) run.remote(seat, packed);
        else pending.set(seat, packed);
    }));
    offs.push(channel.on('Duel', info => {
        if (run) run.city.receive(info);
        else queuedDuel = info.status === 'pending' ? { info, receivedAt: performance.now() } : null;
    }));
    offs.push(channel.on('Closed', close));
    offs.push(transport.onClose(() => close('Verbindung zum Raum verloren.')));
    offs.push(watchReconnect(transport.connection, async connected => {
        reconnecting = true;
        if (!connected) {
            run?.city.disconnected();
            return;
        }
        try {
            const next = await channel.invoke('JoinTokyo', room.code);
            if (ended) return;
            if (next.token !== room.token) return close('Der Raum ist abgelaufen.');
            refresh(next);
            reconnecting = false;
        } catch (e) { close(e.message); }
    }));
    try {
        run = await startRun(stage, {
            map: room.map, mode: 'freeride', seats: seats(), simulateBots: false,
            city: { online: true, location: 0, code: room.code, capacity: room.maxPlayers,
                invoke: (method, ...args) => channel.invoke(method, ...args) },
            hud: document.getElementById('dk-hud'),
            countdownAt: Date.now() + (room.startAt - room.serverNow),
            events: {
                state: (seat, packed) => { if (!reconnecting) channel.send('State', seat, packed); },
                pause: handlers.pause,
            },
        });
        if (closed) throw new Error(closed);
        run.syncCity(seats());
        if (queuedDuel) {
            const { info, receivedAt } = queuedDuel;
            const serverNow = info.serverNow + performance.now() - receivedAt;
            if (serverNow < info.endsAt) run.city.receive({ ...info, serverNow });
        }
        for (const [seat, packed] of pending) run.remote(seat, packed);
        pending.clear();
    } catch (error) {
        dispose();
        throw error;
    }
    return {
        room, city: run.city, online: true, dispose,
        setPaused: value => run.city.menu(value),
    };
}

/** The result in the shapes the server binds (whole numbers where it expects them). */
function toFinishInput(result) {
    const int = v => (Number.isFinite(v) ? Math.round(v) : 0);
    const optional = v => (Number.isFinite(v) && v > 0 ? Math.round(v) : null);
    return {
        score: int(result.score),
        timeMs: optional(result.timeMs),
        bestLapMs: optional(result.bestLapMs),
        laps: int(result.laps),
        bestCombo: int(result.bestCombo),
        maxAngle: Number.isFinite(result.maxAngle) ? Math.round(result.maxAngle * 10) / 10 : 0,
        driftDistanceM: Number.isFinite(result.driftDistanceM) ? Math.round(result.driftDistanceM) : 0,
        collisions: int(result.collisions),
    };
}
