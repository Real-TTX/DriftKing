// The cedar pass and cherry garden share the analytic grade of the roads. Off the shoulder, low rolling
// foothills give way to a rugged ridge. Lowering the same surface under the lake cuts its banks and islands.
import * as THREE from 'three';
import { drawLast, rng } from '../../render/kit.js';
import { LIGHT_PRESETS } from '../../render/lights.js';
import { buildTrees } from '../props.js';
import { Frame, planarUVs } from './city-kit.js';
import { buildWater, WaterStreaks } from './harbor-water.js';
import { halfWidth } from './tokyo-roads.js';
import { cherryTrees, stands } from './tokyo-sakura.js';

const WATER = -1.32, AMBER = 0xffac57, RED = 0xff3816, TILE = 0x263348;
const SIDES = [-1, 1], TAU = Math.PI * 2;
const islands = [[-141,-541,21,24], [-137,-659,28,30], [-69,-619,13,16], [101,-651,25,24], [135,-521,23,26], [72,-474,17,14], [0,-566,27,17]];
const clamp = t => Math.max(0, Math.min(1, t));
function smooth(t) { t = clamp(t); return t * t * (3 - 2 * t); }

function lake(x, z) {
    let shore = Math.hypot(x / 186, (z + 596) / 174) - 1 + 0.036 * Math.sin(z * 0.053) + 0.026 * Math.cos(x * 0.077);
    for (const [cx, cz, w, d] of islands) {
        shore = Math.max(shore, (1 - Math.hypot((x - cx) / w, (z - cz) / d)) * 0.16);
    }
    return -0.24 - 3.8 * smooth(0.37 - shore * 11);
}

function terrain(city, paths, heightAt) {
    const bins = new Map(), key = (x, z) => Math.floor(x / 80) * 100 + Math.floor(z / 80);
    for (const path of Object.values(paths)) for (const p of path) {
        for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
            const k = key(p.x + i * 80, p.z + j * 80);
            if (!bins.has(k)) bins.set(k, []);
            bins.get(k).push(p);
        }
    }
    function distance(x, z) {
        let d = 80 * 80;
        const bucket = bins.get(key(x, z));
        if (bucket) for (const p of bucket) d = Math.min(d, (x - p.x) ** 2 + (z - p.z) ** 2);
        return Math.sqrt(d);
    }
    function elevation(x, z) {
        const grade = heightAt(x, z) - 0.24;
        const edge = Math.max(-912 - z, -371 - x);
        if (x >= -371 && z > -912) return lake(x, z);
        const d = Math.min(distance(x, z) - 26, edge);
        if (d <= 0) return grade;
        const ridge = smooth(Math.max((-x - 1080) / 307, (-z - 917) / 245, (z - 745) / 353));
        const jagged = Math.abs(Math.sin(x * 0.037 - z * 0.017)) + Math.abs(Math.cos(x * 0.028 + z * 0.064));
        const rolling = 0.5 + 0.25 * Math.sin(x * 0.021 + z * 0.018) + 0.25 * Math.cos(z * 0.031 - x * 0.012);
        const peaks = 0.55 + 0.24 * Math.sin(z * 0.009 + x * 0.011) + 0.14 * Math.sin(x * 0.015 - z * 0.025);
        return grade + smooth(d / 55) * (4 + 39 * rolling + jagged * 4 + ridge * (190 * peaks + jagged * 10));
    }
    // Sample the rendered triangles when placing trees and rocks, especially on the steeper slopes.
    function patch(x0, z0, w, d, step) {
        const cols = Math.ceil(w / step), rows = Math.ceil(d / step);
        const geo = new THREE.PlaneGeometry(w, d, cols, rows).rotateX(-Math.PI / 2).translate(x0 + w / 2, 0, z0 + d / 2);
        const p = geo.attributes.position;
        for (let i = 0; i < p.count; i++) p.setY(i, elevation(p.getX(i), p.getZ(i)));
        geo.computeVertexNormals();
        const mesh = new THREE.Mesh(planarUVs(geo), city.materials.ground({ kind: 'grass', scale: 4.3, color: 0xb9eec1 }));
        mesh.receiveShadow = true;
        city.root.add(drawLast(mesh));
        return (x, z) => {
            const a = clamp((x-x0)/w) * (cols - 1e-5), b = clamp((z-z0)/d) * (rows - 1e-5);
            const i = Math.floor(b) * (cols + 1) + Math.floor(a), u = a % 1, v = b % 1;
            if (u + v <= 1) return p.getY(i) * (1-u-v) + p.getY(i+1) * u + p.getY(i+cols+1) * v;
            return p.getY(i+cols+2) * (u+v-1) + p.getY(i+1) * (1-v) + p.getY(i+cols+1) * (1-u);
        };
    }
    const west = patch(-1650, -1430, 1279, 2860, 10);
    const north = patch(-371, -1430, 742, 1119, 6);
    return { floor: (x, z) => x < -371 ? west(x, z) : north(x, z), distance };
}

