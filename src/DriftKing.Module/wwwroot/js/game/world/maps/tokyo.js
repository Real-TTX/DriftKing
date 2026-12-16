// Tokio bei Nacht. Street, crossing and block edges all share tokyo-plan.js with the navigator.
// The lap in maps.json is only a spawn/reference route. There are no course barriers in the city.
import * as THREE from 'three';
import { canvasTexture, drawLast, mergeGeometries } from '../../render/kit.js';
import { LIGHT_PRESETS } from '../../render/lights.js';
import { buildLamps, buildParkedCars, buildTrees } from '../props.js';
import { Batch, Frame, groundQuad, planarUVs, propsMaterial, emissiveMaterial, pick } from './city-kit.js';
import { Facades, MODE, SHOP, STYLE } from './city-facade.js';
import { CitySigns, NEON } from './city-signs.js';
import { CityFx } from './city-fx.js';
import { buildRail } from './city-rail.js';
import { buildWater, WaterStreaks } from './harbor-water.js';
import { build as buildParking } from './tokyo-parking.js';
import { buildOutskirts } from './tokyo-outskirts.js';
import { neighborhood, districtLabels } from './tokyo-districts.js';
import { ROAD_X, ROAD_Z, blocks, bounds, garageBounds, roadHalf, addCityWalls } from './tokyo-plan.js';

const CYAN = 0x28ebff, PINK = 0xff2281, AMBER = 0xffb042;
const SLATE = 0x202431, LINE = 0xe9e9df;
const DARK = [0x707781, 0x8c8d94, 0x838991, 0x465167];
const WARM = [0xe3e0cc, 0xbfb5ac, 0xf3e7d0, 0xb4a590];
const SIGNS = {
    neon: ['バー', 'カラオケ', 'ホテル', 'ラーメン', '深夜喫茶', 'ゲーム', 'ダンス', '居酒屋'],
    fascia: ['売店', 'うどん', '回転寿司', '焼肉', 'パンの店', '薬局', 'クリーニング', '和菓子', '喫茶店', '生花店'],
    panel: ['BAR', '珈琲', '歌', '酒', 'B1', '映画'],
    stand: ['営業中', 'BAR', '本日', '24 H'],
    billboard: [['夜', '夜市へようこそ'], ['24 H', 'いつでも焼きたて']],
};

export function build(ctx) {
    const { colliders, root, quality, materials } = ctx;
    addCityWalls(colliders);
    const props = new Batch(), lit = new Batch({ emissive: true }), paint = new Batch();
    const facades = new Facades(ctx);
    const fx = new CityFx(ctx);
    const signs = new CitySigns(ctx, { props, reflect: fx.reflect, words: SIGNS, gain: 3.35 });
    const crossLights = new Batch({ emissive: true });
    const city = { ...ctx, props, lit, paint, facades, signs, fx, crossLights, boards: [], lamps: [], vents: [], cars: [], labels: [] };
    const street = new THREE.Mesh(planarUVs(groundQuad(bounds.maxX * 2 + 3, bounds.maxZ * 2 + 3, 0, 0.02, 0)),
        materials.asphalt({ wet: 0.67, puddles: 0, scale: 2.7 }));
    street.receiveShadow = true;
    root.add(drawLast(street));
    streets(city);
    directionSigns(city);
    for (const lot of blocks) district(city, lot);
    districtLabels(city);
    const updateWater = waterfront(city);
    const outskirts = buildOutskirts(city);
    const shell = propsMaterial(quality);
    const lamps = emissiveMaterial();
    const wires = [];
    const railway = buildRail(ctx, { facades, props, emissive: lit, wires, roads: ROAD_Z, propsMaterial: shell, emissiveMaterial: lamps, terminal: 300 });
    const lines = new THREE.BufferGeometry();
    lines.setAttribute('position', new THREE.Float32BufferAttribute(wires, 3));
    root.add(new THREE.LineSegments(lines, new THREE.LineBasicMaterial({ color: 0x0b0b0e })));
    buildLamps(root, city.lamps, ctx.glows, ctx.pools, {
        materials, lights: ctx.lights, height: 9.5, arm: 2.7, strength: 0.45, colour: 0xc3e6ff, preset: 'led',
    });
    buildParkedCars(root, city.cars, ctx.random, { materials });
    facades.build(root);
    const chunks = props.buildChunks(root, shell, 'tokyo', 164);
    for (const mesh of chunks) mesh.receiveShadow = true;
    chunks.push(...lit.buildChunks(root, lamps, 'neon', 226));
    // These are static, world-space batches. Entire blocks beyond the fog can skip the vertex shader.
    for (const mesh of chunks) mesh.geometry.computeBoundingSphere();
    const transverse = emissiveMaterial();
    root.add(crossLights.build(transverse));
    root.add(paint.build(propsMaterial(quality, { polygonOffset: 3 })));
    signs.build(root);
    fx.build(root, city.vents);
    const parking = buildParking(ctx);
    let time = 0;
    return {
        ...parking,
        update(dt, elapsed, target) {
            time += dt;
            fx.update(dt);
            facades.time.value = time;
            railway.update(dt);
            updateWater(dt);
            outskirts?.(dt, target);
            if (target) for (const mesh of chunks) {
                const sphere = mesh.geometry.boundingSphere;
                mesh.visible = sphere.center.distanceToSquared(target) <= (ctx.palette.fogFar + sphere.radius + 40) ** 2;
            }
            const signalTime = elapsed ?? time;
            phase(lamps, signalTime % 24);
            phase(transverse, (signalTime + 12) % 24);
            for (const m of city.boards) m.emissiveIntensity = 1.43 + 0.18 * Math.sin(time * 2.4 + m.id);
        },
    };
}

