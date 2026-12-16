// Moving silhouettes on Tokyo Bay. The observation wheel turns independently of its upright
// cabins. All cabins share one draw, as do the rotors of the offshore wind farm.
import * as THREE from 'three';
import { mergeGeometries } from '../../render/kit.js';
import { Batch, Frame } from './city-kit.js';

const STEEL = 0x7d8597, RED = 0xf13935, WHITE = 0xd7e3ed, NAVY = 0x17345c;
const TAU = Math.PI * 2;
const hot = { gain: 3.4 };
const enamel = { metal: 0.4, rough: 0.42, shade: 0.5 };

export function observationWheel({ root, props, lit, quality }, f) {
    const r = 51, h = 61;
    const n = quality === 'low' ? 24 : 36;
    const paint = new Batch({ emissive: true });
    const group = new THREE.Group();
    group.name = 'Tokyo Bay · Hikari';
    group.position.set(f.x, h, f.z);
    group.rotation.y = f.yaw;
    root.add(group);
    const pink = 0xff368a, aqua = 0x40f0ff;
    f.box(props, 57, 2.8, 29, 0, 1, 0, NAVY, enamel);
    f.box(lit, 57.1, 0.25, 29.1, 0, 2.3, 0, pink, hot);
    f.box(props, 33, 5, 16, 0, 4.7, 0, STEEL, enamel);
    f.box(lit, 33.2, 1.4, 16.2, 0, 5.2, 0, 0xffc788);
    for (const z of [-1, 1]) {
        f.rod(props, [0, h, 0], [0, h, 9.5 * z], 2.3, STEEL);
        for (const side of [-1, 1]) {
            f.rod(props, [0, h, 7 * z], [24 * side, 1, 11 * z], 1.32, WHITE, enamel, 8);
            f.rod(lit, [0, h, 8.3 * z], [24 * side, 2, 12.35 * z], 0.18, aqua, hot);
        }
        f.rod(props, [-17, 18, 10 * z], [17, 18, 10 * z], 0.65, STEEL);
        f.rod(lit, [-17, 18, 10.64 * z], [17, 18, 10.64 * z], 0.1, pink, hot);
        const hub = new THREE.TorusGeometry(4.5, 0.42, 5, 32).translate(0, h, 9.5 * z);
        lit.add(f.put(hub), aqua, hot);
    }

    const polar = (i, radius, z = 0) => {
        const a = i * TAU / n;
        return { x: radius * Math.cos(a), y: radius * Math.sin(a), z };
    };
    const palette = [0xff1775, 0xff3965, 0xff973c, 0xfde954, 0x34ffc8, 0x43faff, 0x228dff, 0x985aff, 0xf036ff];
    for (let i = 0; i < n; i++) {
        const tint = palette[Math.floor(i * palette.length / n)];
        for (const side of [-1, 1]) {
            const a = polar(i, r, 2.8 * side);
            paint.rod(a, polar(i + 1, r, 2.8 * side), 0.42, tint, hot, 5);
            paint.rod(a, polar(i + 0.5, r - 4, side * 2.8), 0.16, tint, hot, 4);
            paint.rod(a, polar(i - 0.5, r - 4, side * 2.8), 0.15, tint, hot, 4);
            paint.rod(polar(i, 3, 3 * side), a, 0.115, tint, { gain: i % 2 ? 0.8 : 2.4 }, 5);
        }
        paint.rod(polar(i, r, -2.85), polar(i, r, 2.85), 0.29, tint, hot);
        paint.rod(polar(i, 19), polar(i + 1, 19), 0.25, tint, hot);
        if (i % 2 === 0) paint.rod(polar(i, 10), polar(i + 2, 35), 0.18, tint, hot, 5);
    }
    const rim = paint.build(new THREE.MeshBasicMaterial({ vertexColors: true }));
    const pod = new Batch();
    pod.box(0.65, 1.45, 0.65, 0, -0.55, 0, 0, STEEL);
    pod.box(3.1, 2.7, 3.8, 0, -2.52, 0, 0, 0x283244);
    pod.box(3.2, 0.55, 3.94, 0, -3.72, 0, 0, 0xe84167);
    pod.box(3.3, 0.33, 4, 0, -1.32, 0, 0, WHITE);
    for (const x of [-0.73, 0.73]) pod.box(1.25, 1.53, 3.86, x, -2.42, 0, 0, 0xffdc9b, { gain: 1.5 });
    pod.box(3.16, 1.5, 3.2, 0, -2.4, 0, 0, 0xffd982);
    const cabins = new THREE.InstancedMesh(mergeGeometries(pod.parts), rim.material, n);
    cabins.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    cabins.boundingSphere = new THREE.Sphere(new THREE.Vector3(), r + 5);
    group.add(rim, cabins);
    const matrix = new THREE.Matrix4();
    function update(dt) {
        rim.rotation.z -= dt * 0.035;
        rim.updateMatrix();
        for (let i = 0; i < n; i++) {
            const a = i * TAU / n + rim.rotation.z;
            cabins.setMatrixAt(i, matrix.makeTranslation(r * Math.cos(a), r * Math.sin(a), 0));
        }
        cabins.instanceMatrix.needsUpdate = true;
    }
    update(0);
    return update;
}

