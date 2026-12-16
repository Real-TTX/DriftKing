// East Tokyo. Small residential streets give way to a tyre shop and club garages, then to the
// tank farm, power station and the warehouses along the outer freight road.
import * as THREE from 'three';
import { rng } from '../../render/kit.js';
import { shapeGeometries } from '../props-cars.js';
import { buildTrees } from '../props-trees.js';
import { Frame, pick } from './city-kit.js';
import { MODE, STYLE } from './city-facade.js';

const SLATE = 0x303443, WHITE = 0xe7ebf3, RED = 0xf13b32, STEEL = 0x99a6ae;
const warm = 0xffc583, cyan = 0x43faff, pink = 0xff368a;
const bright = { gain: 3.2 }, steel = { rough: 0.41, metal: 0.4, shade: 0.53 };

export function buildEast(city, paths, clear, board, warehouse) {
    const random = rng(531);
    const occupied = [];
    function lot(x, z, radius) {
        if (x < 371 + radius || x > 1150 - radius || !clear(x, z, radius)) return false;
        if (occupied.some(p => (p.x - x) ** 2 + (p.z - z) ** 2 < (p.radius + radius) ** 2)) return false;
        occupied.push({ x, z, radius });
        return true;
    }

    // Both sides of the circular skidpad, garages facing into the action.
    const car = shapeGeometries('saloon', 'low');
    let clubs = 0;
    const meet = (x, z, yaw) => {
        if (lot(x, z, 23)) garage(city, new Frame(x, z, yaw), board, car, clubs++);
    };
    for (const side of [-1, 1]) {
        meet(800 + side * 97, 0, -side * Math.PI / 2);
        for (const k of [-1, 1]) meet(800 + side * 72, k * 71, Math.atan2(-side, -k));
    }
    meet(450, -235, 0);
    meet(595, -144, Math.PI);
    for (const g of Object.values(car)) g.dispose();

    // The following road curves. Lay out rows of houses parallel to the street, then fill rear lots.
    for (const [i, p] of paths.workshops.entries()) {
        if (i % 5 || p.x > 775) continue;
        for (const side of [-1, 1]) {
            const x = p.x + p.nx * side * 23, z = p.z + p.nz * side * 23;
            if (lot(x, z, 11)) house(city, new Frame(x, z, p.yaw - side * Math.PI / 2), random, true);
        }
    }
    for (let x = 393; x < 763; x += 32) {
        for (let z = -368; z < 157; z += 31) {
            if (random() < 0.26 || !lot(x, z, 13)) continue;
            house(city, new Frame(x, z, random() > 0.5 ? Math.PI : 0), random, false);
        }
    }

    for (const [x, z] of [[420,-590],[577,-519],[750,-672],[929,-490],[1053,-349],
        [946,-144],[987,85],[884,236],[666,440],[491,330],[1050,512]]) {
        if (lot(x, z, 47)) refinery(city, new Frame(x, z, random() * Math.PI), random);
    }
    for (let x = 407; x < 1145; x += 64) {
        for (let z = -817; z < 556; z += 69) {
            if (random() < 0.31 || !lot(x, z, 30)) continue;
            if (z > 400 && x > 720) continue;
            if (z < -500 || x > 855 || random() < 0.35) {
                for (const dx of [-11, 11]) tank(city, x + dx, z, 8.5, 11 + random() * 11);
            } else {
                warehouse(city, new Frame(x, z, Math.round(random() * 3) * Math.PI / 2), board, 1 + Math.floor(random() * 3));
            }
        }
    }
    // Narrow belts of cedar and low retaining walls between the apartments and the industrial lots.
    const trees = [];
    for (let x = 382; x < 1130; x += 13) {
        for (let z = -665; z < 419; z += 13) {
            if (random() > (x < 770 && z < 200 ? 0.39 : 0.17)) continue;
            const px = x + random() * 5, pz = z + random() * 5;
            if (lot(px, pz, 3)) trees.push({ x: px, z: pz, y: -0.15, d: 60, s: 0.34 + random() * 0.67 });
        }
    }
    buildTrees(city.root, trees, random, { materials: city.materials });
}

