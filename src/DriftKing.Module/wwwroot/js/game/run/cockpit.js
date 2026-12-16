// DriftKing · run/cockpit.js – club-sport cabin shared by the cars. The seat is the origin, -Z is forward, +X is right.
// Static trim and moving wheel are each merged by material. All instruments share one small canvas texture.

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { canvasTexture, disposeTree, mergeGeometries, metricUVs, rng, tint } from '../render/kit.js';
import { REDLINE_RPM } from '../car/physics.js';
import { Mirrors } from './cockpit-mirrors.js';

const PI = Math.PI;
const STEERING_RATIO = 7.3;
const LCD_INTERVAL = 1 / 30;

/** Created the first time the driver switches to cockpit view. */
export class Cockpit {
    constructor(model, quality, neon, paint) {
        this.model = model;
        const root = this.root = new THREE.Group();
        root.name = 'Cockpit';
        root.rotation.y = PI;
        root.visible = false;
        model.userData.body.add(root);
        this.wheel = new THREE.Group();
        const column = new THREE.Group();
        column.position.set(0, -0.359, -0.47);
        column.rotation.x = -0.20;
        column.add(this.wheel);
        root.add(column);
        this.lcd = canvasTexture(1024, 256, () => {});
        this.lcd.anisotropy = 2;
        this.lcd.generateMipmaps = false;
        this.lcd.minFilter = THREE.LinearFilter;
        this.context = this.lcd.image.getContext('2d');
        this.time = LCD_INTERVAL;
        this.values = '';
        const cabin = parts(root, quality);
        const bodywork = new THREE.MeshStandardMaterial({ color: paint ?? '#6e7885', metalness: 0.54, roughness: 0.29 });
        this.hood = bonnet(root, bodywork);
        this.mirrors = new Mirrors(this, quality, bodywork, cabin);
        buildDash(cabin, new THREE.Color(neon ?? '#4ddaff').multiplyScalar(0.3));
        buildDisplays(cabin, this.lcd);
        this.shiftLights = buildShiftLights(cabin);
        this.windshield = windshield(root, quality);
        cabin.finish();
        const wheel = parts(this.wheel, quality);
        buildWheel(wheel);
        wheel.finish();
    }

    /** Hide the shell, keep the headlight, the beam and the shadow. The wheel pivots survive a GLB model swap. */
    show(active) {
        if (this.root.visible === active) return;
        this.root.visible = active;
        const data = this.model.userData;
        data.lod.body.visible = !active;
        if (data.lod.wheels) data.lod.wheels.visible = !active;
        for (const w of data.wheels) w.pivot.visible = !active;
        data.headGlow.visible = data.tailGlow.visible = !active;
        this.mirrors.last = -Infinity;
        this.time = LCD_INTERVAL;
    }

    update(dt, car, speed, { unit, weather }) {
        const profile = this.model.userData.profile;
        const height = THREE.MathUtils.clamp((profile.roof ?? 1.36) - 0.21, 1.02, 1.29);
        this.root.position.set(profile.width * 0.18, height, -0.05);
        this.hood.position.x = this.root.position.x;
        this.hood.scale.set(profile.width, 1, (profile.front ?? 2.13) - 1.03);
        this.wheel.rotation.z = (car.steer ?? 0) * STEERING_RATIO;
        this.windshield(dt, speed, weather === 'rain');
        this.time += dt;
        if (this.time < LCD_INTERVAL) return;
        this.time %= LCD_INTERVAL;
        const rpm = Math.round((car.rpm ?? 900) / 10) * 10;
        const velocity = Math.round(speed * (unit === 'mph' ? 2.23694 : 3.6));
        const gear = car.gear ?? 1;
        const angle = Math.round(car.angle ?? 0);
        const load = Math.abs(car.lateralG ?? 0).toFixed(2);
        const values = [rpm, velocity, unit, gear, angle, load, car.drifting].join('|');
        if (this.values === values) return;
        this.values = values;
        this.shiftLights(rpm);
        instruments(this.context, rpm, velocity, unit, gear, angle, load, car.drifting);
        this.lcd.needsUpdate = true;
    }

