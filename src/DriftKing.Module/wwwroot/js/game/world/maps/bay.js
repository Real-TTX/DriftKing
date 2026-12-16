// Shiosai-Brücke — two cable-stayed spans and a low, winding viaduct around an offshore wind farm.
// Pier tops, road shoulders, lamp feet, barriers and collision segments all follow the same vertical profile.
import * as THREE from 'three';
import { drawLast, mergeGeometries } from '../../render/kit.js';
import { buildLamps } from '../props.js';
import { bandGeometry, courseEdges, ribbonGeometry } from '../road.js';
import { Batch, Frame, propsMaterial } from './city-kit.js';
import { circuit, trackFrame } from './circuit.js';
import { buildWater, WaterStreaks } from './harbor-water.js';

const PEARL = 0xe7eeed;
const CORAL = 0xff5532;
const BEACON = 0xff3232;

export function build(ctx) {
    const { root, quality, palette } = ctx;
    const c = circuit(ctx, { accent: 0xffad39, rail: PEARL, wetness: 0.39,
        markings: { centre: 'yellow', centreStyle: 'double', wear: 0.14, seed: 35 } });
    const water = buildWater(root, quality, { x: 0, z: 0, y: 0, w: 3600, d: 3600, palette, colour: 0x173444 });
    // The tarmac and the cars see the same uninterrupted sunset as the sea.
    if (water.mesh.material.envMap) ctx.scene.environment = water.mesh.material.envMap;
    drawLast(water.mesh);
    const reflections = new WaterStreaks({ waterY: 0, minZ: -1600, fogFar: palette.fogFar });
    deck(ctx, c, reflections);
    for (const s of [86, 220]) bridgeTower(ctx, c, s);
    const rotors = windFarm(ctx, c, reflections);
    lighthouse(ctx, c, reflections, -41, 229);
    lighthouse(ctx, c, reflections, 395, -182);
    coast(ctx, c, reflections);
    reflections.build(root);
    c.finish();
    return {
        update(dt) {
            for (const pivot of rotors) pivot.rotation.z -= dt * 0.86;
            water.update(dt);
            reflections.update(dt);
            c.wet.update(dt);
        },
    };
}

function coast(ctx, { props, lit }, reflections) {
    // Low headlands with occasional clusters of warm lights along the shoreline.
    for (let i = 0; i < 80; i++) {
        const a = i * 2.4;
        const r = 1 + 0.27 * ctx.random();
        const x = Math.sin(a) * 655 * r;
        const z = Math.cos(a) * 545 * r;
        const peak = 48 + ctx.random() * 60 + Math.sin(5.5 * a) * 18;
        const rock = new THREE.IcosahedronGeometry(1, 2).scale(112, peak, 90);
        const p = rock.attributes.position;
        for (let n = 0; n < p.count; n++) {
            const u = p.getX(n), v = p.getZ(n);
            p.setY(n, p.getY(n) + 10 * Math.sin(u * 0.06 + v * 0.09) + 4 * Math.cos(v * 0.28));
        }
        rock.computeVertexNormals();
        props.add(rock.translate(x, -32, z), 0x496064, { shade: 0.22 });
        if (i % 4) continue;
        const f = new Frame(x, z, Math.atan2(-x, -z));
        f.box(props, 90, 2.4, 56, 0, 0.43, 95, 0x373746);
        for (let k = -5; k <= 5; k++) {
            const light = f.p(k * 8, 3 + ctx.random() * 4, 119);
            f.box(props, 7.7, light.y + 1.6, 12, k * 8, light.y / 2 + 1.9, 113, 0x665956);
            const color = ctx.random() > 0.3 ? 0xffc692 : 0xe9efff;
            lit.box(1.7, 0.9, 1.7, light.x, light.y, light.z, 0, color, { gain: 2 });
            ctx.glows.add(light.x, light.y, light.z, 4, color);
            if (k % 3 === 0) reflections.add(light.x, light.y, light.z, color);
        }
    }
}

