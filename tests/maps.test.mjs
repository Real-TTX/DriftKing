// Geometry, grid clearance and complete bot laps without WebGL. Run with node --test tests/maps.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import maps from '../src/DriftKing.Module/wwwroot/data/maps.json' with { type: 'json' };
import { CARS, MAPS, specOf } from '../src/DriftKing.Module/wwwroot/js/game/catalog.js';
import { Course, courseEdges } from '../src/DriftKing.Module/wwwroot/js/game/world/course.js';
import { Colliders } from '../src/DriftKing.Module/wwwroot/js/game/world/colliders.js';
import { CarPhysics } from '../src/DriftKing.Module/wwwroot/js/game/car/physics.js';
import { BotDriver } from '../src/DriftKing.Module/wwwroot/js/game/car/bot.js';
import { ROAD_X, ROAD_Z, addCityWalls, isStreet } from '../src/DriftKing.Module/wwwroot/js/game/world/maps/tokyo-plan.js';

test('menu names and archived lap lengths agree with the driving surface', () => {
    assert.deepEqual(Object.keys(MAPS).sort(), maps.map(m => m.key).sort());
    for (const map of maps.filter(m => !m.openWorld)) {
        assert.equal(MAPS[map.key].name, map.name);
        assert.equal(Math.round(new Course(map).length), map.lengthM, map.key);
    }
});

test('Tokyo is a free-roam grid with a clear spawn, diagonal crossing and garage access', () => {
    const map = maps.find(m => m.key === 'tokyo');
    assert.ok(map.openWorld && MAPS.tokyo.openWorld);
    const course = new Course(map);
    const colliders = new Colliders();
    addCityWalls(colliders);
    for (let i = 0; i < course.count; i++) {
        assert.ok(isStreet(course.x[i], course.z[i]));
        assert.equal(colliders.contact(course.x[i], course.z[i], 2.4), null);
    }
    for (const x of ROAD_X) for (const z of ROAD_Z) {
        assert.ok(isStreet(x, z));
        assert.equal(colliders.contact(x, z, 7), null);
    }
    assert.ok(isStreet(120, 150));
    assert.ok(isStreet(23, 23));
    assert.ok(!isStreet(26, 26));
    assert.ok(!isStreet(240, 150));
    assert.ok(!isStreet(360, 312));
});

for (const key of ['airfield', 'bay', 'shrine']) {
    test(key + ' has a clear grid and room for a bot to complete a full lap', () => {
        const course = new Course(maps.find(m => m.key === key));
        const colliders = new Colliders();
        courseEdges(course, 0.45, { colliders });
        for (let i = 0; i < course.count; i++) {
            assert.equal(colliders.contact(course.x[i], course.z[i], course.width / 2), null);
        }
        for (let slot = 0; slot < 8; slot++) {
            const p = course.spawn(slot);
            assert.equal(colliders.contact(p.x, p.z, 2.4), null);
        }

        const car = new CarPhysics(specOf(CARS.kaze), { assist: 0.65 });
        const driver = new BotDriver(course, { skill: 0.3, seed: 3 });
        const start = course.spawn(0);
        car.reset(start.x, start.y, start.z, start.yaw);
        const at = course.locate(car.x, car.z);
        const ground = {
            colliders,
            groundAt: (x, z) => course.locate(x, z, at.index, at).y,
            slopeAt: () => at,
        };
        let distance = at.s - course.length; // starting grid lies just before the line
        const dt = 1 / 60;
        for (let tick = 0; tick < 180 / dt && distance < course.length; tick++) {
            const previous = at.s;
            const controls = driver.drive(car, at, dt);
            assert.equal(controls.reset, false);
            car.update(dt, controls, ground);
            course.locate(car.x, car.z, at.index, at);
            assert.ok(at.distance < course.width * 0.5 && Number.isFinite(car.y));
            const half = course.length / 2;
            distance += course.wrapS(at.s - previous + half) - half;
        }
        assert.ok(distance >= course.length);
    });
}