// Changing direction leaves two seconds of all-red for each crossing.
function phase(material, t) {
    material.userData.signals.signalCar.value.set(t < 8 ? 1 : 0, t >= 8 && t < 10 ? 1 : 0, t >= 10 ? 1 : 0);
}

function stripe(paint, frame, x, z, w, d, colour = LINE, yaw = 0) {
    const p = frame.p(x, 0.031, z);
    paint.add(groundQuad(w, d, p.x, p.y, p.z, frame.yaw + yaw), colour);
}

function streets(city) {
    const { paint } = city;
    // A road segment between two junctions. Leave the crosswalks, stop lines and turning areas clear.
    for (const [avenues, junctions, north] of [[ROAD_X, ROAD_Z, true], [ROAD_Z, ROAD_X, false]]) {
        for (const n of avenues) {
            const half = roadHalf(n);
            for (let j = 0; j < junctions.length - 1; j++) {
                const a = junctions[j], b = junctions[j + 1];
                if (north && n === 240 && a === 100) continue;
                const f = north ? new Frame(n, a, 0) : new Frame(a, n, Math.PI / 2);
                const start = roadHalf(a) + (!n && !a ? 17 : 5);
                const end = b - a - roadHalf(b) - (!n && !b ? 17 : 5);
                const mid = (start + end) / 2, length = end - start;
                for (const side of [-1, 1]) {
                    stripe(paint, f, side * 0.17, mid, 0.105, length, 0xf1ba4e);
                    const gate = north && n === 120 && a === 100 && side === 1;
                    if (!gate) stripe(paint, f, side * (half - 0.72), mid, 0.16, length);
                    for (let lane = 3.65; lane < half - 2; lane += 3.65) {
                        for (let s = start + 2; s < end - 1; s += 7) stripe(paint, f, side * lane, s, 0.13, 2.9);
                    }
                    const stop = side > 0 ? end - 0.5 : start + 0.5;
                    const x = side * half * 0.45;
                    stripe(paint, f, x, stop, half - 1.4, 0.36);
                    stripe(paint, f, x, stop - side * 7.5, 0.32, 4);
                    for (const dir of [-1, 1]) stripe(paint, f, x + dir * 0.46, stop - side * 6.32, 0.31, 1.95, LINE, -dir * side * 0.52);
                    if (gate) continue;
                    const pole = f.p(side * (half + 1.2), 0, mid + side * length * 0.21);
                    if (pole.x >= garageBounds.minX && pole.x <= garageBounds.maxX &&
                        pole.z >= garageBounds.minZ && pole.z <= garageBounds.maxZ) continue;
                    city.lamps.push({ ...pole, yaw: f.yaw - side * Math.PI / 2 });
                    if (n === 0 || city.random() < 0.21) {
                        const head = f.p(side * (half - 1.7), 0, mid + side * length * 0.21);
                        city.fx.reflect(head.x, head.z, 9.5, 0xafd6ff, 1.1, 0.75);
                    }
                }
            }
        }
    }
    for (const x of ROAD_X) for (const z of ROAD_Z) {
        const center = x === 0 && z === 0;
        for (let k = 0; k < 4; k++) {
            if ((k === 0 && z === 300) || (k === 2 && z === -300) || (k === 1 && x === 360) || (k === 3 && x === -360)) continue;
            if (x === 240 && ((z === 100 && k === 0) || (z === 200 && k === 2))) continue;
            const f = new Frame(x, z, k * Math.PI / 2);
            const across = roadHalf(k % 2 ? z : x);
            const depth = roadHalf(k % 2 ? x : z);
            if (center || x === 0 || z === 0 || (x / 120 + z / 100) % 2 === 0) {
                const width = center ? 6.8 : 3.45;
                const stop = depth + (center ? 12.5 : 2);
                for (let a = -across + 1; a < across - 0.5; a += 1.26) stripe(paint, f, a, stop, 0.64, width);
                if (center || (k < 2 && city.quality !== 'low')) {
                    signal(city.props, k % 2 ? city.crossLights : city.lit, f, across + 1, depth + (center ? 18 : 6));
                }
            }
        }
    }
    // The two long diagonals of the scramble cross in a worn unpainted diamond at the centre.
    for (const sign of [-1, 1]) {
        const f = new Frame(0, 0, sign * Math.PI / 4);
        for (let s = 4.1; s < 33.9; s += 1.27) {
            for (const side of [-1, 1]) stripe(paint, f, 0, side * s, 6.8, 0.66);
        }
    }
    tyreArcs(city);
}

