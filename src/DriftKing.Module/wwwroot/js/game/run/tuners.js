// Tokyo rivals are non-blocking during a challenge. Spawns, duel timing and the invitation HUD
// are owned by city-duels. A challenge never alters the room's cruising clock.
import { Vehicle } from '../car/vehicle.js';
import { audio } from '../audio.js';
import { DUEL_ROUTES } from './duel-routes.js';
import { createDrivers, FADE, updateDrivers } from './tuner-driver.js';

const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export function createTuners(scene, quality) {
    const list = createDrivers(DUEL_ROUTES);
    let audible, voice;
    for (const t of list) {
        t.vehicle = new Vehicle(t.view);
        const model = t.vehicle.model;
        model.visible = false;
        scene.add(model);
        t.vehicle.update(0, t.state);
    }

    function nearest(player, range = 65, includeBusy = false) {
        let closest = null;
        for (const t of list) {
            if (t.state.hidden || t.returning > 0 || (!includeBusy && t.state.busy)) continue;
            if (Math.abs((player.y ?? 0) - t.state.y) > 3) continue;
            const d = distance(t.state, player);
            if (d <= range) {
                range = d;
                closest = t;
            }
        }
        return closest;
    }

    // Reserve a single positional voice. Keep it until the pass is over so two cars alongside
    // each other cannot constantly swap the engine sound.
    function sound(player, camera, opponent) {
        if (!audio.unlocked) return;
        const keep = audible && !audible.returning && !audible.state.hidden &&
            Math.abs((player.y ?? 0) - audible.state.y) < 5 && distance(player, audible.state) < 60;
        const driver = opponent && distance(player, opponent.state) < 50 ? opponent : keep ? audible : nearest(player, 40, true);
        if (driver !== audible) {
            voice?.dispose();
            audible = driver;
            voice = driver ? audio.engine({
                body: driver.view.body, turbo: driver.view.levels.turbo, exhaust: driver.view.fitment.exhaust,
            }) : null;
        }
        if (!voice) return;
        const s = driver.state;
        const physics = driver.route ? driver.physics : null;
        voice.update({
            rpm: physics?.rpm ?? 900 + s.speedKmh * 72 + s.rearSlip * 160,
            gear: physics?.gear, speed: s.speedKmh / 3.6, slip: s.rearSlip,
            throttle: physics ? driver.driver.controls.throttle : s.braking ? 0 : 0.4,
            distance: distance(player, s), pan: audio.pan(camera, s.x, s.z),
        });
    }

    /** Each duel is { startAt?, tunerId, routeId, mode: 'race' | 'drift', seconds }, negative during countdown. */
    function update(dt, elapsedSeconds, player, effects, ownDuel, remoteDuels = []) {
        updateDrivers(list, DUEL_ROUTES, dt, elapsedSeconds, ownDuel, remoteDuels);
        for (const t of list) {
            const model = t.vehicle.model;
            const s = t.state;
            const eye = effects?.camera?.position;
            const d = distance(player, s);
            model.visible = !s.hidden && d < (quality === 'low' ? 135 : 205) &&
                (!eye || eye.y > s.y + 2.4 || distance(eye, s) > 3.2);
            if (t.returning > 0 && model.visible) {
                t.fade ??= localFade(model);
                t.fade.set(Math.abs(1 - t.returning / FADE));
            } else if (t.fade) {
                t.fade.restore();
                t.fade = null;
            }
            const fx = model.visible && d < 75 && !t.returning && effects;
            // Break old tyre strips across teleports or a jump in the server clock.
            if (!fx || distance(model.position, s) > 4) {
                if (t.marking) for (const id of t.vehicle.wheelIds) effects?.skids?.mark(id, 0, 0, 0, 0);
            }
            t.marking = !!fx;
            if (model.visible && t.returning <= FADE) {
                t.vehicle.update(dt, s, fx);
                model.rotation.z = s.roll;
            }
        }
        sound(player, effects?.camera, ownDuel && list.find(t => t.id === ownDuel.tunerId));
    }

    return {
        list, nearest, update,
        ready: Promise.all(list.map(t => t.vehicle.parts.ready)),
        dispose() {
            voice?.dispose();
            for (const t of list) {
                t.fade?.restore();
                t.vehicle.dispose();
            }
        },
    };
}

// Most cars share glass, rims, lights and trim. Fade temporary material copies only on this opponent.
function localFade(model) {
    const copies = new Map(), original = new Map();
    function copy(m) {
        if (!copies.has(m)) {
            const clone = m.clone();
            clone.transparent = true;
            if (clone.isShaderMaterial) clone.visible = false;
            copies.set(m, clone);
        }
        return copies.get(m);
    }
    model.traverse(o => {
        if (!o.material) return;
        original.set(o, o.material);
        o.material = Array.isArray(o.material) ? o.material.map(copy) : copy(o.material);
    });
    return {
        set(alpha) { for (const [m, clone] of copies) clone.opacity = m.opacity * alpha; },
        restore() {
            for (const [o, material] of original) o.material = material;
            for (const clone of copies.values()) clone.dispose();
        },
    };
}