    dispose() {
        this.show(false);
        this.mirrors.dispose();
        this.root.removeFromParent();
        disposeTree(this.root);
    }
}

// Model-space width and overhang come from the selected car. The outer shoulders roll away from the raised creases.
function bonnet(root, material) {
    const surface = new THREE.PlaneGeometry(1, 1, 40, 13).rotateX(-PI / 2);
    const p = surface.attributes.position;
    for (let i = 0; i < p.count; i++) {
        const u = 2 * p.getX(i), t = 0.5 - p.getZ(i), x = Math.abs(u);
        const flare = Math.exp(-((x - 0.79) ** 2) * 75);
        const crease = Math.abs(x - (0.50 + t * 0.08));
        const y = -0.362 - t * 0.055 - 0.071 * t ** 5 + flare * 0.039 - x ** 15 * 0.107 + Math.min(0.012, crease * 0.19);
        p.setXYZ(i, u * (0.492 - 0.031 * t ** 4), y, -t * (1 - 0.095 * x ** 3));
    }
    surface.computeVertexNormals();
    const hood = new THREE.Mesh(surface, material);
    hood.name = 'Bonnet';
    hood.position.z = -1.09;
    root.add(hood);
    return hood;
}

/** Leather grain, satin metal, and light pipes. Local materials live exactly as long as their geometry. */
function parts(parent, quality) {
    const groups = new Map();
    function add(kind, geometry, color) {
        if (!groups.has(kind)) groups.set(kind, []);
        groups.get(kind).push(tint(geometry, color));
    }
    function finish() {
        for (const [kind, bucket] of groups) {
            const geometry = mergeGeometries(bucket);
            let material;
            if (kind === 'light') {
                material = new THREE.MeshBasicMaterial({ vertexColors: true });
            } else {
                const leather = kind === 'leather';
                const options = { vertexColors: true, emissive: leather ? 0x10111b : 0x0c0d13 };
                if (quality === 'low') options.emissive = leather ? 0x191922 : 0x14141c;
                if (leather) {
                    metricUVs(geometry, { scale: 5 });
                    options.map = grain();
                }
                material = quality === 'low'
                    ? new THREE.MeshPhongMaterial({ ...options, shininess: leather ? 8 : 40, specular: leather ? 0x383840 : 0x949db2 })
                    : new THREE.MeshStandardMaterial({ ...options, roughness: leather ? 0.77 : 0.34, metalness: leather ? 0 : 0.58 });
            }
            parent.add(new THREE.Mesh(geometry, material));
        }
    }
    return {
        parent, finish,
        leather: (g, c = 0x404452) => add('leather', g, c),
        metal: (g, c = 0xa2adba) => add('metal', g, c),
        light: (g, c = 0x4fe3ff) => add('light', g, c),
    };
}

function grain() {
    return canvasTexture(128, 128, ctx => {
        const random = rng(1987);
        const image = ctx.createImageData(128, 128);
        for (let i = 0; i < image.data.length; i += 4) {
            const n = random() * 55 + 180;
            image.data[i] = image.data[i + 1] = image.data[i + 2] = n;
            image.data[i + 3] = 255;
        }
        ctx.putImageData(image, 0, 0);
    }, { repeat: true });
}

function pad(w, h, depth, r = 0.008) {
    return new RoundedBoxGeometry(w, h, depth, 2, r);
}

function ring(radius, tube, start = 0, sweep = 2 * PI) {
    return new THREE.TorusGeometry(radius, tube, 10, Math.max(6, Math.ceil(sweep * 14)), sweep).rotateZ(start);
}

function disc(radius, depth, sides = 48) {
    return new THREE.CylinderGeometry(radius, radius, depth, sides).rotateX(PI / 2);
}