function signal(props, lit, f, x, z) {
    f.cylinder(props, 0.13, 0.093, 6.15, x, 0, z, 0x818896, { open: true }, 7);
    f.box(props, 8, 0.12, 0.12, x - 4, 5.85, z, 0xa2a8b5);
    f.rod(props, [x, 4.6, z], [x - 3.4, 5.84, z], 0.05, 0xb8bcc2);
    f.box(props, 1.72, 0.67, 0.38, x - 7, 5.56, z, 0x171b22);
    for (let i = 0; i < 3; i++) {
        const lens = new THREE.CircleGeometry(0.196, 12).translate(x - 7.5 + i * 0.5, 5.56, z + 0.2);
        lit.add(f.put(lens), [0x21ffbb, 0xffb030, 0xff3020][i], { phase: i, gain: 7 });
        f.box(props, 0.42, 0.05, 0.29, x - 7.5 + i * 0.5, 5.77, z + 0.3, SLATE);
    }
}

// Each sign sits over the left-hand lanes as you approach a landmark.
function directionSigns({ props, lit, root }) {
    const destinations = [['渋谷', 'Shibuya'], ['駐車場', 'Sky Park'], ['電波塔', 'TV Tower'], ['湾岸通り', 'Bay Road']];
    const map = canvasTexture(512, 512, g => {
        g.fillStyle = '#0a3f9e';
        g.fillRect(0, 0, 512, 512);
        g.lineWidth = 5;
        g.strokeStyle = g.fillStyle = '#ecfaff';
        g.textAlign = 'center';
        for (const [japanese, english] of destinations) {
            g.strokeRect(5, 5, 502, 118);
            g.font = 'bold 53px sans-serif';
            g.fillText(japanese, 303, 63);
            g.font = 'bold 35px sans-serif';
            g.fillText(english, 303, 103);
            g.beginPath();
            g.moveTo(41, 58); g.lineTo(72, 26); g.lineTo(103, 58);
            g.moveTo(72, 26); g.lineTo(72, 103);
            g.stroke();
            g.translate(0, 128);
        }
    });
    const panels = [];
    for (const [x, z, k, row] of [
        [-78, 0, -1, 0], [79, 0, 1, 0], [0, -155, 2, 0], [0, 148, 0, 0],
        [120, 63, 2, 1], [120, 246, 0, 1], [-329, -100, -1, 2], [-240, -255, 2, 2], [0, 244, 2, 3],
    ]) {
        const f = new Frame(x, z, k * Math.PI / 2);
        const pole = -roadHalf(k % 2 ? z : x) - 0.6;
        f.cylinder(props, 0.18, 0.12, 8, pole, 0, 0, 0x9197a1);
        f.box(props, 9.1, 0.15, 0.19, pole + 4.5, 7.72, 0, 0x909097);
        f.rod(props, [pole, 5.79, 0], [pole + 3.45, 7.7, 0], 0.086, 0x848897);
        f.box(props, 7.3, 1.91, 0.21, pole + 5.67, 6.93, 0.21, SLATE);
        f.box(lit, 6.36, 0.05, 0.07, pole + 5.67, 7.96, 0.56, 0xedfaff, { gain: 2 });
        const panel = new THREE.PlaneGeometry(7.2, 1.8).translate(pole + 5.67, 6.93, 0.33);
        const uv = panel.attributes.uv;
        for (let i = 0; i < uv.count; i++) uv.setY(i, (3 - row + uv.getY(i)) / 4);
        panels.push(f.put(panel));
    }
    root.add(new THREE.Mesh(mergeGeometries(panels), new THREE.MeshBasicMaterial({ map })));
}

