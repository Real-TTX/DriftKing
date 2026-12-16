// Akari-Hain — short S bends, lanterns and vermilion gates through a cedar grove. The temples, lanterns,
// gates, fireflies and trees are placed in world space with the same seeded layout in every race.
import * as THREE from 'three';
import { sharedTexture } from '../../render/kit.js';
import { LIGHT_PRESETS } from '../../render/lights.js';
import { buildTrees } from '../props.js';
import { Frame } from './city-kit.js';
import { circuit, ground, trackFrame } from './circuit.js';

const VERMILION = 0xee411a;
const WOOD = 0x411d20;
const ROOF = 0x24303a;
const LANTERN = 0xff9a41;
const BRASS = 0xfabd4c;
const GOLD = { rough: 0.35, metal: 0.58 };
const GATES = [0, 16, 32, 48, 188, 294, 380, 462, 478, 494, 628, 662, 768, 888, 977, 993];
const TEMPLES = [[98, -138, -1.2], [22, 52, 0.26], [-154, -55, 1.5]];

export function build(ctx) {
    const { course, materials } = ctx;
    const c = circuit(ctx, { accent: 0xff9a46, rail: 0xad3021, wetness: 0.56, gantry: false,
        markings: { centre: 'yellow', wear: 0.63, seed: 725 } });
    ground(ctx, materials.ground({ kind: 'grass', color: 0xb5b8af }));
    for (const s of GATES) torii(ctx, c, trackFrame(course, s), s === 0);
    for (const [x, z, yaw] of TEMPLES) pagoda(ctx, c, new Frame(x, z, yaw));
    const steps = Math.round(course.length / 9);
    for (let k = 0; k < steps; k++) {
        const s = ((k + 0.5) / steps) * course.length;
        if (GATES.some(g => Math.abs(g - s) < 2.2)) continue;
        const f = trackFrame(course, s);
        const turn = Math.sign(course.at(s).k);
        for (const side of [-1, 1]) {
            if (turn * side < 0) continue; // outer edges already carry chevrons
            const x = side * (course.width / 2 + 1.9);
            f.cylinder(c.props, 0.45, 0.41, 0.38, x, -0.07, 0, 0x7d777a, {}, 6);
            f.box(c.props, 0.22, 3.8, 0.22, x, 1.9, 0, WOOD);
            f.box(c.props, 1.9, 0.18, 0.22, x - side * 0.56, 3.53, 0, VERMILION);
            lantern(ctx, c, f, x - side * 1.17, 2.63, 0, true);
        }
    }
    grove(ctx, c);
    const fireflies = forestLights(ctx);
    c.finish();
    return {
        flatY: 0,
        update(dt) {
            c.wet.update(dt);
            if (fireflies) fireflies.value += dt;
        },
    };
}

/** A paper lantern suspended by a short cord. Only the lights next to the road enter the real light pool. */
function lantern(ctx, { lit, props, wet }, f, x, y, z, real) {
    const segments = ctx.quality === 'low' ? 6 : 10;
    f.cylinder(props, 0.022, 0.022, 0.45, x, y + 0.47, z, WOOD, {}, 4);
    f.cylinder(lit, 0.345, 0.345, 0.87, x, y - 0.435, z, LANTERN, { gain: 4.5 }, segments);
    for (const sign of [-1, 1]) {
        f.cylinder(props, 0.35, 0.35, 0.09, x, y + sign * 0.45 - 0.045, z, WOOD, {}, segments);
        if (ctx.quality !== 'low') {
            f.cylinder(props, 0.35, 0.35, 0.016, x, y + sign * 0.27, z, VERMILION, { open: true }, segments);
        }
    }
    const p = f.p(x, y, z);
    ctx.glows.add(p.x, p.y, p.z, 3.6, LANTERN);
    ctx.pools.add(p.x, 0, p.z, real ? 5 : 3.6, LANTERN, ctx.quality === 'low' ? 0.62 : 0.26);
    wet.reflect(p.x, p.z, y, LANTERN, 1.25, real ? 0.92 : 0.6, { reach: 1.5 });
    if (real) ctx.lights.add({ ...LIGHT_PRESETS.shop, ...p, color: LANTERN, intensity: 95,
        dir: { x: -Math.sign(x) * f.c, y: -0.75, z: Math.sign(x) * f.s } });
}

