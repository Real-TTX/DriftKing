// The simulation supplies stable vehicle poses keyed by car id. Render only nearby traffic, with
// one instanced draw per body, glass and trim style. The whole fleet shares its wheels and lights.
import * as THREE from 'three';
import { canvasTexture, disposeTree } from '../render/kit.js';
import { dimensions, trafficModel, trafficWheel, WHEEL } from './traffic-models.js';
import { FLEET, trafficBody } from './traffic-flow.js';
import { COMMUTERS, roadTilt } from './outer-traffic.js';

const COLOURS = [0xfff9ec, 0x70849a, 0x434c64, 0x212331, 0xd7e9f4, 0x87a9ac, 0xc13e49,
    0xe7e2db, 0xaba7a8, 0x2a466f, 0x272d43, 0xefe9e8, 0xa2846d, 0x1d564c, 0x5d7398];
const HEAD = new THREE.Color(4.5, 5.7, 7.3), WARM = new THREE.Color(5.8, 5.1, 3.6);
const TAIL = new THREE.Color(1.5, 0.006, 0.013), STOP = new THREE.Color(6.1, 0.027, 0.011);
const TURN = new THREE.Color(7.2, 2.45, 0.04);
const STRIPE = new THREE.Color(0.047, 0.063, 0.072);

function carStyle(id) {
    const body = dimensions(trafficBody(id));
    const { taxi } = body;
    const colour = taxi ? [0xffac20, 0x67d3b1, 0xf1e4ce][id % 3] : COLOURS[(id * 13 + 3) % COLOURS.length];
    return { ...body, colour: new THREE.Color(colour) };
}

function registration() {
    // Both ends of a car share a stable atlas cell even when another car drops out of view.
    const map = canvasTexture(1024, 1024, g => {
        for (let i = 0; i < 32; i++) {
            g.save();
            g.translate(i % 4 * 256, 896 - Math.floor(i / 4) * 128);
            g.fillStyle = i >= 28 ? '#184235' : '#e9e9d8';
            g.fillRect(0, 0, 256, 128);
            g.fillStyle = i >= 28 ? '#e9e9d8' : '#184235';
            g.textAlign = 'center';
            g.font = 'bold 33px sans-serif';
            g.fillText(['品川', '世田谷', '練馬', '足立'][i % 4] + '  ' + (i >= 28 ? 300 : 500 + i), 128, 40);
            g.font = 'bold 64px sans-serif';
            g.fillText((10 + (i * 43 + 36) % 90) + '-' + (10 + (i * 23 + 18) % 90), 143, 111);
            g.font = 'bold 29px sans-serif';
            g.fillText('すみてち'[i % 4], 28, 94);
            g.restore();
        }
    });
    const material = new THREE.MeshBasicMaterial({ map, color: 0xbfc4cd });
    material.onBeforeCompile = shader => {
        shader.vertexShader = 'attribute float plateCell;\n' + shader.vertexShader.replace('#include <uv_vertex>',
            '#include <uv_vertex>\n vMapUv = (vMapUv * 0.96 + 0.02 + vec2(mod(plateCell,4.),floor(plateCell/4.))) / vec2(4.,8.);');
    };
    material.customProgramCacheKey = () => 'traffic-plates';
    return material;
}

function taxiSign() {
    return canvasTexture(256, 64, g => {
        g.fillStyle = '#ffdf76';
        g.fillRect(0, 0, 256, 64);
        g.fillStyle = '#141934';
        g.font = 'bold 61px sans-serif';
        g.textAlign = 'center';
        g.fillText('TAXI', 128, 54);
    });
}

// One inexpensive projection per nearby car instead of adding hundreds of dynamic lights.
// The plane covers local z -5…13 with the contact shadow centred on the tyres.
function projection() {
    return canvasTexture(256, 512, g => {
        g.scale(256 / 9, 512 / 18);
        g.translate(4.5, 5);
        function glow(x, z, w, d, rgb, alpha) {
            g.save();
            g.translate(x, z);
            g.scale(w, d);
            const gradient = g.createRadialGradient(0, 0, 0, 0, 0, 1);
            gradient.addColorStop(0, 'rgba(' + rgb + ',' + alpha + ')');
            gradient.addColorStop(0.5, 'rgba(' + rgb + ',' + alpha * 0.48 + ')');
            gradient.addColorStop(1, 'rgba(' + rgb + ',0)');
            g.fillStyle = gradient;
            g.fillRect(-1, -1, 2, 2);
            g.restore();
        }
        glow(0, 0, 1.58, 3.04, '0,0,0', 0.98);
        glow(0, 0, 1.22, 2.43, '0,0,0', 0.91);
        for (const side of [-1, 1]) {
            for (const z of [-1.34, 1.34]) glow(side * 0.77, z, 0.47, 0.65, '1,0,7', 0.98);
            glow(side * 0.56, -2.29, 0.76, 1.49, '183,8,19', 0.16);
            glow(side * 0.63, 3.92, 0.91, 2.03, '203,220,255', 0.082);
            glow(side * 1.16, 6.87, 2.47, 5.67, '188,206,255', 0.138);
        }
    });
}