function tyreArcs({ root }) {
    const parts = [];
    for (const [x, z, r, a, b] of [[0, 0, 11, 0.1, 4.9], [2, -3, 13, -1.6, 2.2], [-14, 14, 15, 2.8, 4.9], [119, 3, 9, 0, 5.7]]) {
        for (const side of [-1, 1]) {
            const radius = r + side * 0.79;
            parts.push(new THREE.RingGeometry(radius - 0.108, radius + 0.108, 72, 1, a, b - a)
                .rotateX(-Math.PI / 2).translate(x, 0.034, z));
        }
    }
    const marks = new THREE.Mesh(mergeGeometries(parts), new THREE.MeshBasicMaterial({
        color: 0x0e0a12, transparent: true, opacity: 0.32, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    }));
    root.add(marks);
}

// The same eight points form a block's collision hull, the paving slab and the lip at its road edge.
function district(city, lot) {
    const { facades, props } = city;
    const { outline, x, z, minX, maxX, minZ, maxZ } = lot;
    facades.roof('tiles', outline, 0.15, 0xa39ca3);
    for (let k = 0; k < outline.length; k++) {
        const a = outline[k], b = outline[(k + 1) % outline.length];
        facades.wall('concrete', a, b, 0, 0.15, 0xddd8d3);
        const length = Math.hypot(b.x - a.x, b.z - a.z);
        const f = new Frame((a.x + b.x) / 2, (a.z + b.z) / 2, Math.atan2(a.z - b.z, b.x - a.x));
        if (k % 2 === 0) {
            for (let s = -length / 2 + 0.9; s < length / 2; s += 2.45) {
                f.cylinder(props, 0.092, 0.092, 0.86, s, 0.15, -0.5, 0x353943, {}, 5);
                f.cylinder(city.lit, 0.095, 0.095, 0.09, s, 0.88, -0.5, length > 10 ? CYAN : 0xe7be63, {}, 5);
            }
            continue;
        }
        f.box(props, length - 0.8, 0.025, 0.26, 0, 0.158, -0.92, 0xe2ad33);
        if (city.random() < 0.44) {
            const p = f.p(-4, 0, 1.37);
            city.vents.push(p);
            props.add(new THREE.CircleGeometry(0.35, 12).rotateX(-Math.PI / 2).translate(p.x, 0.032, p.z), 0x41404a);
        }
    }
    const radio = x === -240 && z === -200;
    if (radio || (x === 120 && z === -200)) {
        park(city, lot, radio);
        return;
    }
    if (neighborhood(city, lot)) return;
    const center = lot.cuts.includes(17);
    const arcade = z === 0 || z === -100 || x === 0 || x === -120;
    const old = z === -300 || x === -360;
    const westRail = x === -240;
    const x0 = minX + 4.25;
    const x1 = maxX - (westRail ? 17 : 4.25);
    const z0 = minZ + 4.25, z1 = maxZ - 4.25;
    const cols = arcade ? 3 : 2;
    const dx = (x1 - x0) / cols, dz = (z1 - z0) / 2;
    for (let i = 0; i < cols; i++) for (let j = 0; j < 2; j++) {
        const edges = [i === 0, j === 1, i === cols - 1, j === 0];
        let corner = -1;
        if (center) {
            const c = lot.cuts.indexOf(17);
            if (edges[c] && edges[(c + 3) % 4]) corner = c;
        }
        const floors = corner !== -1 ? 12 + (corner % 3) * 3 : old ? 3 + Math.floor(city.random() * 4)
            : 5 + Math.floor(city.random() * (arcade ? 13 : 21));
        building(city, x0 + (i + 0.5) * dx, z0 + (j + 0.5) * dz, dx - 0.52, dz - 0.52,
            { edges, arcade, old, corner, floors });
    }
    if (westRail) {
        for (let v = minZ + 9; v < maxZ - 6; v += 7) {
            if (city.random() > 0.45) city.cars.push({ x: -135, z: v, y: 0.15, yaw: Math.PI / 2 });
        }
    }
}

