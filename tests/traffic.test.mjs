import test from 'node:test';
import assert from 'node:assert/strict';
import { FLEET, active, poseAt, trafficBody } from '../src/DriftKing.Module/wwwroot/js/game/run/traffic-flow.js';
import { isStreet } from '../src/DriftKing.Module/wwwroot/js/game/world/maps/tokyo-plan.js';
import { TrafficSimulation } from '../src/DriftKing.Module/wwwroot/js/game/run/traffic-sim.js';
import { CarPhysics } from '../src/DriftKing.Module/wwwroot/js/game/car/physics.js';
import { CARS, specOf } from '../src/DriftKing.Module/wwwroot/js/game/catalog.js';
import { COMMUTERS, outerPose } from '../src/DriftKing.Module/wwwroot/js/game/run/outer-traffic.js';

test('traffic density adds vehicles without changing the route or phase of existing ones', () => {
    const levels = ['off', 'light', 'normal', 'busy'];
    assert.deepEqual(levels.map(level => FLEET.filter(car => active(car, level)).length), [0, 97, 162, 262]);
    for (const car of FLEET) {
        const sample = poseAt(car, 3489.875);
        for (let t = 0; t < 10; t += 1 / 30) poseAt(car, t);
        assert.deepEqual(poseAt(car, 3489.875), sample);
        const later = poseAt(car, 3489.875 + 336);
        assert.ok(Math.hypot(later.x - sample.x, later.z - sample.z) < 1e-8);
    }
});

test('one complete shared traffic cycle clears blocks, the parking structure and other cars', () => {
    const poses = FLEET.map(() => ({}));
    let corners = 0, stops = 0, crossed = 0;
    for (let t = 0; t < 336; t += 0.5) {
        for (const car of FLEET) {
            const p = poseAt(car, t, poses[car.id]);
            const tx = Math.sin(p.yaw), tz = Math.cos(p.yaw);
            assert.ok(p.speed >= 0 && p.speed < 14);
            for (const side of [-1, 1]) for (const along of [-2, 2]) {
                assert.ok(isStreet(p.x + along * tx + side * tz, p.z + along * tz - side * tx));
            }
            // In the centre of Shibuya the two through routes have independent green phases.
            if (Math.abs(p.x) < 6 && Math.abs(p.z) < 6) {
                const signal = (t + (Math.abs(tx) > 0.9 ? 12 : 0)) % 24;
                assert.ok(signal < 10);
                crossed++;
            }
            if (Math.abs(tx * tz) > 0.2 && p.indicator) corners++;
            if (!p.speed && p.braking) stops++;
            for (let j = 0; j < car.id; j++) {
                const q = poses[j];
                if (Math.abs(p.x - q.x) > 5 || Math.abs(p.z - q.z) > 5) continue;
                // Two circles along each car approximate its swept footprint.
                for (const a of [-1, 1]) for (const b of [-1, 1]) {
                    assert.ok(Math.hypot(p.x - q.x + a * tx - b * Math.sin(q.yaw),
                        p.z - q.z + a * tz - b * Math.cos(q.yaw)) > 2.4);
                }
            }
        }
    }
    assert.ok(crossed && corners && stops);
});


const car = FLEET[0];
function fixture(offset, speed = 0, time = 0, vehicle = car) {
    const b = (vehicle === car ? poseAt : outerPose)(vehicle, time);
    const p = new CarPhysics(specOf(CARS.kaze), { assist: 0.65 });
    p.reset(b.x + offset * Math.sin(b.yaw), b.y ?? 0, b.z + offset * Math.cos(b.yaw), b.yaw);
    p.vx = speed * Math.sin(b.yaw);
    p.vz = speed * Math.cos(b.yaw);
    return { p, b, sim: new TrafficSimulation([vehicle]) };
}