export function turbines({ root, lit, props, glows }, sites) {
    const rotor = new Batch();
    const blade = new THREE.Shape([[-0.8, 0], [-1.6, 8], [0.35, 29], [0.85, 30], [1.5, 7], [0.8, 0]]
        .map(([x, y]) => new THREE.Vector2(x, y)));
    for (let k = 0; k < 3; k++) {
        const g = new THREE.ExtrudeGeometry(blade, { depth: 0.55, bevelEnabled: false });
        g.rotateY(-0.2).rotateZ(TAU * k / 3);
        rotor.add(g, WHITE);
        rotor.add(new THREE.BoxGeometry(1.35, 1.6, 0.85).translate(0.65, 27, 0.25).rotateZ(TAU * k / 3), RED);
    }
    rotor.add(new THREE.SphereGeometry(1.85, 10, 7), WHITE);
    const mesh = new THREE.InstancedMesh(mergeGeometries(rotor.parts),
        new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x111525 }), sites.length);
    mesh.name = 'Tokyo Bay · wind farm';
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    root.add(mesh);
    const mounts = sites.map(([x, z], i) => {
        const h = 58 + 5 * (i % 3);
        const f = new Frame(x, z, -2.48);
        f.cylinder(props, 3.8, 3.7, 8, 0, -4, 0, 0xff8a30, enamel, 10);
        f.cylinder(props, 2.1, 1.22, h - 4, 0, 4, 0, WHITE, enamel, 10);
        f.box(props, 3.9, 3.2, 8, 0, h, -1.5, WHITE, enamel);
        f.cylinder(lit, 0.32, 0.28, 0.5, 0, h + 1.7, 0, RED, hot);
        glows.add(x, h + 2, z, 5, RED);
        const p = f.p(0, h, 3);
        return new THREE.Matrix4().makeRotationY(f.yaw).setPosition(p.x, p.y, p.z);
    });
    const m = new THREE.Matrix4(), spin = new THREE.Matrix4();
    let t = 0;
    function update(dt) {
        t += dt;
        for (const [i, base] of mounts.entries()) {
            spin.makeRotationZ(i * 0.9 - t * (0.75 + i * 0.017));
            mesh.setMatrixAt(i, m.multiplyMatrices(base, spin));
        }
        mesh.instanceMatrix.needsUpdate = true;
    }
    update(0);
    return update;
}

