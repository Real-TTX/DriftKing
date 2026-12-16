// Tokyo traffic follows a common clock, so a late join needs neither a replay nor a packet per car.
// The inner lanes stay open for tuners. Through traffic uses the middle lanes, locals circle each block.
// Each lane belongs to a single route. Left turns never cut across oncoming traffic.
import { ROAD_X, ROAD_Z, blocks, roadHalf } from '../world/maps/tokyo-plan.js';

const QUARTER = Math.PI / 4;
const DENSITY = { off: 0, light: 1, normal: 2, busy: 3 };
const mod = (x, length) => ((x % length) + length) % length;

// Each record is a straight plus the two adjoining half-turns. The waypoint lies at the
// intersection of the lane centre lines. Arc length replaces the trimmed part of the straight.
function route(nodes, local) {
    return nodes.map((p, index) => {
        const q = nodes[(index + 1) % nodes.length];
        const distance = Math.hypot(q.x - p.x, q.z - p.z);
        const horizontal = p.z === q.z;
        const length = distance - (p.radius + q.radius) * (1 - QUARTER);
        const approach = roadHalf(horizontal ? q.cx : q.cz) + (!q.cx && !q.cz ? 19.5 : 8.1);
        return {
            x: p.x, z: p.z, tx: (q.x - p.x) / distance, tz: (q.z - p.z) / distance,
            distance, length, start: p.radius, end: q.radius,
            stop: approach - q.radius * (1 - QUARTER) - (horizontal ? Math.abs(q.x - q.cx) : Math.abs(q.z - q.cz)),
            local,
        };
    });
}

// A rectangle in grid coordinates. On the southbound leg (+z) the left lane is at +x.
function circuit(xs, zs, service) {
    const nodes = [];
    const local = service === 'local';
    const radius = local ? 8 : 9;
    // On the two boundary roads another lane is needed for the return turns of north/south traffic.
    const inset = n => {
        if (service === 'east' && Math.abs(n) === 300) return 1.88;
        if (local) return n === 0 ? 12.35 : 8.85;
        return 5.42;
    };
    for (let side = 0; side < 4; side++) {
        const vertical = side % 2 === 0;
        const axis = vertical ? zs : xs;
        const far = side === 1 || side === 2;
        for (let i = 0; i < axis.length - 1; i++) {
            const along = axis[side < 2 ? i : axis.length - 1 - i];
            const cx = vertical ? (far ? xs.at(-1) : xs[0]) : along;
            const cz = vertical ? along : (far ? zs.at(-1) : zs[0]);
            const x = cx + (vertical || !i ? (cx === xs[0] ? 1 : -1) * inset(cx) : 0);
            const z = cz + (!vertical || !i ? (cz === zs[0] ? 1 : -1) * inset(cz) : 0);
            nodes.push({ x, z, cx, cz, radius: i ? 0 : radius });
        }
    }
    return route(nodes, local);
}

function buildFleet() {
    const cars = [];
    function add(xs, zs, service) {
        const legs = circuit(xs, zs, service);
        const local = service === 'local';
        const step = local ? 12 : 24;
        const lead = cars.length;
        for (let k = 0; k < legs.length; k++) {
            const id = cars.length;
            const seed = ((id * 449 + 43) % 769) / 769;
            const slot = (k + Math.floor(lead / 4)) % 4;
            const tier = local ? [1, 3, 2, 3][slot] : [1, 3, 1, 2][slot];
            // Alternating local legs take 12 seconds apiece. In busy traffic a second car
            // follows the first through the same green instead of starting one junction ahead.
            const phase = (service === 'south' ? 0 : 12) + 4.1 + (local ? (k % 2) * 3.5 + seed * 1.2 : 3.4 * seed);
            const offset = (local ? Math.floor(k / 2) : k) * 24 - phase;
            cars.push({ id, tier, legs, step, offset,
                cruise: 8.4 + seed * 3.3 });
        }
    }
    for (let j = 0; j < ROAD_Z.length - 1; j++) add(ROAD_X, ROAD_Z.slice(j, j + 2), 'east');
    // Keep x = 240 free for the parking structure. Through traffic never drives across that lot.
    for (const x of [-240, -120, 0]) {
        const i = ROAD_X.indexOf(x);
        add(ROAD_X.slice(i, i + 2), ROAD_Z, 'south');
    }
    for (const { x, z } of blocks) {
        const i = ROAD_X.indexOf(x), j = ROAD_Z.indexOf(z);
        add(ROAD_X.slice(i, i + 2), ROAD_Z.slice(j, j + 2), 'local');
    }
    return cars;
}