export function buildNature(city, paths, clear, heightAt) {
    const { quality, materials, root, palette } = city;
    const { floor, distance } = terrain(city, paths, heightAt);
    const low = quality === 'low', random = rng(915);
    const pines = [], blossom = [], rocks = [], brush = [];
    function lump(batch, x, z, s, h, width) {
        const mat = new THREE.Matrix4().makeRotationY(random() * TAU);
        mat.scale(new THREE.Vector3(s, h, width));
        mat.setPosition(x, floor(x, z) - h * 0.17, z);
        batch.push(mat);
    }

    // Irregular clusters of old growth, open glades, stony outcrops and scrub above the tree line.
    const step = low ? 26 : 17;
    for (let a = -1410; a < -380; a += step) for (let b = -1040; b < 990; b += step) {
        const x = a + step * random(), z = b + step * random();
        const d = distance(x, z), y = floor(x, z);
        if (d < 21 || !clear(x, z, 7)) continue;
        const density = Math.sin(x * 0.029) * Math.sin(z * 0.022) * 0.45 + 0.52;
        if (y > 116 || random() < 0.11) {
            if (y > 116 && random() < 0.74) continue;
            const scale = Math.min(d * 0.31, y > 116 ? 25 : 4 + random() * 12);
            lump(rocks, x, z, scale, scale * (1.3 + random()), scale * 0.77);
        } else if (random() < density) {
            pines.push({ x, z, y, d, s: 1.6 + random() * 2.4 });
        }
    }
    for (let i = 0; i < 520; i++) {
        const x = random() * 729 - 365, z = -915 - random() * 228;
        const y = floor(x, z);
        if (y > 63) lump(rocks, x, z, 18, 30, 12);
        else pines.push({ x, z, y, d: 60, s: 1.5 + random() * 1.65 });
    }

    for (const name of ['lakeW', 'mountain', 'ridge', 'northWest', 'north', 'bayWest']) {
        const path = paths[name], span = halfWidth(name);
        const garden = name === 'north';
        let next = 11, travelled = 0, k = 0;
        for (let i = 1; i < path.length; i++) {
            const a = path[i-1], b = path[i];
            travelled += Math.hypot(b.x - a.x, b.z - a.z);
            if (travelled < next) continue;
            next += garden ? 10 : low ? 11 : 6.7;
            const frame = new Frame(b.x, b.z, Math.atan2(b.x - a.x, b.z - a.z));
            const byWater = garden && b.z < -440 && b.z > -725;
            for (const side of SIDES) {
                const p = frame.p(side * (span + 4 + random() * (garden ? 4 : 9)), 0, 0);
                const { x, z } = p;
                if (!clear(x, z, 2.5)) continue;
                const y = floor(x, z);
                if (garden) {
                    if (!(side < 0 && byWater) || k % 7 === 0) blossom.push({ x, z, y, s: 1.15 + random() * 0.88 });
                } else {
                    if (k % 17 === 0) blossom.push({ x, z, y, s: 1.12 + random() * 0.46 });
                    else if (random() < 0.88) pines.push({ x, z, y, s: 1.08 + random() * 1.35, d: 15 });
                    const q = frame.p(side * (span + 3.2 + random() * 1.5), 0, 0);
                    if (clear(q.x,q.z,2)) lump(random() > 0.45 ? rocks : brush, q.x, q.z, 1.4, 0.8 + random() * 1.5, 1.65);
                }
                if (k % (garden ? 2 : 4) === 0) {
                    const q = frame.p(side * (span + 1.95), 0, 0);
                    if (clear(q.x, q.z, 1)) stoneLamp(city, q.x, floor(q.x, q.z), q.z);
                }
            }
            k++;
        }
        if (!garden) {
            const fractions = { lakeW: [0.11, 0.89], mountain: [0.21, 0.5, 0.765], ridge: [0.13, 0.87], northWest: [0.39], bayWest: [0.51] };
            for (const t of fractions[name]) {
                const i = Math.floor(path.length * t), p = path[i], q = path[i+1];
                gate(city, new Frame(p.x, p.z, Math.atan2(q.x-p.x, q.z-p.z)), p.y, span + 1.85);
            }
        }
    }

    for (let i = 0; i < (low ? 330 : 690); i++) {
        const a = random() * TAU, r = 0.95 + random() * 0.18;
        const x = Math.cos(a) * 186 * r, z = -596 + Math.sin(a) * 174 * r;
        if (floor(x, z) < WATER - 0.38) continue;
        const s = 0.7 + random() * 2.7;
        lump(random() < 0.72 ? rocks : brush, x, z, s, s * 0.63, s * 0.91);
    }
    for (const [x, z, w, d] of islands) {
        for (let j = 0; j < 5; j++) {
            const u = x + w * Math.cos(j * 1.256) * 0.66, v = z + d * Math.sin(j * 1.256) * 0.63;
            if (j === 0 || j === 3) blossom.push({ x: u, y: floor(u,v), z: v, s: 1.46 + random() });
            else pines.push({ x: u, y: floor(u,v), z: v, s: 0.88 + random() * 0.96, d: 60 });
        }
    }
    const stone = new THREE.IcosahedronGeometry(1, 0);
    const pos = stone.attributes.position;
    for (let i = 0; i < pos.count; i++) {
        const n = Math.sin(pos.getX(i) * 23 + pos.getY(i) * 19 + pos.getZ(i) * 41);
        pos.setXYZ(i, pos.getX(i) + n * 0.18, pos.getY(i) + n * 0.16, pos.getZ(i));
    }
    stone.computeVertexNormals();
    const garden = new THREE.Group();
    root.add(garden);
    stands(garden, stone, materials.rock({ color: 0xc3bfc5 }), rocks, 'Granite', null, 640);
    stands(garden, new THREE.IcosahedronGeometry(1, 0), materials.ground({ color: 0xa2e887 }), brush, 'Azaleas', null, 690);
    const forest = buildTrees(root, pines, random, { materials, near: 20 });
    const petals = cherryTrees(city, blossom, garden);
    const cells = [...garden.children, ...forest.children];
    const water = buildWater(root, quality, { x: 0, y: WATER, z: -596, w: 414, d: 390, palette, colour: 0x205065 });
    const lights = new WaterStreaks({ waterY: WATER, minZ: -801, fogFar: 456 });
    bridge(city, lights, -141, -542, -137, -655);
    bridge(city, lights, 135, -522, 101, -649);
    pavilion(city, lights, -137, -666, 3);
    pavilion(city, lights, 101, -660, 2);
    pavilion(city, lights, -2, -565, 1);
    lights.build(root);
    return (dt, eye) => {
        if (eye) for (const mesh of cells) {
            const sphere = mesh.boundingSphere;
            const range = mesh.name === 'Windblown petals' ? 45 : city.palette.fogFar;
            mesh.visible = sphere.center.distanceToSquared(eye) < (range + sphere.radius) ** 2;
        }
        water.update(dt);
        lights.update(dt);
        petals(dt);
    };
}