function building(city, x, z, w, d, { edges = [], floors, arcade = false, old = false, corner = -1, base = 0 }) {
    const { facades, random, props, lit, signs, quality } = city;
    const finish = old ? 'brick' : arcade ? 'tiles' : 'concrete';
    const color = pick(random, arcade || old ? WARM : DARK);
    const h = base + 4.6 + floors * 3.25;
    const tint = pick(random, NEON);
    const points = [];
    // Cut back the four buildings surrounding the scramble to form actual diagonal screen walls.
    for (const [k, [sx, sz]] of [[-1, -1], [-1, 1], [1, 1], [1, -1]].entries()) {
        const u = x + w * sx / 2, v = z + d * sz / 2;
        if (k !== corner) {
            points.push({ x: u, z: v, street: edges[k] });
            continue;
        }
        const cut = Math.min(16.7, w * 0.65, d * 0.65);
        const a = { x: u - sx * cut, z: v }, b = { x: u, z: v - sz * cut };
        points.push(k % 2 ? b : a, { ...(k % 2 ? a : b), street: edges[k] });
    }
    facades.roof('concrete', points, h, 0x535361);
    for (let i = 0; i < points.length; i++) {
        const a = points[i], b = points[(i + 1) % points.length];
        const width = Math.hypot(b.x - a.x, b.z - a.z);
        const screen = i === corner;
        const shops = a.street || screen;
        const bayCount = Math.max(2, Math.floor(width / (old ? 3.7 : arcade ? 2.75 : 2.2)));
        const bay = width / bayCount;
        const seed = random() * 223;
        facades.wall(finish, a, b, shops ? base + 4.6 : base, h, color, {
            bay, storey: 3.25, seed, lit: arcade ? 0.62 : 0.43, x0: 0.17, x1: bay - 0.17, y0: 0.58, y1: 2.82,
            mode: MODE.WINDOWS, style: old ? STYLE.OLD : arcade ? STYLE.MIXED : STYLE.OFFICE,
            cols: bayCount, rows: floors, u0: 0, v0: base + 4.6,
        }, seed);
        if (!shops) continue;
        const f = new Frame((a.x + b.x) / 2, (a.z + b.z) / 2, Math.atan2(a.z - b.z, b.x - a.x));
        const count = Math.max(1, Math.round(width / (arcade ? 6.5 : 10)));
        const unit = width / count;
        for (let k = 0; k < count; k++) {
            const from = k * unit - width / 2;
            const kind = old ? SHOP.RESTAURANT : pick(random, [SHOP.OPEN, SHOP.BAR, SHOP.ENTRANCE, SHOP.RESTAURANT]);
            facades.wall(finish, f.p(from, 0, 0), f.p(from + unit, 0, 0), 0.14, 4.6, color,
                { bay: unit, storey: 4.5, seed: seed + k, lit: 1, x0: 0.24, x1: unit - 0.24, y0: 0.08, y1: 3.08,
                    mode: MODE.SHOP, style: kind, cols: 1, rows: 1, u0: 0, v0: 0.14 });
            if (screen && corner === 0 && (k === 1 || k === 2)) {
                if (k === 1) photoShop(city, f, unit * 2);
            } else if (arcade || random() < 0.64) {
                signs.fascia(f, from + 0.1, from + unit - 0.1, 3.32, 4.35);
            }
        }
        f.box(props, width, 0.32, 1.24, 0, 4.59, 0.54, old ? 0xa83b2c : SLATE);
        f.box(lit, width - 0.4, 0.062, 0.08, 0, 4.55, 1.2, old ? AMBER : tint, { gain: 2.8 });
        if (screen) {
            billboard(city, f, width, corner);
        } else if (arcade) {
            signs.tower(f, width / 2 - 0.8, 4.9, Math.min(12, floors + 2), { panel: 1.5, width: 1.42 });
            if (width > 13) signs.neon(f, 0, 7.4, Math.min(10.3, width - 3.4));
            if (random() < 0.44) signs.billboard(f, 0, h, Math.min(width - 1.8, 19));
            if (quality !== 'low') {
                signs.stand(f, -width * 0.29, 1.6);
                f.box(props, 1, 2.1, 0.88, -width * 0.39, 1.19, 0.55, 0xe2e1de);
                signs.vending(f, -width * 0.39, 1, Math.floor(random() * 4));
            }
        } else if (old) {
            for (let k = 0; k < count; k++) {
                const px = unit * (k + 0.5) - width * 0.5;
                f.cylinder(lit, 0.28, 0.28, 0.71, px, 2.61, 1.25, AMBER, { gain: 3 });
                f.cylinder(props, 0.028, 0.028, 1.16, px, 3.31, 1.25, SLATE, { open: true }, 4);
                const q = f.p(px, 2.96, 1.25);
                city.glows.add(q.x, q.y, q.z, 3.1, AMBER);
            }
        } else if (random() < 0.3) {
            f.box(lit, width - 0.65, 0.16, 0.28, 0, h - 0.18, 0, tint, { gain: 3 });
            f.box(lit, 0.17, h - 8, 0.28, -width * 0.48, h / 2 + 3, 0, tint, { gain: 3 });
        }
    }
    props.box(w * 0.27, 3.2, d * 0.33, x, h + 1.45, z, 0, 0x5e616d);
    if (floors >= 11) {
        props.cylinder(0.15, 0.065, 6, x, h + 3, z, 0x898e97, { open: true }, 5);
        city.glows.add(x, h + 9, z, 4.3, 0xff2444);
    }
}

