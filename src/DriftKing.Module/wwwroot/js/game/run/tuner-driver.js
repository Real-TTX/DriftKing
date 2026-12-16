// Street rivals run on the room clock. Their cruising paths are seekable so late joiners see the same cars.
// Challenge one and the driver switches to a standing start, the regular bot, tyre physics and drift scoring.
import { CARS, specOf } from '../catalog.js';
import { LIVERIES } from '../car/liveries.js';
import { CarPhysics } from '../car/physics.js';
import { BotDriver } from '../car/bot.js';
import { Course } from '../world/course.js';
import { DriftScore } from './drift.js';
import { outerPose, roadTilt, RING_SECONDS } from './outer-traffic.js';

const STEP = 1 / 60;
// At most two seconds of bot work per frame across all spectators' cars, including a late join.
export const REMOTE_STEPS = 120;
export const FADE = 0.55;
const RADIUS = 20;
const LANE = 1.45; // innermost left-hand lane, clear of the commuting traffic
const ground = { groundAt: () => 0 };
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

/** Gates and spawn poses are shared with the server. Every route finishes back at its grid. */
export function duelRoute({ id, name, gates, spawns }) {
    const points = gates.map(({ x, z }, i) => {
        const next = gates[(i + 1) % gates.length];
        return { x, y: 0, z, yaw: Math.atan2(next.x - x, next.z - z) };
    });
    const first = points.at(-2);
    const start = (distance(first, points.at(-1)) - RADIUS) / (distance(first, points[0]) - 2 * RADIUS);
    const corners = [first, ...points.slice(0, -2)].map(p => [p.x, p.z, 0, RADIUS]);
    const course = new Course({ points: corners, start, width: 11 });
    return { id, name, gates: points, course, spawn: slot => ({ ...spawns[slot], y: 0 }) };
}

export function passedGate(gate, p) {
    return Math.abs(p.y ?? 0) <= 2 && distance(gate, p) <= 16;
}

// Two extra patrols keep the streets beyond the four race circuits alive.
function patrol(points) {
    return new Course({ points: points.map(([x, z]) => [x, z, 0, RADIUS]), start: 0.5, width: 11 });
}

export function createDrivers(routes) {
    const west = patrol([[-360, 0], [-120, 0], [-120, 300], [-360, 300]]);
    const east = patrol([[0, -200], [240, -200], [240, 0], [0, 0]]);
    // The metre offsets stagger shared junctions throughout the 216-second cycle.
    return [
        new Tuner(1, 'Akari', 'kitsune', 'ember',   17, 0.22, routes[0].course, 18),
        new Tuner(2, 'Haru',  'hotaru',  'tsuru',   86, 0.35, routes[1].course, 265),
        new Tuner(3, 'Sora',  'z33',     'kasumi',  33, 0.46, routes[2].course, 313),
        new Tuner(4, 'Daiki', 'tora',    'koi',     80, 0.66, routes[3].course, -201),
        new Tuner(5, 'Kei',   'kaze',    'steel',   13, 0.74, west, 159),
        new Tuner(6, 'Riku',  'raijin',  'voltage', 34, 0.86, east, 793),
        // Halfway between commuter slots in the same lane. Opposite points of the ring
        // put Kiri on the mountain and Rin on the coast as the room opens.
        new Tuner(7, 'Kiri',  'hotaru',  'steel',   77, 0.42, null, RING_SECONDS * 2.5 / 30),
        new Tuner(8, 'Rin',   'kitsune', 'koi',     88, 0.54, null, RING_SECONDS * 17.5 / 30),
    ];
}

/**
 * One reservation per tuner. An echo of our own challenge cannot take control of our opponent.
 * The server can send an in-progress duel to a late joiner. Replay the missing physics in bounded
 * chunks, sharing the budget evenly, and only show that car once it is on the current room tick.
 */