function rod(start, end, radius) {
    const line = new THREE.LineCurve3(new THREE.Vector3(...start), new THREE.Vector3(...end));
    return new THREE.TubeGeometry(line, 1, radius, 12);
}

function buildDash({ leather, metal, light }, accent) {
    // Moulded binnacle, lower dashboard, padded fascia and a satin inlay with a narrow edge-lit seam.
    leather(pad(1.76, 0.55, 0.42, 0.065).translate(0.316, -0.596, -0.792), 0x292b33);
    leather(pad(1.74, 0.11, 0.355, 0.045).translate(0.316, -0.363, -0.797), 0x444854);
    metal(pad(1.67, 0.089, 0.026).translate(0.32, -0.406, -0.58), 0x4c5568);
    light(pad(1.675, 0.004, 0.005).translate(0.32, -0.364, -0.564), accent);
    metal(pad(1.67, 0.009, 0.015).translate(0.32, -0.449, -0.565));
    leather(pad(0.377, 0.226, 0.27, 0.063).translate(0, -0.336, -0.721), 0x323441);
    metal(disc(0.041, 0.147).rotateX(-0.2).translate(0, -0.375, -0.56), 0x1d1f24);
    // The stalks and paddle switches stay on the column as the steering rim moves.
    for (const sign of [-1, 1]) {
        metal(rod([sign * 0.055, -0.363, -0.544], [sign * 0.226, -0.334, -0.519], 0.008), 0x252731);
        leather(pad(0.065, 0.027, 0.031).rotateZ(sign * 0.15).translate(sign * 0.234, -0.332, -0.519), 0x151925);
        for (let i = 0; i < 3; i++) metal(pad(0.002, 0.027, 0.031, 0.001).translate(sign * (0.25 + 0.004 * i), -0.329, -0.519), 0x696b74);
        light(pad(0.012, 0.002, 0.002, 0.001).translate(sign * 0.228, -0.333, -0.503), 0xc3d4ea);
        if (sign > 0) light(pad(0.002, 0.012, 0.002, 0.001).translate(sign * 0.228, -0.333, -0.503), 0xc3d4ea);
    }
    // Windscreen seal, cowl and defroster slots.
    leather(pad(1.71, 0.18, 0.43, 0.072).rotateX(-0.15).translate(0.32, -0.408, -1.056), 0x262934);
    metal(pad(1.7, 0.025, 0.028).translate(0.32, -0.305, -0.94), 0x191c23);
    // Double row of stitching at the rolled edge of the stitched dash cover.
    for (let i = 0; i < 123; i++) {
        const x = -0.47 + i * 0.013;
        if (Math.abs(x) < 0.195) continue;
        for (const y of [-0.324, -0.331]) {
            metal(new THREE.BoxGeometry(0.008, 0.0015, 0.002).translate(x, y, y > -0.329 ? -0.584 : -0.58), 0x9393a1);
        }
    }
    for (const x of [-0.28, 0.61, 0.91]) {
        metal(pad(0.21, 0.008, 0.064).translate(x, -0.307, -0.824), 0x141721);
        for (let i = -2; i < 3; i++) metal(new THREE.BoxGeometry(0.19, 0.004, 0.003).translate(x, -0.303, -0.824 + 0.011 * i), 0x5e6671);
    }
    // A-pillars, weather seals, headliner and the roll hoop across the windscreen.
    leather(pad(2.02, 0.2, 0.95, 0.04).translate(0.315, 0.364, 0), 0x22252c);
    metal(rod([-0.54, 0.263, -0.422], [1.18, 0.263, -0.422], 0.034), 0x4b5360);
    leather(rod([-0.56, 0.27, -0.455], [1.18, 0.27, -0.455], 0.029), 0x171921);
    for (const side of [-1, 1]) {
        const x = 0.32 + side * 0.855;
        const top = x - side * 0.077;
        leather(rod([x, -0.373, -0.763], [top, 0.327, -0.327], 0.05));
        leather(pad(0.179, 0.115, 0.31, 0.044).translate(x, -0.343, -0.69), 0x2d303c);
        metal(rod([x + side * 0.047, -0.373, -0.797], [top + side * 0.047, 0.327, -0.361], 0.023), 0x596275);
        leather(rod([x - side * 0.042, -0.373, -0.785], [top - side * 0.042, 0.327, -0.349], 0.021), 0x12141a);
        leather(pad(0.15, 0.47, 1.25, 0.04).translate(x, -0.526, -0.157), 0x3c404b);
        metal(pad(0.017, 0.055, 0.73).translate(x - side * 0.074, -0.392, -0.271), 0x72798b);
        light(rod([x - side * 0.08, -0.357, -0.625], [x - side * 0.08, -0.357, 0], 0.002), accent);
    }
    // Turbine vents with a rotating bezel and aluminium adjuster.
    for (const x of [-0.34, 0.295, 0.526, 0.942]) {
        const frame = g => g.scale(0.81, 0.81, 1).rotateX(-0.28).translate(x, -0.41, -0.556);
        metal(frame(disc(0.068, 0.083).translate(0, 0, -0.03)), 0x14151a);
        metal(frame(ring(0.067, 0.005).translate(0, 0, 0.012)), 0x8390ab);
        metal(frame(ring(0.058, 0.003).translate(0, 0, 0.013)), 0x545e73);
        for (let i = -3; i <= 3; i++) {
            const half = Math.sqrt(0.058 ** 2 - (0.014 * i) ** 2);
            metal(frame(new THREE.BoxGeometry(half * 2, 0.002, 0.013).rotateX(0.3).translate(0, i * 0.014, 0.015)), 0x54596b);
        }
        metal(frame(pad(0.04, 0.008, 0.012).translate(0, 0, 0.024)));
    }
    // Ignition button.
    const button = g => g.rotateX(-0.4).translate(0.411, -0.396, -0.552);
    metal(button(disc(0.032, 0.037)), 0x252837);
    light(button(ring(0.027, 0.002).translate(0, 0, 0.019)), 0xff2255);
    metal(button(disc(0.023, 0.012).translate(0, 0, 0.022)), 0xb41035);
    light(button(ring(0.009, 0.0014, 2.22, 4.99).translate(0, 0, 0.029)), 0xff7897);
    light(button(new THREE.BoxGeometry(0.0025, 0.011, 0.002).translate(0, 0.008, 0.029)), 0xff7897);
}