// Nao's photo lab in the story, directly beneath the MIRAI screen.
function photoShop({ props, root, fx }, f, width) {
    const map = canvasTexture(1024, 128, g => {
        g.fillStyle = '#0d0a22';
        g.fillRect(0, 0, 1024, 128);
        g.fillStyle = '#ff4989';
        for (let x = 5; x < 1020; x += 32) {
            g.fillRect(x, 4, 21, 10);
            g.fillRect(x, 114, 21, 10);
        }
        g.fillRect(39, 39, 99, 60);
        g.fillRect(62, 29, 42, 16);
        g.strokeStyle = '#130a1b';
        g.lineWidth = 10;
        g.beginPath();
        g.arc(88, 68, 20, 0, 2 * Math.PI);
        g.stroke();
        g.fillStyle = '#fafffb';
        g.font = 'bold 80px sans-serif';
        g.fillText('NAO PHOTO', 168, 93, 476);
        g.fillStyle = '#6efff2';
        g.font = 'bold 59px sans-serif';
        g.fillText('ナオ写真店', 691, 87);
    });
    f.box(props, width, 1.39, 0.38, 0, 3.72, 0.19, SLATE);
    const panel = f.put(new THREE.PlaneGeometry(width - 0.12, 1.34).translate(0, 3.72, 0.4));
    root.add(new THREE.Mesh(panel, new THREE.MeshBasicMaterial({ map, color: new THREE.Color(1.7, 1.7, 1.7) })));
    const foot = f.p(0, 0, 1);
    fx.reflect(foot.x, foot.z, 3.72, PINK, 3.4, 0.7);
}

// Four independent illustrated LED screens. Typography and graphics are drawn into small local textures once.
function billboard(city, f, width, id) {
    const { props, lit, boards, glows, fx, lights, root } = city;
    const themes = [
        ['MIRAI', '深夜放送', '#ff227a', '#7330fe'],
        ['AOI', '青い音楽', '#07dfff', '#3454f5'],
        ['HIKARI', '夜の光', '#ffad1b', '#fc3222'],
        ['YUME', '夢の街', '#003f94', '#047ac0'],
    ];
    const [label, kana, c1, c2] = themes[id];
    const colour = Number.parseInt(c1.slice(1), 16);
    const scale = city.quality === 'low' ? 0.5 : 1;
    const atlas = canvasTexture(1024 * scale, 512 * scale, g => {
        g.scale(scale, scale);
        const grad = g.createLinearGradient(0, 0, 1024, 420);
        grad.addColorStop(0, '#060a25');
        grad.addColorStop(0.52, c2);
        grad.addColorStop(1, c1);
        g.fillStyle = grad;
        g.fillRect(0, 0, 1024, 512);
        g.save();
        screenArt(g, id);
        g.restore();
        g.fillStyle = '#ffffff';
        g.font = 'bold 36px sans-serif';
        g.fillText('TOKYO     /     0' + (id + 1), 42, 69);
        g.font = '155px Anton, Impact, sans-serif';
        g.fillText(label, 36, 290, 475);
        g.font = 'bold 72px sans-serif';
        g.fillText(kana, 46, 392, 472);
        g.fillRect(48, 449, 385, 8);
        g.fillStyle = 'rgba(0, 0, 21, .19)';
        for (let y = 0; y < 512; y += 6) g.fillRect(0, y, 1024, 2);
    });
    const panel = new THREE.MeshStandardMaterial({ color: 0x020208, emissiveMap: atlas, emissive: 0xffffff,
        emissiveIntensity: 1.7, roughness: 0.45 });
    boards.push(panel);
    const h = width / 2;
    const surface = f.put(new THREE.PlaneGeometry(width - 0.6, h - 0.6).translate(0, h / 2 + 5.55, 0.61));
    root.add(new THREE.Mesh(surface, panel));
    f.box(props, width, h, 0.58, 0, h / 2 + 5.55, 0.3, SLATE);
    for (const y of [5.47, 5.59 + h, 6.08 + h]) f.box(lit, width + 0.3, 0.153, 0.17, 0, y, 0.54, colour, { gain: 4 });
    for (const side of [-1, 1]) {
        f.box(lit, 0.16, 23, 0.22, side * (width / 2 - 0.1), 16.9, 0.6, colour, { gain: 4.5 });
        city.signs.tower(f, side * (width / 2 - 1.32), h + 6.63, 8, { panel: 1.82, width: 1.55 });
    }
    city.signs.neon(f, 0, h + 8.3, width * 0.56);
    const foot = f.p(0, 7, 3.6);
    fx.reflect(foot.x, foot.z, 7, colour, 3, 1.55, { reach: 1.7 });
    glows.add(foot.x, 11, foot.z, width * 0.88, colour);
    lights.add({ ...LIGHT_PRESETS.neon, ...foot, intensity: 270, color: colour, distance: 23, dir: { x: f.s, y: -0.75, z: f.c } });
    const p = f.p(0, 0, 10.1);
    city.pools.add(p.x, 0, p.z, 15, colour, 0.31);
}

