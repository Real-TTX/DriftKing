// The undisturbed convoy follows room time exactly. A driver who's had to brake runs
// the same route on a delayed clock, with a bounded catch-up rate after the lane clears.
import { FLEET, active, poseAt, trafficBody } from './traffic-flow.js';
import { COMMUTERS, outerPose } from './outer-traffic.js';
import { heightAt } from '../world/maps/tokyo-roads.js';

function record(car) {
    const outer = car.id >= FLEET.length;
    return {
        car, sample: outer ? outerPose : poseAt, body: trafficBody(car.id),
        pose: { outer, impact: 0, damaged: 0, y: 0 }, base: { y: 0 },
        lag: 0, hold: 0, dx: 0, dz: 0, kx: 0, kz: 0, turn: 0, spin: 0,
    };
}

function limitSpeed(b, tx, tz, other, limit) {
    const x = other.x - b.x, z = other.z - b.z;
    if (Math.abs(x) > 68 || Math.abs(z) > 68) return limit;
    const gap = tx * x + tz * z;
    if (gap < 0 || Math.abs(tz * x - tx * z) > 2.04) return limit;
    if (Math.abs((other.y ?? 0) - b.y) > 2 + (b.outer ? gap * 0.18 : 0)) return limit;
    const leader = Math.max(0, tx * (other.vx ?? 0) + tz * (other.vz ?? 0));
    // Keep a bumper gap, a short reaction time and enough distance to stop at ~0.5g.
    return Math.min(limit, Math.sqrt(leader ** 2 + 9.6 * Math.max(0, gap - 6 - b.speed * 0.35)));
}

function advance(r, dt, seconds, player, obstacles, queue) {
    const { pose: b, base } = r;
    if (b.speed != null && dt > 0) {
        const tx = Math.sin(base.yaw), tz = Math.cos(base.yaw);
        let limit = r.hold > 0 ? 0 : limitSpeed(b, tx, tz, player, Infinity);
        for (const other of obstacles) limit = limitSpeed(b, tx, tz, other, limit);
        for (const other of queue) if (b !== other) limit = limitSpeed(b, tx, tz, other, limit);
        const target = Math.min(limit, base.speed * (1 + Math.min(0.16, r.lag * 0.6)));
        const speed = Math.min(b.speed + 3 * dt, Math.max(b.speed - 8 * dt, target));
        if (base.speed > 0.05 && (r.lag || target < base.speed)) {
            r.lag = Math.max(0, r.lag + dt * (1 - speed / base.speed));
        }
        b.speed = speed;
        b.slowing = limit < base.speed;
    }
    r.sample(r.car, seconds - r.lag, base);
    // Resynchronise out of sight, even after a road has been blocked for minutes.
    if (r.lag && Math.hypot(base.x - player.x, base.z - player.z) > 340) {
        const scheduled = r.sample(r.car, seconds);
        if (Math.hypot(scheduled.x - player.x, scheduled.z - player.z) > 340) {
            Object.assign(base, scheduled);
            r.lag = 0;
        }
    }
    r.hold = Math.max(0, r.hold - dt);
    b.impact = Math.max(0, b.impact - dt * 1.8);
    b.damaged = Math.max(0, b.damaged - dt * 0.06);
    b.hazards = r.hold > 0;
    b.braking = base.braking || b.slowing || b.hazards;
    b.indicator = base.indicator;
    b.speed = r.lag ? Math.min(base.speed * 1.16, b.speed) : base.speed;
    // Damped tyre scrub, then steer gently back towards the lane.
    r.kx -= dt * (3.4 * r.kx + 2.6 * r.dx);
    r.kz -= dt * (3.4 * r.kz + 2.6 * r.dz);
    r.spin -= dt * (3.7 * r.spin + 4.2 * r.turn);
    r.dx += r.kx * dt;
    r.dz += r.kz * dt;
    r.turn += r.spin * dt;
    b.x = base.x + r.dx;
    b.z = base.z + r.dz;
    b.y = b.outer && (r.dx || r.dz) ? heightAt(b.x, b.z) : base.y;
    b.yaw = base.yaw + r.turn;
    b.vx = Math.sin(base.yaw) * b.speed + r.kx;
    b.vz = Math.cos(base.yaw) * b.speed + r.kz;
}