function deck(ctx, { props, lit, wet }, reflections) {
    const { course, materials, lights, glows, root } = ctx;
    const half = course.width / 2;
    const sideEdge = half + 2.25;
    const edges = courseEdges(course, 2.25, { every: 1 });
    const concrete = materials.concrete({ color: 0xb6b8bf });
    const structure = [];
    for (const side of [-1, 1]) {
        const shoulder = [side * (half + 0.65), side * sideEdge].sort((a, b) => a - b);
        structure.push(ribbonGeometry(course, ...shoulder, { lift: 0, metric: true }));
        const fascia = side > 0 ? edges.left.slice().reverse() : edges.right;
        structure.push(bandGeometry(fascia, -1.6, 0));
        // A lit strip beneath the shoulder, visible from the other side of the bay.
        lit.add(bandGeometry(fascia, -0.5, -0.31), 0xff733b, { gain: 1.4 });
    }
    root.add(new THREE.Mesh(mergeGeometries(structure), concrete));
    const lamps = [];
    const count = Math.round(course.length / 32);
    for (let i = 0; i < count; i++) {
        const s = ((i + 0.5) / count) * course.length;
        const { y, index } = course.at(s);
        const f = trackFrame(course, s);
        const side = i % 2 ? -1 : 1;
        if (s < 22 || s > 284) {
            f.box(props, 17.4, 1.15, 2.4, 0, y - 1.86, 0, 0x9ea0a8);
            for (const x of [-5, 5]) {
                f.cylinder(props, 1.32, 1.24, y, x, -1.5, 0, 0xb0b0b0, { shade: 0.47 });
                f.cylinder(props, 1.9, 1.7, 1.2, x, -0.24, 0, 0x46465a);
            }
            const p = f.p(side * 8.5, y - 1, 0);
            reflections.add(p.x, p.y, p.z, 0xfe7339, { strength: 0.67 });
        }
        // Keep the cable anchors free. On grades, projecting a flat light pool would cut through the deck.
        if (s > 10 && s < 290) continue;
        lamps.push({ ...f.p(side * (half + 1.66), y, 0), yaw: f.yaw - side * Math.PI / 2 });
        if (Math.abs(course.slope[index]) < 0.005) {
            const head = f.p(side * (half - 0.7), y, 0);
            wet.reflect(head.x, head.z, 8.5, 0xffb36a, 1, 0.72, { roadY: y + 0.02 });
        }
    }
    buildLamps(root, lamps, glows, null, { height: 8.5, arm: 2.1, lights, materials, colour: 0xffb36a });
}

function bridgeTower(ctx, { props, lit, wet }, s) {
    const f = trackFrame(ctx.course, s);
    const { y } = ctx.course.at(s);
    const span = ctx.course.width / 2 + 2.5;
    f.box(props, 25, 2, 8, 0, y - 2, 0, 0xa2a3ae);
    for (const side of [-1, 1]) {
        const x = side * span;
        f.cylinder(props, 3.5, 2.5, y, x, -1.6, 0, 0xb2b4bc, { shade: 0.42 }, 12);
        f.box(props, 2.7, 53, 4, x, y + 25, 0, CORAL, { rough: 0.4, shade: 0.6 });
        f.box(props, 3.4, 4.8, 5, x, y + 1.1, 0, 0x46485a);
        f.box(lit, 0.16, 48, 4.1, side * (span - 1.35), y + 27, 0, 0xff8750, { gain: 3 });
        f.cylinder(lit, 0.26, 0.26, 0.4, x, y + 51.5, 0, BEACON, { gain: 9 });
        const beacon = f.p(x, y + 52.15, 0);
        ctx.glows.add(beacon.x, beacon.y, beacon.z, 5, BEACON);
        wet.reflect(beacon.x, beacon.z, 8, 0xff8040, 1, 0.82, { roadY: y + 0.02 });
        for (const dir of [-1, 1]) {
            for (let k = 0; k < 10; k++) {
                const height = 11 + 4.3 * k;
                const z = dir * (11 + 5.8 * k);
                f.rod(props, [x, y + height, 0], [side * 9.1, y + 0.25, z], 0.088, PEARL, {}, 5);
                f.box(props, 0.85, 0.92, 1.6, side * 9.1, y + 0.34, z, 0x565762);
                f.box(lit, 0.9, 0.11, 1.63, side * 9.1, y + 0.8, z, 0xffab5a, { gain: 4 });
                const p = f.p(side * 8.58, y + 0.83, z);
                ctx.glows.add(p.x, p.y, p.z, 1.6, 0xffb452);
            }
        }
    }
    for (const h of [12, 42]) {
        f.box(props, 20, 2.1, 3.7, 0, y + h, 0, CORAL);
        f.box(lit, 19.6, 0.25, 3.73, 0, y + h - 0.94, 0, 0xff925e, { gain: 2.5 });
    }
    const p = f.p(0, y + 10.7, 0);
    ctx.lights.add({ ...p, type: 'spot', color: 0xffb37f, intensity: 620, angle: 1, distance: 30, decay: 2 });
    ctx.pools.add(p.x, y, p.z, 13, 0xffb37f, 0.28);
}

