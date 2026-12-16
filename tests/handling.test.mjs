// Run with Node 24: node --test tests/handling.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { settings } from '../src/DriftKing.Module/wwwroot/js/game/settings.js';
import { CARS, specOf } from '../src/DriftKing.Module/wwwroot/js/game/catalog.js';
import { HANDLING_DEFAULTS, HANDLING_PRESETS, handlingPreset, readHandling } from '../src/DriftKing.Module/wwwroot/js/game/car/handling.js';
import { CarPhysics, emptyControls } from '../src/DriftKing.Module/wwwroot/js/game/car/physics.js';

const flat = { groundAt: () => 0 };
const gas = { throttle: 1 };
const manual = { transmission: 'manual' };

function car(prefs = {}, key = 'kaze', options = {}) {
    settings.set({ ...HANDLING_DEFAULTS, transmission: 'auto', ...prefs });
    return new CarPhysics(specOf(CARS[key]), options);
}

function drive(p, seconds, inputs = {}, fps = 120) {
    const controls = { ...emptyControls(), ...inputs };
    for (let frame = 0; frame < Math.round(seconds * fps); frame++) p.update(1 / fps, controls, flat);
    return p;
}

function corner(prefs, inputs, fitment) {
    const p = car(prefs, 'kaze', { fitment });
    p.vz = 19;
    p.gear = 2;
    return drive(p, 0.7, { steer: 0.6, ...inputs });
}

test('presets and saved preferences use the same normalized ranges', () => {
    for (const { id, values } of HANDLING_PRESETS) {
        assert.deepEqual(readHandling(values), values);
        assert.equal(handlingPreset(values), id);
    }
    assert.equal(handlingPreset({ ...HANDLING_DEFAULTS, assist: 0.35 }), 'custom');
    assert.deepEqual(readHandling({ assist: NaN, brakeBias: -9, steeringRate: 42, diffLock: 'low' }),
        { ...HANDLING_DEFAULTS, brakeBias: 0.5, steeringRate: 1 });
});

test('street setup initiates a scored slide and produces the same path at 30, 60 and 120 fps', () => {
    const run = fps => {
        const p = drive(car(), 4, gas, fps);
        drive(p, 0.5, { steer: 0.65, throttle: 0.4, handbrake: 1 }, fps);
        drive(p, 0.5, { throttle: 0.8 }, fps);
        assert.ok(p.driftAngle > 12 && p.driftAngle < 70 && p.speed * 3.6 > 30);
        return [p.x, p.z, p.yaw, p.rpm, p.tyreTempFront, p.tyreTempRear];
    };
    assert.deepEqual(run(30), run(60));
    assert.deepEqual(run(60), run(120));
});

test('handbrake and locking the rear differential increase rotation, front brake bias stabilizes', () => {
    const angle = (prefs, inputs) => Math.abs(corner(prefs, inputs).driftAngle);
    const hand = { handbrake: 1 };
    const brake = { brake: 0.85 };
    assert.ok(angle({ handbrakeForce: 1 }, hand) > angle({ handbrakeForce: 0.2 }, hand) + 10);
    assert.ok(angle({ diffLock: 1 }, gas) > angle({ diffLock: 0 }, gas) + 5);
    assert.ok(angle({ brakeBias: 0.5 }, brake) > angle({ brakeBias: 0.75 }, brake) + 8);
    assert.ok(corner({ engineBrake: 0 }, {}).speed > corner({ engineBrake: 1 }, {}).speed);
});

test('short gearing changes the limiter and shift points, pressure changes tyre response', () => {
    const make = shorterDrive => car(manual, 'kaze', { fitment: { shorterDrive } });
    const short = drive(make(20), 8, gas);
    const stock = drive(make(0), 8, gas);
    assert.ok(Math.abs(short.speed / stock.speed - 0.8) < 0.02);
    assert.equal(short.drag, stock.drag);
    const low = corner({}, { handbrake: 1 }, { pressureFront: 16, pressureRear: 16 });
    const high = corner({}, { handbrake: 1 }, { pressureFront: 32, pressureRear: 32 });
    assert.ok(low.tyreTempRear > high.tyreTempRear);
    assert.notEqual(low.driftAngle, high.driftAngle);
});

