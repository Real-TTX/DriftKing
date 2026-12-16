// The reclaimed shore and east industrial belt. Ground stops at the original inlet and at the
// two new quays. The road builder owns the driveable surfaces, kerbs and collision boundaries.
import * as THREE from 'three';
import { canvasTexture, drawLast, mergeGeometries, rng } from '../../render/kit.js';
import { Frame, groundQuad, pick, planarUVs } from './city-kit.js';
import { buildWater, WaterStreaks } from './harbor-water.js';
import { ContainerYard, LINES, TIER } from './harbor-containers.js';
import { Decals } from './harbor-decals.js';
import { crane, ferry, observationWheel, turbines } from './tokyo-bay.js';
import { buildEast } from './tokyo-works.js';

const SLATE = 0x30374c, WHITE = 0xc3cfdd, WARM = 0xffc97e;
const SIDES = [
    ['HIKARI', 'ひかり観覧車', '#ff3c9c'],
    ['TOKYO BAY', '東京港', '#35dbff'],
    ['NAMI LINE', '南埠頭', '#ffad24'],
    ['SHIO', '潮倉庫', '#33eece'],
    ['AXIS 86', '自動車整備', '#ff3c83'],
    ['KASA', 'タイヤ交換', '#ffb72a'],
    ['NIGHT SHIFT', '夜間営業', '#41e7ff'],
    ['BAY SERVICE', 'ガソリン', '#4ee39e'],
];

/** One compact emissive atlas for all of the local freight and workshop signs. */
function lettering(city) {
    const signs = [];
    function board(f, id, x, y, z, w) {
        const h = w * 0.1875;
        f.box(city.props, w + 0.25, h + 0.23, 0.3, x, y, z - 0.16, SLATE);
        const g = new THREE.PlaneGeometry(w, h);
        const uv = g.attributes.uv;
        for (let k = 0; k < uv.count; k++) uv.setY(k, 1 - (id + 0.98 - 0.96 * uv.getY(k)) / SIDES.length);
        signs.push(f.put(g.translate(x, y, z)));
    }
    function build() {
        const ratio = city.quality === 'low' ? 0.5 : 1;
        const map = canvasTexture(768 * ratio, 144 * SIDES.length * ratio, g => {
            g.scale(ratio, ratio);
            for (const [title, local, colour] of SIDES) {
                g.fillStyle = '#0c1026';
                g.fillRect(0, 0, 768, 144);
                g.fillStyle = colour;
                g.fillRect(4, 6, 760, 6);
                g.fillRect(4, 132, 760, 6);
                g.beginPath();
                g.moveTo(554, 20); g.lineTo(764, 20); g.lineTo(764, 124); g.lineTo(520, 124);
                g.fill();
                for (let i = 0; i < 3; i++) {
                    g.beginPath();
                    const x = 12 + i * 22;
                    g.moveTo(x, 109); g.lineTo(x + 24, 35); g.lineTo(x + 39, 35); g.lineTo(x + 15, 109);
                    g.fill();
                }
                g.font = 'italic 80px Anton, Impact, sans-serif';
                g.textAlign = 'center';
                g.textBaseline = 'middle';
                g.fillStyle = '#faffff';
                g.fillText(title, 310, 76, 406);
                g.fillStyle = '#10142b';
                g.font = 'bold 53px sans-serif';
                g.fillText(local, 651, 73, 193);
                g.translate(0, 144);
            }
        });
        const face = new THREE.MeshBasicMaterial({ map, color: new THREE.Color(1.7, 1.7, 1.7) });
        city.root.add(new THREE.Mesh(mergeGeometries(signs), face));
    }
    return { board, build };
}