export function updateDrivers(list, routes, dt, elapsed, ownDuel, remoteDuels = []) {
    const active = new Map();
    const valid = d => Number.isInteger(d?.tunerId) && d.tunerId >= 1 && d.tunerId <= list.length &&
        Number.isInteger(d.routeId) && routes[d.routeId] && Number.isFinite(d.seconds) &&
        (d.mode === 'race' || d.mode === 'drift');
    for (const d of remoteDuels) {
        if (!valid(d)) continue;
        const old = active.get(d.tunerId);
        const newer = d.startAt != null && old?.startAt != null && d.startAt !== old.startAt;
        if (!old || (newer ? d.startAt > old.startAt : d.seconds > old.seconds)) active.set(d.tunerId, d);
    }
    const local = valid(ownDuel);
    if (local) active.set(ownDuel.tunerId, ownDuel);
    const share = Math.floor(REMOTE_STEPS / Math.max(1, active.size - Number(local)));
    for (const t of list) {
        const duel = active.get(t.id);
        const s = t.state;
        if (duel) {
            const remote = duel !== ownDuel;
            t.returning = 0;
            s.busy = remote;
            s.hidden = !t.compete(routes[duel.routeId], duel.mode, duel.seconds, remote ? share : Infinity, duel.startAt);
        } else {
            // Hold the finish pose before fading back to the patrol. A still-hidden car can go
            // directly to the fade-in without showing any of its skipped frames.
            if (t.route) {
                t.route = null;
                t.returning = s.hidden ? FADE : 2 * FADE;
                t.finishS = null;
                t.score = t.passed = 0;
            }
            t.returning = Math.max(0, t.returning - dt);
            s.hidden = false;
            s.busy = t.returning > 0;
            if (t.returning <= FADE) t.cruise(elapsed);
        }
    }
}

function buildView(id, key, decal, number) {
    const base = CARS[key];
    const levels = { engine: 2, turbo: 1, suspension: 3, tires: 2, steering: id === 4 || id === 5 ? 0 : 1 };
    const fitment = { spacerFront: 25, spacerRear: 35, camberFront: 2, camberRear: 1, lowering: 25,
        exhaust: id % 2 ? 'race' : 'twin', finish: 'titanium' };
    return { id: -id, carId: -id, key, name: base.name, body: base.body, drive: base.drive,
        levels, spec: specOf(base, levels), fitment, ...LIVERIES[decal], number };
}

class Tuner {
    constructor(id, name, key, decal, number, skill, path, offset) {
        this.id = id;
        this.name = name;
        this.view = buildView(id, key, decal, number);
        this.skill = skill;
        this.path = path;
        this.offset = offset;
        this.dir = 1;
        this.state = { hidden: false, busy: false };
        this.returning = 0;
        this.finishS = null;
        this.passed = this.score = 0;
        this.cruise(0);
    }

    /** Smooth the curvature over a wheelbase and the slip over the whole entry and exit of a turn. */
    cruise(elapsed) {
        const path = this.path;
        if (!path) return this.ring(elapsed);
        // Akari waits near Shibuya at the beginning, then pulls away over four seconds.
        const t = Math.max(0, elapsed - (this.id === 1 ? 8 : 0));
        const launch = this.id === 1 ? Math.min(1, t / 4) : 1;
        const pace = path.length / (path.length > 1000 ? 108 : 72);
        const travel = pace * (this.id !== 1 ? t : t < 4 ? t * t / 8 : t - 2);
        const direction = this.id === 4 ? -1 : 1;
        const sample = path.wrapS(this.offset + travel * direction) / path.step;
        const i = Math.floor(sample);
        const f = sample - i;
        const mix = (array, offset = 0) => array[path.wrap(i + offset)] * (1 - f) + array[path.wrap(i + offset + 1)] * f;
        const tx = direction * mix(path.tx), tz = direction * mix(path.tz);
        const curvature = direction * mix(path.k);
        const turn = direction * RADIUS * (mix(path.k, -9) + mix(path.k, -4) + mix(path.k) + mix(path.k, 4) + mix(path.k, 9)) / 5;
        const speed = launch * pace * (1 - LANE * curvature);
        const slip = turn * (0.36 + 0.18 * this.skill) * launch;
        Object.assign(this.state, {
            x: mix(path.x) + LANE * tz, y: 0, z: mix(path.z) - LANE * tx, pitch: 0, roll: 0,
            yaw: Math.atan2(tx, tz) + slip, steer: Math.atan(2.5 * curvature) - slip,
            vx: speed * tx, vz: speed * tz, forward: speed * Math.cos(slip),
            speedKmh: speed * 3.6, angle: -slip * 180 / Math.PI,
            rearSlip: 1.55 * speed * Math.abs(Math.sin(slip)), frontSlip: 0,
            lateralG: speed * speed * curvature / 9.81, accel: launch < 1 && t > 0 ? pace / 4 : 0,
            braking: launch === 0 || (Math.abs(turn) > 0.15 && Math.abs(turn) < 0.5 && direction * mix(path.k, 9 * direction) * turn > 0),
        });
    }

