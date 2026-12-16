// The same kit on the turntable and on the grid. Measurements are per side, relative to the installed suspension.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const FACTORY = Object.freeze({
    spacerFront: 0, spacerRear: 0, camberFront: 0, camberRear: 0, lowering: 0,
    exhaust: 'stock', finish: 'steel', pressureFront: 22, pressureRear: 22, shorterDrive: 0,
});

export const EXHAUSTS = {
    stock:  { name: 'Serie', text: 'Originale Endrohre und Serienklang' },
    street: { name: 'Street', text: '100 mm · einzelnes Rohr, warmer Bass', radius: 0.05, length: 0.07 },
    twin:   { name: 'Twin', text: '2 × 100 mm · links und rechts, voller Klang', radius: 0.05, length: 0.10 },
    quad:   { name: 'Quad', text: '4 × 90 mm · zwei Paare, tiefer und rauer', radius: 0.045, length: 0.11 },
    race:   { name: 'Race', text: '150 mm · langes Endrohr, offener Rennklang', radius: 0.075, length: 0.19 },
};

/** Re-apply in place for live slider changes. Save each pivot's actual centre after the GLB is mounted. */
export function installFitment(data, initial) {
    const { wheels, profile, lightMounts, body } = data;
    const baseDrop = profile.drop;
    const bases = wheels.map(w => ({ x: w.pivot.position.x, camber: w.camber.rotation.z }));
    const outlets = lightMounts.exhaust.map(p => p.clone());
    let tipKey;
    let tips;
    data.fit = value => {
        const f = { ...FACTORY, ...value };
        wheels.forEach((w, i) => {
            const spacer = w.front ? f.spacerFront : f.spacerRear;
            const camber = w.front ? f.camberFront : f.camberRear;
            w.pivot.position.x = bases[i].x + w.side * spacer / 1000;
            w.camber.rotation.z = bases[i].camber + w.side * THREE.MathUtils.degToRad(camber);
        });
        data.syncWheels();
        // The GR86's factory side skirts are already just 49 mm above ground. Keep clearance over the road surface.
        const drop = Math.min(data.model?.key === 'gr86' ? 0.024 : 0.08, baseDrop + f.lowering / 1000);
        const dy = profile.drop - drop;
        profile.drop = drop;
        body.position.y = -drop;
        for (const mounts of Object.values(lightMounts)) for (const p of mounts) p.y += dy;
        const key = f.exhaust + '/' + f.finish;
        if (key === tipKey) return;
        tipKey = key;
        if (tips) {
            tips.removeFromParent();
            tips.geometry.dispose();
            tips.material.dispose();
            tips = null;
        }
        const spec = EXHAUSTS[f.exhaust];
        if (!spec?.radius) {
            lightMounts.exhaust = outlets.map(p => new THREE.Vector3(p.x, p.y + baseDrop - drop, p.z));
            return;
        }
        const original = outlets[0];
        const offset = Math.max(0.27, Math.abs(original?.x ?? profile.width * 0.26));
        const spacing = spec.radius + 0.009;
        const xs = f.exhaust === 'quad' ? [offset - spacing, offset + spacing, -offset - spacing, -offset + spacing]
            : f.exhaust === 'twin' ? [offset, -offset] : [original?.x ?? offset];
        const y = Math.max(0.18, Math.min(0.36, (original?.y ?? 0.26) + baseDrop));
        const z = profile.rear - spec.length;
        lightMounts.exhaust = xs.map(x => new THREE.Vector3(x, y - drop, z));
        const pipes = xs.map(x => pipe(spec.radius, f.finish).translate(x, y, z));
        tips = new THREE.Mesh(mergeGeometries(pipes), new THREE.MeshStandardMaterial({
            vertexColors: true, metalness: 0.72, roughness: 0.28, side: THREE.DoubleSide,
        }));
        for (const g of pipes) g.dispose();
        tips.name = 'exhaust-' + f.exhaust;
        data.lod.body.levels[0].object.add(tips);
    };
    data.fit(initial);
}

// A rolled lip, heat-tinted sleeve, tapered joint and recessed bore in a single draw per vehicle.
function pipe(r, finish) {
    const black = finish === 'black';
    const titanium = finish === 'titanium';
    const metal = black ? 0x454451 : 0xb6bacb;
    const rings = [
        [0.75, 0.53, 0x41404a], [0.95, 0.28, metal], [1, 0.24, metal],
        [1, 0.09, titanium ? 0xd79c54 : metal], [1, 0.044, titanium ? 0x974ad4 : metal],
        [1, 0.006, titanium ? 0x368aff : metal], [0.98, 0, black ? 0x8c909b : 0xf4f8ff],
        [0.88, 0, titanium ? 0x49dbff : metal], [0.86, 0.01, 0x23222e], [0.83, 0.05, 0x05050a], [0, 0.055, 0x010102],
    ];
    const g = new THREE.LatheGeometry(rings.map(([radius, z]) => new THREE.Vector2(radius * r, z)), 24);
    const colors = rings.map(([, , color]) => new THREE.Color(color));
    const attr = new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3), 3);
    for (let i = 0; i < attr.count; i++) {
        const c = colors[i % rings.length];
        attr.setXYZ(i, c.r, c.g, c.b);
    }
    g.setAttribute('color', attr);
    return g.rotateX(Math.PI / 2);
}