function screenArt(g, id) {
    g.fillStyle = '#fff';
    g.strokeStyle = '#fff';
    g.translate(779, 258);
    if (id === 0) {
        g.rotate(0.3);
        for (let k = 0; k < 15; k++) {
            g.globalAlpha = 1 - k * 0.046;
            g.lineWidth = 3 + k * 0.5;
            g.beginPath();
            g.ellipse(20 - k * 3, 0, 40 + k * 15, 71 + k * 10, k * 0.14, 0, Math.PI * 2);
            g.stroke();
        }
    } else if (id === 1) {
        for (let i = -10; i <= 10; i++) {
            const h = Math.abs(Math.sin(i * 0.9) * (166 - 10 * Math.abs(i))) + 35;
            g.globalAlpha = 0.78;
            g.fillRect(i * 20, -h, 13, h * 2);
        }
    } else if (id === 2) {
        for (let k = 0; k < 42; k++) {
            g.rotate(Math.PI / 21);
            g.fillRect(-6, 73, 12, 118 + 25 * Math.sin(k * 0.9));
        }
    } else {
        // A sun over the snow line, with a second layer of hills against the skyline.
        g.fillStyle = '#ffae45';
        g.beginPath();
        g.arc(16, 5, 194, 0, Math.PI * 2);
        g.fill();
        for (const [c, path] of [
            ['#0f2154', [[-348, 254], [-134, 93], [-49, -32], [19, -32], [96, 59], [245, 139], [245, 254]]],
            ['#f5faff', [[-116, 67], [-49, -33], [19, -33], [100, 64], [21, 21], [0, 46], [-28, 12], [-66, 75], [-55, 22]]],
            ['#090d2e', [[-315, 254], [-164, 166], [-125, 172], [53, 96], [88, 125], [194, 42], [245, 66], [245, 254]]],
        ]) {
            g.fillStyle = c;
            g.beginPath();
            for (const [x, y] of path) g.lineTo(x, y);
            g.fill();
        }
    }
}

function park(city, lot, radio) {
    const { random, props, lit, root, materials } = city;
    const x = (lot.minX + lot.maxX) / 2 - (radio ? 5 : 0);
    const z = (lot.minZ + lot.maxZ) / 2;
    const trees = [];
    for (let n = 0; n < 128 * city.detail; n++) {
        const a = random() * Math.PI * 2, r = 15 + random() * 18;
        trees.push({ x: x + r * Math.cos(a), y: 0.15, z: z + r * Math.sin(a), s: 0.43 + random() * 0.66, d: 60 });
    }
    buildTrees(root, trees, random, { materials });
    props.cylinder(32, 32, 0.31, x, 0, z, 0x355532, {}, 32);
    if (!radio) {
        for (let i = 0; i < 7; i++) {
            const ring = new THREE.TorusGeometry(9 + i * 0.5, 0.19, 6, 32)
                .rotateY(i * Math.PI / 7).translate(x, 12, z);
            lit.add(ring, i % 2 ? CYAN : PINK, { gain: 4.2 });
        }
        city.glows.add(x, 12, z, 17, CYAN);
        return;
    }
    // A red and white lattice observation tower beside the elevated railway.
    let radius = 15;
    for (let k = 0; k < 13; k++) {
        const next = radius * 0.76;
        const y = k * 9;
        for (const [a, b] of [[1, 1], [1, -1], [-1, -1], [-1, 1]]) {
            const p = { x: x + radius * a, y, z: z + radius * b };
            const q = { x: x + next * a, y: y + 9, z: z + next * b };
            const r = { x: x + next * b, y: y + 9, z: z - next * a };
            lit.rod(p, q, 0.34, k % 5 > 2 ? 0xe7eeff : 0xff5322, { gain: 1.8 });
            lit.rod(p, r, 0.127, 0xff6623, { gain: 1.55 });
            props.rod(q, r, 0.22, 0xff5533);
        }
        radius = next;
    }
    for (const [h, r] of [[42, 11], [88, 6.4]]) {
        props.cylinder(r, r, 4, x, h, z, SLATE, {}, 12);
        lit.cylinder(r + 0.1, r + 0.1, 1.7, x, h + 1.1, z, 0xffcca2, { gain: 2.8 }, 12);
    }
    city.glows.add(x, 118, z, 9.5, 0xff2727);
}

