// Sky Park – four open storeys on the eastern waterfront. Both lanes of each switchback are driveable.
// Teal arrows climb to the roof, amber arrows lead out. All deck and ramp dimensions are shared with collision.
import * as THREE from 'three';
import { mergeGeometries, metricUVs, canvasTexture, rng } from '../../render/kit.js';
import { LIGHT_PRESETS } from '../../render/lights.js';
import { buildParkedCars } from '../props.js';
import { Batch, groundQuad, propsMaterial } from './city-kit.js';
import { parkingSurface, WEST, EAST, NORTH, SOUTH, HEIGHT, START, END, HALF_WIDTH, RAMPS, rise } from './tokyo-levels.js';

const UP = 0x18ffcb, DOWN = 0xffaa26, PINK = 0xff287f, WHITE = 0xc3eeff;
const LEVELS = [0x00d3f0, 0x966dff, 0xff773f, PINK];
const STEEL = 0x475161, NAVY = 0x252b40, CEMENT = 0x8e94a1;
const PI = Math.PI;
const TOP = 0.024;

export function build(ctx) {
    const { root, quality, materials } = ctx;
    const surface = parkingSurface(ctx.colliders);
    const kit = {
        ctx, floors: surface.floors, random: rng(408), pavement: [], props: new Batch(),
        lit: new Batch(), paint: new Batch(), parking: [], signs: signs(root),
    };
    for (let level = 0; level < 4; level++) {
        const y = level * HEIGHT;
        slabs(kit, level);
        perimeter(kit, level);
        bays(kit, level);
        if (level < 3) ceiling(kit, level);
        else rooftop(kit, y);
    }
    for (const ramp of RAMPS) buildRamp(kit, ramp);
    route(kit);
    entrance(kit);
    kit.signs.finish();
    const deck = new THREE.Mesh(mergeGeometries(kit.pavement), materials.concrete({ color: 0xe9f1ff, wet: 0.76, scale: 8 }));
    deck.name = 'Sky Park / concrete';
    root.add(deck);
    root.add(kit.props.build(propsMaterial(quality)));
    root.add(kit.paint.build(new THREE.MeshBasicMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })));
    root.add(kit.lit.build(new THREE.MeshBasicMaterial({ vertexColors: true })));
    buildParkedCars(root, kit.parking, kit.random, { materials });
    return surface;
}

/** Slabs stop exactly at the shafts. The south ramp has flat through lanes beneath it and on the roof. */
function slabs({ pavement }, level) {
    function slab(x1, x2, z1, z2) {
        const deck = new THREE.BoxGeometry(x2 - x1, 0.32, z2 - z1);
        pavement.push(metricUVs(deck.translate((x1 + x2) / 2, level * HEIGHT - 0.16 + TOP, (z1 + z2) / 2)));
    }
    slab(WEST, START, NORTH, SOUTH);
    slab(END, EAST, NORTH, SOUTH);
    slab(START, END, NORTH, 114);
    slab(START, END, 132, 168);
    if (level === 0 || level === 3) slab(START, END, 168, 186);
    slab(START, END, 186, SOUTH);
}