/** The glass, water beads and wiper arms share the same plane. A sweep is a half cosine each way. */
function windshield(root, quality) {
    const glass = new THREE.Group();
    glass.rotation.x = 0.62;
    glass.position.set(0, -0.313, -0.927);
    root.add(glass);
    // The graduated ceramic border at the roof masks the gap between glass and headliner.
    const frit = canvasTexture(512, 96, ctx => {
        const fade = ctx.createLinearGradient(0, 0, 0, 96);
        fade.addColorStop(0, '#0f1122ee');
        fade.addColorStop(0.54, '#11192b69');
        fade.addColorStop(1, '#13253e00');
        ctx.fillStyle = fade;
        ctx.fillRect(0, 0, 512, 96);
        ctx.fillStyle = '#090b14bb';
        for (let j = 0; j < 11; j++) for (let i = 0; i < 64; i++) {
            ctx.beginPath();
            ctx.arc(i * 8 + (j % 2) * 4, j * 7, 4.7 - 0.41*j, 0, 2 * PI);
            ctx.fill();
        }
    });
    frit.wrapS = THREE.RepeatWrapping;
    frit.repeat.x = 2.5;
    glass.add(new THREE.Mesh(new THREE.PlaneGeometry(1.63, 0.115).translate(0.32, 0.668, 0),
        new THREE.MeshBasicMaterial({ map: frit, transparent: true, depthWrite: false })));
    const blades = [0.21, 0.907].map(x => {
        const blade = new THREE.Mesh(mergeGeometries([
            disc(0.009, 0.02, 12),
            rod([0, 0, 0], [-0.348, 0.041, 0], 0.0045),
            pad(0.539, 0.009, 0.013).rotateZ(-0.029).translate(-0.35, 0.045, 0),
        ]), new THREE.MeshPhongMaterial({ color: 0x1e2025, shininess: 12 }));
        blade.position.x = x;
        glass.add(blade);
        return blade;
    });
    let sweep = 0;
    let wetGlass;
    return (dt, speed, rain) => {
        if (!rain && !sweep) return;
        const from = -blades[0].rotation.z;
        sweep += dt * (5.4 + Math.min(speed / 15, 2));
        if (sweep >= PI * 2) sweep = rain ? sweep % (2 * PI) : 0;
        const to = 0.63 * (1 - Math.cos(sweep));
        for (const blade of blades) blade.rotation.z = -to;
        wetGlass ??= droplets(glass, blades, quality === 'low' ? 350 : 850);
        wetGlass(dt, rain, Math.min(from, to), Math.max(from, to));
    };
}

