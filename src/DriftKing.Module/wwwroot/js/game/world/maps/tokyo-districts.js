// Street-scale landmarks for Tokyo. All plots stay inside their existing sidewalk collision outlines.
// Props, lit surfaces and window grids are baked into the same spatial batches as the central district.
import * as THREE from 'three';
import { Frame, pick } from './city-kit.js';
import { MODE, STYLE } from './city-facade.js';
import { canvasTexture, mergeGeometries } from '../../render/kit.js';
import { LIGHT_PRESETS } from '../../render/lights.js';

const WOOD = 0x572a22, TILES = 0x263346, RED = 0xd3381b, PAPER = 0xffc787, IRON = 0x404b59;
const WHITE = 0xcdeaff, GOLD = 0xff9a26;
const METAL = { rough: 0.3, metal: 0.55 };

// Small, bilingual signs share one atlas and mesh, including both platforms.
const LABELS = [
    ['#bf331b', 'たこ焼き', 'TAKOYAKI'], ['#1a487a', '海鮮', 'SEAFOOD'],
    ['#995624', '焼き鳥', 'YAKITORI'], ['#882055', '和菓子', 'WAGASHI'],
    ['#006344', '北町駅', 'KITAMACHI'], ['#167660', '西浜駅', 'NISHIHAMA'],
    ['#163d61', '東工場', 'EAST WORKS'], ['#873022', '西工場', 'WEST WORKS'],
];

function sign(city, f, row, x, y, z, width) {
    const height = width / 4;
    f.box(city.props, width + 0.14, height + 0.14, 0.24, x, y, z - 0.13, IRON);
    const panel = new THREE.PlaneGeometry(width, height).translate(x, y, z);
    const uv = panel.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - (row + 1 - uv.getY(i)) / LABELS.length);
    city.labels.push(f.put(panel));
}

export function districtLabels(city) {
    const map = canvasTexture(512, LABELS.length * 128, g => {
        g.textAlign = 'center';
        for (const [bg, jp, en] of LABELS) {
            g.fillStyle = bg;
            g.fillRect(0, 0, 512, 128);
            g.strokeStyle = g.fillStyle = '#fff2de';
            g.lineWidth = 4;
            g.strokeRect(6, 6, 500, 116);
            g.font = 'bold 61px sans-serif';
            g.fillText(jp, 256, 66);
            g.font = 'bold 37px sans-serif';
            g.fillText(en, 256, 109);
            g.translate(0, 128);
        }
    });
    city.root.add(new THREE.Mesh(mergeGeometries(city.labels), new THREE.MeshBasicMaterial({ map })));
    city.labels.length = 0;
}

export function neighborhood(city, lot) {
    const { x, z, minX, maxX, minZ, maxZ } = lot;
    const frame = new Frame((minX + maxX) / 2, (minZ + maxZ) / 2, 0);
    if (x === -240 && (z === 200 || z === -300)) station(city, frame);
    else if (x === -120 && z === -300) temple(city, frame);
    else if ((x === -120 && z === -200) || (x === -360 && z === -100) || (x === 0 && z === 200)) market(city, frame);
    else if ((x === -360 && z < -100) || (z === -300 && x <= 0) || (x === 0 && z === -200)) houses(city, frame);
    else if ((x === 240 && z < 0) || (x === 120 && (z === -300 || z === -100)) || (x === -120 && z === 200)) offices(city, frame);
    else if ((x === -360 && z >= 0) || (x === 240 && z === 0) || (x >= 120 && z === 200)) works(city, frame);
    else return false;
    return true;
}

function roof({ props }, f, x, y, z, width, depth, rise, top, colour = TILES) {
    const g = new THREE.CylinderGeometry(top, 1, 1, 4).rotateY(Math.PI / 4)
        .scale(width * Math.SQRT1_2, rise, depth * Math.SQRT1_2).translate(x, y + rise / 2, z);
    props.add(f.put(g), colour, { shade: 0.57 });
    f.box(props, width, 0.21, depth, x, y, z, colour);
}