function house({ props, lit, signs, facades, cars }, f, random, street) {
    const floors = 2 + Math.floor(random() * (street ? 2 : 5));
    const h = 3.05 * floors;
    const w = 12 + random() * 3;
    const color = pick(random, [0x9d8b7b, 0x888a9d, 0xacacb4, 0x575870, 0x766359, 0xb0a695]);
    const wall = pick(random, ['tiles', 'brick', 'concrete']);
    const corners = [[-w/2,-5], [-w/2,5], [w/2,5], [w/2,-5]].map(([x, z]) => f.p(x, 0, z));
    for (const [k, a] of corners.entries()) {
        const bay = k % 2 ? w / 4 : 2.5;
        facades.wall(wall, a, corners[(k + 1) % 4], -0.2, h, color, {
            bay, storey: 3.05, seed: random() * 91, lit: 0.48, x0: 0.5, x1: bay - 0.5, y0: 0.64, y1: 2.41,
            mode: MODE.WINDOWS, style: STYLE.APARTMENT, cols: 4, rows: floors, u0: 0, v0: -0.2,
        });
    }
    f.box(props, w + 0.8, 0.41, 10.6, 0, h + 0.1, 0, SLATE);
    if (floors <= 3) {
        const roof = new THREE.Shape([[-5.7,0], [0,2.4], [5.7,0]].map(([z,y]) => new THREE.Vector2(z,y)));
        const g = new THREE.ExtrudeGeometry(roof, { depth: w + 1.1, bevelEnabled: false });
        props.add(f.put(g.rotateY(Math.PI / 2).translate(-(w + 1.1) / 2, h + 0.2, 0)), pick(random, [0x273650, 0x443335, 0x524549]));
    } else {
        f.box(props, 4, 2.5, 3, 3, h + 1.4, 1, color);
    }
    if (!street) return;
    for (const side of [-1, 1]) {
        f.box(props, 0.22, 1.1, 13, side * (w / 2 + 0.45), 0.36, 0, STEEL);
    }
    for (let j = 1; j < floors; j++) {
        f.box(props, w - 1, 0.23, 1.5, 0, j * 3.05, 5.63, WHITE);
        f.box(props, w - 1, 0.63, 0.15, 0, j * 3.05 + 0.4, 6.27, color);
        f.box(props, w - 1, 0.08, 0.14, 0, j * 3.05 + 0.98, 6.27, STEEL);
    }
    f.box(props, 3.5, 2.6, 0.25, 0, 1.2, 5.16, SLATE);
    f.box(lit, 2.7, 0.17, 0.2, 0, 2.65, 5.28, warm, bright);
    f.box(props, 1, 2.15, 0.9, -5, 0.94, 5.5, WHITE);
    signs.vending(f, -5, 6, Math.floor(random() * 4));
    cars.push({ ...f.p(4, -0.16, 7.9), yaw: f.yaw + Math.PI / 2 });
}

function garage(city, f, board, car, id) {
    const { props, lit, glows } = city;
    const accent = [pink, cyan, 0xff871a, 0x2dff81][id % 4];
    f.box(props, 32, 8.2, 14, 0, 3.8, 0, 0x45495b, { shade: 0.6 });
    f.box(props, 33, 0.5, 16, 0, 8, 0.5, SLATE);
    f.box(props, 31.7, 0.18, 19.5, 0, -0.09, 6.4, 0x737781);
    f.box(lit, 33.2, 0.18, 16.1, 0, 8, 0.5, accent, bright);
    f.box(lit, 32, 0.14, 0.25, 0, 4.65, 7.2, WHITE, bright);
    board(f, 4 + id % 4, 0, 6.2, 7.4, 14.2);
    for (const x of [-12, -6, 0, 6, 12]) {
        f.box(props, 5.4, 4.4, 0.18, x, 2.11, 7.03, 0x141627);
        for (let y = 0.45; y < 4; y += 0.66) f.box(props, 5.1, 0.53, 0.17, x, y, 7.15, 0x454753);
        f.box(lit, 4.8, 0.36, 0.18, x, 3.3, 7.21, 0xffe6c6, { gain: 1.6 });
        f.box(lit, 0.12, 4.4, 0.18, x - 2.7, 2.15, 7.26, accent, bright);
        f.box(props, 0.11, 0.03, 6.1, x - 2.3, 0, 12.4, WHITE);
        if (x === 6 && id % 2) continue;
        const pos = f.p(x, 0, 12.4);
        const g = new Frame(pos.x, pos.z, f.yaw + (x % 12 ? -0.28 : 0.16));
        const color = [0xff4b28, 0x3c65ff, 0xff2998, 0xd7d8f8, 0xfaba27][(2 + x / 6 + id) % 5];
        for (const [key, geo] of Object.entries(car)) {
            props.add(g.put(geo.clone().scale(1.09, 0.88, 1.06)), key === 'body' ? color : key === 'glass' ? 0x161b2c : 0x272934, steel);
        }
        g.box(props, 2.02, 0.12, 0.27, 0, 1.16, -2, 0x141620);
        for (const side of [-1, 1]) {
            g.box(props, 0.08, 0.42, 0.16, side * 0.64, 0.97, -2, SLATE);
            g.box(lit, 0.58, 0.12, 0.1, side * 0.55, 0.57, 2.2, cyan, bright);
        }
        g.box(lit, 1.79, 0.065, 4.19, 0, 0.15, 0, color, bright);
        const p = g.p(0, 0.35, 1);
        glows.add(p.x, p.y, p.z, 3.5, color);
        city.pools.add(p.x, 0.04, p.z, 3.3, color, 0.68);
    }
    const p = f.p(0, 5.6, 8.3);
    glows.add(p.x, p.y, p.z, 14, accent);
    city.lamps.push({ ...f.p(15.6, 0, 15.8), yaw: f.yaw - Math.PI / 2 });
}