function stoneLamp({ props, lit, glows, pools, lights }, x, y, z) {
    props.cylinder(0.52, 0.39, 0.48, x, y - 0.04, z, 0x9a928b, {}, 5);
    props.cylinder(0.2, 0.17, 1.21, x, y + 0.38, z, 0x877666, {}, 6);
    props.box(0.91, 0.19, 0.91, x, y + 1.59, z, 0, TILE);
    lit.box(0.55, 0.71, 0.55, x, y + 1.98, z, 0, AMBER, { gain: 2.8 });
    for (const i of SIDES) for (const j of SIDES) {
        props.box(0.062, 0.72, 0.062, x+i*0.27, y+1.98, z+j*0.27, 0, 0x342926);
    }
    props.cylinder(0.81, 0.13, 0.37, x, y + 2.32, z, TILE, {}, 6);
    lit.cylinder(0.12, 0.05, 0.2, x, y + 2.67, z, AMBER, { gain: 1.4 }, 5);
    glows.add(x, y + 2, z, 4.45, AMBER);
    pools.add(x, y + 0.17, z, 6, AMBER, 0.34);
    lights.add({ ...LIGHT_PRESETS.shop, x, y: y+2.01, z, color: AMBER, intensity: 95 });
}

function pendant({ lit, props, glows }, p, streaks) {
    const { x, y, z } = p;
    lit.add(new THREE.SphereGeometry(0.44, 9, 6).scale(1,1.31,1).translate(x,y,z), 0xff6131, { gain: 3.8 });
    for (const side of SIDES) props.cylinder(0.27, 0.27, 0.13, x, y+side*0.48-0.05, z, TILE, {}, 7);
    glows.add(x, y, z, 4.4, 0xff6431);
    streaks?.add(x, y, z, 0xff5726, { width: 1.7, length: 1.46 });
}