/** Guard rail around the building, open at ground level on the west side. */
function perimeter({ props, lit }, level) {
    const y = level * HEIGHT;
    const rail = (x, z, width, yaw) => {
        props.box(width, 0.81, 0.52, x, y + 0.405, z, yaw, CEMENT, { shade: 0.35 });
        props.box(width, 0.075, 0.08, x, y + 1.18, z, yaw, STEEL, { metal: 0.52 });
        lit.box(width, 0.062, 0.54, x, y + 0.78, z, yaw, LEVELS[level], { gain: 1.5 });
        lit.box(width, 0.09, 0.55, x, y - 0.14, z, yaw, LEVELS[level], { gain: 2 });
        const n = Math.round(width / 4.5);
        for (let i = 0; i < n; i++) {
            const offset = ((i + 0.5) / n - 0.5) * width;
            props.box(0.06, 0.39, 0.06, x + Math.cos(yaw) * offset, y + 0.99, z - Math.sin(yaw) * offset, yaw, STEEL);
        }
    };
    for (const z of [NORTH, SOUTH]) rail(240, z, EAST - WEST, 0);
    rail(EAST, 150, SOUTH - NORTH, PI / 2);
    if (level) rail(WEST, 150, SOUTH - NORTH, PI / 2);
    else for (const z of [125.5, 174.5]) rail(WEST, z, 27, PI / 2);
    // Guard both edges of an open shaft, including where the next ramp is several metres below the flat slab.
    for (const z of [114, 132, 168, 186]) {
        props.box(50.4, 0.91, 0.53, 190, y + 0.455, z, 0, CEMENT, { shade: 0.45 });
        lit.box(50.4, 0.064, 0.54, 190, y + 0.89, z, 0, LEVELS[level], { gain: 1.9 });
    }
}

/** Bend a strip using the exact same cubic as the suspension. Smooth normals where the road meets the flat. */
function bend(g, ramp) {
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
        const x = p.getX(i);
        const h = ramp.dir > 0 ? rise(x) : HEIGHT - rise(x);
        p.setY(i, p.getY(i) + TOP + HEIGHT * ramp.from + h);
    }
    g.computeVertexNormals();
    return g;
}

function buildRamp(kit, ramp) {
    const { ctx, props, pavement, lit, paint, signs } = kit;
    const { from, z, dir } = ramp;
    const length = END - START;
    const strip = (h, d, offset, side) => bend(new THREE.BoxGeometry(length, h, d, 40).translate(190, offset, z + side), ramp);
    pavement.push(metricUVs(strip(0.32, HALF_WIDTH * 2, -0.16, 0)));
    for (const s of [-1, 1]) {
        const color = s * dir < 0 ? UP : DOWN;
        props.add(strip(1.02, 0.49, 0.51, s * HALF_WIDTH), CEMENT, { shade: 0.36 });
        lit.add(strip(0.11, 0.55, 1.03, s * HALF_WIDTH), color, { gain: 2.8 });
        paint.add(strip(0.004, 0.21, 0.002, s * 8.2), color, { gain: 0.58 });
        for (let x = START + 2.5; x < END; x += 5) {
            const h = (dir > 0 ? rise(x) : HEIGHT - rise(x)) + TOP + HEIGHT * from;
            const y = h + 1.2;
            const edge = z + s * 8.98;
            lit.box(0.25, 0.23, 0.19, x, y, edge, 0, color, { gain: 4.2 });
            ctx.glows.add(x, y, edge, 1.8, color);
            if ((x - START) % 10 < 5) ctx.lights.add({ ...LIGHT_PRESETS.neon, x, y, z: edge, color, dir: { x: 0, y: -0.4, z: -s } });
        }
    }
    for (let i = 0; i < 10; i++) {
        const x = START + 2.5 + i * 5;
        paint.add(bend(groundQuad(2.7, 0.18, x, 0.005, z), ramp), WHITE, { gain: 0.6 });
        for (const s of [-1, 1]) {
            if (i % 2 === 0) chevron(kit, x, z + s * 4.4, -s * PI / 2, 0, s * dir < 0 ? UP : DOWN, ramp);
        }
    }
    // A solid end wall protects the blind face of each opening on the other level.
    for (const ascending of [true, false]) {
        const side = ascending ? -dir : dir;
        const open = side < 0 ? START : END;
        const closed = side < 0 ? END : START;
        const y = HEIGHT * (ascending ? from : from + 1);
        const yaw = side * PI / 2;
        props.box(0.54, 1.12, HALF_WIDTH * 2, closed, y + 0.56, z, 0, 0x696b76, { shade: 0.55 });
        lit.box(0.57, 0.11, HALF_WIDTH * 2, closed, y + 1.06, z, 0, 0xff284f, { gain: 2 });
        signs.add(closed - side * 0.29, y + 0.61, z, -yaw, 7.6, 0.87, '×    NO ENTRY    ×', '#ff4051');
        const color = ascending ? UP : DOWN;
        const label = ascending ? '▲  ' + (from + 2) + 'F   /   UP' : '▼  ' + (from + 1) + 'F   /   DOWN';
        props.box(0.42, 0.92, HALF_WIDTH * 2, open, y + 3.86, z, 0, NAVY);
        signs.add(open + side * 0.23, y + 3.86, z, yaw, 7.4, 0.88, label, ascending ? '#39ffcc' : '#ffae34');
        const onward = ascending ? (from === 0 ? '◀   1F   /   EXIT' : '◀   ' + from + 'F   /   DOWN')
            : (from === 2 ? '4F   /   ROOF' : (from + 3) + 'F   /   UP   ▶');
        signs.add(open - side * 0.23, y + 3.86, z, -yaw, 7.4, 0.88, onward, ascending ? '#ffae34' : '#39ffcc');
        for (const s of [-1, 1]) {
            const pz = z + s * HALF_WIDTH;
            props.box(0.51, 4.4, 0.51, open, y + 2.2, pz, 0, NAVY);
            lit.box(0.55, 3.4, 0.55, open, y + 1.75, pz, 0, color, { gain: 1.9 });
            lit.box(0.45, 0.11, 5, open, y + 3.85, z + s * 6.35, 0, color, { gain: 2.5 });
        }
        ctx.pools.add(open + side * 4, y, z, 6, color, 0.32);
    }
}