function torii(ctx, c, f, start) {
    const { props, lit } = c;
    const span = ctx.course.width / 2 + 1.54;
    const red = { rough: 0.42 };
    const h = start ? 9 : 8;
    for (const side of [-1, 1]) {
        const x = span * side;
        f.cylinder(props, 0.66, 0.57, 1.32, x, -0.08, 0, ROOF, {}, 12);
        f.cylinder(props, 0.49, 0.42, h - 1, x, 1, 0, VERMILION, red, 12);
        for (const y of [1.25, 1.51, h - 0.53]) f.cylinder(props, 0.55, 0.55, 0.095, x, y, 0, BRASS, GOLD, 12);
        for (let j = 0; j < 3; j++) lantern(ctx, c, f, side * (2 + 1.85 * j), h - 2.54, 0, false);
        const p = f.p(x * 0.83, 0.36, 0);
        ctx.lights.add({ ...LIGHT_PRESETS.neon, ...p, color: 0xff6224, intensity: 56,
            dir: { x: f.c * side, y: 1, z: -f.s * side } });
        ctx.pools.add(p.x, 0, p.z, 3.2, 0xff5726, 0.47);
    }
    f.box(props, span * 2 + 2.5, 0.54, 0.52, 0, h - 1.52, 0, VERMILION, red);
    f.box(props, span * 2 + 4.6, 0.59, 0.85, 0, h - 0.15, 0, VERMILION, red);
    // The top rail curls up at its ends.
    for (let k = -5; k <= 5; k++) {
        const rise = 0.019 * k * k;
        const cap = new THREE.BoxGeometry(1.97, 0.46, 1.28).rotateZ(k * 0.02).translate(k * 1.94, h + 0.33 + rise, 0);
        props.add(f.put(cap), ROOF);
    }
    f.box(props, 1.74, 2, 0.75, 0, h - 1, 0, BRASS, GOLD);
    f.box(props, 1.42, 1.77, 0.82, 0, h - 1, 0, WOOD);
    props.add(f.put(new THREE.TorusGeometry(0.42, 0.072, 5, 18).translate(0, h - 1, -0.43)), BRASS, GOLD);
    f.box(lit, 0.42, 0.42, 0.09, 0, h - 1, -0.43, start ? 0x30fbe2 : LANTERN, { gain: 3 });
    const center = f.p(0, h - 1.92, 0);
    ctx.lights.add({ ...LIGHT_PRESETS.sodium, ...center, intensity: 180 });
    ctx.pools.add(center.x, 0, center.z, 9.5, LANTERN, 0.33);
}

function pagoda(ctx, { props, lit }, f) {
    f.box(props, 19, 2.5, 19, 0, 1.16, 0, 0x80817f, { shade: 0.5 });
    for (let level = 0; level < 5; level++) {
        const w = 12.5 - level;
        const y = 2.43 + level * 5.32;
        f.box(props, w, 4.4, w, 0, y + 2.18, 0, WOOD);
        f.box(lit, w + 0.04, 1.9, w + 0.04, 0, y + 1.89, 0, 0xffac4d, { gain: 1.9 });
        for (const side of [-1, 1]) {
            const edge = side * w * 0.5;
            for (let k = -4; k <= 4; k++) {
                f.box(props, 0.27, 4.3, 0.26, edge, y + 2.15, k * w / 8, VERMILION);
                if (Math.abs(k) < 4) f.box(props, 0.27, 4.3, 0.26, k * w / 8, y + 2.15, edge, VERMILION);
            }
            const p = f.p(edge, y + 1.88, 0);
            ctx.glows.add(p.x, p.y, p.z, 7, LANTERN);
        }
        f.box(props, w + 5.7, 0.33, w + 5.7, 0, y + 3.96, 0, VERMILION);
        f.box(lit, w + 6.1, 0.08, w + 6.1, 0, y + 4.1, 0, BRASS, { gain: 1.8 });
        props.add(f.put(new THREE.CylinderGeometry(level === 4 ? 1 : w * 0.58, (w + 6.5) / Math.SQRT2, 2.2, 4)
            .rotateY(Math.PI / 4).translate(0, y + 5.24, 0)), ROOF);
    }
    f.cylinder(props, 0.32, 0.04, 7.8, 0, 29.5, 0, BRASS, GOLD);
    for (let i = 0; i < 7; i++) f.cylinder(props, 1 - i * 0.1, 1 - i * 0.1, 0.23, 0, 30 + i * 0.82, 0, BRASS, GOLD);
}

