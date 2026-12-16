// Hikari Airfield — a disused runway and a long practice apron. Taxiway lights turn amber on the outside
// of the sweeps. The small passenger jets, hangars and control tower are all built in local metre frames.
import * as THREE from 'three';
import { canvasTexture } from '../../render/kit.js';
import { buildLamps, buildParkedCars, buildSkyline } from '../props.js';
import { buildCones } from '../road.js';
import { Batch, Frame, groundQuad, propsMaterial } from './city-kit.js';
import { circuit, ground, trackFrame } from './circuit.js';

const BLUE = 0x318dff;
const MINT = 0x29ffe5;
const STEEL = 0x99a9b5;

export function build(ctx) {
    const { root, materials, quality, glows } = ctx;
    const c = circuit(ctx, { accent: MINT, rail: 0xe7ecff, wetness: 0.6, puddles: 0.18,
        markings: { centre: 'white', width: 0.36, lanes: 1, seed: 47 } });
    ground(ctx, materials.concrete({ color: 0x969da4, wet: 0.32 }));
    runway(ctx, c);
    const radar = tower(ctx, c, 82, -145);
    for (const x of [-159, -95, -31, 33, 155]) hangar(ctx, c, new Frame(x, -166, 0));
    for (const z of [-75, -16, 43, 102]) hangar(ctx, c, new Frame(-237, z, Math.PI / 2));
    for (const x of [-125, -64, 0, 68]) hangar(ctx, c, new Frame(x, 178, Math.PI));
    for (const [x, z, dir] of [[-98, -48, 0.72], [85, -36, -0.5], [236, 0, -0.9], [-120, 21, 1.8]]) {
        jet(ctx, c, new Frame(x, z, dir));
    }
    const parking = [];
    for (let x = -148; x < -55; x += 3.2) {
        if (ctx.random() < 0.65) parking.push({ x, y: 0, z: -129, yaw: ctx.random() < 0.5 ? 0 : Math.PI });
    }
    buildParkedCars(root, parking, ctx.random, { materials });
    buildSkyline(root, glows, { materials, inner: 315, outer: 490, maxHeight: 75, count: quality === 'low' ? 40 : 88 });
    c.finish();
    return {
        flatY: 0,
        update(dt) {
            c.wet.update(dt);
            radar.rotation.y += dt * 0.64;
        },
    };
}

