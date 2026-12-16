// Traffic models use actual metre dimensions from the physics fleet. Local +z is the front.
// Sections are lofted once per body family. No per-vehicle scene graph or external assets.
import * as THREE from 'three';
import { mergeGeometries, tint } from '../render/kit.js';

export const WHEEL = 0.317;
const TRIM = 0x141821, CHROME = 0x838992, LENS = 0x680e21;
const BODIES = {
    saloon: { belt: 0.901, roof: 1.41, hood: 1.17, deck: 0.73, rake: 0.79, rear: 0.6, axle: 1.35, taper: 0.81 },
    hatch: { belt: 0.908, roof: 1.49, hood: 0.86, deck: 0.19, rake: 0.73, rear: 0.35, axle: 1.24, taper: 0.84 },
    minivan: { belt: 1.01, roof: 1.81, hood: 0.65, deck: 0.135, rake: 0.69, rear: 0.16, axle: 1.4, taper: 0.89 },
    estate: { belt: 0.967, roof: 1.56, hood: 1.14, deck: 0.225, rake: 0.84, rear: 0.31, axle: 1.39, taper: 0.85 },
};

export function dimensions(style) {
    return { ...style, ...BODIES[style.type] };
}

// Consecutive cross-sections share normals along the rounded fenders and roof.
function shell(rings, closed = false) {
    const n = rings[0].length;
    const points = [], indices = [];
    for (const [j, ring] of rings.entries()) {
        for (const [i, p] of ring.entries()) {
            points.push(...p);
            if (!j || (!closed && i === n - 1)) continue;
            const a = (j - 1) * n + i, b = (j - 1) * n + (i + 1) % n;
            indices.push(a, b, b + n, a, b + n, a + n);
        }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return geometry;
}

function endFace(points, front) {
    const cap = new THREE.BufferGeometry();
    const triangles = [];
    for (let i = 1; i < points.length - 1; i++) {
        const a = points[i], b = points[i + 1];
        triangles.push(...points[0], ...(front ? a : b), ...(front ? b : a));
    }
    cap.setAttribute('position', new THREE.Float32BufferAttribute(triangles, 3));
    cap.computeVertexNormals();
    return cap;
}

function box(w, h, d, x, y, z, colour, yaw = 0, pitch = 0) {
    const g = new THREE.BoxGeometry(w, h, d).rotateX(pitch).rotateY(yaw).translate(x, y, z);
    return colour === undefined ? g : tint(g, colour);
}

export function trafficModel(spec, low) {
    const { type, half: l, radius: r, belt, roof, hood, deck, rake, rear, axle, taper } = spec;
    const body = [], trim = [], windows = [];
    const van = type === 'minivan', saloon = type === 'saloon', estate = type === 'estate';
    const fender = WHEEL + 0.05;
    const stations = [-l, -l + 0.11, -l + 0.29, -axle - fender - 0.025];
    function arch(z) {
        const steps = low ? 6 : 10;
        for (let i = 0; i <= steps; i++) stations.push(z - Math.cos(i * Math.PI / steps) * fender);
    }
    arch(-axle);
    stations.push(-axle + fender + 0.025, 0, axle - fender - 0.025);
    arch(axle);
    stations.push(axle + fender + 0.025, l - 0.29, l - 0.11, l);
    const rings = stations.map(z => {
        const overhang = Math.abs(z);
        const end = Math.max(0, 1 - (l - overhang) / 0.43);
        const width = r - 0.13 * end * end;
        const dz = Math.abs(overhang - axle);
        const base = dz < fender + 0.001 ? WHEEL + Math.sqrt(Math.max(0, fender * fender - dz * dz)) : 0.179 + 0.04 * end;
        const top = belt - (z > 0 ? 0.158 : 0.057) * end - 0.041 * Math.max(0, z - l + hood);
        const side = sign => [
            [sign * (width - 0.094), base + 0.009, z],
            [sign * (width - 0.033), base, z],
            [sign * width, base + (top - base) * 0.23, z],
            [sign * (width - 0.014), base + (top - base) * 0.78, z],
            [sign * (width - 0.048), top - 0.042, z],
            [sign * (width - 0.105), top - 0.004, z],
        ];
        return [...side(1), [0, top + 0.022, z], ...side(-1).reverse()];
    });
    body.push(shell(rings, true), endFace(rings[0], false), endFace(rings.at(-1), true));
    trim.push(box(r * 1.69, 0.12, l * 1.8, 0, 0.211, 0, TRIM));
    for (const z of [-axle, axle]) {
        trim.push(tint(new THREE.CylinderGeometry(fender, fender, r * 2 - 0.45, low ? 10 : 16)
            .rotateZ(Math.PI / 2).translate(0, fender + 0.054, z), TRIM));
    }

    // Arched opaque windows with a cool sky reflection. Painted A/C pillars meet the
    // windscreen exactly; the middle pillars and window seals are black on the actual mesh.
    const bottom = belt - 0.014, top = roof - 0.053;
    const wBase = r - 0.083, wRoof = r * taper;
    const zf = l - hood, zr = -l + deck, tf = zf - rake, tr = zr + rear;
    const frame = (z, w, h) => [
        [w, h - 0.014, z], [w * 0.86, h + 0.015, z], [0, h + 0.05, z],
        [-w * 0.86, h + 0.015, z], [-w, h - 0.014, z],
    ];
    const rearBase = frame(zr, wBase, bottom), rearTop = frame(tr, wRoof, top);
    const frontBase = frame(zf, wBase, bottom), frontTop = frame(tf, wRoof, top);
    body.push(shell([frame(tr - 0.04, wRoof, top - 0.02), rearTop, frame((tr + tf) / 2, wRoof, top + 0.014), frontTop, frame(tf + 0.038, wRoof, top - 0.02)]));
    windows.push(shell([rearBase, rearTop]), shell([frontTop, frontBase]));
    for (const side of [-1, 1]) {
        const edge = (z, zt, padding = 0) => {
            const pair = [[side * (wBase + padding), bottom - 0.014, z], [side * (wRoof + padding), top - 0.014, zt]];
            return side === 1 ? pair : pair.reverse();
        };
        windows.push(shell([edge(zr, tr), edge(zf, tf)]));
        body.push(shell([edge(zr, tr, 0.009), edge(zr + (saloon ? 0.33 : 0.215), tr + 0.15, 0.009)]));
        body.push(shell([edge(zf - 0.111, tf - 0.085, 0.009), edge(zf, tf, 0.009)]));
        const pillar = (a, b) => trim.push(tint(shell([edge(a, b, 0.013), edge(a + 0.107, b + 0.092, 0.013)]), TRIM));
        const split = (zf + zr) / 2 + 0.12;
        pillar(split, split - 0.095);
        if (!saloon) pillar(zr + 0.68, tr + 0.49);
        trim.push(box(0.029, 0.037, zf - zr, side * (wBase + 0.008), bottom + 0.003, (zr + zf) / 2, TRIM));
        trim.push(box(0.054, 0.084, axle * 2 - 0.68, side * (r - 0.023), 0.207, 0, TRIM));
        trim.push(box(0.105, 0.085, 0.116, side * (r - 0.021), belt + 0.035, zf - 0.255, TRIM));
        body.push(new THREE.SphereGeometry(1, 8, 5).scale(0.126, 0.067, 0.089)
            .translate(side * (r + 0.038), belt + 0.07, zf - 0.265));
        trim.push(box(0.164, 0.084, 0.015, side * (r + 0.05), belt + 0.067, zf - 0.34, CHROME));
        if (estate || van) trim.push(box(0.064, 0.068, tf - tr - 0.08, side * wRoof * 0.86, roof - 0.005, (tf + tr) / 2, TRIM));
        if (!low) {
            for (const z of [split + 0.18, split - 0.66]) {
                trim.push(box(0.034, 0.034, 0.17, side * (r - 0.013), belt - 0.162, z, CHROME));
            }
            trim.push(box(0.012, belt - 0.33, 0.012, side * (r - 0.004), (belt + 0.19) / 2, split, TRIM));
            for (const z of [-axle, axle]) {
                const archLip = new THREE.RingGeometry(fender - 0.008, fender + 0.025, 15, 1, 0, Math.PI);
                trim.push(tint(archLip.rotateY(side * Math.PI / 2).translate(side * (r - 0.004), WHEEL, z), TRIM));
            }
        }
        // Recessed headlight / tail light housings, front ducts and reverse reflectors.
        trim.push(box(0.402, 0.136, 0.102, side * 0.548, 0.61, l - 0.029, TRIM));
        trim.push(box(0.289, 0.128, 0.059, side * 0.561, 0.358, l - 0.013, TRIM));
        trim.push(box(0.386, 0.157, 0.11, side * 0.55, belt - 0.179, -l + 0.033, LENS));
        trim.push(box(0.175, 0.05, 0.039, side * 0.595, 0.347, -l - 0.003, LENS));
        if (!low) {
            trim.push(box(0.068, 0.075, 0.29, side * (r - 0.081), belt - 0.157, -l + 0.155, LENS, side * 0.41));
            trim.push(box(0.205, 0.055, 0.094, side * 0.521, 0.231, -l, CHROME));
            trim.push(box(0.143, 0.038, 0.103, side * 0.521, 0.231, -l, TRIM));
        }
    }
    if (!saloon) {
        body.push(box(1.34, 0.059, 0.19, 0, top + 0.015, tr - 0.061));
        trim.push(box(0.477, 0.028, 0.035, -0.109, belt + 0.112, zr - 0.005, TRIM));
    }
    trim.push(box(1.421, 0.068, 0.13, 0, 0.227, l - 0.046, TRIM));
    trim.push(box(1.434, 0.093, 0.155, 0, 0.237, -l + 0.068, TRIM));
    trim.push(box(0.769, 0.335, 0.06, 0, 0.479, l - 0.002, TRIM));
    for (let i = 0; i < 5; i++) trim.push(box(0.682, 0.013, 0.036, 0, 0.354 + i * 0.065, l + 0.015, i === 4 ? CHROME : 0x45495b));
    trim.push(box(0.23, 0.022, 0.058, 0, belt - 0.155, -l, CHROME));
    trim.push(box(0.079, 0.052, 0.063, 0, belt - 0.17, -l, CHROME));
    trim.push(box(0.433, 0.229, 0.074, 0, 0.513, -l + 0.011, TRIM));
    return { body: mergeGeometries(body), trim: mergeGeometries(trim), glass: mergeGeometries(windows) };
}

// A single outward-facing alloy and tyre is reused on all four corners with a live spin matrix.
export function trafficWheel(low) {
    const faces = [];
    const n = low ? 12 : 20;
    function ring(a, b, x, colour) {
        const g = a ? new THREE.RingGeometry(a, b, n) : new THREE.CircleGeometry(b, n);
        faces.push(tint(g.rotateY(Math.PI / 2).translate(x, 0, 0), colour));
    }
    faces.push(tint(new THREE.CylinderGeometry(WHEEL, WHEEL, 0.205, n, 1, true).rotateZ(Math.PI / 2), 0x17181d));
    ring(0.218, WHEEL, 0.103, 0x191b21);
    ring(0.196, 0.221, 0.104, 0xb1b5b7);
    ring(0, 0.2, 0.091, 0x282b30);
    ring(0, 0.056, 0.118, CHROME);
    for (let i = 0; i < (low ? 5 : 8); i++) {
        const g = box(0.022, 0.179, 0.037, 0.106, 0.12, 0.01, 0xb5b8bc);
        faces.push(g.rotateX(i * 2 * Math.PI / (low ? 5 : 8)));
    }
    return mergeGeometries(faces);
}