/** One instanced draw, only during rain. Each bead records which angle of a blade will wipe it away. */
function droplets(glass, blades, count) {
    const map = canvasTexture(48, 48, ctx => {
        const rim = ctx.createRadialGradient(24, 21, 3, 24, 23, 23);
        rim.addColorStop(0, '#9ab7fa06');
        rim.addColorStop(0.65, '#25274950');
        rim.addColorStop(0.88, '#15243c9a');
        rim.addColorStop(1, '#17233d00');
        ctx.fillStyle = rim;
        ctx.fillRect(0, 0, 48, 48);
        ctx.lineCap = 'round';
        for (const [radius, angle, color, width] of [[17, 1.29, '#9ed3ff92', 5], [14, -2.02, '#edfaffea', 6]]) {
            ctx.beginPath();
            ctx.strokeStyle = color;
            ctx.lineWidth = width;
            ctx.arc(24, 23, radius, angle - 0.53, angle + 0.53);
            ctx.stroke();
        }
    });
    const material = new THREE.MeshBasicMaterial({ map, transparent: true, opacity: 0.67, depthWrite: false });
    const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), material, count);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.renderOrder = 12;
    glass.add(mesh);
    const random = rng(7311);
    const matrix = new THREE.Matrix4();
    function place(drop) {
        drop.age = -random() * 0.46;
        drop.size = 0.003 + random() ** 3 * 0.008;
        drop.x = -0.414 + random() * 1.46;
        drop.y = 0.035 + random() * 0.61;
        drop.wipe = Infinity;
        for (const blade of blades) {
            const dx = blade.position.x - drop.x;
            const distance = Math.hypot(dx, drop.y);
            if (distance < 0.09 || distance > 0.62 || dx <= 0) continue;
            // The blade is offset from the pivot by 34 mm and pitched relative to the arm.
            drop.wipe = Math.atan2(drop.y, dx) - Math.asin(0.034 / distance) - 0.029;
        }
    }
    const drops = Array.from({ length: count }, () => {
        const drop = {};
        place(drop);
        drop.age += random() * 0.84;
        return drop;
    });
    return (dt, rain, start, end) => {
        mesh.visible = rain;
        if (!rain) return;
        let visible = 0;
        for (const drop of drops) {
            drop.age += dt;
            if (drop.age < 0) continue;
            if (drop.age > 1.9 || (drop.wipe >= start - 0.012 && drop.wipe <= end + 0.012)) {
                place(drop);
                continue;
            }
            const size = drop.size * Math.min(1, drop.age * 8, (1.9 - drop.age) * 3);
            matrix.makeScale(size, size * 1.34, 1).setPosition(drop.x, drop.y, -0.008);
            mesh.setMatrixAt(visible++, matrix);
        }
        mesh.count = visible;
        mesh.instanceMatrix.needsUpdate = true;
    };
}

