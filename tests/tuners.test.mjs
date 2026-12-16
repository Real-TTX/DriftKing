// CPU checks of the city routes, AI challenges and late joiners. No renderer or server required.
import test from 'node:test';
import assert from 'node:assert/strict';
import definitions from '../src/DriftKing.Module/wwwroot/data/tokyo-duels.json' with { type: 'json' };
import { createDrivers, duelRoute, passedGate, REMOTE_STEPS, updateDrivers } from '../src/DriftKing.Module/wwwroot/js/game/run/tuner-driver.js';
import { addCityWalls, isStreet } from '../src/DriftKing.Module/wwwroot/js/game/world/maps/tokyo-plan.js';
import { Colliders } from '../src/DriftKing.Module/wwwroot/js/game/world/colliders.js';
import { COMMUTERS, RING_SECONDS, outerPose } from '../src/DriftKing.Module/wwwroot/js/game/run/outer-traffic.js';
import { edges, heightAt } from '../src/DriftKing.Module/wwwroot/js/game/world/maps/tokyo-roads.js';

const routes = definitions.map(duelRoute);
const walls = new Colliders();
addCityWalls(walls);
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
function clear(p) {
    assert.ok(isStreet(p.x, p.z));
    assert.equal(walls.contact(p.x, p.z, 2.4), null);
}

test('Tokyo duel grids face the first gate, with space for two cars', () => {
    for (const [id, route] of routes.entries()) {
        assert.equal(route.id, id);
        assert.ok(distance(route.spawn(0), route.spawn(1)) > 4);
        for (const p of [...route.gates, route.spawn(0), route.spawn(1)]) clear(p);
        for (const slot of [0, 1]) {
            const p = route.spawn(slot), first = route.gates[0];
            assert.ok(!passedGate(first, p));
            const along = (first.x - p.x) * Math.sin(p.yaw) + (first.z - p.z) * Math.cos(p.yaw);
            assert.ok(along > distance(p, first) - 0.1);
        }
        const gate = route.gates[0];
        assert.ok(passedGate(gate, { ...gate, x: gate.x + 16 }));
        assert.ok(!passedGate(gate, { ...gate, x: gate.x + 16.1 }));
        assert.ok(!passedGate(gate, { ...gate, y: 5 }));
    }
});

test('all eight tuners meet the same room clock without overlapping or cutting across buildings', () => {
    const list = createDrivers(routes);
    assert.equal(new Set(list.map(t => t.name)).size, 8);
    assert.equal(new Set(list.map(t => t.view.key)).size, 6);
    assert.equal(new Set(list.map(t => t.view.decal)).size, 6);
    const start = { x: 0, z: -62 };
    const previous = list.map(t => ({ ...t.state }));
    for (let frame = 0; frame <= 2300; frame++) {
        // Covers the departure from Shibuya and a full 216-second cycle after it.
        for (const [i, t] of list.entries()) {
            t.cruise(frame / 10);
            if (i < 6) clear(t.state);
            if (i === 0 && frame < 100) assert.ok(distance(start, t.state) < 65);
            assert.ok(distance(previous[i], t.state) < (i < 6 ? 1.5 : 2.4));
            Object.assign(previous[i], t.state);
            for (let j = 0; j < i; j++) assert.ok(distance(list[j].state, t.state) > 5);
        }
    }
    const join = createDrivers(routes);
    for (const t of join) t.cruise(230);
    assert.deepEqual(join.map(t => t.state), list.map(t => t.state));
});

test('mountain and coastal rivals clear the rails and commuters for the entire outer lap', () => {
    const drivers = createDrivers(routes).slice(6);
    const rails = new Colliders();
    for (const { a, b } of edges) rails.addSegment(a.x, a.z, b.x, b.z);
    assert.ok(drivers[0].state.x < -700 && drivers[0].state.y > 20);
    assert.ok(drivers[1].state.x > 1000 && drivers[1].state.y === 0);
    const pose = {};
    for (const d of drivers) {
        let bends = 0, climbing = 0;
        const start = { ...d.state };
        for (let t = 0; t < RING_SECONDS; t += 0.1) {
            d.cruise(t);
            const p = d.state;
            assert.equal(p.y, heightAt(p.x, p.z));
            assert.equal(rails.contact(p.x, p.z, 2.4), null);
            assert.ok(Math.abs(p.roll) < 0.15 && Math.abs(p.pitch) < 0.15);
            if (Math.abs(p.angle) > 18 && p.rearSlip > 4) bends++;
            if (p.pitch > 0.05) climbing++;
            for (const car of COMMUTERS) assert.ok(distance(p, outerPose(car, t, pose)) > 4.8);
        }
        assert.ok(bends && climbing);
        d.cruise(RING_SECONDS);
        assert.ok(distance(d.state, start) < 1e-8);
    }
});