function lantern(city, f, x, y, z, colour = GOLD) {
    f.cylinder(city.lit, 0.29, 0.29, 0.72, x, y - 0.36, z, colour, { gain: 3.1 }, 7);
    for (const dy of [-0.42, 0.36]) f.cylinder(city.props, 0.3, 0.3, 0.065, x, y + dy, z, WOOD, {}, 6);
    const p = f.p(x, y, z);
    city.glows.add(p.x, p.y, p.z, 3.6, colour);
    city.fx.reflect(p.x, p.z, y, colour, 0.97, 0.48);
}

function tree({ props, random, quality }, f, x, z, scale, blossom = false) {
    const palette = blossom ? [0xff94b5, 0xffc1cf, 0xffcdd9, 0xd25f91] : [0x56834e, 0x384f29, 0x497238, 0x77873d];
    f.cylinder(props, 0.33 * scale, 0.18 * scale, 4.7 * scale, x, 0.17, z, WOOD, { open: true }, 6);
    const count = quality === 'low' ? 3 : 6;
    for (let k = 0; k < count; k++) {
        const a = k * 2.4;
        const radius = k ? scale * (1.7 + random() * 1.15) : 0;
        const dx = x + Math.cos(a) * radius, dz = z + Math.sin(a) * radius;
        const y = (k ? 4.25 + random() * 1.6 : 6.35) * scale;
        if (k) f.rod(props, [x, 2.5 * scale, z], [dx, y, dz], 0.127 * scale, WOOD, {}, 4);
        const canopy = new THREE.DodecahedronGeometry(scale * (2.1 + random() * 0.67), 0)
            .rotateY(a).scale(1, 0.61, 0.93).translate(dx, y, dz);
        props.add(f.put(canopy), pick(random, palette), { shade: 0.55 });
    }
}

function houses(city, f) {
    const { props, lit, random, facades, quality } = city;
    // Stagger the eaves, walls and little front gardens independently along the lane.
    for (const turn of [0, Math.PI]) {
        const row = new Frame(f.x, f.z, turn);
        for (let i = 0; i < 6; i++) {
            const x = (i - 2.5) * 14.4, z = 29 + random() * 3.4;
            const w = 10.2 + random() * 2.5, d = 13 + random() * 7;
            const height = random() < 0.23 ? 3.6 : 6.1 + random() * 1.5;
            const tint = pick(random, [0xd4bca1, 0xffecd4, 0xba9477, 0xb9c5c6]);
            facades.block('concrete', row, w, height, d, x, 0.15, z - d / 2, tint);
            roof(city, row, x, height + 0.14, z - d / 2, w + 1.38, d + 1.2, 2.65, 0.18);
            row.box(props, w + 1.1, 0.21, 2.21, x, 3.12, z + 1, TILES);
            for (const side of [-1, 1]) {
                row.box(props, 0.28, height, 0.31, x + side * (w / 2 - 0.11), height / 2 + 0.12, z, WOOD);
            }
            const n = Math.round(w / 2.5);
            for (let k = 0; k < n; k++) {
                const px = x + (k + 0.5 - n / 2) * (w - 0.8) / n;
                const glass = random() < 0.8;
                row.box(glass ? lit : props, (w - 1) / n - 0.12, 2.25, 0.08, px, 1.51, z + 0.08,
                    glass ? PAPER : WOOD, { gain: 0.68 });
                if (quality !== 'low') {
                    row.box(props, 0.057, 2.3, 0.08, px, 1.53, z + 0.15, WOOD);
                    row.box(props, (w - 1) / n, 0.058, 0.08, px, 1.6, z + 0.15, WOOD);
                }
            }
            if (height > 4) {
                row.box(lit, w - 1, 1.31, 0.09, x, 4.92, z + 0.1, 0xf4c082, { gain: 0.36 });
                row.box(props, w - 0.38, 0.18, 1.1, x, 4.11, z + 0.45, WOOD);
                row.box(props, w - 0.38, 0.53, 0.08, x, 4.49, z + 0.91, WOOD);
                for (let k = -4; k <= 4; k++) row.box(props, 0.09, 1.42, 0.1, x + k * 1.1, 4.92, z + 0.19, WOOD);
            }
            if (i % 3 === 1) {
                const p = row.p(x, 0.15, z + 2.6);
                city.cars.push({ ...p, yaw: row.yaw + Math.PI / 2 });
            } else {
                tree(city, row, x - 3.85, z + 2.2, 0.6 + random() * 0.25, i % 2 === 0);
            }
            lantern(city, row, x + 3.7, 2.61, z + 1.61, i % 2 === 0 ? GOLD : 0xff4326);
        }
        // Utility poles and sagging residential supply wires.
        for (const x of [-39, 0, 39]) {
            row.cylinder(props, 0.19, 0.12, 9.5, x, 0.15, 35, 0xb4abb0, { open: true }, 7);
            row.box(props, 0.16, 0.2, 3, x, 9.2, 35, IRON);
            if (x === 39) continue;
            for (const z of [34, 36]) for (let k = 0; k < 4; k++) {
                const height = i => 9.2 - Math.sin(Math.PI * i / 4);
                row.rod(props, [x + k * 9.75, height(k), z], [x + (k + 1) * 9.75, height(k + 1), z], 0.036, IRON, {}, 3);
            }
        }
        for (const side of [-1, 1]) {
            tree(city, row, side * 36, 4, 1.1);
            row.box(props, 1.4, 1.44, 28, side * 44, 0.77, 14, 0x455b2e);
        }
    }
}