function chevron({ paint }, x, z, yaw, y, color, ramp = null) {
    for (const side of [-1, 1]) {
        const g = groundQuad(1.93, 0.39, side * 0.76, 0.005, 0, side * 0.61);
        g.rotateY(yaw).translate(x, y, z);
        paint.add(ramp ? bend(g, ramp) : g.translate(0, TOP, 0), color, { gain: 0.7 });
    }
}

function route(kit) {
    // Coloured chevrons around the two wide switchbacks. Offset lanes lead down the same ramps in reverse.
    for (let i = 0; i <= 8; i++) {
        const theta = PI * i / 8;
        for (const ascent of [true, false]) {
            const color = ascent ? UP : DOWN;
            const radius = ascent ? 31 : 23;
            const yaw = ascent ? 0 : PI;
            chevron(kit, END + radius * Math.sin(theta), 150 - radius * Math.cos(theta), PI / 2 - theta + yaw, HEIGHT, color);
            chevron(kit, START - radius * Math.sin(theta), 150 + radius * Math.cos(theta), -PI / 2 - theta + yaw, 2 * HEIGHT, color);
        }
    }
    for (const [x, z, yaw] of [[139, 146, 1.25], [146, 141, 0.47], [148, 134, 0.3], [152, 126, 0.87], [159, 120, PI / 2]]) chevron(kit, x, z, yaw, 0, UP);
    for (const [x, z, yaw] of [[159, 128, -1.32], [155, 136, -0.33], [153, 146, -0.32], [147, 153, -1.08], [138, 155, -PI / 2]]) chevron(kit, x, z, yaw, 0, DOWN);
    for (const [x, z, yaw] of [[222, 119, PI / 2], [230, 120, 1.2], [238, 124, 0.97], [245, 131, 0.72], [251, 137, 0.94]]) chevron(kit, x, z, yaw, 15, UP);
    for (const [x, z, yaw] of [[249, 146, -2.12], [240, 139, -2.26], [231, 132, -2.14], [222, 128, -PI / 2]]) chevron(kit, x, z, yaw, 15, DOWN);
}