/** Separate rev warning above the steering rim stays in sight through a full turn. All diodes share one draw. */
function buildShiftLights({ parent, leather, metal }) {
    const place = g => g.rotateX(-0.24).translate(0, -0.183, -0.681);
    leather(place(pad(0.355, 0.093, 0.134, 0.032).translate(0, -0.017, -0.063)), 0x242631);
    metal(place(pad(0.327, 0.044, 0.013).translate(0, -0.007, 0.004)), 0x151921);
    const lenses = [];
    const colors = [];
    const off = new THREE.Color(0x29303c);
    for (let i = 0; i < 10; i++) {
        const x = Math.sign(i - 4.5) * (0.080 + Math.abs(i - 4.5) * 0.0163);
        const lens = place(new THREE.CircleGeometry(0.0058, 16).translate(x, -0.007, 0.012));
        lenses.push(tint(lens, off));
        colors.push(new THREE.Color(i < 5 ? 0x00eeff : i < 8 ? 0xffae16 : 0xff1839).multiplyScalar(3.4));
    }
    const geometry = mergeGeometries(lenses);
    const leds = geometry.attributes.color;
    const size = leds.count / colors.length;
    leds.setUsage(THREE.DynamicDrawUsage);
    parent.add(new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true })));
    let active = 0;
    return rpm => {
        const count = THREE.MathUtils.clamp(Math.floor(1 + (rpm / REDLINE_RPM - 0.56) * 23), 0, colors.length);
        if (count === active) return;
        active = count;
        for (let i = 0; i < colors.length; i++) {
            const c = i < count ? colors[i] : off;
            for (let j = 0; j < size; j++) leds.setXYZ(size * i + j, c.r, c.g, c.b);
        }
        leds.needsUpdate = true;
    };
}

/** A hooded digital repeater above the wheel remains readable at full lock. The binnacle carries both analogue dials. */
function buildDisplays({ parent, leather, metal }, lcd) {
    const upper = g => g.rotateX(-0.24).translate(0, -0.17, -0.65);
    leather(upper(pad(0.17, 0.078, 0.056, 0.013).translate(0, 0, -0.029)), 0x191b21);
    metal(upper(pad(0.161, 0.074, 0.011, 0.005).translate(0, 0, -0.005)), 0x627287);
    const repeater = upper(new THREE.PlaneGeometry(0.154, 0.068).translate(0, 0, 0.002));
    const uv = repeater.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) + 3) / 4, 0.28 + uv.getY(i) * 0.44);
    const cluster = g => g.scale(0.94, 0.84, 1).rotateX(-0.29).translate(0, -0.301, -0.55);
    leather(cluster(pad(0.345, 0.19, 0.14, 0.032).translate(0, 0, -0.09)), 0x20232b);
    metal(cluster(pad(0.294, 0.146, 0.035, 0.016).translate(0, 0, -0.02)), 0x696e7b);
    metal(cluster(pad(0.286, 0.14, 0.018).translate(0, 0, -0.01)), 0x141720);
    const panel = cluster(new THREE.PlaneGeometry(0.276, 0.136));
    for (let i = 0; i < panel.attributes.uv.count; i++) panel.attributes.uv.setX(i, panel.attributes.uv.getX(i) * 0.5);
    const gauge = g => g.rotateZ(0.096).rotateX(-0.31).rotateY(-0.47).translate(0.339, -0.222, -0.634);
    leather(pad(0.196, 0.08, 0.162, 0.027).rotateY(-0.47).translate(0.385, -0.315, -0.718));
    metal(pad(0.207, 0.017, 0.162).rotateY(-0.47).translate(0.385, -0.301, -0.718), 0x292c37);
    metal(gauge(disc(0.083, 0.109).translate(0, 0, -0.056)), 0x262933);
    metal(gauge(ring(0.08, 0.005)), 0xb5c4db);
    metal(gauge(ring(0.074, 0.004)), 0x393e47);
    const dial = gauge(new THREE.CircleGeometry(0.073, 64));
    for (let i = 0; i < dial.attributes.uv.count; i++) dial.attributes.uv.setX(i, (dial.attributes.uv.getX(i) + 2) / 4);
    parent.add(new THREE.Mesh(mergeGeometries([panel, dial, repeater]), new THREE.MeshBasicMaterial({ map: lcd })));
}