function temple(city, f) {
    const { lit, props, random } = city;
    f.box(props, 86, 0.14, 68, 0, 0.18, 0, 0x536939);
    f.box(props, 11, 0.18, 48, 0, 0.22, 12, 0xb9a997);
    for (const z of [31, 19, 7]) {
        for (const side of [-1, 1]) {
            f.cylinder(props, 0.58, 0.42, 8.8, 6.2 * side, 0.22, z, RED, {}, 9);
            f.cylinder(props, 0.7, 0.65, 1.1, 6.2 * side, 0.22, z, TILES, {}, 9);
            for (const d of [1.9, 4.1]) lantern(city, f, d * side, 6, z, GOLD);
        }
        f.box(props, 16, 0.49, 0.52, 0, 6.68, z, RED);
        f.box(props, 18, 0.77, 0.82, 0, 8.38, z, RED);
        f.box(props, 19.5, 0.34, 1.22, 0, 9, z, TILES);
        f.box(lit, 18.1, 0.12, 0.93, 0, 8.81, z, GOLD, { gain: 2.6 });
    }
    for (let i = 0; i < 5; i++) {
        const y = 0.33 + 6.3 * i, w = 23 - i * 2.8;
        f.box(props, w, 5.2, w, 0, y + 2.6, -15, RED);
        f.box(lit, w + 0.14, 1.65, w + 0.14, 0, y + 3.1, -15, PAPER, { gain: 1.4 });
        for (let j = -4; j <= 4; j++) for (const side of [-1, 1]) {
            f.box(props, 0.31, 4.6, 0.32, j * w / 8, y + 2.3, -15 + side * w / 2, WOOD);
        }
        roof(city, f, 0, y + 4.4, -15, w + 7, w + 7, i === 4 ? 6.25 : 3.35, i === 4 ? 0.045 : 0.36);
        f.box(lit, w + 5.5, 0.12, w + 5.5, 0, y + 4.19, -15, GOLD, { gain: 1.5 });
    }
    f.cylinder(lit, 0.45, 0.04, 7, 0, 35, -15, GOLD, { gain: 1.5 });
    for (let i = 0; i < 30; i++) {
        const side = i % 2 ? 1 : -1;
        tree(city, f, side * (17 + random() * 21), random() * 57 - 28, 0.84 + random() * 0.76, i % 3 !== 0);
    }
    for (const side of [-1, 1]) {
        const pt = f.p(side * 9, 0.76, 35);
        city.lights.add({ ...LIGHT_PRESETS.neon, ...pt, intensity: 218, color: 0xff6722, dir: { x: 0, y: 1, z: -0.75 } });
    }
}

