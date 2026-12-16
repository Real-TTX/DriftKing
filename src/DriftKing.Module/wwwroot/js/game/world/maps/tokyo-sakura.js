// Branches and a handful of overlapping flower sprays make each crown. Two shared geometries for the whole park.
import * as THREE from 'three';
import { canvasTexture, mergeGeometries, rng } from '../../render/kit.js';
import { instanced, rod } from '../props-common.js';

const TAU = Math.PI * 2;

function blossomMap() {
    const random = rng(1867);
    return canvasTexture(512, 512, g => {
        // A slightly denser heart, with gaps at the branching ends. Shade is baked under each floret.
        for (let k = 0; k < 125; k++) {
            const a = random() * TAU, r = Math.pow(random(), 0.63) * 207;
            const x = 256 + Math.sin(a) * r, y = 256 + Math.cos(a) * r * 0.89;
            const shade = (0.63 + random() * 0.35) * (1.15 - y / 930);
            for (let i = 0; i < 53; i++) {
                const b = random() * TAU, d = Math.sqrt(random()) * 50;
                const px = x + d * Math.cos(b), py = y + d * Math.sin(b) * 0.77;
                const s = 2.5 + random() * 9;
                const f = Math.round(Math.min(255, (125 + random() * 132 + (y - py)) * shade));
                g.fillStyle = 'rgb(' + Math.min(255, f + 33) + ',' + f + ',' + Math.min(255, f + 16) + ')';
                g.beginPath();
                g.ellipse(px, py, s, s * 0.72, b, 0, TAU);
                g.fill();
                if (i > 31) {
                    g.fillStyle = 'rgba(255,236,255,.62)';
                    g.beginPath();
                    g.ellipse(px + s * 0.15, py - s * 0.64, s * 0.65, s * 0.31, b, 0, TAU);
                    g.fill();
                }
            }
        }
    });
}

// Keep each batch small enough to discard whole stands beyond the fog and behind the camera.
export function stands(group, geometry, material, matrices, name, colors = null, size = 430) {
    const cells = new Map();
    for (let i = 0; i < matrices.length; i++) {
        const m = matrices[i], x = m.elements[12], z = m.elements[14];
        const key = Math.floor((x+180)/size) * 100 + Math.floor((z+120)/size);
        if (!cells.has(key)) cells.set(key, { matrices: [], colors: [] });
        const cell = cells.get(key);
        cell.matrices.push(m);
        if (colors) cell.colors.push(colors[i]);
    }
    for (const cell of cells.values()) {
        group.add(instanced(geometry, material, cell.matrices, { name, colors: colors ? cell.colors : null }));
    }
}

export function cherryTrees({ quality, materials }, trees, group) {
    if (!trees.length) return () => {};
    const random = rng(178), low = quality === 'low';
    const frame = new THREE.Object3D();
    const matrix = (x, y, z, yaw, sx, sy, sz) => {
        frame.position.set(x, y, z);
        frame.rotation.set(0, yaw, 0);
        frame.scale.set(sx, sy, sz);
        frame.updateMatrix();
        return frame.matrix.clone();
    };
    const limbs = [], tips = [];
    const base = new THREE.Vector3(0, -0.85, 0), fork = new THREE.Vector3(-0.2, 1.75, 0.17);
    limbs.push(rod(base, fork, 0.42, 0.29, 8));
    for (let i = 0; i < 7; i++) {
        const a = i * 2.4;
        const r = i === 6 ? 0.19 : 1 + random() * 0.66;
        const elbow = new THREE.Vector3(r * Math.cos(a), i === 6 ? 4.7 : 2.18 + i * 0.29, r * Math.sin(a));
        limbs.push(rod(fork, elbow, 0.19, 0.13));
        for (const sign of [-1, 1]) {
            const angle = a + sign * (0.25 + 0.52 * random());
            const reach = 0.8 + random() * 1.6;
            const tip = elbow.clone().add(new THREE.Vector3(Math.cos(angle) * reach, 1.02 + random(), Math.sin(angle) * reach));
            const high = tip.clone().add(new THREE.Vector3(0.25, 1.14, 0.17));
            limbs.push(rod(elbow, tip, 0.11, 0.057, 5), rod(tip, high, 0.06, 0.01, 4));
            tips.push(high);
        }
    }

    const trunks = [], flowers = [], tints = [], flakes = [];
    const pink = [0xffc7dc, 0xff8abf, 0xef78a4, 0xffdae7, 0xd780ac, 0xffa5aa];
    for (const { x, y, z, s } of trees) {
        const tree = matrix(x, y, z, random() * TAU, s, s * (0.84 + random() * 0.33), s);
        trunks.push(tree);
        const tint = new THREE.Color(pink[Math.floor(random() * pink.length)]);
        for (const tip of tips) {
            const center = tip.clone().applyMatrix4(tree);
            const size = s * (1.85 + random() * 1.15);
            flowers.push(matrix(center.x, center.y, center.z, random() * TAU, size, size * (0.56 + random() * 0.39), size));
            tints.push(tint.clone().multiplyScalar(0.38 + random() * 0.63));
        }
        if (!low) {
            for (let i = 0; i < 12; i++) {
                flakes.push(matrix(x + (random() - 0.5) * 16, random() * 7.4, z + (random() - 0.5) * 16, random() * TAU, 1, 1, 1));
            }
        }
    }
    stands(group, mergeGeometries(limbs), materials.bark(), trunks, 'Sakura branches');
    const planes = [];
    for (let i = 0; i < (low ? 3 : 4); i++) {
        planes.push(new THREE.PlaneGeometry(2.1, 2).rotateX(i === 3 ? 1.45 : (i - 1) * 0.56).rotateY(i * 1.05));
    }
    const flowersMaterial = new THREE.MeshBasicMaterial({ map: blossomMap(), alphaTest: 0.36, side: THREE.DoubleSide });
    stands(group, mergeGeometries(planes), flowersMaterial, flowers, 'Sakura flowers', tints);
    if (low) return () => {};
    const time = { value: 0 };
    const petals = new THREE.MeshBasicMaterial({ color: 0xffcbdb, side: THREE.DoubleSide });
    petals.onBeforeCompile = shader => {
        shader.uniforms.petalTime = time;
        shader.vertexShader = 'uniform float petalTime;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
            vec3 origin = instanceMatrix[3].xyz;
            float t = petalTime + origin.x;
            vec3 transformed = vec3(position.x, position.y * cos(t * 3.6), position.y * sin(t * 3.6));
            transformed.y += mod(origin.y - petalTime * .74, 7.4) - origin.y;
            transformed.xz += vec2(sin(t), cos(t * .7)) * 1.16;`);
    };
    stands(group, new THREE.PlaneGeometry(0.062, 0.103), petals, flakes, 'Windblown petals');
    return dt => { time.value += dt; };
}
