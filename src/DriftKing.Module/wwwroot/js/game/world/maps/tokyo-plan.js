// Tokio bei Nacht. The roads, navigation, map and collision model use these same metre coordinates.
// The arcaded blocks stop short of every junction. At the scramble crossing the corners are cut back
// further, leaving a continuous open plaza between the four diagonal building fronts.
import { beyondCity, clear, edges } from './tokyo-roads.js';
export const ROAD_X = Object.freeze([-360, -240, -120, 0, 120, 240, 360]);
export const ROAD_Z = Object.freeze([-300, -200, -100, 0, 100, 200, 300]);
export const bounds = Object.freeze({ minX: -371, maxX: 371, minZ: -311, maxZ: 311 });
export const garageBounds = Object.freeze({ minX: 131, maxX: 349, minZ: 111, maxZ: 189 });

export function roadHalf(center) {
    return center === 0 ? 16 : 11;
}

export const blocks = [];
for (let i = 0; i < ROAD_X.length - 1; i++) {
    for (let j = 0; j < ROAD_Z.length - 1; j++) {
        const x = ROAD_X[i], z = ROAD_Z[j];
        const right = ROAD_X[i + 1], bottom = ROAD_Z[j + 1];
        if (z === 100 && x >= 120) continue; // two lots occupied by the parking structure
        const minX = x + roadHalf(x), maxX = right - roadHalf(right);
        const minZ = z + roadHalf(z), maxZ = bottom - roadHalf(bottom);
        const corners = [
            [minX, minZ, 1, 1], [minX, maxZ, 1, -1],
            [maxX, maxZ, -1, -1], [maxX, minZ, -1, 1],
        ];
        const cuts = corners.map(([cx, cz]) => Math.abs(cx) === 16 && Math.abs(cz) === 16 ? 17 : 5);
        const outline = [];
        for (const [k, [cx, cz, dx, dz]] of corners.entries()) {
            const a = { x: cx + dx * cuts[k], z: cz };
            const b = { x: cx, z: cz + dz * cuts[k] };
            if (k % 2) outline.push(b, a);
            else outline.push(a, b);
        }
        blocks.push({ x, z, minX, maxX, minZ, maxZ, corners, cuts, outline });
    }
}

function inside(b, x, z) {
    return x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ;
}

/** Street-level drivable area, excluding the garage which has its own layer-aware layout. */
export function isStreet(x, z) {
    if (beyondCity(x, z)) return !clear(x,z);
    if (inside(garageBounds, x, z)) return false;
    for (const block of blocks) {
        if (!inside(block, x, z)) continue;
        return block.corners.some(([cx, cz], i) => Math.abs(cx - x) + Math.abs(cz - z) < block.cuts[i]);
    }
    return true;
}

/** Continuous walls at the kerbs and map edge. The garage module owns all four of its walls. */
export function addCityWalls(colliders) {
    for (const { outline } of blocks) {
        for (let k = 0; k < outline.length; k++) {
            const a = outline[k], b = outline[(k + 1) % outline.length];
            colliders.addSegment(a.x, a.z, b.x, b.z);
        }
    }
    const { minX, maxX, minZ, maxZ } = bounds;
    for (const x of [minX, maxX]) {
        for (const [a,b] of [[minZ,-211],[-189,189],[211,maxZ]]) colliders.addSegment(x,a,x,b);
    }
    for (const z of [minZ, maxZ]) {
        for (const [a,b] of [[minX,-251],[-229,229],[251,maxX]]) colliders.addSegment(a,z,b,z);
    }
    for (const {a,b} of edges) colliders.addSegment(a.x, a.z, b.x, b.z);
}