function market(city, f) {
    const { props, lit, signs, random, facades } = city;
    const awnings = [0xed563a, 0x264daa, 0x0e8d77, 0xd87924, 0x973b59];
    for (const turn of [0, Math.PI]) {
        const row = new Frame(f.x, f.z, turn);
        // A timber arcade behind the open carts, with an aisle of orange lanterns on either frontage.
        facades.block('brick', row, 80, 6, 12, 0, 0.15, 11, 0xe7b495);
        roof(city, row, 0, 6.12, 11, 82, 15, 4.5, 0.72);
        const pt = row.p(0, 0, 17.1);
        const shops = new Frame(pt.x, pt.z, row.yaw);
        for (let k = -4; k <= 4; k++) {
            const x = k * 8.6;
            row.box(lit, 7.5, 3.2, 0.24, x, 2.2, 17, PAPER, { gain: 0.61 });
            signs.fascia(shops, x - 3.7, x + 3.7, 4.22, 5.79, { lit: true });
        }
        for (let k = -3; k <= 3; k++) {
            const x = k * 11.6, z = 26 + random() * 2.8;
            const cart = row.p(x, 0, z);
            const stall = new Frame(cart.x, cart.z, row.yaw + random() * 0.09 - 0.045);
            const colour = pick(random, awnings);
            stall.box(props, 8.92, 3.65, 4.5, 0, 1.99, -0.3, WOOD);
            stall.box(lit, 8.1, 2.41, 0.17, 0, 2.44, 1.96, PAPER, { gain: 0.86 });
            stall.box(props, 8.6, 1.14, 1.8, 0, 0.72, 2.72, colour);
            stall.box(props, 8.97, 0.16, 2.04, 0, 1.32, 2.72, 0x9d6941);
            roof(city, stall, 0, 4.26, 0.55, 10.36, 7.9, 1.96, 0.51, colour);
            sign(city, stall, (k + 3) % 4, 0, 4.77, 4.58, 5.85);
            for (const side of [-1, 1]) {
                stall.box(props, 0.16, 3.11, 0.16, side * 4.27, 2.83, 3.33, WOOD);
                for (const dx of [1.01, 2.99]) {
                    stall.box(props, 1.91, 1.19, 0.12, side * dx, 3.62, 3.64, colour);
                    stall.box(lit, 1.85, 0.1, 0.08, side * dx, 3.19, 3.73, PAPER, { gain: 1.35 });
                    stall.cylinder(props, 0.38, 0.35, 0.39, side * dx, 1.4, 2.94, IRON, METAL);
                    stall.cylinder(props, 0.33, 0.33, 0.68, side * dx, 0.15, 4.82, WOOD);
                    stall.cylinder(props, 0.4, 0.4, 0.12, side * dx, 0.83, 4.82, RED);
                }
                lantern(city, stall, side * 4.56, 3.54, 4.01, GOLD);
            }
            if (k % 3 === 0) city.vents.push(stall.p(1.05, 1.79, 2.98));
        }
        for (let i = 0; i <= 6; i++) {
            const z = i * 5.2;
            tree(city, row, -42, z, 0.6 + 0.25 * random(), true);
        }
    }
}