/** Ship-to-shore gantry with a suspended spreader and rail bogies. Its boom faces local +z. */
export function crane({ props, lit, glows, quality }, f, cargo) {
    const color = cargo ? RED : 0xf68528;
    for (const i of [-1, 1]) {
        const x = 8.2 * i;
        for (const j of [-1, 1]) {
            const z = j * 10;
            f.box(props, 3.4, 2.3, 7, x, 1.05, z, NAVY, enamel);
            f.rod(props, [x, 2, z], [x, 33, z * 0.7], 1.33, color, enamel, 5);
            f.rod(props, [x, 9, z], [x, 31, -z * 0.7], 0.48, color);
            f.box(lit, 2.7, 0.3, 3, x, 6, z, 0xffc138, hot);
        }
        f.rod(props, [x, 34, 7], [x, 60, 2], 0.88, color);
        for (const z of [-27, -16, 22, 38]) f.rod(props, [x, 60, 2], [x, 35, z], 0.17, STEEL);
        f.box(props, 1.5, 2.4, 68, x, 33.5, 6, color, enamel);
        f.box(lit, 1.6, 0.22, 68.2, x, 34.6, 6, 0xffad5b, { gain: 1.6 });
        if (quality !== 'low') {
            for (let j = 0; j < 17; j++) f.rod(props, [x, 34.7, -28 + j * 4], [x, 36.3, -26 + j * 4], 0.13, WHITE);
            f.box(props, 0.23, 0.24, 68, x, 36.3, 6, WHITE);
        }
        for (const z of [-26, -4, 12, 39]) {
            if (i === 1) f.box(props, 16.4, 1.8, 1.6, 0, 33.35, z, color);
            f.box(lit, 1.8, 0.34, 0.85, x, 32.2, z, WHITE, hot);
            const p = f.p(x, 32, z);
            glows.add(p.x, p.y, p.z, 7, 0xffe6be);
        }
        const p = f.p(x, 61, 2);
        f.cylinder(lit, 0.46, 0.46, 0.64, x, 60.7, 2, RED, hot);
        glows.add(p.x, p.y, p.z, 8, RED);
        f.rod(props, [i * 5, 32, 24], [i * 5, 13, 24], 0.09, STEEL);
    }
    f.box(props, 17.5, 1.5, 2.1, 0, 60, 2, color);
    f.box(props, 14, 6.3, 10, 0, 37, -20, WHITE, enamel);
    f.box(lit, 14.1, 1.55, 10.1, 0, 38, -20, 0xffd28e);
    f.box(props, 15, 2.15, 4.6, 0, 32, 24, NAVY);
    f.box(props, 12.8, 0.94, 3.4, 0, 13.2, 24, 0xffbe30);
    if (cargo) f.box(props, 12.2, 2.6, 2.44, 0, 11.43, 24, 0x1571cc, enamel);
}

/** A twin-funnel overnight ferry moored broadside to the quay, waterline at -2 metres. */
export function ferry({ props, lit, glows }, f) {
    const hull = new THREE.Shape([[-44, -7.5], [28, -8], [42, -4.7], [49, 0], [42, 4.7], [28, 8], [-44, 7.5]]
        .map(([x, z]) => new THREE.Vector2(x, z)));
    const deck = (h, y, colour) => {
        const shape = new THREE.ExtrudeGeometry(hull, { depth: h, bevelEnabled: false }).rotateX(-Math.PI / 2);
        props.add(f.put(shape.translate(0, y, 0)), colour, enamel);
    };
    deck(4.4, -3, NAVY);
    deck(0.6, 1.4, 0xf75e34);
    deck(1.8, 2, WHITE);
    for (let i = 0; i < 3; i++) {
        const length = 65 - i * 7;
        f.box(props, length, 3.2, 13, -3, 5 + i * 3, 0, WHITE, enamel);
        f.box(props, length + 1, 0.48, 14, -3, 6.6 + i * 3, 0, WHITE);
        for (let x = 1 - length / 2; x < length / 2; x += 3) {
            f.box(lit, 2.4, 1.35, 13.12, x - 3, 5.2 + i * 3, 0, i === 1 ? 0xffc08a : 0xffebc6, { gain: 1.6 });
        }
    }
    for (const x of [-19, -10]) {
        f.cylinder(props, 2.5, 2.3, 6.5, x, 12, 0, RED, enamel, 12);
        f.cylinder(props, 2.34, 2.34, 1, x, 16, 0, WHITE, {}, 12);
        f.cylinder(props, 2.32, 2.32, 1.5, x, 18, 0, NAVY, {}, 12);
    }
    for (const side of [-1, 1]) {
        for (const x of [-19, -8, 3]) {
            f.rod(props, [x - 3.5, 9, side * 7.6], [x + 3.5, 9, side * 7.6], 1, 0xf57928, enamel, 8);
            for (const dx of [-3.5, 3.5]) f.rod(props, [x + dx, 9, side * 8], [x + dx, 11, side * 6], 0.12, WHITE);
        }
    }
    f.box(props, 10, 3.6, 15.5, 15, 14.2, 0, WHITE);
    f.box(lit, 10.12, 1.7, 15.62, 15, 14.6, 0, 0x7bdbff);
    f.cylinder(props, 0.34, 0.19, 9, 15, 16, 0, WHITE);
    f.box(props, 0.3, 0.37, 6, 15, 21, 0, WHITE);
    f.cylinder(lit, 0.25, 0.25, 0.6, 15, 25, 0, RED, hot);
    const p = f.p(15, 25, 0);
    glows.add(p.x, p.y, p.z, 7, RED);
}
