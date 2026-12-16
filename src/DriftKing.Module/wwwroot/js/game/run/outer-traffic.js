// The outer ring follows the same splines as the asphalt and guardrails. No commuter
// cuts across the arena or the downtown portals. The two directions have their own lanes.
import { paths, heightAt } from '../world/maps/tokyo-roads.js';
import { FLEET } from './traffic-flow.js';

const modulo = (v, n) => ((v % n) + n) % n;
const gap = (p, q) => Math.hypot(p.x - q.x, p.z - q.z);
const LANE = 2.67;

function ring() {
    // At the four T-junctions only take the outer portion of the lake road / bridge.
    const roads = [
        paths.mountain, [...paths.bayWest].reverse(), paths.bridge.filter(p => p.z >= 605),
        [...paths.bayEast].reverse(), [...paths.coast].reverse(), [...paths.express].reverse(),
        paths.north.filter(p => p.z <= -490).reverse(), paths.northWest,
    ];
    // Each joined road shares its last sample with the start of the next one.
    const raw = roads.flatMap(line => line.slice(0, -1));
    const n = raw.length;
    const points = raw.map((p, i) => {
        // A short triangular filter rounds sharp joins without cutting across the corner.
        let x = 0, z = 0;
        for (let k = -3; k <= 3; k++) {
            const q = raw[modulo(i + k, n)];
            const w = (4 - Math.abs(k)) / 16;
            x += q.x * w;
            z += q.z * w;
        }
        return { x, z, name: p.name };
    });
    for (const [i, p] of points.entries()) {
        const a = points[modulo(i - 1, n)], b = points[(i + 1) % n];
        const span = gap(a, b);
        p.tx = (b.x - a.x) / span;
        p.tz = (b.z - a.z) / span;
        p.length = gap(p, b);
        const curvature = 2 * Math.abs((p.x - a.x) * (b.z - a.z) - (p.z - a.z) * (b.x - a.x))
            / (gap(a, p) * p.length * span);
        const limit = p.name === 'mountain' ? 14.6 : p.name === 'coast' ? 22.5 : 18.8;
        p.speed = Math.max(6.6, Math.min(limit, Math.sqrt(4.4 / Math.max(curvature, 0.001))));
    }
    // Bound acceleration and braking in both directions. The second pass covers the loop seam.
    for (let i = 0; i < n * 2; i++) {
        const p = points[i % n], q = points[(i + 1) % n];
        q.speed = Math.min(q.speed, Math.sqrt(p.speed ** 2 + 5.2 * p.length));
        const b = points[modulo(-i, n)], a = points[modulo(-i - 1, n)];
        a.speed = Math.min(a.speed, Math.sqrt(b.speed ** 2 + 5.2 * a.length));
    }
    let duration = 0;
    for (const [i, p] of points.entries()) {
        p.time = duration;
        p.duration = 2 * p.length / (p.speed + points[(i + 1) % n].speed);
        duration += p.duration;
    }
    return { points, duration };
}

const { points, duration } = ring();
export const RING_SECONDS = duration;
export const COMMUTERS = Array.from({ length: 60 }, (_, i) => {
    const slot = Math.floor(i / 2);
    return {
        id: FLEET.length + i, tier: 1 + (slot % 3), dir: i % 2 ? -1 : 1,
        offset: duration * (slot + (i % 2 ? 0.41 : 0)) / 30,
    };
});

/** Sample the shared journey directly in seconds. Interpolate the tangent across ±π. */
export function outerPose(car, seconds, out = {}) {
    const t = modulo(car.offset + car.dir * seconds, duration);
    let lo = 0, hi = points.length;
    while (lo + 1 < hi) {
        const mid = (lo + hi) >> 1;
        if (points[mid].time <= t) lo = mid;
        else hi = mid;
    }
    const a = points[lo], b = points[hi % points.length];
    const dt = t - a.time;
    const dv = (b.speed - a.speed) * dt / a.duration;
    const u = (a.speed + dv * 0.5) * dt / a.length;
    const tx = a.tx + (b.tx - a.tx) * u, tz = a.tz + (b.tz - a.tz) * u;
    const side = car.dir * LANE / Math.hypot(tx, tz);
    out.x = a.x + (b.x - a.x) * u + tz * side;
    out.z = a.z + (b.z - a.z) * u - tx * side;
    out.y = heightAt(out.x, out.z);
    out.yaw = Math.atan2(tx * car.dir, tz * car.dir);
    out.speed = a.speed + dv;
    out.braking = (b.speed - a.speed) * car.dir < -0.5 * a.duration;
    out.indicator = false;
    return out;
}

// Match both the fore/aft grade and the crossfall of a switchback across a hillside.
export function roadTilt(pose) {
    const { x, z, yaw } = pose;
    const tx = Math.sin(yaw), tz = Math.cos(yaw);
    pose.y = heightAt(x, z);
    pose.pitch = -Math.atan((heightAt(x + tx, z + tz) - heightAt(x - tx, z - tz)) / 2);
    pose.roll = Math.atan((heightAt(x + tz, z - tx) - heightAt(x - tz, z + tx)) * Math.cos(pose.pitch) / 2);
    return pose;
}