/** One atlas for the illuminated wayfinding system, including the two facades and the ramp gates. */
function signs(root) {
    const panels = [];
    const cache = new Map();
    const texture = canvasTexture(2048, 2048, () => {});
    const g = texture.image.getContext('2d');
    function add(x, y, z, yaw, width, height, label, color) {
        const key = label + color;
        if (!cache.has(key)) {
            const n = cache.size;
            cache.set(key, n);
            g.save();
            g.translate(n % 4 * 512, Math.floor(n / 4) * 128);
            g.fillStyle = '#091125';
            g.fillRect(0, 0, 512, 128);
            g.fillStyle = color;
            g.fillRect(8, 7, 496, 5);
            g.fillRect(8, 116, 496, 5);
            g.textAlign = 'center';
            g.textBaseline = 'middle';
            g.font = '900 88px "Yu Gothic", Arial, sans-serif';
            const stretch = Math.max(0.65, 4 * height / width);
            g.translate(256, 68);
            g.scale(stretch, 1);
            g.fillText(label, 0, 0, 464 / stretch);
            g.restore();
        }
        const index = cache.get(key);
        const panel = new THREE.PlaneGeometry(width, height).rotateY(yaw).translate(x, y, z);
        const uv = panel.attributes.uv;
        for (let i = 0; i < uv.count; i++) {
            const u = (index % 4 + 0.006 + uv.getX(i) * 0.988) / 4;
            const v = 1 - (Math.floor(index / 4) + 0.018 + (1 - uv.getY(i)) * 0.964) / 16;
            uv.setXY(i, u, v);
        }
        panels.push(panel);
    }
    function finish() {
        root.add(new THREE.Mesh(mergeGeometries(panels),
            new THREE.MeshBasicMaterial({ map: texture, color: new THREE.Color(1.7, 1.7, 1.7) })));
    }
    return { add, finish };
}

function entrance({ ctx, props, lit, signs, paint }) {
    // Tall piers either side of the open portal, neon fins carry up to the roof.
    for (const z of [119, 181]) {
        props.box(1.19, 19.2, 9.2, WEST, 9.6, z, 0, NAVY);
        ctx.colliders.addBox(WEST, z, 0.6, 4.6);
        for (const side of [-1, 1]) {
            lit.box(0.19, 19.2, 0.19, WEST - 0.61, 9.6, z + side * 4.48, 0, PINK, { gain: 3 });
            ctx.lights.add({ ...LIGHT_PRESETS.neon, color: PINK, x: WEST - 1, y: 4, z: z + side * 4, dir: { x: -1, y: -0.5, z: 0 } });
        }
        signs.add(WEST - 0.61, 15.1, z, -PI / 2, 7.1, 7, 'P', '#ffffff');
        signs.add(WEST - 0.61, 9.3, z, -PI / 2, 7.1, 2.8, '24 H', '#39ffcc');
        signs.add(WEST - 0.61, 5.2, z, -PI / 2, 7.1, 3.2, '空', '#39ffcc');
    }
    for (const [x, yaw, label] of [[WEST, -PI / 2, 'SKY PARK   /   東京湾'], [EAST, PI / 2, 'SKY PARK   /   24 H']]) {
        props.box(0.66, 3.82, 27, x, 12.64, 150, 0, NAVY);
        signs.add(x + Math.sin(yaw) * 0.35, 12.64, 150, yaw, 26.4, 3.72, label, '#ff5593');
    }
    for (const side of [-1, 1]) {
        const z = 150 + side * 5.5;
        const color = side < 0 ? UP : DOWN;
        props.box(0.55, 1.21, 10.96, WEST, 3.94, z, 0, NAVY);
        signs.add(WEST - 0.3, 3.94, z, -PI / 2, 10, 1.18, side < 0 ? '入庫   /   IN' : '出庫   /   OUT', side < 0 ? '#39ffcc' : '#ffae34');
        signs.add(WEST + 0.3, 3.94, z, PI / 2, 10, 1.18, side < 0 ? 'IN' : '▼    EXIT', side < 0 ? '#39ffcc' : '#ffae34');
        lit.box(0.61, 0.14, 10.9, WEST, 3.31, z, 0, color, { gain: 2.6 });
        lit.box(0.61, 3.35, 0.32, WEST, 1.68, 150 + side * 11.1, 0, color, { gain: 2.6 });
        ctx.pools.add(WEST, 0, z, 8, color, 0.4);
        for (let k = -4; k <= 4; k++) paint.add(groundQuad(1.65, 0.29, WEST + 1.4, TOP + 0.005, z + k, 0.5), color, { gain: 0.5 });
    }
    for (let level = 0; level < 3; level++) {
        const y = HEIGHT * level;
        const x = level === 1 ? 215 : 165;
        const yaw = level === 1 ? PI / 2 : -PI / 2;
        props.box(0.33, 1.03, 11, x, y + 3.92, 150, 0, NAVY);
        signs.add(x + Math.sin(yaw) * 0.19, y + 3.92, 150, yaw, 10.9, 1.01, '◀   ' + (level + 2) + 'F   /   UP', '#39ffcc');
        signs.add(x - Math.sin(yaw) * 0.19, y + 3.92, 150, -yaw, 10.9, 1.01, (level + 1) + 'F   /   EXIT', '#ffae34');
    }
}

