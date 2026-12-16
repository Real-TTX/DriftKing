// Navigation and radio for free roam and the solo story. The route and the story persist independently of race results.
import * as THREE from 'three';
import { atlas } from './city-atlas.js';
import { settings } from '../settings.js';
import { audio } from '../audio.js';
import { paths, pad, beyondCity } from '../world/maps/tokyo-roads.js';
import { blocks } from '../world/maps/tokyo-plan.js';
import { LOCATIONS, FINALE, createStory, complete, takePhoto, respawn, inGarage, routeTo, distance } from './city-story.js';

export async function createCityDrive(options, scene, quality) {
    const [ambient, rivals, { TrafficSimulation }] = await Promise.all([
        import('./traffic.js'), options.story ? null : import('./city-duels.js'), import('./traffic-sim.js'),
    ]);
    const simulation = new TrafficSimulation();
    const obstacles = [];
    const traffic = ambient.createTraffic(scene, quality);
    const duels = rivals?.createCityDuels(scene, quality, options);
    const { story, chapter, location, key } = options;
    let destination = -1;
    let drivers = [], following = null, waypoint = null;
    let pendingShot = null;
    const plot = story ? createStory(chapter, count => {
        pendingShot = count - 1;
        complete(key, count);
    }) : null;
    const beacon = marker(scene);
    let cameraRig, me, ui, radar, route = [], target, elapsed = 0, messageTime = 0, navTime = 0;
    const set = (name, value) => {
        if (ui[name].textContent !== value) ui[name].textContent = value;
    };
    function radio(name, text) {
        set('speaker', name);
        set('message', text);
        messageTime = Math.max(6, text.length / 14);
        ui.radio.hidden = false;
    }
    function dialogue() {
        const c = plot?.chapter;
        if (!story) return;
        else if (c) radio(c.who, c.line);
        else radio('Bis zum ersten Zug · Ende', FINALE);
    }
    const friends = () => drivers.filter(c => c !== me && c.snapshots.length);
    const tracked = () => following == null ? null : friends().find(c => c.playerId === following);
    const nameOf = () => waypoint ? 'Wegpunkt' : tracked()?.name ?? LOCATIONS[destination]?.name ?? 'Aus';
    function navigate(p, driving = true) {
        const c = plot?.chapter, goal = plot?.goal;
        const district = p.x < -371 ? (p.y > 29 ? 'Mori-Pass' : 'Bergwald')
            : p.x > 371 ? (p.x > 936 ? 'Küstenstraße' : p.z > 300 ? 'Industriekai' : 'East Yard')
            : p.z < -311 ? 'Sakura-Park' : p.z > 729 ? 'Hafenbrücke' : p.z > 311 ? 'Containerhafen'
            : inGarage(p) ? ['Parkhaus · EG', 'Parkhaus · 1. OG', 'Parkhaus · 2. OG', 'Parkhaus · Dach'][Math.round(p.y / 5)]
            : p.z > 248 ? 'Uferstraße' : p.x < -90 ? 'Westbahnhof' : p.x > 90 ? 'Ostviertel' : 'Shibuya';
        const match = duels?.objective();
        if (match) {
            set('title', match.title);
            set('objective', match.label);
            set('detail', match.detail);
            ui.fill.style.width = `${match.percent}%`;
            target = match.target;
            route = routeTo(p, target);
            ui.arrow.style.display = route.length ? '' : 'none';
            return;
        }
        set('title', c ? `${plot.index + 1}/6 · ${c.title}` : district);
        set('objective', goal?.text ?? (waypoint || destination >= 0 || tracked() ? `Ziel · ${nameOf()}` : story ? 'Story abgeschlossen' : 'Freie Fahrt'));
        target = goal?.point ?? waypoint ?? tracked()?.remoteState ?? LOCATIONS[destination]?.point;
        if (goal?.roof && p.y >= 14.8) target = null;
        if (driving && (waypoint || destination >= 0) && distance(p, target) < 14 && Math.abs(p.y - target.y) < 1.2) {
            radio('Angekommen', nameOf());
            audio.ui('bank');
            destination = -1;
            waypoint = null;
            target = null;
        }
        route = routeTo(p, target);
        const metres = route.reduce((n, node, i) => n + distance(node, route[i - 1] ?? p), 0);
        ui.arrow.style.display = route.length ? '' : 'none';
        const amount = goal?.drift ?? goal?.score;
        set('detail', amount && !target ? `${plot.earned} / ${amount} ${goal.drift ? 'm' : 'Punkte'}` :
            target ? `${Math.ceil(metres)} m · ${district}` : `${Math.floor(me.score.distance)} m gedriftet`);
        ui.fill.style.width = amount ? `${Math.min(100, 100 * plot.earned / amount)}%` : '0';
    }
    return {
        story,
        ready: duels?.ready,
        online: !!options.online,
        code: options.code,
        spawnAt(seat) {
            if (options.online) return { x: seat % 2 ? 3.2 : -3.2, y: 0, z: -62 - Math.floor(seat / 2) * 7.5, yaw: 0 };
            return plot?.chapter.start ?? LOCATIONS[location].spawn;
        },
        regroup() {
            if (!options.online || duels?.canCancel()) return false;
            const p = this.spawnAt(me.seat);
            me.physics.reset(p.x, p.y, p.z, p.yaw);
            me.score.resetChain();
            cameraRig.snap();
            navigate(me.physics, false);
            return true;
        },
        beforeFrame: (seconds, live) => duels?.beforeFrame(seconds, live),
        driveTraffic(dt, seconds, racing, hits) {
            const p = me.physics;
            const { traffic: density, trafficCollisions } = settings.get();
            obstacles.length = 0;
            for (const car of drivers) if (car !== me && car.snapshots?.length) obstacles.push(car.remoteState);
            for (const rival of duels?.list ?? []) if (!rival.state.hidden) obstacles.push(rival.state);
            // Clamp relative travel per step so a fast head-on contact can't skip the bumpers.
            const steps = racing && density !== 'off' ? Math.min(6, Math.max(1, Math.ceil(dt * (p.speed + 23) / 1.15))) : 1;
            const h = dt / steps;
            let impact = 0;
            for (let i = 1; i <= steps; i++) {
                if (racing) p.update(h, me.controls, me.ground);
                simulation.update(h, seconds - (steps - i) * h, p, density, racing && trafficCollisions,
                    obstacles, hits, me.ground.colliders);
                if (racing) impact = Math.max(impact, p.impact);
            }
            p.impact = impact;
        },
        receive: msg => duels?.receive(msg),
        disconnected: () => duels?.disconnected(),
        menu: open => duels?.menu(open),
        ghost: car => !!duels?.ghost(car),
        canCancel: () => duels?.canCancel(),
        cancel: () => duels?.cancel(),
        get busy() { return !!duels?.npcBusy; },
        reset: p => duels?.resetPoint() ?? respawn(p, target),
        indoors: p => inGarage(p) && p.y < 14.85,
        destination: nameOf,
        showMap(host,go,exit) {
            atlas(host, {p:me.physics,friends:friends(),tuners:duels?.list??[],following,destination,waypoint}, (i,place)=>{
                following=place?.id??null;
                waypoint=i<0 ? place?.point??null : null;
                destination=following==null ? i : -1;
                navigate(me.physics,false);
                go();
            },exit);
        },
        summary() {
            if (duels?.canCancel()) return 'Dein Duell läuft. In Online-Räumen läuft die Zeit auch im Menü weiter.';
            if (waypoint) return 'Das Navi führt dich zum gewählten Wegpunkt.';
            if (tracked()) return `Das Navi folgt ${nameOf()}.`;
            if (plot?.chapter) return `${plot.chapter.title} · ${plot.goal.text}. ${plot.chapter.who} — ${plot.chapter.line}`;
            return story ? FINALE : destination < 0 ? 'Fahr frei durch Tokio oder wähle ein Ziel auf der Karte.' : LOCATIONS[destination].text;
        },
        mount(host, car, cars, rig, hud) {
            me = car;
            cameraRig = rig;
            drivers = cars;
            duels?.mount(host, car, cars, rig, hud);
            host.classList.add('hud--city');
            host.insertAdjacentHTML('beforeend', `<section class="city-nav hud-box">
                <svg data-city="arrow" viewBox="0 0 42 42" aria-hidden="true"><path d="M21 2L38 39 21 31 4 39Z" fill="#33eaff"/></svg>
                <div><small data-city="title"></small><b data-city="objective"></b><span data-city="detail"></span></div>
                <i data-city="fill"></i></section>
                <aside class="city-radio hud-box" data-city="radio" aria-live="polite">
                    <small data-city="speaker"></small><div data-city="message"></div></aside>`);
            ui = Object.fromEntries([...host.querySelectorAll('[data-city]')].map(e => [e.dataset.city, e]));
            radar = cityMap(host.querySelector('[data-hud="minimap"]'));
            navigate(car.physics);
            dialogue();
            if (!story) ui.radio.hidden = true;
        },
        update(dt, seconds, effects) {
            duels?.update(dt, seconds, effects);
            traffic.update(seconds, me.physics, settings.get().traffic, simulation.poses);
            const p = me.physics;
            elapsed += dt;
            messageTime -= dt;
            if (messageTime <= 0) ui.radio.hidden = true;
            const before = plot?.index;
            if (plot?.update(p, me.score)) {
                audio.ui('bank');
                navTime = 0;
                if (before !== plot.index) dialogue();
            }
            navTime -= dt;
            if (navTime <= 0) {
                navTime = 0.065;
                navigate(p);
                radar(p, route, target, duels?.markers() ?? []);
            }
            if (route.length) {
                const next = route[0];
                const turn = p.yaw - Math.atan2(next.x - p.x, next.z - p.z);
                ui.arrow.style.transform = `rotate(${turn}rad)`;
            }
            beacon.update(target, p, elapsed);
        },
        afterRender(canvas) {
            if (pendingShot === null) return;
            takePhoto(key, pendingShot, canvas);
            pendingShot = null;
            if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
                ui.radio.animate([{ transform: 'translateX(20px)', opacity: 0 }, { transform: 'none', opacity: 1 }], 300);
            }
        },
        dispose() {
            duels?.dispose();
            traffic.dispose();
            beacon.dispose();
        },
    };
}