function grove(ctx, { props }) {
    const { course, random, detail, materials, root } = ctx;
    const trees = [];
    // Keep sight lines to the towers and give each stand its own height and density.
    const spacing = ctx.quality === 'low' ? 13 : 7.7 / Math.sqrt(detail);
    for (let gx = -232; gx < 235; gx += spacing) {
        for (let gz = -237; gz < 235; gz += spacing) {
            const x = gx + random() * spacing;
            const z = gz + random() * spacing;
            const d = course.distanceTo(x, z);
            if (d < 11.6 || TEMPLES.some(([tx, tz]) => Math.hypot(tx - x, tz - z) < 29)) continue;
            if (d > 70 && random() > 0.52) continue;
            const h = 0.95 + random() * 1.22;
            trees.push({ x, y: -0.1, z, s: d > 48 ? h * 1.44 : h, d });
        }
    }
    buildTrees(root, trees, random, { materials, near: 20 });
    // Mossy boulders and small shrubs at the edge of the wood.
    for (let s = 0; s < course.length; s += 3.25 / detail) {
        const f = trackFrame(course, s);
        const side = random() < 0.5 ? -1 : 1;
        const size = 0.4 + random() * 1.67;
        const p = f.p(side * (9.5 + random() * 1.5), 0.26, 0);
        const rock = new THREE.IcosahedronGeometry(size, 0).scale(1, 0.68, 0.92).rotateY(random() * 6.28);
        props.add(rock.translate(p.x, p.y, p.z), random() > 0.38 ? 0x505054 : 0x4a652d, { shade: 0.19 });
    }
}

/** Small warm lights drifting in the undergrowth. The very low frequency flicker and movement are GPU-side. */
function forestLights(ctx) {
    if (ctx.quality === 'low') return null;
    const position = [];
    for (let s = 0; s < ctx.course.length; s += 0.47 / ctx.detail) {
        const f = trackFrame(ctx.course, s);
        const p = f.p((ctx.random() > 0.5 ? 1 : -1) * (5.8 + ctx.random() * 12), 0.45 + ctx.random() * 5, 0);
        position.push(p.x, p.y, p.z);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    const clock = { value: 0 };
    const material = new THREE.ShaderMaterial({
        uniforms: { clock, halo: { value: sharedTexture('glow') } },
        blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
        vertexShader: `
            uniform float clock;
            varying float power;
            void main() {
                float phase = clock + position.x * 23.8 + position.z;
                vec3 p = position + vec3(sin(phase * 0.51), 0.4 * cos(phase), cos(phase * 0.69));
                vec4 mv = modelViewMatrix * vec4(p, 1.0);
                power = smoothstep(0.16, 0.99, sin(phase * 1.34)) * (1.0 - smoothstep(20.0, 56.0, -mv.z));
                gl_Position = projectionMatrix * mv;
                gl_PointSize = clamp(108.0 / max(-mv.z, 1.0), 1.0, 17.0);
            }`,
        fragmentShader: `
            uniform sampler2D halo;
            varying float power;
            void main() {
                gl_FragColor = texture2D(halo, gl_PointCoord) * vec4(2.4, 1.9, 0.4, power);
            }`,
    });
    ctx.root.add(new THREE.Points(geometry, material));
    return clock;
}
