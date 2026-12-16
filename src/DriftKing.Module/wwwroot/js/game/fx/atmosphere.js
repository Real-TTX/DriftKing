// One line batch. Rain falls in world space in a repeating volume, speed streaks stay near the screen edges.
import * as THREE from 'three';
import { rng } from '../render/kit.js';

export function createAtmosphere(scene, quality) {
    const random = rng(617);
    const count = { low: 1250, medium: 2900, high: 4700 }[quality] ?? 2900;
    const streaks = 62;
    const positions = [];
    const endpoints = [];
    for (let i = 0; i < count + streaks; i++) {
        const x = random(), y = random(), z = random();
        positions.push(x, y, z, x, y, z);
        endpoints.push(i < count ? 0 : 2, i < count ? 1 : 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('endpoint', new THREE.Float32BufferAttribute(endpoints, 1));
    const uniforms = {
        clock: { value: 0 },
        motion: { value: 0 },
        velocity: { value: new THREE.Vector3() },
    };
    const material = new THREE.ShaderMaterial({
        uniforms,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        vertexShader: `
            attribute float endpoint;
            uniform float clock, motion;
            uniform vec3 velocity;
            varying float opacity;
            void main() {
                if (endpoint > 1.5) {
                    // Fan the ends out from the vanishing point. Leave the central 70% of the picture clear.
                    vec2 dir = vec2(cos(position.x * 6.283), sin(position.x * 6.283));
                    dir /= max(abs(dir.x), abs(dir.y));
                    float progress = fract(clock * (0.9 + motion * 1.6) + position.z);
                    float radius = 0.72 + progress * 0.52 + (endpoint - 2.0) * (0.06 + 0.15 * motion);
                    opacity = motion * (0.14 + position.y * 0.21) * (endpoint - 2.0) * smoothstep(0.0, 0.35, progress);
                    gl_Position = vec4(dir * radius, -0.98, 1.0);
                } else {
                    vec3 extent = vec3(36., 14., 36.);
                    vec3 drift = vec3(1.7, -13.0 - 4.0 * position.x, 0.6);
                    vec3 rel = mod(position * extent + drift * clock - cameraPosition, extent) - extent * 0.5;
                    float dist = length(rel);
                    rel += (drift - velocity) * endpoint * 0.013;
                    opacity = smoothstep(2.0, 4.0, dist) * (1.0 - smoothstep(8.0, 18.0, dist))
                        * mix(0.07, 0.44, endpoint) * (0.38 + position.z);
                    gl_Position = projectionMatrix * viewMatrix * vec4(cameraPosition + rel, 1.0);
                }
            }`,
        fragmentShader: `
            varying float opacity;
            void main() {
                gl_FragColor = vec4(0.52, 0.7, 0.93, opacity);
            }`,
    });
    const lines = new THREE.LineSegments(geo, material);
    lines.frustumCulled = false;
    lines.renderOrder = 8;
    lines.visible = false;
    scene.add(lines);
    return {
        update(dt, car, prefs, mode) {
            const rain = prefs.weather === 'rain';
            const strength = prefs.speedLines && mode !== 'cockpit' && mode !== 'orbit'
                ? THREE.MathUtils.smoothstep(car.speed ?? 0, 24, 54) : 0;
            lines.visible = rain || strength > 0;
            if (!lines.visible) return;
            geo.setDrawRange(rain ? 0 : 2 * count, 2 * ((rain ? count : 0) + (strength > 0 ? streaks : 0)));
            uniforms.velocity.value.set(car.vx, 0, car.vz);
            uniforms.clock.value += dt;
            uniforms.motion.value = strength;
        },
        dispose() {
            lines.removeFromParent();
            material.dispose();
            geo.dispose();
        },
    };
}