// Tiered, curved glass office towers, with a different footprint and crown on every plot.
function offices(city, f) {
    const { props, lit, random, facades, lights } = city;
    const hue = pick(random, [0x33dfff, 0x6da6ff, 0x5de6b7, 0xaea5ff]);
    const round = random() < 0.6;
    for (const side of [-1, 1]) {
        const cx = side * 20.25, cz = random() * 10 - 5;
        const sides = round === (side > 0) ? 12 : 4;
        const heading = (sides === 4 ? Math.PI / 4 : 0) + random() * 0.18 - 0.09;
        let y = 0.15;
        const floors = 14 + Math.floor(random() * 16);
        const wings = side === 1 ? [2, floors, 6, 3] : [2, Math.floor(floors * 0.71), 5];
        for (let k = 0; k < wings.length; k++) {
            const rows = wings[k];
            const radius = (sides === 4 ? Math.SQRT2 : 1) * (18.2 - k * 2.14);
            const height = rows * 3.66;
            const points = [];
            for (let j = 0; j < sides; j++) {
                const a = heading + j * 2 * Math.PI / sides;
                points.push(f.p(cx + Math.sin(a) * radius, 0, cz + Math.cos(a) * radius * 1.11));
            }
            facades.roof('concrete', points, y + height, 0x414f66);
            for (let j = 0; j < sides; j++) {
                const a = points[j], b = points[(j + 1) % sides];
                const w = Math.hypot(b.x - a.x, b.z - a.z);
                const cols = Math.max(2, Math.floor(w / 2.5));
                const bay = w / cols;
                const edge = new Frame((a.x + b.x) / 2, (a.z + b.z) / 2, Math.atan2(a.z - b.z, b.x - a.x));
                facades.wall('tiles', a, b, y, y + height, 0x39435c, {
                    bay, storey: 3.66, seed: random() * 180, lit: k ? 0.34 : 0.85,
                    x0: 0.068, x1: bay - 0.068, y0: 0.14, y1: 3.39, mode: MODE.WINDOWS,
                    style: STYLE.OFFICE, cols, rows, u0: 0, v0: y,
                });
                edge.box(lit, w + 0.16, k ? 0.13 : 0.26, 0.27, 0, y + height - 0.17, 0.02, hue, { gain: 2.35 });
                edge.box(props, 0.37, height, 0.47, w / 2, y + height / 2, 0, 0xa2b4c9, METAL);
                if (j % 2 === 0) edge.box(lit, 0.14, height, 0.33, w / 2 - 0.28, y + height / 2, 0, hue, { gain: 1.52 });
            }
            y += height;
        }
        f.cylinder(props, 0.35, 0.066, 12, cx, y, cz, IRON, METAL);
        f.cylinder(lit, 0.22, 0.21, 1.2, cx, y + 11.52, cz, RED, { gain: 6 });
        const p = f.p(cx, y + 12, cz);
        city.glows.add(p.x, p.y, p.z, 7, RED);
        for (const z of [-29, 29]) {
            f.box(props, 30, 0.58, 2.45, cx, 0.4, z, IRON);
            f.box(lit, 30.1, 0.11, 2.51, cx, 0.68, z, hue, { gain: 2.75 });
            for (const dx of [-11, -4, 4, 11]) tree(city, f, cx + dx, z, 0.69, true);
            const pos = f.p(cx, 1.05, z);
            city.fx.reflect(pos.x, pos.z, 2.88, hue, 3.1, 0.51);
            lights.add({ ...LIGHT_PRESETS.neon, ...pos, color: hue, intensity: 165, dir: { x: 0, y: 1, z: 0 } });
        }
    }
    const sculpture = f.p(0, 3.71, 29);
    for (let k = 0; k < 4; k++) {
        const ring = new THREE.TorusGeometry(3.41, 0.12, 5, 18)
            .rotateY(k * Math.PI / 4).translate(sculpture.x, sculpture.y, sculpture.z);
        lit.add(ring, hue, { gain: 2.1 });
    }
}

