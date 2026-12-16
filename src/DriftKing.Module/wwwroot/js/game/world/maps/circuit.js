// Shared track furniture for Hikari, Shiosai and Akari. Distances are measured along the actual course,
// including the gradients on the bridge. All colliders follow the visible faces of the W-beams.
import * as THREE from 'three';
import { drawLast } from '../../render/kit.js';
import { buildGuardrails, buildRoadStrip, buildStartLine, courseEdges } from '../road.js';
import { WetStreaks } from '../wet-streaks.js';
import { Batch, Frame, planarUVs, propsMaterial } from './city-kit.js';

export function trackFrame(course, s) {
    const p = course.at(s);
    return new Frame(p.x, p.z, Math.atan2(p.tx, p.tz));
}

/** The ground under a flat map. The street itself is a separate, wet asphalt ribbon. */
export function ground(ctx, material) {
    const mesh = new THREE.Mesh(planarUVs(new THREE.PlaneGeometry(1500, 1500).rotateX(-Math.PI / 2)), material);
    mesh.position.y = -0.035;
    mesh.receiveShadow = true;
    ctx.root.add(drawLast(mesh));
}

export function circuit(ctx, { accent, markings, wetness, puddles = 0, rail, gantry = true }) {
    const { course, root, materials, lights, glows, colliders, quality } = ctx;
    const props = new Batch();
    const lit = new Batch({ emissive: true });
    const wet = new WetStreaks(ctx, { roadY: 0.02 });
    root.add(buildRoadStrip(course, null, {
        extra: 0.7, materials, wet: wetness, asphalt: { puddles },
        markings: { edgeInset: 1.05, wear: 0.3, grime: quality !== 'low', ...markings },
    }));
    const edges = courseEdges(course, 0.45, { colliders });
    buildGuardrails(root, edges, glows, { materials, color: rail, finish: 'painted' });
    buildStartLine(root, course, glows, { lights, materials, colour: accent, gantry });
    // Reflective chevrons face the approaching driver on the outside of each bend. Local +x points to the driver's left.
    for (let s = 10; s < course.length; s += 2) {
        const p = course.at(s);
        if (Math.abs(p.k) < 1 / 90) continue;
        const turn = Math.sign(p.k);
        const offset = -turn * (course.width / 2 + 1.35);
        const f = new Frame(p.x + offset * p.tz, p.z - offset * p.tx, Math.atan2(p.tx, p.tz) - turn * 0.6);
        f.box(props, 0.09, 1.45, 0.09, 0, p.y + 0.72, 0, 0xb9c0c6);
        f.box(props, 1.15, 0.92, 0.08, 0, p.y + 1.46, 0, 0x12161a);
        for (const end of [-1, 1]) {
            f.rod(lit, [-turn * 0.28, p.y + 1.46 + end * 0.34, -0.057], [turn * 0.24, p.y + 1.46, -0.057], 0.083,
                accent, { gain: 1.25 }, 5);
        }
        s += 10;
    }
    return {
        props, lit, wet,
        finish() {
            for (const part of props.buildChunks(root, propsMaterial(quality), ctx.key, 192)) part.receiveShadow = true;
            if (!lit.empty) root.add(lit.build(new THREE.MeshBasicMaterial({ vertexColors: true })));
            wet.build(root);
        },
    };
}