function waterfront(city) {
    const { props, lit, root, glows, random, quality, palette } = city;
    // Four paired exits through the retaining walls link this grid with the outer roads.
    const { maxX, maxZ } = bounds;
    for (const [x, z, yaw, half] of [[maxX, 0, Math.PI / 2, maxZ], [-maxX, 0, -Math.PI / 2, maxZ],
        [0, maxZ, 0, maxX], [0, -maxZ, Math.PI, maxX]]) {
        const f = new Frame(x, z, yaw);
        const gate = x ? 200 : 240;
        for (const [left, right] of [[-half, -gate - 11], [-gate + 11, gate - 11], [gate + 11, half]]) {
            f.box(props, right - left, 1.15, 0.8, (right + left) / 2, 0.52, 0.4, 0x8e9198, { shade: 0.53 });
            for (let k = left + 3; k < right - 2; k += 6) {
                f.box(lit, 3.4, 0.16, 0.04, k, 0.88, -0.025, z > 0 ? CYAN : AMBER, { gain: 1.8 });
            }
        }
        for (const side of [-1, 1]) for (const edge of [-1, 1]) {
            const post = gate * side + 11.6 * edge;
            f.box(props, 0.58, 3.4, 0.41, post, 1.7, 0.2, SLATE);
            f.box(lit, 0.44, 2.45, 0.05, post, 2.1, -0.046, CYAN, { gain: 3.2 });
        }
    }
    const sea = buildWater(root, quality, { x: 0, z: 399.5, w: 440, d: 177, y: -2, palette });
    const reflections = new WaterStreaks({ waterY: -2, minZ: 312, fogFar: 650 });
    // The towers stand on a continuous quay, with a second low promenade along the waterline.
    props.box(440, 3.2, 52, 0, -1.65, 462, 0, 0x7d777a);
    props.box(437, 1.8, 8, 0, -1.28, 434, 0, 0x947862);
    for (let x = -210; x <= 210; x += 10) {
        props.cylinder(0.35, 0.35, 2.45, x, -2.12, 432, SLATE, {}, 6);
        lit.cylinder(0.36, 0.36, 0.22, x, 0.24, 432, AMBER, { gain: 2.4 }, 6);
    }
    // Two moored lantern boats, seen broadside from the southern avenue.
    for (const [x, z, yaw] of [[-89, 355, -0.13], [78, 380, 0.2]]) {
        const boat = new Frame(x, z, yaw);
        boat.box(props, 25.8, 1.65, 5.84, 0, -1.65, 0, 0x422523);
        boat.box(props, 28.5, 0.28, 6.1, 0, -0.82, 0, 0xa65534);
        boat.box(lit, 20.86, 2.07, 4.65, 0, 0.51, 0, 0xffc674, { gain: 0.97 });
        boat.box(props, 23.2, 0.34, 5.9, 0, 1.71, 0, 0x2a2330);
        for (let k = -5; k <= 5; k++) {
            boat.box(props, 0.19, 2.42, 4.78, 2.06 * k, 0.42, 0, 0x763a24);
            for (const side of [-1, 1]) {
                boat.cylinder(lit, 0.33, 0.33, 0.99, 2.06 * k, 0.63, side * 2.77, 0xff4526, { gain: 3.4 }, 7);
            }
        }
        reflections.add(x, 1.23, z - 2.9, 0xff5523, { width: 3.45 });
    }
    for (let i = 0; i < 14; i++) {
        const x = (i - 6.5) * 30, z = 456 + random() * 20;
        building(city, x, z, 17 + random() * 10, 21, { floors: 12 + Math.floor(random() * 31) });
        const color = pick(random, NEON);
        lit.box(10.2, 0.62, 1, x, 6, z - 11, 0, color, { gain: 2.8 });
        reflections.add(x, 6, z - 11, color, { width: 2.25 });
        glows.add(x, 6, z - 11, 8, color);
    }
    reflections.build(root);
    return dt => {
        sea.update(dt);
        reflections.update(dt);
    };
}