function works(city, f) {
    const { props, lit, facades, random, glows } = city;
    const rust = pick(random, [0x883b29, 0x984933, 0x574b42, 0x405369]);
    const east = f.x > 0;
    const row = new Frame(f.x, f.z, east ? 0 : Math.PI);
    // Freight sheds with rolling doors, a lit sawtooth roof and lit loading canopies.
    const factory = row.p(-13, 0, 7);
    const shed = new Frame(factory.x, factory.z, row.yaw);
    facades.block('brick', shed, 51, 10.1, 36, 0, 0.15, 0, 0xb77862);
    for (let k = -2; k <= 2; k++) {
        const x = k * 10;
        const h = 2.67;
        const roofPanel = new THREE.BoxGeometry(10.47, 0.31, 37.5).rotateZ(-0.26).translate(x, 10.26 + h / 2, 0);
        props.add(shed.put(roofPanel), 0x8c949d, METAL);
        shed.box(lit, 0.25, 2.38, 35, x - 4.9, 11.46, 0, WHITE, { gain: 0.94 });
        for (const z of [-18, 18]) {
            const panel = new THREE.BufferGeometry().setFromPoints([
                new THREE.Vector3(x - 5, 10.21, z), new THREE.Vector3(x + 5, 10.21, z), new THREE.Vector3(x - 5, 12.98, z),
            ]);
            if (z < 0) panel.setIndex([0, 2, 1]);
            props.add(shed.put(panel), rust);
        }
        shed.box(props, 8.35, 6.07, 0.19, x, 3.25, 18.08, pick(random, [0x6a7283, 0x5c636e, 0x586372]), METAL);
        for (let j = 0; j < 8; j++) shed.box(props, 8.38, 0.08, 0.14, x, 0.38 + j * 0.72, 18.19, IRON);
        for (let j = -1; j <= 1; j++) shed.box(lit, 2.01, 0.45, 0.13, x + j * 2.43, 4.34, 18.2, PAPER, { gain: 0.74 });
        shed.box(props, 9.6, 0.26, 4.8, x, 6.45, 20.25, IRON);
        shed.box(lit, 7.55, 0.15, 0.16, x, 6.27, 22.56, WHITE, { gain: 3.2 });
        for (const side of [-1, 1]) {
            shed.cylinder(props, 0.21, 0.21, 1.46, x + side * 4.23, 0.14, 21.3, GOLD, {}, 5);
            shed.cylinder(lit, 0.22, 0.22, 0.14, x + side * 4.23, 1.38, 21.3, GOLD, { gain: 1.7 }, 5);
        }
        const p = shed.p(x, 6.24, 21.77);
        city.fx.reflect(p.x, p.z, p.y, WHITE, 2.1, 0.55);
        glows.add(p.x, p.y, p.z, 3.4, WHITE);
    }
    sign(city, shed, east ? 6 : 7, 0, 8.42, 18.42, 12.74);
    // Silos, high-pressure lines and a red-and-white chimney identify the plant from other streets.
    for (let k = 0; k < 2; k++) {
        const z = 13 - k * 20;
        const h = 12 + random() * 11;
        row.cylinder(props, 8.1, 8.1, h, 27, 0.18, z, 0xa2adb7, METAL, 14);
        row.cylinder(props, 8.1, 2.4, 3.1, 27, h, z, 0x8292a7, METAL, 14);
        for (let y = 2; y < h; y += 3) row.cylinder(props, 8.2, 8.2, 0.26, 27, y, z, rust, { open: true }, 14);
        row.cylinder(lit, 8.28, 8.28, 0.28, 27, h, z, east ? WHITE : GOLD, { open: true, gain: 2.25 }, 14);
        row.rod(props, [27, h + 2.5, z], [38, h + 2.5, z], 0.48, rust, METAL, 7);
        row.cylinder(props, 0.48, 0.48, h + 2.75, 38, 0, z, rust, METAL, 7);
    }
    const h = 3.9 + random() * 2.15;
    for (let k = 0; k < 10; k++) {
        row.cylinder(props, 3.9 - k * 0.23, 3.67 - k * 0.23, h, 6, k * h, -24,
            k % 2 ? 0xd7e3e1 : RED, {}, 10);
    }
    row.cylinder(lit, 1.75, 1.75, 0.53, 6, h * 10, -24, 0xff3020, { gain: 4.1 }, 10);
    const tip = row.p(6, h * 10, -24);
    glows.add(tip.x, tip.y, tip.z, 7, RED);
    for (let k = 0; k < 4; k++) {
        const x = k * 12 - 34;
        const count = 1 + Math.floor(random() * 3);
        for (let i = 0; i < count; i++) {
            const y = 1.53 + i * 2.77;
            row.box(props, 11.7, 2.73, 3.17, x, y, -30, pick(random, [0xac3925, 0x496275, 0x337481, 0xbc8624]));
            for (const side of [-1, 1]) row.box(props, 0.18, 2.72, 3.29, x + side * 5.52, y, -30, IRON);
        }
    }
}