test('occupied lanes cause progressive in-lane braking, a stable bumper gap and a smooth restart', () => {
    for (const hz of [20, 60, 120]) {
        const { p, b, sim } = fixture(22);
        let last = b;
        for (let i = 0; i <= 5 * hz; i++) {
            sim.update(1 / hz, i / hz, p, 'busy', true);
            const q = sim.poses.get(0);
            assert.equal(q.z, b.z);
            assert.ok(q.x <= last.x + 1e-8 && q.x >= last.x - 10 / hz);
            assert.ok(q.speed >= last.speed - 8.1 / hz);
            last = { ...q };
        }
        assert.ok(last.braking && last.speed === 0);
        assert.ok(last.x - p.x > 5.4 && last.x - p.x < 6.4);
        assert.equal(p.collisions, 0);
        p.z += 4;
        for (let i = 1; i <= hz; i++) sim.update(1 / hz, 5 + i / hz, p, 'busy', true);
        const q = sim.poses.get(0);
        assert.ok(Math.abs(q.speed - 3) < 0.1 && q.x < last.x - 1);
    }
});

test('a rear impact transfers momentum, shows hazards and settles back into the lane', () => {
    const { p, b, sim } = fixture(-4.4, 25);
    const mass = trafficBody(car.id).mass, total = p.mass * p.vx - mass * b.speed;
    const hits = [];
    sim.update(1 / 60, 0, p, 'busy', true, [], hits);
    const q = sim.poses.get(0);
    assert.ok(p.speed < 22 && q.vx < -b.speed);
    assert.ok(Math.abs(p.mass * p.vx + mass * q.vx - total) < 1e-6);
    assert.equal(hits.length, 1);
    assert.ok(q.impact > 0 && q.hazards && q.damaged > 0 && p.impact > 10);
    p.z += 20;
    for (let i = 1; i <= 360; i++) sim.update(1 / 60, i / 60, p, 'busy', true);
    assert.ok(!q.hazards && !q.impact && q.speed > 0);
    assert.ok(Math.abs(q.z - b.z) < 0.1);
});

test('collision opt-out, garage decks and traffic density are respected', () => {
    for (const enabled of [false, true]) {
        const { p, sim } = fixture(-4.4, 25);
        if (enabled) p.y = 5;
        sim.update(1 / 60, 0, p, 'busy', enabled);
        assert.equal(p.speed, 25);
        assert.equal(p.collisions, 0);
        sim.update(1 / 60, 1 / 60, p, 'off', true);
        assert.equal(sim.poses.size, 0);
    }
});

test('an uphill contact uses the actual road elevation and local tangent', () => {
    const vehicle = COMMUTERS[0];
    let time = 0;
    while (time < 500 && outerPose(vehicle, time).y < 30) time++;
    const { p, sim } = fixture(-4.05, 29, time, vehicle);
    sim.update(1 / 60, time, p, 'busy', true);
    assert.ok(p.y >= 30 && p.speed < 29 && p.impact > 3);
    assert.ok(sim.poses.get(vehicle.id).outer);
});

test('unobstructed clients share exact positions even after a late join or a density change', () => {
    const sim = new TrafficSimulation();
    const p = { x: 3000, y: 0, z: 3000 };
    for (const t of [0, 0.02, 368.25, 1973.138]) {
        sim.update(0.02, t, p, t === 0.02 ? 'light' : 'busy', true);
        for (const [id, q] of sim.poses) {
            const b = id < FLEET.length ? poseAt(FLEET[id], t) : outerPose(COMMUTERS[id - FLEET.length], t);
            assert.equal(q.x, b.x);
            assert.equal(q.z, b.z);
            assert.equal(q.speed, b.speed);
        }
    }
});

test('a second car queues behind a stopped driver without crawling into its bumper', () => {
    const { p } = fixture(22);
    const follower = { ...car, id: 1, offset: car.offset - 2 };
    const sim = new TrafficSimulation([car, follower]);
    for (let i = 0; i < 480; i++) {
        sim.update(1 / 60, i / 60, p, 'busy', true);
        assert.ok(sim.poses.get(1).x > sim.poses.get(0).x + 4.7);
    }
    assert.equal(sim.poses.get(1).speed, 0);
});