/** All game clients evaluate the same paths from a shared elapsed time. Only nearby cars are rendered. */
export function createTraffic(scene, quality) {
    const group = new THREE.Group();
    group.name = 'tokyo-traffic';
    scene.add(group);
    const low = quality === 'low';
    const radius = low ? 158 : quality === 'high' ? 276 : 220;
    const vehicles = [...FLEET, ...COMMUTERS].map(car => ({ id: car.id, style: carStyle(car.id), spin: 0 }));
    const rotation = new THREE.Euler(0, 0, 0, 'YXZ');
    const transform = new THREE.Matrix4(), part = new THREE.Matrix4(), flipped = new THREE.Matrix4().makeRotationY(Math.PI);
    let previous;
    function batch(geometry, material, count = vehicles.length) {
        const mesh = new THREE.InstancedMesh(geometry, material, count);
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mesh.frustumCulled = false; // centres move every frame; range culling happens below
        mesh.count = 0;
        group.add(mesh);
        return mesh;
    }
    const bodies = {};
    const hardware = () => low ? new THREE.MeshLambertMaterial({ vertexColors: true }) :
        new THREE.MeshStandardMaterial({ roughness: 0.31, metalness: 0.42, vertexColors: true });
    for (const { style } of vehicles) {
        if (bodies[style.type]) continue;
        const { body, trim, glass } = trafficModel(style, low);
        const paint = low ? new THREE.MeshPhongMaterial({ shininess: 72 }) :
            new THREE.MeshStandardMaterial({ roughness: 0.234, metalness: 0.36 });
        const window = low ? new THREE.MeshPhongMaterial({ color: 0x25364e, shininess: 90 }) :
            new THREE.MeshStandardMaterial({ color: 0x2c405b, roughness: 0.113, metalness: 0.59, envMapIntensity: 1.45 });
        bodies[style.type] = { paint: batch(body, paint), details: batch(trim, hardware()), window: batch(glass, window) };
    }
    const wheels = batch(trafficWheel(low), hardware(), vehicles.length * 4);
    const plates = batch(new THREE.PlaneGeometry(0.36, 0.18), registration(), vehicles.length * 2);
    const cells = new THREE.InstancedBufferAttribute(new Float32Array(vehicles.length * 2), 1);
    plates.geometry.setAttribute('plateCell', cells.setUsage(THREE.DynamicDrawUsage));
    const lamps = batch(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), vehicles.length * 20);
    const signs = batch(new THREE.BoxGeometry(0.58, 0.153, 0.19).translate(0, 1.5, -0.19),
        new THREE.MeshBasicMaterial({ map: taxiSign(), color: new THREE.Color(1.62, 1.62, 1.62) }));
    const pools = batch(new THREE.PlaneGeometry(9, 18).rotateX(-Math.PI / 2).translate(0, 0.016, 4),
        new THREE.MeshBasicMaterial({ map: projection(), transparent: true, depthWrite: false,
            polygonOffset: true, polygonOffsetFactor: -3.4, polygonOffsetUnits: -4 }));

    function box(x, y, z, w, h, d, colour) {
        part.makeScale(w, h, d).setPosition(x, y, z).premultiply(transform);
        lamps.setColorAt(lamps.count, colour);
        lamps.setMatrixAt(lamps.count++, part);
    }

    function draw(vehicle, pose, seconds, near) {
        const { id, style, spin } = vehicle;
        const { paint, details, window } = bodies[style.type];
        const { half: z, radius: r, axle, belt, roof, deck, rear, type } = style;
        const van = type === 'minivan';
        const damage = pose.damaged || 0;
        const jolt = (pose.impact || 0) * Math.sin(36 * seconds + id);
        if (pose.outer) roadTilt(pose);
        rotation.set((pose.outer ? pose.pitch : 0) + jolt * 0.015, pose.yaw, (pose.outer ? pose.roll : 0) + jolt * 0.024);
        transform.makeRotationFromEuler(rotation).setPosition(pose.x, (pose.y || 0) + 0.019, pose.z);
        paint.setColorAt(paint.count, style.colour);
        paint.setMatrixAt(paint.count++, transform);
        details.setMatrixAt(details.count++, transform);
        window.setMatrixAt(window.count++, transform);
        if (style.taxi) signs.setMatrixAt(signs.count++, transform);
        if (near) {
            pools.setMatrixAt(pools.count++, transform);
            const cell = style.taxi ? 28 + id % 4 : id % 28;
            cells.setX(plates.count, cell);
            cells.setX(plates.count + 1, cell);
            part.makeTranslation(0, 0.455, z + 0.039).premultiply(transform);
            plates.setMatrixAt(plates.count++, part);
            part.copy(flipped).setPosition(0, 0.513, -z - 0.031).premultiply(transform);
            plates.setMatrixAt(plates.count++, part);
        }
        const blinking = (seconds + id * 0.4) % 0.76 < 0.38;
        const rearY = belt - 0.179;
        const head = id % 4 ? HEAD : WARM;
        const tail = pose.braking ? STOP : TAIL;
        for (const side of [-1, 1]) {
            for (const wheel of [-axle, axle]) {
                part.makeRotationX(spin);
                if (side < 0) part.multiply(flipped);
                part.setPosition(side * (r - 0.123), WHEEL, wheel).premultiply(transform);
                wheels.setMatrixAt(wheels.count++, part);
            }
            const broken = damage > 0.54 && side === (id % 2 ? 1 : -1);
            // Narrow light guides and recessed projector cores, with different vertical signatures.
            if (!broken) {
                box(side * 0.549, 0.659, z + 0.025, 0.358, 0.026, 0.018, head);
                box(side * 0.481, 0.59, z + 0.026, 0.131, 0.068, 0.018, head);
                if (near) box(side * 0.664, 0.342, z + 0.022, 0.09, 0.033, 0.017, head);
            }
            box(side * 0.557, rearY + 0.035, -z - 0.028, 0.342, 0.043, 0.02, tail);
            if (van || type === 'hatch') {
                box(side * 0.714, rearY + 0.012, -z - 0.026, 0.048, van ? 0.257 : 0.151, 0.022, tail);
            } else {
                box(side * 0.571, rearY - 0.032, -z - 0.028, 0.259, 0.032, 0.018, tail);
            }
            if (style.taxi && near) {
                box(side * (r - 0.004), 0.749, -0.02, 0.027, 0.076, 2.67, STRIPE);
                box(side * (r - 0.002), 0.818, -0.02, 0.029, 0.021, 2.67, STRIPE);
            }
            if (blinking && (pose.hazards || (side === 1 && pose.indicator))) {
                box(side * 0.665, 0.595, z + 0.029, 0.119, 0.069, 0.024, TURN);
                box(side * 0.685, rearY, -z - 0.042, 0.12, 0.053, 0.022, TURN);
            }
        }
        if (pose.braking) {
            box(0, roof - 0.117, -z + deck + rear * 0.84 - 0.012, 0.383, 0.034, 0.073, STOP);
        }
    }

    return {
        update(seconds, player, density, poses) {
            group.visible = density !== 'off' && !!poses?.get;
            const dt = Math.min(0.1, Math.max(0, seconds - (previous ?? seconds)));
            previous = seconds;
            if (!group.visible) return;
            for (const mesh of group.children) mesh.count = 0;
            for (const vehicle of vehicles) {
                const pose = poses.get(vehicle.id);
                if (!pose) continue;
                const d2 = (pose.x - player.x) ** 2 + (pose.z - player.z) ** 2;
                if (d2 > radius * radius) continue;
                vehicle.spin = (vehicle.spin + (pose.speed || 0) * dt / WHEEL) % (Math.PI * 2);
                draw(vehicle, pose, seconds, d2 < 125 * 125);
            }
            cells.needsUpdate = true;
            for (const mesh of group.children) {
                mesh.visible = mesh.count > 0;
                mesh.instanceMatrix.needsUpdate = true;
                if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
            }
        },
        dispose() {
            scene.remove(group);
            disposeTree(group);
        },
    };
}