function buildWheel({ leather, metal, light }) {
    // 350 mm suede wheel. The gold centre mark, thumb grips and the perforated spokes rotate with the actual steering rack.
    leather(ring(0.168, 0.019), 0x525563);
    for (const a of [0, PI]) {
        leather(ring(0.164, 0.024, a - 0.35, 0.7), 0x363a46);
        metal(ring(0.167, 0.020, a + 0.36, 0.025), 0x818b9d);
        metal(ring(0.167, 0.020, a - 0.385, 0.025), 0x818b9d);
    }
    light(ring(0.168, 0.0194, PI / 2 - 0.064, 0.128), 0xffbc2f);
    for (const a of [-1, 1]) light(ring(0.168, 0.0194, PI / 2 + a * 0.109 - 0.01, 0.02), 0xf0f0ef);
    for (let i = 0; i < 88; i++) {
        const a = i * 2 * PI / 88;
        if (Math.abs(Math.sin(a)) > 0.4 && Math.abs(a - PI / 2) > 0.12) {
            light(new THREE.BoxGeometry(0.0012, 0.007, 0.001).translate(0.155, 0, 0.014).rotateZ(a), 0xb84354);
        }
    }
    // Machine open slots so that even at full lock the spokes only cover a sliver of the display.
    const spoke = new THREE.Shape();
    spoke.moveTo(0.029, -0.023);
    spoke.lineTo(0.161, -0.018);
    spoke.lineTo(0.161, 0.018);
    spoke.lineTo(0.029, 0.023);
    spoke.closePath();
    const slot = new THREE.Path();
    slot.absarc(0.076, 0, 0.0145, -PI / 2, PI / 2, true);
    slot.absarc(0.13, 0, 0.013, PI / 2, -PI / 2, true);
    slot.closePath();
    spoke.holes.push(slot);
    const geometry = new THREE.ExtrudeGeometry(spoke, { depth: 0.005, bevelSegments: 2, bevelThickness: 0.0015, bevelSize: 0.001, curveSegments: 8 });
    for (const a of [-0.19, PI + 0.19, -PI / 2]) metal(geometry.clone().translate(0, 0, -0.004).rotateZ(a), 0x9497a6);
    geometry.dispose();
    metal(disc(0.055, 0.026), 0x535869);
    metal(ring(0.053, 0.0027).translate(0, 0, 0.012));
    metal(disc(0.034, 0.014).translate(0, 0, 0.016), 0x141821);
    for (let i = 0; i < 6; i++) metal(disc(0.0044, 0.008, 6).translate(0, 0.043, 0.013).rotateZ(i * PI / 3));
    for (let i = -1; i <= 1; i++) light(new THREE.BoxGeometry(0.007, 0.024, 0.001).translate(i * 0.011, 0, 0.024).rotateZ(-0.4), [0x3dccea, 0xff386a, 0xffbd30][i + 1]);
}