/** Long open aisles, painted parking bays and the two rows of structural posts. */
function bays({ ctx, floors, props, lit, paint, parking, signs }, level) {
    const y = level * HEIGHT;
    const accent = LEVELS[level];
    for (const side of [-1, 1]) {
        const z = 150 + side * 34;
        for (let i = 0; i <= 25; i++) {
            const x = 256 + i * 3.4;
            paint.add(groundQuad(0.116, 6.35, x, y + TOP + 0.003, z), WHITE, { gain: 0.39 });
            if (i === 25) continue;
            paint.add(groundQuad(0.75, 0.13, x + 0.385, y + TOP + 0.003, z - side * 3.11), WHITE, { gain: 0.39 });
            paint.add(groundQuad(1.65, 0.34, x + 1.7, y + TOP + 0.003, z + side * 2.15), accent, { gain: 0.76 });
            if ((i + level * 2 + side) % 10 !== 1) continue;
            parking.push({ x: x + 1.7, y: y + TOP, z, yaw: side < 0 ? 0 : PI });
            floors[level].addBox(x + 1.7, z, 0.96, 2.15);
        }
        // Each pillar is visible from both aisles. On the roof, the whole inner skid pad is unobstructed.
        if (level === 3) continue;
        for (const x of [264, 304, 338]) {
            const pz = 150 + side * 24;
            floors[level].addBox(x, pz, 0.92, 0.92);
            props.box(1.55, 4.82, 1.55, x, y + 2.4, pz, 0, CEMENT, { shade: 0.44 });
            props.box(1.82, 0.66, 1.82, x, y + 0.33, pz, 0, 0xf8a827);
            props.box(1.64, 0.57, 1.64, x, y + 1.08, pz, 0, accent);
            lit.box(1.67, 0.08, 1.67, x, y + 1.38, pz, 0, accent, { gain: 2.9 });
            for (const dir of [-1, 1]) signs.add(x + dir * 0.79, y + 2.62, pz, dir * PI / 2, 1.51, 1.78, (level + 1) + 'F', '#ebfaff');
        }
    }
    // A broad lane through the open hall, with an intersecting central line in the eastern half.
    for (let k = 0; k < 15; k++) {
        if (level === 3 && k > 6) break;
        paint.add(groundQuad(6.7, 0.16, 173 + k * 11, y + TOP + 0.003, 150), WHITE, { gain: 0.42 });
    }
}