export const FLEET = buildFleet();

/** Centred on the same origin as the four civilian meshes in traffic.js. */
export function trafficBody(id) {
    const taxi = id % 7 === 0;
    const style = id * 37 % 100;
    const type = taxi || style < 30 ? 'saloon' : style < 59 ? 'hatch' : style < 81 ? 'minivan' : 'estate';
    const [length, width, mass] = {
        saloon: [4.52, 1.79, 1440], hatch: [3.94, 1.69, 1130],
        minivan: [4.38, 1.80, 1750], estate: [4.63, 1.83, 1630],
    }[type];
    return { type, taxi, half: length / 2, radius: width / 2, mass };
}

export function active(car, density) {
    return car.tier <= (DENSITY[density] ?? DENSITY.normal);
}

// Stop exactly before the pedestrian crossing, hold through red, then ease up to cruising speed.
// Other cars turn continuously in their own left-turn lanes, with a lower corner speed.
function travel(car, leg, t, out) {
    const { length, stop } = leg;
    if (leg.local) {
        const u = t / car.step;
        const extra = length - 4.8 * car.step;
        out.braking = u > 0.71;
        out.speed = 4.8 + extra * (6 * u * (1 - u)) / car.step;
        return 4.8 * t + extra * u * u * (3 - 2 * u);
    }
    const v = car.cruise;
    const turnSpeed = 6.4;
    const exitTime = leg.start ? 2.3 : 0;
    const exitLoss = (v - turnSpeed) * exitTime / 2;
    if (t < exitTime) {
        out.braking = false;
        out.speed = turnSpeed + (v - turnSpeed) * t / exitTime;
        return (turnSpeed + out.speed) * t / 2;
    }
    const hold = length - stop;
    const ramp = v / 3.5;
    const brake = (hold + exitLoss) / v - ramp / 2;
    const launchSpeed = leg.end ? turnSpeed : v;
    const launch = 2 * stop / launchSpeed;
    const remaining = car.step - t;
    out.braking = t >= brake && remaining >= launch;
    if (t <= brake) {
        out.speed = v;
        return v * t - exitLoss;
    }
    if (remaining < launch) {
        out.speed = launchSpeed * (1 - remaining / launch);
        return hold + stop * (1 - remaining / launch) ** 2;
    }
    const u = Math.max(0, brake + ramp - t);
    out.speed = v * u / ramp;
    return hold - v * u * u / (2 * ramp);
}

/** Sample a vehicle directly in metres at an arbitrary session time. No frame-rate-dependent state. */
export function poseAt(car, seconds, out = {}) {
    const clock = mod(seconds + car.offset, car.step * car.legs.length);
    const leg = car.legs[Math.floor(clock / car.step)];
    const { start, end, length, distance, tx, tz } = leg;
    const s = travel(car, leg, clock % car.step, out);
    let angle = 0, side = 0, along = s + start * (1 - QUARTER);
    if (s < start * QUARTER) {
        angle = s / start - QUARTER;
        along = start * (1 + Math.sin(angle));
        side = start * (1 - Math.cos(angle));
    } else if (length - s < end * QUARTER) {
        angle = QUARTER - (length - s) / end;
        along = distance - end * (1 - Math.sin(angle));
        side = end * (1 - Math.cos(angle));
    }
    out.x = leg.x + tx * along + tz * side;
    out.z = leg.z + tz * along - tx * side;
    out.yaw = Math.atan2(tx, tz) + angle;
    out.indicator = !!((end && length - s < 22) || (start && s < start * QUARTER));
    return out;
}