// Kasagi with upturned tips, gold collars and hanging festival lanterns.
function gate(city, f, y, span) {
    const { props, lit } = city, top = y + 10;
    for (const side of SIDES) {
        const x = side * span;
        f.cylinder(props, 0.99, 0.79, 3.9, x, y-2, 0, TILE, {}, 12);
        f.cylinder(lit, 0.68, 0.46, 8.4, x, y+1.65, 0, RED, { gain: 0.7, shade: 0.26 }, 12);
        for (const h of [1.73, 2.06, 9.47]) f.cylinder(lit, 0.7, 0.7, 0.145, x, y+h, 0, AMBER, {}, 12);
        for (let k = 0; k < 4; k++) {
            const u = side * (span - 1.49 - k * 1.91);
            f.cylinder(props, 0.042, 0.042, 1.2, u, top-3.49, 0, TILE, {}, 4);
            pendant(city, f.p(u, top-3.37, 0));
        }
    }
    f.box(lit, span * 2 + 3.84, 0.7, 0.53, 0, top-2, 0, RED, { gain: 0.68 });
    f.box(lit, span * 2 + 6.6, 0.75, 0.81, 0, top-0.27, 0, RED, { gain: 0.82 });
    for (const [rise, h, width, tint] of [[0.08,0.27,1.2,AMBER],[0.44,0.66,1.7,TILE]]) {
        const cap = new THREE.BoxGeometry(2*span + 8.5, h, width, 16, 1, 1);
        const p = cap.attributes.position;
        for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + Math.pow(p.getX(i)/(span+4.25), 6) * 1.52);
        cap.translate(0, top + rise, 0);
        (tint === TILE ? props : lit).add(f.put(cap), tint);
    }
    f.box(lit, 2.05, 2.52, 0.87, 0, top-1.11, 0, AMBER);
    f.box(props, 1.75, 2.23, 0.94, 0, top-1.11, 0, 0x141528);
    for (const sign of SIDES) {
        lit.add(f.put(new THREE.TorusGeometry(0.56,0.083,5,21).translate(0,top-1.11,sign*0.5)), AMBER, { gain: 2 });
        f.box(lit, 0.56, 0.56, 0.05, 0, top-1.11, sign*0.5, AMBER, { gain: 2 });
    }
    city.lights.add({ ...LIGHT_PRESETS.sodium, ...f.p(0, y+7, 0), intensity: 490 });
    city.pools.add(f.x, y+0.07, f.z, 13, AMBER, 0.37);
}