function coast(city) {
    const { props, lit, root, quality, palette } = city;
    const land = (x0, x1, z0, z1) => {
        return planarUVs(groundQuad(x1 - x0, z1 - z0, (x0 + x1) / 2, -0.16, (z0 + z1) / 2));
    };
    const deck = mergeGeometries([
        land(371, 1150, -1430, 785), land(-371, -220, 311, 488),
        land(220, 371, 311, 488), land(-371, 371, 488, 785),
    ]);
    root.add(drawLast(new THREE.Mesh(deck, city.materials.concrete({ color: 0x9ca5bd, wet: 0.45, scale: 0.67 }))));
    // Both arms of the basin share one set of drifting normal maps.
    const sea = buildWater(root, quality, { x: 640, z: 1107.5, w: 2022, d: 645, y: -2, palette });
    const east = groundQuad(501, 2215, 1400.5, -2, -322.5);
    const uv = east.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 501, uv.getY(i) * 2215);
    root.add(new THREE.Mesh(east, sea.mesh.material));
    const shine = new WaterStreaks({ waterY: -2, minZ: 785, fogFar: 610 });
    props.box(1521, 4, 2, 389.5, -2, 784, 0, 0x838794);
    props.box(2, 4, 2215, 1149, -2, -322.5, 0, 0x838794);
    for (let x = -355; x < 1150; x += 16) {
        props.box(1.2, 2.7, 1, x, -1.32, 785, 0, 0x151825);
        props.cylinder(0.35, 0.32, 0.68, x, 0, 784, 0xf3b823, {}, 5);
        lit.box(4.5, 0.28, 0.21, x + 5.3, -0.31, 785, 0, WARM, { gain: 1.8 });
    }
    for (const [x, z] of [[-98, 799], [411, 802], [689, 798], [991, 801], [230, 975]]) {
        ferry(city, new Frame(x, z, x < 0 || x > 900 ? 0 : Math.PI));
        for (const offset of [-22, 0, 22]) shine.add(x + offset, 9.5, z, WARM, { width: 3.2, strength: 0.62 });
    }
    for (const [i, x] of [-319, -265, -21, 64, 148, 541, 605, 821].entries()) {
        crane(city, new Frame(x, 767, 0), i % 2);
        for (const side of [-1, 1]) {
            props.add(groundQuad(0.35, 44, x + side * 8.2, -0.09, 760), 0x788099);
            props.add(groundQuad(0.28, 44, x + side * 11.4, -0.13, 760), 0xf6b731);
        }
        shine.add(x, 36, 807, 0xff7442, { width: 2.7, strength: 1.3 });
    }
    for (let x = -318; x < 1150; x += 76) {
        lit.box(0.72, 0.78, 0.72, x, 0.4, 938, 0, 0x16ffcb, { gain: 4.1 });
        props.cylinder(1, 0.65, 3.5, x, -3, 938, 0x009b69);
        shine.add(x, 0.5, 938, 0x26ffcf, { width: 1.8 });
    }
    shine.build(root);
    return dt => { sea.update(dt); shine.update(dt); };
}

function containerStacks(city, clear) {
    const random = rng(763);
    const decals = new Decals(city.quality);
    const yard = new ContainerYard(city, decals);
    const row = (start, end, depth, chunk) => {
        for (let x = start; x <= end; x += 13.5) {
            for (let line = 0; line < 3; line++) {
                const z = depth + 2.8 * line;
                if (!clear(x, z, 7) || random() < 0.12) continue;
                propsForSlot(city, x, z);
                const height = 1 + Math.floor(4 * random());
                for (let i = 0; i < height; i++) {
                    const brand = pick(random, LINES);
                    yard.add({ x, z, chunk, y: i * TIER - 0.14, line: brand, colour: yard.shade(brand, random),
                        lod: city.quality === 'low' ? 'box' : 'mid', marks: line !== 1 });
                }
            }
        }
    };
    for (const z of [570, 599, 623]) row(-213, -165, z, 'southwest');
    for (const z of [532, 550, 618, 675, 710]) row(80, 212, z, 'south');
    for (const z of [660, 704, 746]) row(275, 360, z, 'wharf');
    for (const z of [572, 607, 697, 715]) row(465, 725, z, 'east');
    for (const z of [436, 488]) row(768, 946, z, 'depot');
    yard.build(city.root);
    decals.build(city.root);
}

function propsForSlot({ props }, x, z) {
    props.add(groundQuad(12.8, 2.73, x, -0.13, z), 0x20232b);
    props.add(groundQuad(0.2, 2.7, x + 6.56, -0.12, z), 0xd9b335);
}