function station(city, f) {
    const { props, lit, facades } = city;
    const z = f.z;
    // The commuter trains reverse beneath these steel canopies. Their clearance box stays empty.
    for (const side of [-1, 1]) {
        const x = -140 + side * 6.51;
        props.box(3.2, 1.15, 68, x, 9.1, z, 0, 0xadaa99);
        lit.box(0.11, 0.17, 68, x - side * 1.52, 9.7, z, 0, GOLD, { gain: 1.9 });
        for (let i = -3; i <= 3; i++) {
            props.box(0.46, 16, 0.46, x, 8, z + i * 10, 0, IRON);
            if (side === 1) props.box(15, 0.41, 0.53, -140, 16.02, z + i * 10, 0, IRON);
        }
        lit.box(0.27, 0.21, 68, x, 15.58, z, 0, WHITE, { gain: 3.3 });
    }
    props.box(17.2, 0.48, 71, -140, 16.52, z, 0, 0x6c707f);
    for (const side of [-1, 1]) {
        lit.box(0.27, 0.24, 71.2, -140 + side * 8.45, 16.22, z, 0, 0x42ffb2, { gain: 2.3 });
        const track = new Frame(-140, z, side > 0 ? 0 : Math.PI);
        sign(city, track, z < 0 ? 4 : 5, 0, 16.18, 35.88, 10.16);
    }
    // Passenger hall, footbridge and drop-off plaza.
    const hall = new Frame(-191, z, z > 0 ? 0 : Math.PI);
    facades.block('concrete', hall, 55, 13, 42, 0, 0.15, 0, 0xc3bfb9);
    props.box(22, 4.1, 7, -155, 11.75, z, 0, IRON);
    lit.box(22.1, 1.75, 7.05, -155, 12.1, z, 0, PAPER, { gain: 0.85 });
    for (let i = -5; i <= 5; i++) hall.box(lit, 4.19, 9.8, 0.13, i * 4.77, 5.41, 21.08, WHITE, { gain: 0.62 });
    hall.box(props, 59, 0.65, 8, 0, 5.95, 23.88, 0x80919c);
    hall.box(lit, 59, 0.38, 8.05, 0, 5.47, 23.88, 0x42ffb2, { gain: 2.45 });
    for (let k = -2; k <= 2; k++) {
        hall.cylinder(props, 0.37, 0.37, 5.85, k * 12.5, 0.15, 26.6, 0xcacecc);
        const point = hall.p(k * 12.5, 0.15, 31.7);
        city.cars.push({ ...point, yaw: Math.PI / 2 });
    }
    const rear = new Frame(hall.x, z, hall.yaw + Math.PI);
    for (let k = -5; k <= 5; k++) rear.box(lit, 3.94, 2.32, 0.23, k * 4.81, 8.18, 21, WHITE, { gain: 0.58 });
    for (const side of [hall, rear]) sign(city, side, z < 0 ? 4 : 5, 0, 10.5, 21.76, 17.45);
}