function instruments(ctx, rpm, velocity, unit, gear, angle, load, drifting) {
    const cyan = '#49eaff';
    const white = '#edffff';
    const red = '#ff2857';
    const amber = '#ffb42c';
    const ink = '#080e19';
    const active = rpm > REDLINE_RPM * 0.94;
    const label = (text, x, y, size, color) => {
        ctx.fillStyle = color;
        ctx.font = 'bold ' + size + 'px Arial, sans-serif';
        ctx.fillText(text, x, y);
    };
    ctx.fillStyle = ink;
    ctx.fillRect(0, 0, 1024, 256);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const mph = unit === 'mph';
    const speedUnit = mph ? 'MPH' : 'KM/H';
    ctx.fillStyle = active ? red : '#15283a';
    ctx.fillRect(943, 79, 72, 98);
    label(gear, 979, 131, 88, active ? white : amber);
    label(velocity, 858, 116, 88, white);
    label(speedUnit, 856, 163, 23, cyan);
    // Backlit concentric scales, with a red zone on the rev dial and moving swept pointers.
    const dial = (x, value, max, divisions, name, scale, warning) => {
        ctx.save();
        ctx.translate(x, 128);
        const turn = t => (t - 0.5) * PI * 1.46;
        const ratio = Math.min(1, value / max);
        const arc = (r, width, colour, start, end) => {
            ctx.beginPath();
            ctx.strokeStyle = colour;
            ctx.lineWidth = width;
            ctx.arc(0, 0, r, turn(start) - PI / 2, turn(end) - PI / 2);
            ctx.stroke();
        };
        arc(115, 3, '#4d617a', 0, 1);
        arc(105, 10, '#20374c', 0, 1);
        if (warning) arc(106, 10, red, REDLINE_RPM / max, 1);
        arc(105, 8, warning && active ? red : cyan, 0, ratio);
        for (let i = 0; i <= 4 * divisions; i++) {
            const t = i / (4 * divisions), a = turn(t);
            ctx.save();
            ctx.rotate(a);
            ctx.fillStyle = i % 4 ? '#b5c3cc' : white;
            ctx.fillRect(i % 4 ? -1.5 : -2.6, -113, i % 4 ? 3 : 5.2, i % 4 ? 9 : 18);
            ctx.restore();
            if (i % 4 === 0) label(Math.round(max * t / scale), 76 * Math.sin(a), -76 * Math.cos(a), scale === 1 ? 17 : 23, white);
        }
        ctx.save();
        ctx.rotate(turn(ratio));
        ctx.fillStyle = '#ff4b32';
        ctx.beginPath();
        ctx.moveTo(-5, 15);
        ctx.lineTo(-1.6, -105);
        ctx.lineTo(1.6, -105);
        ctx.lineTo(5, 15);
        ctx.fill();
        ctx.restore();
        arc(11, 10, '#9db1c5', 0, 1);
        label(value, 0, 46, 34, warning && active ? red : white);
        label(name, 0, 85, 20, cyan);
        ctx.restore();
    };
    dial(131, rpm, 8000, 8, 'RPM', 1000, true);
    dial(381, velocity, mph ? 180 : 300, 6, speedUnit, 1, false);
    // Signed drift angle: positive is a slide to the left. The pointer travels through a 240° sweep.
    ctx.save();
    ctx.translate(640, 128);
    for (let i = -18; i <= 18; i++) {
        ctx.save();
        ctx.rotate(i * PI / 27);
        ctx.fillStyle = Math.abs(i) > 14 ? red : Math.abs(i) > 2 ? cyan : '#6a8199';
        ctx.fillRect(-2.5, -118, 5, i % 3 ? 10 : 22);
        ctx.restore();
    }
    ctx.save();
    ctx.rotate(-angle * PI / 135);
    ctx.fillStyle = amber;
    ctx.beginPath();
    ctx.moveTo(-11, -76);
    ctx.lineTo(0, -121);
    ctx.lineTo(11, -76);
    ctx.fill();
    ctx.restore();
    label('DRIFT', 0, -48, 23, drifting ? amber : white);
    label(Math.abs(angle) + '°', 2, 9, 72, drifting ? cyan : white);
    label(load + ' G', 0, 76, 28, '#aaccdf');
    ctx.restore();
}