    /** Derive the slide from the bend at this instant. Sample both sides of the current
     * timestamp instead of depending on the previous frame, including on a late join. */
    ring(elapsed) {
        const now = outerPose(this, elapsed);
        const before = outerPose(this, elapsed - 0.4);
        const after = outerPose(this, elapsed + 0.4);
        const change = after.yaw - before.yaw;
        const rate = Math.atan2(Math.sin(change), Math.cos(change)) / 0.8;
        const lateralG = rate * now.speed / 9.81;
        const slide = Math.min(1, Math.max(0, (now.speed - 7) / 3));
        const slip = Math.max(-0.49, Math.min(0.49, lateralG * 1.05)) * slide;
        const yaw = now.yaw + slip;
        const tilt = roadTilt({ x: now.x, z: now.z, yaw });
        Object.assign(this.state, {
            x: now.x, y: now.y, z: now.z, yaw, pitch: -Math.tan(tilt.pitch), roll: tilt.roll,
            vx: Math.sin(now.yaw) * now.speed, vz: Math.cos(now.yaw) * now.speed,
            speedKmh: now.speed * 3.6, forward: now.speed * Math.cos(slip),
            angle: -slip * 180 / Math.PI, steer: Math.atan(2.5 * rate / now.speed) - slip,
            lateralG, accel: (after.speed - before.speed) / 0.8, braking: now.braking,
            rearSlip: 1.5 * now.speed * Math.abs(Math.sin(slip)), frontSlip: 0,
        });
    }

    start(route, mode, startAt) {
        const p = this.physics = new CarPhysics(this.view.spec, { assist: 0.68, fitment: this.view.fitment });
        const spot = route.spawn(1);
        p.reset(spot.x, spot.y, spot.z, spot.yaw);
        this.route = route;
        this.mode = mode;
        this.startAt = startAt;
        this.driver = new BotDriver(route.course, { skill: this.skill, seed: this.id });
        this.at = route.course.locate(p.x, p.z);
        this.points = new DriftScore();
        this.tick = this.passed = this.score = 0;
        this.finishS = null;
        this.braking = true;
    }

    /** Advance by whole ticks, including skipped frames. True when the car has caught up. */
    compete(route, mode, seconds, budget = Infinity, startAt) {
        const target = Math.max(0, Math.floor(Math.min(seconds, mode === 'drift' ? 45 : 120) / STEP));
        // A small backwards correction of the shared clock should hold the picture, not restart a replay.
        const rewind = target + (budget === Infinity ? 0 : 30) < this.tick;
        if (route !== this.route || mode !== this.mode || startAt !== this.startAt || rewind) this.start(route, mode, startAt);
        const until = Math.min(target, this.tick + budget);
        const p = this.physics;
        while (this.tick < until && this.finishS === null) {
            const controls = this.driver.drive(p, this.at, STEP);
            // Less experienced racers lift earlier on the long straights.
            if (mode === 'race' && this.driver.mode === 'grip') {
                const excess = Math.max(0, p.speed - 15 - 14 * this.skill);
                controls.throttle *= Math.max(0, 1 - excess / 3);
            }
            this.braking = controls.brake > 0.1 || controls.handbrake > 0;
            p.update(STEP, controls, ground);
            route.course.locate(p.x, p.z, this.at.index, this.at);
            this.tick++;
            if (mode === 'drift') {
                this.points.update(STEP, { angle: p.driftAngle, speedKmh: p.speed * 3.6, impact: p.impact });
                this.score = Math.round(this.points.live);
            } else if (passedGate(route.gates[this.passed], p)) {
                this.passed++;
                if (this.passed === route.gates.length) this.finishS = this.tick * STEP;
            }
        }
        Object.assign(this.state, {
            x: p.x, y: p.y, z: p.z, yaw: p.yaw, steer: p.steer, pitch: 0, roll: 0,
            vx: p.vx, vz: p.vz, forward: p.forwardSpeed, speedKmh: p.speed * 3.6, angle: p.driftAngle,
            rearSlip: p.rearSlip, frontSlip: p.frontSlip, lateralG: p.lateralG, accel: p.accel, braking: this.braking,
        });
        return this.tick >= target || this.finishS !== null;
    }
}