test('new setup applies in a live run without changing AI steering or shifting', () => {
    const bot = car({}, 'kaze', { assist: 0.65 });
    const player = car({ steeringRate: 0 });
    const steer = { steer: 1 };
    const slow = drive(player, 0.05, steer).steer;
    player.reset(0, 0, 0, 0);
    settings.set({ ...manual, steeringRate: 1, assist: 0, simulation: 1 });
    assert.ok(drive(player, 0.05, steer).steer < slow);
    assert.equal(player.manual, true);
    drive(bot, 6, gas);
    assert.equal(bot.handling.assist, 0.65);
    assert.equal(bot.handling.simulation, 0);
    assert.ok(bot.gear > 1);
});

test('clutch disconnects the engine, releases stored revs once and resets cleanly', () => {
    for (const transmission of ['auto', 'manual']) {
        const p = car({ transmission, simulation: 1 });
        drive(p, 0.5, { ...gas, clutch: true });
        assert.ok(p.rpm > 7500 && p.speed === 0);
        p.vz = 12;
        drive(p, 0.05, gas);
        assert.ok(!p.clutch && p.kick > 0 && p.spin > 0);
        drive(p, 0.3, gas);
        assert.equal(p.kick, 0);
        drive(p, 0.5, { clutch: true });
        drive(p, 0.05, gas);
        assert.equal(p.kick, 0, 'no kick without excess revs');
        p.reset(1, 2, 3, 0);
        assert.equal(p.gear, 1);
        assert.equal(p.spin, 0);
        assert.equal(p.tyreTempRear, p.tyreTempFront);
    }
});

test('manual shifts stay within safe engine speed and reverse returns to first', () => {
    const p = drive(car(manual), 10, gas);
    assert.equal(p.gear, 1);
    assert.ok(p.speed < p.vmax / 3, 'the limiter must prevent accelerating through first gear');
    drive(p, 1.5, { ...gas, shiftUp: true });
    assert.equal(p.gear, 2);
    drive(p, 0.2, { shiftDown: true });
    assert.equal(p.gear, 2);
    p.vz = 10;
    drive(p, 0.2, { shiftDown: true });
    assert.equal(p.gear, 1);
    drive(p, 2, { brake: 1 });
    assert.ok(p.reverse && p.forwardSpeed < 0);
    drive(p, 2, gas);
    assert.ok(!p.reverse && p.forwardSpeed > 0);
});

test('turning the wheel at rest cannot move the car, reversing inverts the turn', () => {
    const steer = { steer: 1 };
    const p = drive(car(), 3, steer);
    assert.deepEqual([p.x, p.z, p.yaw, p.speed], [0, 0, 0, 0]);
    drive(p, 1, { ...steer, throttle: 1 });
    assert.ok(p.yaw < 0);
    p.reset(0, 0, 0, 0);
    drive(p, 1, { ...steer, brake: 1 });
    assert.ok(p.yaw > 0);
});

test('tyre temperatures follow wheelspin and cooling, simulation changes available grip', () => {
    const p = drive(car({ simulation: 1 }), 4, gas);
    assert.ok(p.tyreTempRear > p.tyreTempFront + 5);
    const hot = p.tyreTempRear;
    p.vz = 0;
    assert.ok(drive(p, 8).tyreTempRear < hot);
    const launch = (simulation, temp) => {
        const q = car({ simulation });
        q.tyreTempRear = temp;
        return drive(q, 1, gas).speed;
    };
    assert.equal(launch(0, 80), launch(0, 150));
    assert.ok(launch(1, 80) > launch(1, 150));
    assert.ok(launch(1, 80) > launch(1, 25));
});

test('track, lowering and negative camber affect grip only within fitment limits', () => {
    const run = fit => corner({ simulation: 1 }, gas, fit).driftAngle;
    for (const [part, max] of Object.entries({ camberFront: 6, camberRear: 6, spacerFront: 60, spacerRear: 60, lowering: 45 })) {
        assert.notEqual(run({ [part]: max }), run({}));
        assert.equal(run({ [part]: max }), run({ [part]: 500 }));
        assert.equal(run({ [part]: -50 }), run({}));
    }
});

test('all seeded cars respect the top speed and rev envelope on a straight in every preset', () => {
    for (const key of Object.keys(CARS)) {
        for (const preset of HANDLING_PRESETS) {
            const p = drive(car(preset.values, key), 45, gas, 60);
            assert.ok(p.speed > p.vmax * 0.9 && p.speed <= p.vmax * 1.02, key);
            assert.ok(p.gear === 6 && p.rpm <= 8100 && p.x === 0, key);
        }
    }
});