function bridge(city, streaks, x, z, x2, z2) {
    const { props, lit } = city;
    const f = new Frame(x, z, Math.atan2(x2-x, z2-z));
    const length = Math.hypot(x2-x, z2-z), segments = 32, step = length / segments;
    const height = t => 0.16 + 7.6 * Math.sin(Math.PI * t / segments);
    for (let i = 0; i < segments; i++) {
        const a = i*step, b = a+step, y = height(i), y2 = height(i+1);
        const deck = new THREE.BoxGeometry(5.8, 0.48, Math.hypot(y2-y, step)+0.04);
        props.add(f.put(deck.rotateX(-Math.atan2(y2-y,step)).translate(0,(y+y2)/2,(a+b)/2)), 0x9c5e40);
        for (const side of SIDES) {
            const u = side*2.85;
            f.cylinder(lit, 0.16, 0.142, 1.99, u, y-0.23, a, RED, { gain: 0.95 }, 7);
            f.cylinder(lit, 0.19, 0.1, 0.24, u, y+1.75, a, AMBER, { gain: 2.1 }, 7);
            for (const h of [-0.12, 0.95, 1.56]) {
                f.rod(lit, [u,y+h,a], [u,y2+h,b], h < 0 ? 0.39 : 0.112, RED, { gain: 0.86 });
            }
            if (i % 5 === 1) {
                f.cylinder(props, 0.54, 0.36, y+3, u, -3, a, 0xa82d15);
                pendant(city, f.p(u, y+2.39, a), streaks);
            }
        }
    }
}

function pavilion(city, streaks, x, z, levels) {
    const { props, lit } = city;
    props.box(17.4, 1.82, 17.4, x, 0.33, z, 0, 0x8c817f);
    for (let k = 0; k < levels; k++) {
        const y = 1.24 + 6.1*k, size = 14-k*1.95;
        props.box(size, 4.7, size, x, y+2.35, z, 0, 0xa53921);
        lit.box(size+0.05, 2.68, size+0.05, x, y+2.24, z, 0, 0xffbc69, { gain: 1.75 });
        for (let side = 0; side < 4; side++) {
            const f = new Frame(x,z,side*Math.PI/2);
            for (let i = -6; i <= 6; i++) {
                f.box(props, 0.13, 4.37, 0.29, i*size/12, y+2.15, size/2, 0x3c1621);
            }
            for (const h of [0.98,2.77,3.54]) f.box(props, size, 0.11, 0.34, 0, y+h, size/2, 0x441923);
            for (const sign of SIDES) {
                f.cylinder(lit, 0.26, 0.22, 4.35, sign*size*0.52, y, size*0.52, RED, { gain: 0.7 }, 7);
                pendant(city, f.p(sign*size*0.63, y+4.18, size*0.63), streaks);
            }
            const source = f.p(0,y+2.3,size/2);
            city.glows.add(source.x, source.y, source.z, 12, AMBER);
            streaks.add(source.x, source.y, source.z, AMBER, { width: size*0.42, strength: 0.5 });
        }
        // Swept copper roofs with a gilded underside. The four corners turn upwards.
        const width = size + 8;
        for (const [thickness, lift, tint] of [[0.21,0,AMBER],[0.55,0.3,TILE]]) {
            const roof = new THREE.BoxGeometry(width,thickness,width,12,1,12);
            const p = roof.attributes.position;
            for (let i = 0; i < p.count; i++) {
                const u = p.getX(i)*2/width, v = p.getZ(i)*2/width;
                const r = Math.max(Math.abs(u),Math.abs(v));
                const rise = (k === levels - 1 ? 6.3 : 3.15) * (1-r)**2 + (u*v)**4 * 1.7;
                p.setY(i, p.getY(i) + rise);
            }
            roof.computeVertexNormals();
            (tint === TILE ? props : lit).add(roof.translate(x, y+4.4+lift, z), tint);
        }
    }
    const top = levels * 6.1 + 6.1;
    lit.cylinder(0.22, 0.054, 5.95, x, top-0.4, z, AMBER);
    for (let i = 0; i < 7; i++) lit.cylinder(0.92-i*0.1, 0.6-i*0.09, 0.26, x, top+0.49+i*0.6, z, AMBER);
}