function windFarm(ctx, { props }, reflections) {
    const rotors = [];
    const blade = new Batch();
    for (let k = 0; k < 3; k++) {
        const angle = k * Math.PI * 2 / 3;
        const shape = new THREE.Shape();
        shape.moveTo(-0.54, 0);
        shape.lineTo(-1.6, 5);
        shape.lineTo(0.5, 26);
        shape.lineTo(0.9, 26);
        shape.lineTo(0.9, 1);
        shape.closePath();
        blade.add(new THREE.ExtrudeGeometry(shape, { depth: 0.4, bevelEnabled: false }).rotateZ(angle), PEARL);
        blade.add(new THREE.BoxGeometry(0.66, 1.25, 0.45).translate(0.61, 24.9, 0.2).rotateZ(angle), CORAL);
    }
    blade.add(new THREE.SphereGeometry(1.43, 10, 6), PEARL);
    const rotor = blade.build(propsMaterial(ctx.quality));
    const sites = [[-153, -73], [-32, -69], [92, -74], [218, -77], [214, 39], [-194, 106], [-56, 114],
        [-219, -263], [-46, -263], [130, -263], [264, -263], [447, -43], [394, 96], [187, 294], [-163, 300], [-392, -57]];
    for (const [x, z] of sites) {
        const f = new Frame(x, z, -0.48);
        const h = 52 + ctx.random() * 18;
        f.cylinder(props, 3.4, 3.4, 4, 0, -0.5, 0, 0xf0af32, {}, 12);
        f.cylinder(props, 2.26, 1.14, h - 3.5, 0, 3.5, 0, PEARL, { shade: 0.71 }, 12);
        f.box(props, 3.4, 3, 6.6, 0, h, -0.5, PEARL);
        ctx.glows.add(x, h + 1.88, z, 4.2, BEACON);
        reflections.add(x, h + 1.88, z, BEACON);
        const hub = f.p(0, h, 3.5);
        const pivot = new THREE.Group();
        pivot.position.set(hub.x, hub.y, hub.z);
        pivot.rotation.set(0, f.yaw, ctx.random() * Math.PI * 2, 'YXZ');
        pivot.add(rotor.clone());
        ctx.root.add(pivot);
        rotors.push(pivot);
    }
    return rotors;
}

function lighthouse(ctx, { props, lit }, reflections, x, z) {
    props.cylinder(13, 8, 4, x, -0.8, z, 0x373d48, {}, 12);
    for (let k = 0; k < 5; k++) {
        props.cylinder(4 - k * 0.3, 3.7 - k * 0.3, 4, x, 3.2 + k * 4, z, k % 2 ? CORAL : PEARL, {}, 14);
    }
    props.cylinder(2.6, 3.7, 1.2, x, 23.2, z, 0x464854);
    lit.cylinder(2.1, 2.1, 3, x, 24.4, z, 0xfff0bc, { gain: 5 }, 12);
    props.cylinder(2.9, 0.2, 1.9, x, 27.4, z, CORAL, {}, 12);
    ctx.glows.add(x, 26.1, z, 13, 0xffe6a8);
    reflections.add(x, 26, z, 0xffd798, { width: 3, strength: 1.4 });
}