function ceiling({ ctx, props, lit }, level) {
    const y = HEIGHT * level;
    const accent = LEVELS[level];
    for (const x of [141, 160, 181, 202, 223, 244, 265, 286, 307, 328, 344]) {
        const split = x > START && x < END;
        props.box(0.72, 0.46, split ? 36 : 76, x, y + 4.51, 150, 0, 0x696e79, { shade: 0.56 });
        for (const z of split ? [140, 160] : [123, 141, 159, 177]) {
            const color = z === 141 || z === 159 ? WHITE : accent;
            props.box(0.56, 0.12, 6.35, x, y + 4.21, z, 0, NAVY);
            for (const side of [-1, 1]) lit.box(0.101, 0.09, 6.11, x + 0.146 * side, y + 4.116, z, 0, color, { gain: 4.5 });
            ctx.glows.add(x, y + 4.05, z, 3.8, color);
            ctx.pools.add(x, y, z, 9.2, color, 0.17);
            ctx.lights.add({ ...LIGHT_PRESETS.tube, x, y: y + 4.06, z, color, intensity: 95 });
        }
    }
    // Sprinkler mains and continuous lights make speed and the direction of the aisle legible.
    for (const z of [135, 165]) {
        props.box(215, 0.13, 0.13, 240, y + 4.03, z, 0, 0xe43937);
        lit.box(215, 0.076, 0.086, 240, y + 4.06, z + 0.29, 0, accent, { gain: 1.9 });
    }
}

function rooftop({ ctx, props, lit, paint, signs, random }, y) {
    // Two linked circles, tyre rubber and the broken radial ticks of the rooftop practice pad.
    for (const x of [268, 308]) {
        const color = x === 268 ? UP : PINK;
        const ring = (radius, width, start, span, c, gain) => {
            const g = new THREE.RingGeometry(radius, radius + width, Math.ceil(20 * span), 1, start, span);
            paint.add(g.rotateX(-PI / 2).translate(x, y + TOP + 0.004, 150), c, { gain });
        };
        ring(18.9, 0.22, 0, 2 * PI, color, 0.68);
        ring(3.2, 0.16, 0, 2 * PI, WHITE, 0.42);
        for (let i = 0; i < 32; i++) ring(18.22, 0.33, i * PI / 16, 0.1, WHITE, 0.45);
        for (let i = 0; i < 7; i++) {
            const radius = 11 + random() * 5;
            const start = PI * random() * 2;
            const arc = 0.6 + random() * 2;
            for (const offset of [0, 1.5]) ring(radius + offset, 0.19, start, arc, 0x21222c, 1);
        }
    }
    for (const z of [NORTH, SOUTH]) {
        for (const x of [142, 223, 258, 298, 339]) {
            const color = x === 298 ? PINK : WHITE;
            props.cylinder(0.18, 0.09, 8.4, x, y, z, STEEL);
            props.box(4.4, 0.54, 0.75, x, y + 8.3, z, 0, NAVY);
            lit.box(4.3, 0.23, 0.78, x, y + 8.05, z, 0, color, { gain: 7 });
            ctx.glows.add(x, y + 8, z, 6.2, color);
            ctx.lights.add({ ...LIGHT_PRESETS.led, color, x, y: y + 8, z, dir: { x: 0, y: -1, z: z < 150 ? 0.87 : -0.87 } });
            ctx.pools.add(x, y, z < 150 ? z + 7 : z - 7, 12, color, 0.21);
        }
        for (let x = 238; x < 340; x += 11) {
            props.box(6.8, 0.98, 0.17, x, y + 1.15, z, 0, NAVY);
            signs.add(x, y + 1.15, z + (z < 150 ? 0.1 : -0.1), z < 150 ? 0 : PI, 6.58, 0.93, 'SKY  /  04', '#ff5593');
        }
    }
    for (const z of [138, 162]) props.box(0.47, 7, 0.45, EAST, y + 3.5, z, 0, STEEL);
    props.box(0.55, 4.7, 28, EAST, y + 5.9, 150, 0, NAVY);
    signs.add(EAST - 0.29, y + 5.9, 150, -PI / 2, 27.8, 4.55, '夜走   /   SKY  04', '#ff438a');
    signs.add(EAST + 0.29, y + 5.9, 150, PI / 2, 27.8, 4.55, 'SKY PARK   /   東京湾', '#ff5593');
}