// Use the same three-disc chassis as CarPhysics, but size and weight the other
// vehicle by body type. Resolve the deepest contact once to avoid duplicate jolts.
function contact(p, r, hits) {
    const { pose: b, body } = r;
    if (Math.abs(b.x - p.x) > 5 || Math.abs(b.z - p.z) > 5 || Math.abs(b.y - p.y) > 1.7) return false;
    const sx = Math.sin(p.yaw), sz = Math.cos(p.yaw), tx = Math.sin(b.yaw), tz = Math.cos(b.yaw);
    const radii = 0.92 + body.radius;
    let best = radii ** 2, nx, nz, a, c;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
        const u = 1.45 * i, v = (body.half - body.radius) * j;
        const x = p.x + sx * u - b.x - tx * v, z = p.z + sz * u - b.z - tz * v;
        const d2 = x * x + z * z;
        if (d2 >= best || d2 < 1e-10) continue;
        best = d2;
        nx = x;
        nz = z;
        a = u;
        c = v;
    }
    if (a == null) return false;
    const gap = Math.sqrt(best), depth = radii - gap, share = body.mass / (body.mass + p.mass);
    nx /= gap;
    nz /= gap;
    p.x += nx * depth * share;
    p.z += nz * depth * share;
    r.dx -= nx * depth * (1 - share);
    r.dz -= nz * depth * (1 - share);
    b.x = r.base.x + r.dx;
    b.z = r.base.z + r.dz;
    const vx = p.vx, vz = p.vz, arm = c * (tz * nx - tx * nz);
    const strength = p.applyImpulse(sx * a, sz * a, nx, nz, 0.08, (1 + arm ** 2 / 1.6) / body.mass,
        b.vx + r.spin * c * tz, b.vz - r.spin * c * tx);
    const x = (vx - p.vx) * p.mass / body.mass, z = (vz - p.vz) * p.mass / body.mass;
    r.kx += x;
    r.kz += z;
    b.vx += x;
    b.vz += z;
    r.spin = Math.max(-3, Math.min(3, r.spin + c * (tz * x - tx * z) / 1.6));
    if (strength > 2.5) {
        b.impact = Math.max(b.impact, Math.min(1, strength / 18));
        b.damaged = Math.max(b.damaged, b.impact);
        b.hazards = b.braking = true;
        r.hold = 0.7 + 1.8 * b.impact;
        hits.push({ a: p, b, strength });
    }
    return true;
}

// Displaced bodies can reach a guard rail or a pavement. Strip only the inward
// component of their velocity so a glancing blow can carry on along the barrier.
function constrain(r, walls) {
    const { pose: b, body, base } = r;
    const tx = Math.sin(b.yaw), tz = Math.cos(b.yaw);
    for (let i = -1; i <= 1; i++) {
        const offset = (body.half - body.radius) * i;
        const hit = walls.contact(b.x + tx * offset, b.z + tz * offset, body.radius);
        if (!hit) continue;
        const { nx, nz, depth } = hit;
        b.x += depth * nx;
        b.z += depth * nz;
        r.dx = b.x - base.x;
        r.dz = b.z - base.z;
        const inward = Math.min(0, r.kx * nx + r.kz * nz);
        r.kx -= inward * nx;
        r.kz -= inward * nz;
        b.vx -= inward * nx;
        b.vz -= inward * nz;
    }
}

export class TrafficSimulation {
    constructor(fleet = [...FLEET, ...COMMUTERS]) {
        this.records = fleet.map(record);
        this.poses = new Map();
        this.queue = [];
    }

    update(dt, seconds, player, density, collisions, obstacles = [], hits = [], walls) {
        this.queue.length = 0;
        for (const r of this.records) {
            if (active(r.car, density) && (r.lag > 0.05 || r.hold > 0)) this.queue.push(r.pose);
        }
        let touched = false;
        for (const r of this.records) {
            if (!active(r.car, density)) {
                if (this.poses.delete(r.car.id)) Object.assign(r, record(r.car));
                continue;
            }
            advance(r, dt, seconds, player, obstacles, this.queue);
            if (collisions && contact(player, r, hits)) touched = true;
            if (walls && (Math.abs(r.dx) + Math.abs(r.dz) > 0.01 || Math.abs(r.turn) > 0.01)) constrain(r, walls);
            this.poses.set(r.car.id, r.pose);
        }
        if (touched && walls) player.collide(walls);
    }
}
