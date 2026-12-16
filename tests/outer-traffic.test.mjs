import test from 'node:test';
import assert from 'node:assert/strict';
import { active, FLEET } from '../src/DriftKing.Module/wwwroot/js/game/run/traffic-flow.js';
import { COMMUTERS, outerPose, roadTilt, RING_SECONDS } from '../src/DriftKing.Module/wwwroot/js/game/run/outer-traffic.js';
import { heightAt } from '../src/DriftKing.Module/wwwroot/js/game/world/maps/tokyo-roads.js';
import { addCityWalls, isStreet } from '../src/DriftKing.Module/wwwroot/js/game/world/maps/tokyo-plan.js';
import { Colliders } from '../src/DriftKing.Module/wwwroot/js/game/world/colliders.js';

test('traffic density adds outer traffic in both directions without changing city identities', () => {
    const ids = new Set([...COMMUTERS, ...FLEET].map(c => c.id));
    assert.equal(ids.size, COMMUTERS.length + FLEET.length);
    for (const dir of [-1, 1]) {
        const cars = COMMUTERS.filter(c => c.dir === dir);
        const counts = ['off', 'light', 'normal', 'busy'].map(level => cars.filter(c => active(c, level)).length);
        assert.deepEqual(counts, [0, 10, 20, 30]);
    }
});

test('both outer lanes stay on the asphalt through turns, hills and junctions', () => {
    const walls = new Colliders();
    addCityWalls(walls);
    for (const car of COMMUTERS.slice(0, 2)) {
        let uphill = 0, downhill = 0, braking = 0;
        for (let t = 0; t < RING_SECONDS; t += 0.1) {
            const p = roadTilt(outerPose(car, t));
            assert.ok(isStreet(p.x, p.z));
            assert.equal(p.y, heightAt(p.x, p.z));
            assert.ok(p.speed > 5 && p.speed < 24 && Math.abs(p.roll) < 0.14);
            if (p.pitch > 0.05) uphill++;
            if (p.pitch < -0.05) downhill++;
            if (p.braking) braking++;
            const q = outerPose(car, t + 0.1);
            assert.ok(Math.hypot(q.x - p.x, q.z - p.z) < 2.5);
            const tx = Math.sin(p.yaw), tz = Math.cos(p.yaw);
            assert.ok(tx * (q.x - p.x) + tz * (q.z - p.z) > 0);
            for (const a of [-1.25, 1.25]) {
                assert.equal(walls.contact(p.x + a * tx, p.z + a * tz, 1.06), null);
            }
        }
        assert.ok(uphill && downhill && braking);
    }
});

test('the full outer fleet shares a continuous clock and never overlaps', () => {
    const poses = COMMUTERS.map(() => ({}));
    for (let t = 0; t < RING_SECONDS; t += 0.25) {
        for (const [i, car] of COMMUTERS.entries()) {
            const p = outerPose(car, t, poses[i]);
            const next = outerPose(car, t + RING_SECONDS);
            assert.ok(Math.hypot(p.x - next.x, p.z - next.z) < 1e-7);
            for (let j = 0; j < i; j++) {
                const q = poses[j];
                assert.ok((q.x - p.x) ** 2 + (q.z - p.z) ** 2 > 4.65 ** 2);
            }
        }
    }
});