function tank({ props, lit }, x, z, r, h) {
    props.cylinder(r + 0.8, r + 0.8, 0.56, x, -0.25, z, SLATE, {}, 14);
    props.cylinder(r, r, h + 0.24, x, -0.25, z, 0xbfc6ce, steel, 14);
    props.cylinder(r, 1.2, 2.3, x, h, z, STEEL, steel, 14);
    props.cylinder(r + 0.1, r + 0.1, 1.25, x, h - 4, z, 0x247aba, { open: true }, 14);
    lit.cylinder(r + 0.13, r + 0.13, 0.22, x, h - 0.3, z, warm, { open: true, gain: 1.8 }, 14);
    props.cylinder(0.47, 0.47, h + 0.35, x, -0.2, z - r, STEEL, steel, 6);
}

function refinery(city, f, random) {
    const { props, lit, glows } = city;
    f.box(props, 65, 6, 46, 0, 2.68, 0, SLATE);
    for (const z of [-27, 27]) {
        const p = f.p(0, 0, z);
        city.pools.add(p.x, -0.11, p.z, 36, z < 0 ? cyan : warm, 0.49);
        for (let i = 0; i < 3; i++) {
            f.rod(props, [-31, 1 + i * 0.9, z], [31, 1 + i * 0.9, z], 0.4, i === 1 ? RED : STEEL);
        }
        for (const x of [-31, -15.5, 0, 15.5, 31]) f.box(props, 0.6, 4, 1.1, x, 1.8, z, 0xb9a797);
    }
    for (const x of [-23, 0, 23]) {
        const h = 40 + random() * 40;
        const p = f.p(x, 0, 2);
        f.cylinder(props, 3.2, 1.76, h, x, 0, 2, WHITE, steel, 12);
        for (const dy of [5, 15, 25]) {
            const width = 1.85 + dy * 1.45 / h;
            f.cylinder(props, width, width - 0.05, 5, x, h - dy, 2, RED, { open: true }, 12);
            f.cylinder(lit, width + 0.4, width + 0.4, 0.45, x, h - dy, 2, warm, bright, 12);
        }
        glows.add(p.x, h, p.z, 7, RED);
        f.cylinder(lit, 0.4, 0.4, 0.6, x, h, 2, RED, bright);
        for (const side of [-1, 1]) {
            f.cylinder(props, 2.4, 2.4, 23, x + side * 5, 5.5, 16, STEEL, steel, 10);
            f.rod(props, [x + side * 5, 27, 16], [x, 27, 2], 0.55, STEEL);
        }
    }
    for (const y of [8, 13, 18, 23]) {
        f.box(props, 62, 0.43, 4, 0, y, 19, STEEL);
        f.box(lit, 62, 0.15, 4.1, 0, y + 0.3, 19, warm, bright);
        f.box(lit, 57, 0.3, 2, 0, y, -13, cyan, { gain: 1.6 });
        for (const x of [-31, -15.5, 0, 15.5, 31]) {
            f.box(props, 0.6, 5.2, 0.6, x, y - 2.5, -13, STEEL);
            f.box(props, 0.5, 5.2, 0.5, x, y - 2.5, 20, STEEL);
        }
    }
}
