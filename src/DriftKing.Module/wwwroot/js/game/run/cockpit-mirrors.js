// A single rear camera supplies three different crops. Rendering a small target at its own rate
// leaves the main view's frame rate, shadow maps and post processing independent of the mirrors.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from '../render/kit.js';

function lens(width, height, radius, u, v, w, h) {
    const shape = new THREE.Shape();
    const x = width / 2, y = height / 2;
    shape.moveTo(-x + radius, -y);
    shape.lineTo(x - radius, -y);
    shape.quadraticCurveTo(x, -y, x, -y + radius);
    shape.lineTo(x, y - radius);
    shape.quadraticCurveTo(x, y, x - radius, y);
    shape.lineTo(-x + radius, y);
    shape.quadraticCurveTo(-x, y, -x, y - radius);
    shape.lineTo(-x, -y + radius);
    shape.quadraticCurveTo(-x, -y, -x + radius, -y);
    const g = new THREE.ShapeGeometry(shape, 5);
    const { position: p, uv } = g.attributes;
    for (let i = 0; i < p.count; i++) {
        uv.setXY(i, u + w * (0.5 - p.getX(i) / width), v + h * (0.5 + p.getY(i) / height));
    }
    return g;
}

export class Mirrors {
    constructor(cabin, quality, paint, { leather, metal, light }) {
        const { root, model } = cabin;
        this.cabin = cabin;
        const low = quality === 'low';
        const high = quality === 'high';
        const h = low ? 90 : high ? 192 : 144;
        this.interval = 1 / (low ? 12 : high ? 24 : 18);
        this.last = -Infinity;
        this.target = new THREE.WebGLRenderTarget(h * 3, h, { depthBuffer: true });
        this.target.texture.userData.shared = true;
        this.target.texture.name = 'Rear camera';
        this.camera = new THREE.PerspectiveCamera(42, 3, 0.4, low ? 84 : 145);
        const inner = g => g.rotateY(-0.19).rotateX(0.055).translate(0.31, 0.181, -0.569);
        const box = (w, height, depth, r) => new RoundedBoxGeometry(w, height, depth, 2, r);
        // Black rubber, ball joint, anti-glare tab and the little auto-dim indicator.
        metal(box(0.018, 0.111, 0.022, 0.006).rotateX(-0.78).translate(0.309, 0.234, -0.649), 0x383c46);
        leather(box(0.052, 0.134, 0.032, 0.011).rotateX(0.27).translate(0.309, 0.264, -0.626), 0x151822);
        leather(inner(box(0.273, 0.087, 0.04, 0.017).translate(0, 0, -0.021)), 0x171b23);
        metal(inner(box(0.261, 0.076, 0.01, 0.005).translate(0, 0, -0.005)), 0x505465);
        leather(inner(box(0.042, 0.012, 0.015, 0.004).translate(0, -0.043, -0.012)), 0x22252c);
        light(inner(box(0.007, 0.002, 0.002, 0.001).translate(-0.102, -0.039, -0.0025)), 0x5bffc2);
        // The opposite door mirror enters the picture at full drift angle or on ultrawide displays.
        const lenses = [inner(lens(0.254, 0.069, 0.012, 0.20, 0.255, 0.60, 0.49).translate(0,0,0.001))];
        const shells = [];
        for (const sign of [-1, 1]) {
            const x = 0.32 + sign * 1.035;
            const wing = g => g.rotateY(sign < 0 ? 0.56 : -0.85).rotateX(-0.09).translate(x, -0.167, -0.633);
            leather(box(0.172, 0.051, 0.073, 0.023).rotateZ(-sign * 0.37).translate(x-sign*0.117, -0.237, -0.691), 0x282c35);
            leather(wing(box(0.202, 0.12, 0.045, 0.022).translate(0, 0, -0.021)), 0x151923);
            shells.push(wing(box(0.214, 0.132, 0.097, 0.046).translate(0, 0.002, -0.062)));
            lenses.push(wing(lens(0.185, 0.102, 0.026, sign < 0 ? 0.514 : 0.001, 0.117, 0.485, 0.79).translate(0,0,0.003)));
        }
        root.add(new THREE.Mesh(mergeGeometries(shells), paint));
        this.glass = new THREE.Mesh(mergeGeometries(lenses), new THREE.MeshBasicMaterial({ map: this.target.texture, color: 0xc6deec }));
        this.glass.name = 'Mirror glass';
        root.add(this.glass);
        this.model = model;
    }

    update(renderer, scene, time) {
        if (time - this.last < this.interval) return;
        this.last = time;
        const { camera, model, target } = this;
        const seat = this.cabin.root;
        camera.position.set(0.20, 0.022, 0.66).applyMatrix4(seat.matrixWorld);
        camera.quaternion.setFromRotationMatrix(seat.matrixWorld);
        camera.rotateY(Math.PI);
        camera.rotateX(-0.073);
        const previous = renderer.getRenderTarget();
        const visible = model.visible, shadows = renderer.shadowMap.autoUpdate;
        try {
            model.visible = false;
            renderer.shadowMap.autoUpdate = false;
            renderer.setRenderTarget(target);
            renderer.render(scene, camera);
        } finally {
            renderer.setRenderTarget(previous);
            renderer.shadowMap.autoUpdate = shadows;
            model.visible = visible;
        }
    }

    dispose() {
        this.target.dispose();
    }
}