function runway(ctx, { props, lit, wet }) {
    const { course, root, glows, materials, lights, pools } = ctx;
    const edge = course.width / 2;
    const lamps = [];
    const cones = [];
    const count = Math.round(course.length / 7);
    for (let i = 0; i < count; i++) {
        const s = ((i + 0.5) / count) * course.length;
        const f = trackFrame(course, s);
        const turn = course.at(s).k;
        for (const side of [-1, 1]) {
            const color = side * turn < -0.004 ? 0xffae35 : BLUE;
            const p = f.p(side * (edge + 0.12), 0.16, 0);
            props.cylinder(0.16, 0.1, 0.12, p.x, 0, p.z, 0xffb514, {}, 6);
            lit.cylinder(0.081, 0.075, 0.11, p.x, 0.12, p.z, color, { gain: 9 }, 6);
            glows.add(p.x, 0.23, p.z, 2.4, color);
            pools.add(p.x, 0, p.z, 1.8, color, 0.42);
            wet.reflect(p.x, p.z, 0.7, color, 0.61, 0.8);
            if (i % 5 === 0 && (i % 2 ? 1 : -1) === side) {
                const base = f.p(side * (edge + 4), 0, 0);
                lamps.push({ ...base, yaw: f.yaw - side * Math.PI / 2 });
                const head = f.p(side * (edge + 1), 0, 0);
                wet.reflect(head.x, head.z, 12, 0xe2f3ff, 1.5, 0.9, { reach: 1.9 });
            }
            if (side * turn > 0.015 && i % 2 === 0) cones.push(f.p(side * (edge - 0.32), 0.02, 0));
        }
    }
    buildLamps(root, lamps, glows, pools, { preset: 'led', height: 12, arm: 3, pool: 14, colour: 0xe2f3ff, lights, materials });
    buildCones(root, cones, { materials });
    // Paired threshold stripes and runway designation, just beyond the start.
    const paint = new Batch();
    const start = course.at(0);
    for (const side of [-1, 1]) {
        for (let k = 0; k < 5; k++) paint.add(groundQuad(13, 0.82, start.x + 14, 0.034, start.z + side * (2.1 + k * 1.43)), 0xe3e5e9);
        for (const d of [52, 94, 122]) paint.add(groundQuad(11, 1.3, start.x + d, 0.034, start.z + side * 6.4), 0xe3e5e9);
    }
    root.add(paint.build(propsMaterial(ctx.quality, { polygonOffset: 3 })));
    const map = canvasTexture(512, 512, (g, w, h) => {
        g.font = '900 400px sans-serif';
        g.textAlign = 'center';
        g.fillStyle = '#e3e5e9';
        g.fillText('0 9', w / 2, h * 0.84, w);
    });
    const designation = new THREE.Mesh(groundQuad(10, 11, start.x + 32, 0.035, start.z, -Math.PI / 2),
        new THREE.MeshLambertMaterial({ map, alphaTest: 0.45, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
    root.add(designation);
}

function hangar(ctx, { props, lit }, f) {
    f.box(props, 53, 12, 32, 0, 5.94, 0, STEEL, { shade: 0.5, metal: 0.3 });
    f.box(props, 54, 0.64, 33, 0, 12, 0, 0x343f52);
    f.box(props, 45, 9.5, 0.24, 0, 4.7, 16, 0x344060);
    for (let i = -4; i <= 4; i++) {
        f.box(props, 0.15, 9.6, 0.22, i * 5, 4.8, 16.2, 0x92a3b8);
        f.box(lit, 4.2, 0.8, 0.18, i * 5, 10.6, 16.1, 0xadddff, { gain: 0.42 + ctx.random() * 1.7 });
        if (ctx.quality !== 'low') {
            for (const y of [2.4, 4.8, 7.2]) f.box(props, 4.95, 0.1, 0.1, i * 5, y, 16.14, 0x202431);
        }
    }
    for (const side of [-1, 1]) {
        f.box(lit, 0.35, 10.6, 0.24, side * 23.5, 5.46, 16.1, MINT, { gain: 2 });
        const p = f.p(side * 23.5, 5.46, 16.3);
        ctx.glows.add(p.x, p.y, p.z, 5, MINT);
        ctx.pools.add(p.x, 0, p.z, 7, MINT, 0.28);
    }
}

function tower(ctx, { props, lit }, x, z) {
    props.cylinder(5.4, 3.8, 32, x, -0.1, z, STEEL, { shade: 0.45 }, 10);
    for (let y = 8; y <= 28; y += 6) props.cylinder(5.1, 5.1, 0.45, x, y, z, 0x455572, {}, 10);
    props.cylinder(4.4, 10, 5, x, 31, z, STEEL, {}, 12);
    props.cylinder(10, 10, 1.2, x, 36, z, 0x24283a, {}, 12);
    lit.cylinder(8.7, 10, 3.6, x, 37, z, 0x80eaff, { gain: 1.6 }, 12);
    for (let i = 0; i < 12; i++) {
        const t = i * Math.PI / 6;
        const f = new Frame(x, z, t);
        f.rod(props, [0, 37, 8.7], [0, 40.6, 10], 0.18, 0x303445);
        if (i % 3 === 0) {
            const p = f.p(0, 42, 9);
            ctx.glows.add(p.x, p.y, p.z, 3.5, 0xff284f);
        }
    }
    props.cylinder(10.6, 10.6, 1, x, 40.6, z, 0x24283a, {}, 12);
    lit.cylinder(10.7, 10.7, 0.25, x, 41.6, z, MINT, { gain: 3 }, 12);
    props.cylinder(0.37, 0.37, 4, x, 41.8, z, 0x9ca7b7);
    // Groups retain automatic transform updates while the world freezes static mesh matrices.
    const pivot = new THREE.Group();
    const radar = new Batch();
    radar.box(9, 2.4, 1, 0, 0, 0, 0, 0xf0f0ef);
    for (const side of [-1, 1]) radar.box(1.2, 2.45, 1.1, side * 3.1, 0, 0, 0, 0xd83922);
    pivot.add(radar.build(propsMaterial(ctx.quality)));
    pivot.position.set(x, 46, z);
    ctx.root.add(pivot);
    return pivot;
}

function jet(ctx, { props, lit }, f) {
    const paint = 0xe1e7f2;
    const body = [[0, -19], [0.85, -15], [1.9, -9], [1.9, 10], [1.66, 12], [1.05, 14], [0, 15.4]];
    const hull = new THREE.LatheGeometry(body.map(([r, z]) => new THREE.Vector2(r, z)), 14);
    props.add(f.put(hull.rotateX(Math.PI / 2).translate(0, 3.75, 0)), paint, { rough: 0.3 });
    const fin = (points, thickness) => new THREE.ExtrudeGeometry(new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y))),
        { depth: thickness, bevelEnabled: false });
    props.add(f.put(fin([[-18, 4], [-17, 11], [-15.5, 11], [-10, 4]], 0.36).rotateY(-Math.PI / 2).translate(0.18, 0, 0)), BLUE);
    for (const side of [-1, 1]) {
        const wing = (length, y, z) => {
            const outline = [[0, -3], [length * side, 4], [length * side, 5.3], [0, 2]];
            props.add(f.put(fin(outline, 0.28).rotateX(-Math.PI / 2).translate(0, y, z)), paint);
        };
        wing(16, 3, 0);
        wing(6, 4.2, -11.8);
        const p = f.p(side * 16, 3.2, -4.5);
        ctx.glows.add(p.x, p.y, p.z, 2.1, side === 1 ? 0xff2828 : MINT);
        const engine = new THREE.CylinderGeometry(1.04, 0.86, 3.4, 12).rotateX(Math.PI / 2);
        props.add(f.put(engine.translate(side * 6.2, 1.85, 0.5)), BLUE);
        f.rod(props, [side * 6.2, 1.85, 0], [side * 5.5, 3.15, -1.2], 0.3, STEEL);
        props.add(f.put(new THREE.CircleGeometry(0.89, 12).translate(side * 6.2, 1.85, 2.22)), 0x141a20);
        for (const [x, z] of [[0.38, 9], [2, -2.7]]) {
            f.cylinder(props, 0.12, 0.12, 2.8, side * x, 0.6, z, 0x787d81);
            f.box(props, 0.44, 1.05, 1.05, side * x, 0.49, z, 0x171820);
        }
        for (let i = -9; i <= 10; i++) f.box(lit, 0.1, 0.46, 0.34, side * 1.84, 4.27, i, 0xffcb84, { gain: 2.2 });
        f.box(props, 0.4, 0.7, 1.5, side * 1.11, 4.64, 12.9, 0x142230, {}, -side * 0.62);
    }
}