/** A checkpoint on the actual road surface. Keep it out of view through the ceiling below a garage target. */
function marker(scene) {
    const root = new THREE.Group();
    const material = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.06, 2.6, 3.2), transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(new THREE.RingGeometry(5.8, 6.05, 48), material);
    ring.rotation.x = -Math.PI / 2;
    const pin = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.115, 5, 4), material);
    root.add(ring, pin);
    scene.add(root);
    root.visible = false;
    return {
        update(point, p, t) {
            root.visible = !!point && (beyondCity(point.x,point.z) || Math.abs(point.y - p.y) < 4.8);
            if (!root.visible) return;
            root.position.set(point.x, point.y + 0.085, point.z);
            pin.position.y = 2.6 + Math.sin(t * 3) * 0.2;
            pin.rotation.y = Math.atan2(p.x - point.x, p.z - point.z);
            ring.scale.setScalar(1 + Math.sin(t * 3) * 0.055);
        },
        dispose() {
            root.removeFromParent();
            ring.geometry.dispose();
            pin.geometry.dispose();
            material.dispose();
        },
    };
}

function cityMap(canvas) {
    canvas.width = canvas.height = 420;
    const ctx = canvas.getContext('2d');
    ctx.lineJoin = ctx.lineCap = 'round';
    const dot = (x, z, radius, color) => {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(x, z, radius, 0, Math.PI * 2);
        ctx.fill();
    };
    const stroke = (c, width) => {
        ctx.strokeStyle = c;
        ctx.lineWidth = width;
        ctx.stroke();
    };
    return (p, route, target, cars) => {
        const inside = inGarage(p);
        const scale = inside ? 1.72 : beyondCity(p.x,p.z) ? 0.54 : 0.46;
        const x = n => 210 + (n - (inside ? 234 : p.x)) * scale;
        const z = n => 210 + (n - (inside ? 150 : p.z)) * scale;
        ctx.clearRect(0, 0, 420, 420);
        if (inside) {
            ctx.fillStyle = '#36364e';
            ctx.fillRect(x(132), z(112), 216 * scale, 76 * scale);
            ctx.textAlign = 'center';
            ctx.font = 'bold 24px sans-serif';
            ctx.fillStyle = '#ffffff';
            ctx.fillText(['EG', '1. OG', '2. OG', 'DACH'][Math.round(p.y / 5)], 210, 88);
            for (const center of [123, 177]) {
                ctx.fillStyle = '#131326';
                ctx.fillRect(x(165), z(center - 9), 50 * scale, 18 * scale);
                ctx.fillStyle = '#ffcb65';
                ctx.fillText('‹  ›', x(190), z(center) + 8);
            }
            ctx.fillStyle = '#e7e5ff';
            ctx.fillText('P', x(315), z(150) + 10);
        } else {
            ctx.fillStyle = '#163832';
            ctx.fillRect(x(-1600), z(-1300), 1229*scale, 2600*scale);
            ctx.fillRect(x(-371), z(-1300), 742*scale, 989*scale);
            ctx.fillStyle = '#13324d';
            ctx.beginPath();
            ctx.ellipse(x(0), z(-596), 186*scale, 174*scale, 0,0,Math.PI*2);
            ctx.fill();
            ctx.fillRect(x(-371),z(785),742*scale,500*scale);
            ctx.beginPath();
            for (const line of Object.values(paths)) {
                ctx.moveTo(x(line[0].x),z(line[0].z));
                for (let i=1;i<line.length;i+=3) ctx.lineTo(x(line[i].x),z(line[i].z));
                ctx.lineTo(x(line.at(-1).x),z(line.at(-1).z));
            }
            stroke('#818da7',18*scale);
            dot(x(pad.x),z(pad.z),pad.r*scale,'#818da7');
            ctx.fillStyle = '#767791';
            ctx.fillRect(x(-371), z(-311), 742 * scale, 622 * scale);
            ctx.fillStyle = '#171629';
            for (const block of blocks) {
                ctx.beginPath();
                for (const v of block.outline) ctx.lineTo(x(v.x), z(v.z));
                ctx.fill();
            }
            ctx.fillStyle = '#533453';
            ctx.fillRect(x(131), z(111), 218 * scale, 78 * scale);
            ctx.fillStyle = '#ffc4de';
            ctx.textAlign = 'center';
            ctx.font = 'bold 26px sans-serif';
            ctx.fillText('P', x(240), z(150) + 10);
            for (const { point } of LOCATIONS) dot(x(point.x), z(point.z), 5, '#ffc13c');
        }
        if (target) {
            ctx.beginPath();
            ctx.moveTo(x(p.x), z(p.z));
            for (const q of route) {
                ctx.lineTo(x(q.x), z(q.z));
                if (inside && (Math.abs(q.y - p.y) > 3 || !inGarage(q))) break;
            }
            stroke('#052530', 12);
            stroke('#28eaff', 7);
            if (!inside || Math.abs(target.y - p.y) < 3) {
                dot(x(target.x), z(target.z), 12, '#2ff2ff');
                dot(x(target.x), z(target.z), 6, '#111223');
            }
        }
        for (const car of cars) {
            const pos = car.state;
            if (inside && (!inGarage(pos) || Math.abs(pos.y - p.y) > 2.5)) continue;
            dot(x(pos.x), z(pos.z), car.chosen ? 12 : 9, car.chosen ? '#fff' : '#100d22');
            dot(x(pos.x), z(pos.z), car.chosen ? 9 : 6, car.state.busy && !car.chosen ? '#afa2c1' : car.human ? '#54faff' : '#ff963f');
        }
        ctx.save();
        ctx.translate(x(p.x), z(p.z));
        ctx.rotate(-p.yaw);
        ctx.beginPath();
        ctx.moveTo(0, 17);
        ctx.lineTo(-12, -12);
        ctx.lineTo(0, -7);
        ctx.lineTo(12, -12);
        ctx.closePath();
        ctx.fillStyle = '#ff2878';
        ctx.fill();
        stroke('#fff', 3.5);
        ctx.restore();
    };
}
