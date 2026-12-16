// Sky Park can be traversed without WebGL. Run with node --test tests/parking.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { CARS, specOf } from '../src/DriftKing.Module/wwwroot/js/game/catalog.js';
import { CarPhysics, emptyControls } from '../src/DriftKing.Module/wwwroot/js/game/car/physics.js';
import { Colliders } from '../src/DriftKing.Module/wwwroot/js/game/world/colliders.js';
import { parkingSurface } from '../src/DriftKing.Module/wwwroot/js/game/world/maps/tokyo-levels.js';

test('all three garage ramps can be driven uphill and downhill without a collision or a drop', () => {
    const park = parkingSurface(new Colliders());
    const car = new CarPhysics(specOf(CARS.kaze));
    const ground = {
        get colliders() { return park.collidersAt(car.x, car.z, car.y); },
        groundAt: (x, z) => park.groundAt(x, z, car.y),
        slopeAt: (x, z) => park.slopeAt(x, z, car.y),
    };
    const controls = { ...emptyControls(), throttle: 1 };
    for (const [z, west, east] of [[123, 0, 5], [177, 10, 5], [123, 10, 15]]) {
        for (const dir of [-1, 1]) {
            car.reset(190 - dir * 37, dir > 0 ? west : east, z, dir * Math.PI / 2);
            for (let frame = 0; frame < 600 && dir * (car.x - 190) < 27; frame++) {
                const y = car.y;
                car.update(1 / 60, controls, ground);
                assert.ok(Math.abs(car.y - y) < 0.1);
            }
            assert.ok(dir * (car.x - 190) >= 27);
            assert.equal(car.y, dir > 0 ? east : west);
            assert.equal(car.collisions, 0);
        }
    }
});

test('reversing on a ramp keeps the correct level, including the flat lanes above and below', () => {
    const park = parkingSurface(new Colliders());
    for (const [z, floor, middle] of [[123, 0, 2.5], [123, 10, 12.5], [177, 10, 7.5], [177, 0, 0], [177, 15, 15]]) {
        let y = floor;
        for (let x = 164; x <= 190; x++) y = park.groundAt(x, z, y);
        assert.equal(y, middle);
        assert.equal(park.slopeAt(190, z, y)?.slope ?? 0, middle === floor ? 0 : 0.15);
        for (let x = 190; x >= 164; x--) y = park.groundAt(x, z, y);
        assert.equal(y, floor);
    }
});

test('only street level opens onto the city and only the correct ramp ends are accessible', () => {
    const park = parkingSurface(new Colliders());
    const wall = (x, z, y) => !!park.collidersAt(x, z, y).contact(x, z, 0.9);
    for (const y of [0, 5, 10, 15]) {
        assert.equal(wall(132, 150, y), y !== 0);
        assert.equal(wall(165, 123, y), y === 5 || y === 15);
        assert.equal(wall(215, 123, y), y === 0 || y === 10);
        assert.equal(wall(165, 177, y), y === 5);
        assert.equal(wall(215, 177, y), y === 10);
        for (const z of [114, 132, 168, 186]) assert.ok(wall(190, z, y));
    }
});