test('every tuner clears all 4 race routes and earns real drift points in 45 seconds', () => {
    for (const t of createDrivers(routes)) {
        for (const route of routes) {
            for (const mode of ['race', 'drift']) {
                t.compete(route, mode, -3);
                assert.equal(distance(t.state, route.spawn(1)), 0);
                assert.equal(t.score + t.passed, 0);
                const length = mode === 'drift' ? 45 : 120;
                let gates = 0;
                for (let tick = 1; tick <= length * 60 && t.finishS === null; tick++) {
                    t.compete(route, mode, tick / 60);
                    if (tick % 6 === 0) clear(t.state);
                    if (mode === 'race' && t.passed > gates) {
                        assert.ok(passedGate(route.gates[gates], t.state));
                        gates++;
                    }
                }
                if (mode === 'race') {
                    assert.equal(gates, route.gates.length);
                    assert.ok(t.finishS > 30 && t.finishS < 120);
                } else {
                    assert.ok(t.score > 100 && t.points.distance > 10);
                    assert.equal(t.score, Math.round(t.points.live));
                }
            }
        }
    }
});

test('skipping frames does not change a rival’s drift score or trajectory', () => {
    const one = createDrivers(routes)[0];
    const two = createDrivers(routes)[0];
    for (let i = 1; i <= 45 * 50; i++) one.compete(routes[1], 'drift', i / 50);
    two.compete(routes[1], 'drift', 45);
    assert.deepEqual(one.state, two.state);
    assert.equal(one.score, two.score);
});

for (const count of [6, 8]) test(`a late spectator catches up to ${count} duels with a bounded tick budget`, () => {
    const spectator = createDrivers(routes).slice(0, count);
    const drivers = createDrivers(routes).slice(0, count);
    const matches = drivers.map((t, i) => ({
        tunerId: t.id, routeId: i % routes.length, mode: i % 2 ? 'race' : 'drift',
        startAt: 4000, seconds: 36,
    }));
    let frames = 0;
    do {
        const before = spectator.reduce((sum, t) => sum + (t.tick ?? 0), 0);
        for (const duel of matches) duel.seconds += 1 / 30;
        updateDrivers(spectator, routes, 1 / 30, 40 + frames / 30, null, matches);
        const after = spectator.reduce((sum, t) => sum + t.tick, 0);
        assert.ok(after - before <= REMOTE_STEPS);
        assert.ok(spectator.every(t => t.state.busy));
        if (!frames) assert.ok(spectator.every(t => t.state.hidden));
        assert.ok(++frames < (count === 6 ? 160 : 190));
    } while (spectator.some(t => t.state.hidden));
    for (const [i, t] of spectator.entries()) {
        const duel = matches[i], driver = drivers[i];
        driver.compete(routes[duel.routeId], duel.mode, duel.seconds);
        assert.deepEqual(t.state, { ...driver.state, busy: true });
        assert.equal(t.score, driver.score);
        assert.equal(t.passed, driver.passed);
    }

    updateDrivers(spectator, routes, 1 / 30, 46, null);
    assert.ok(spectator.every(t => t.state.busy && t.returning > 0));
    for (let frame = 1; frame <= 45; frame++) updateDrivers(spectator, routes, 1 / 30, 46 + frame / 30, null);
    const patrol = createDrivers(routes).slice(0, count);
    for (const t of patrol) t.cruise(47.5);
    assert.deepEqual(spectator.map(t => t.state), patrol.map(t => t.state));
});

test('local challenge takes priority, repeated remote frames deduplicate and stale starts lose', () => {
    const drivers = createDrivers(routes);
    const local = { startAt: 1000, tunerId: 1, routeId: 1, mode: 'race', seconds: 8 };
    const other = { startAt: 2400, tunerId: 2, routeId: 0, mode: 'drift', seconds: 7 };
    const stale = { ...local, tunerId: 2 };
    const repeated = [other, stale, other, { ...other, routeId: -1 }, { ...other, tunerId: 3, seconds: NaN }];
    updateDrivers(drivers, routes, 1 / 60, 9, local, [{ ...other, tunerId: 1 }, ...repeated]);
    assert.equal(drivers[0].route, routes[1]);
    assert.equal(drivers[0].tick, 480);
    assert.ok(!drivers[0].state.busy && !drivers[0].state.hidden);
    assert.equal(drivers[1].route, routes[0]);
    assert.equal(drivers[1].tick, REMOTE_STEPS);
    assert.ok(drivers[1].state.hidden);
    assert.ok(!drivers[2].state.busy);
    // A new challenge on the same route must return the car to the grid, even during catch-up.
    updateDrivers(drivers, routes, 1 / 60, 10, local, [other, { ...other, startAt: 12000, seconds: -2 }]);
    assert.equal(drivers[1].tick, 0);
    assert.ok(!drivers[1].state.hidden && drivers[1].state.busy);
});