function wharf(city, clear, board) {
    const { props, lit, glows } = city;
    // Keep views of the wheel open on the western approach and the ferry side.
    const base = new Frame(-99, 710, 0.63);
    const turn = observationWheel(city, base);
    board(base, 0, 0, 5, 8.29, 21);
    board(new Frame(-99, 710, 0.63 + Math.PI), 0, 0, 5, 8.29, 21);
    for (const side of [-1, 1]) {
        for (let k = -4; k <= 4; k++) {
            const p = base.p(k * 8, 0, side * 19);
            base.cylinder(props, 0.14, 0.12, 4.7, k * 8, -0.16, side * 19, SLATE);
            base.cylinder(lit, 0.34, 0.28, 0.7, k * 8, 4.45, side * 19, 0xffc7a2, { gain: 3.2 });
            city.pools.add(p.x, -0.12, p.z, 7, k % 2 ? 0x45bcff : 0xf32982, 0.68);
        }
    }
    for (const [x, z, yaw] of [[-190, 533, -Math.PI / 2], [110, 585, 0], [177, 582, Math.PI / 2],
        [-82, 535, Math.PI], [8, 532, Math.PI], [-15, 601, 0], [6, 683, Math.PI / 2]]) {
        if (!clear(x, z, 29)) continue;
        warehouse(city, new Frame(x, z, yaw), board, x > 0 ? 2 : 3);
    }
    // Warm high-mast lights in the container yard, with a triangular braced crown.
    for (const x of [-280, -164, -46, 70, 166, 313, 411, 526, 733, 910, 1030]) {
        for (const z of [507, 649, 732]) {
            if (!clear(x, z, 4)) continue;
            props.cylinder(0.37, 0.25, 25, x, -0.2, z, WHITE, { open: true }, 6);
            props.box(6, 0.32, 2, x, 24.7, z, 0, SLATE);
            for (const side of [-1, 1]) {
                props.rod({ x, y: 21, z }, { x: x + side * 2.6, y: 24.7, z }, 0.1, WHITE);
                lit.box(2.4, 0.61, 2.2, x + side * 1.6, 24.5, z, 0, WARM, { gain: 4.8 });
            }
            glows.add(x, 24, z, 13, WARM);
            city.pools.add(x, -0.11, z, 29, WARM, 0.48);
        }
    }
    return turn;
}

export function warehouse({ props, lit }, f, board, company = 1) {
    f.box(props, 44, 13, 30, 0, 6.24, 0, 0x8f94aa, { shade: 0.4 });
    f.box(props, 45, 0.55, 31, 0, 12.9, 0, SLATE);
    f.box(props, 44.2, 1.55, 30.2, 0, 1, 0, 0x20477a);
    f.box(props, 44.5, 0.44, 5.2, 0, 6.55, 16, SLATE);
    f.box(lit, 42, 0.17, 0.1, 0, 6.5, 18.65, WARM, { gain: 2.1 });
    board(f, company, 0, 9.9, 15.36, 21);
    for (const x of [-16, -8, 0, 8, 16]) {
        f.box(props, 6.7, 5.9, 0.16, x, 2.9, 15.1, 0x222334);
        f.box(props, 5.9, 5, 0.16, x, 3.1, 15.23, 0x5d6372);
        f.box(lit, 5.5, 0.63, 0.1, x, 4.5, 15.33, 0xffde9c, { gain: 1.55 });
        f.box(lit, 6.5, 1.4, 0.17, x, 9.6, -15.02, 0xffe6bb);
    }
    for (const side of [-1, 1]) for (let z = -12; z < 14; z += 5) {
        f.box(lit, 0.16, 1.4, 4.25, side * 22, 9.6, z, 0x9fe0ff);
    }
}

export function buildPort(city, paths, clear) {
    const signs = lettering(city);
    const sea = coast(city);
    const wheel = wharf(city, clear, signs.board);
    containerStacks(city, clear);
    buildEast(city, paths, clear, signs.board, warehouse);
    const wind = turbines(city, [[1232, -431], [1255, -278], [1185, -101], [1246, 71], [1187, 246],
        [1270, 399], [1171, 546], [965, 958], [706, 1037], [437, 972], [-214, 996], [-44, 1090]]);
    signs.build();
    return dt => { wheel(dt); wind(dt); sea(dt); };
}
