// The server decides the outcome between friends. AI challenges run locally, using the same gates and grid.
import * as THREE from 'three';
import { audio } from '../audio.js';
import { html, raw, toast, copyInvite } from '../ui.js';
import { distance } from './city-story.js';
import { createTuners } from './tuners.js';
import { beyondCity } from '../world/maps/tokyo-roads.js';
import { DUEL_ROUTES, PLAYER_ROUTES, nearestRoute, passedGate } from './duel-routes.js';

const modes = { race: 'Rennen', drift: 'Driftduell' };
const button = (action, key, label) => raw(html`<button data-duel="${action}"><kbd>${key}</kbd>${label}</button>`);
const clock = seconds => `${Math.ceil(Math.max(0, seconds))} s`;
const range = (p, other) => {
    const d = distance(p,other);
    return Math.abs(p.y-other.y) > (beyondCity(p.x,p.z) ? 3 + d*0.12 : 3) ? Infinity : d;
};

export function createCityDuels(scene, quality, options) {
    const tuners = createTuners(scene, quality);
    const labels = new Map(), worldPoint = new THREE.Vector3();
    let host, panel, me, cars, rig, hud, crew;
    let live = false, menuOpen = false, disposed = false, waiting = false, time = 0;
    let target, pinned, candidates = [], visible = [], match = null, result = null;
    let lastView, lastTick, lastRefresh = -1;
    const humans = () => cars.filter(c => c !== me && c.snapshots.length && !c.loading);
    const players = () => [
        ...humans().map(c => ({ key: 'p' + c.seat, id: c.seat, human: true, name: c.name, state: c.remoteState })),
        ...tuners.list.filter(t => !t.state.hidden).map(t => ({ key: 't' + t.id, id: t.id, human: false, name: t.name, state: t.state })),
    ];
    function refresh() {
        const p = me.physics;
        visible = players();
        for (const item of visible) item.distance = range(p, item.state);
        candidates = visible.filter(o => !o.state.busy && o.distance <= (o.human ? 50 : 65))
            .sort((a, b) => Number(b.human) - Number(a.human) || a.distance - b.distance);
        const old = candidates.find(o => o.key === pinned);
        target = old ?? candidates[0];
        if (!old) pinned = null;
        const chosen = match ? (match.npc ? 't' : 'p') + match.rival : target?.key;
        for (const item of visible) item.chosen = item.key === chosen;
        if (crew) {
            const text = `Code ${options.code} · ${cars.length} online`;
            if (crew.textContent !== text) crew.textContent = text;
        }
    }
    function badges() {
        for (const [k, el] of labels) if (!visible.some(o => o.key === k)) { el.remove(); labels.delete(k); }
        for (const item of visible) {
            let tag = labels.get(item.key);
            const p = item.state;
            if (item.distance > (item.human ? 135 : 84) || item.distance < 2) {
                if (tag) tag.hidden = true;
                continue;
            }
            worldPoint.set(p.x, p.y + 2.45, p.z).project(rig.camera);
            const { x, y, z } = worldPoint;
            if (z < -1 || z >= 1 || Math.abs(x) > 0.94 || Math.abs(y) > 0.85) {
                if (tag) tag.hidden = true;
                continue;
            }
            if (!tag) {
                tag = document.createElement('span');
                tag.className = 'city-tag' + (item.human ? ' is-friend' : '');
                host.appendChild(tag);
                labels.set(item.key, tag);
            }
            tag.hidden = false;
            tag.classList.toggle('is-target', item.chosen);
            const label = item.state.busy && !item.chosen ? `${item.name} · Im Duell` : item.name;
            if (tag.textContent !== label) tag.textContent = label;
            tag.style.left = `${50 * (1 + x)}%`;
            tag.style.top = `${50 * (1 - y)}%`;
        }
    }

    async function request(method, ...args) {
        if (waiting || disposed) return;
        waiting = true;
        try { return await options.invoke(method, ...args); }
        catch (e) { if (!disposed) toast(e.message, 'bad'); }
        finally { waiting = false; }
    }
    function grid(duel) {
        const p = duel.route.spawn(duel.slot);
        me.physics.reset(p.x, p.y, p.z, p.yaw);
        me.score.resetChain();
        duel.base = me.score.total;
        lastTick = null;
        result = null;
        hud.banner(null);
        rig.snap();
        audio.ui('bank');
    }
    async function startAi(mode) {
        const route = nearestRoute(me.physics);
        const { id, name } = target;
        let delay = 3;
        if (options.online) {
            const accepted = await request('ChallengeTuner', id, route.id, mode);
            if (!accepted || disposed || match) return;
            delay = (accepted.startAt - accepted.serverNow) / 1000;
        }
        match = { npc: true, mode, route, rival: id, name, slot: 0,
            start: time + delay, total: mode === 'drift' ? 45 : 120, mine: 0, theirs: 0 };
        grid(match);
    }
    function finish(title, line) {
        hud.countdown(null);
        match = null;
        pinned = null;
        lastTick = null;
        result = { until: time + 3.2, title, line };
        hud.banner(title, line);
        audio.ui('bank');
    }
    function receive(msg) {
        if (disposed || ![msg.from, msg.to].includes(me.seat)) return;
        if (match?.npc) {
            if (msg.status === 'pending') void request('AnswerDuel', msg.id, false);
            return;
        }
        const slot = msg.from === me.seat ? 0 : 1;
        const rival = slot === 0 ? msg.to : msg.from;
        const name = cars.find(c => c.seat === rival)?.name ?? match?.name ?? 'Fahrer';
        const mine = slot === 0 ? msg.scoreA : msg.scoreB;
        const theirs = slot === 0 ? msg.scoreB : msg.scoreA;
        if (msg.status === 'pending') {
            match = { id: msg.id, pending: true, mode: msg.mode, rival, name, slot, until: time + (msg.endsAt - msg.serverNow) / 1000 };
            result = null;
            hud.banner(null);
            audio.ui('countdown');
        } else if (msg.status === 'active') {
            if (match?.id !== msg.id || match.pending) {
                match = { id: msg.id, mode: msg.mode, route: PLAYER_ROUTES[msg.routeId], rival, name, slot,
                    start: time + (msg.startAt - msg.serverNow) / 1000, total: (msg.endsAt - msg.startAt) / 1000 };
                grid(match);
            }
            Object.assign(match, { mine, theirs });
        } else if (match?.id === msg.id) {
            if (msg.status === 'finished') {
                const title = msg.winner == null ? 'UNENTSCHIEDEN' : msg.winner === me.seat ? 'SIEG' : 'VERLOREN';
                finish(title, `${modes[msg.mode]} · ${mine} : ${theirs} gegen ${name}`);
            } else {
                const reason = { expired: 'Anfrage abgelaufen', declined: 'Herausforderung abgelehnt', left: 'Fahrer hat den Raum verlassen', cancelled: 'Duell abgebrochen' };
                match = null;
                hud.countdown(null);
                toast(reason[msg.status] ?? 'Duell beendet.');
            }
        }
        lastRefresh = -1;
        render();
    }

    function cancel() {
        if (!match) return;
        if (match.npc) finish('ABGEBROCHEN', `Zurück in Tokio · ${match.name}`);
        else if (match.pending && match.slot === 1) void request('AnswerDuel', match.id, false);
        else void request('CancelDuel', match.id);
    }
    function act(action) {
        if (!live || menuOpen || waiting || disposed) return;
        if (action === 'cancel') return cancel();
        if (match?.pending && match.slot === 1 && action === 'accept') return void request('AnswerDuel', match.id, true);
        if (match || result || !target) return;
        if (action === 'next') {
            const index = candidates.findIndex(c => c.key === target.key);
            target = candidates[(index + 1) % candidates.length];
            pinned = target.key;
            render();
        } else if (modes[action]) {
            if (target.human) void request('Challenge', target.id, action);
            else void startAi(action);
        }
    }
    function keydown(e) {
        if (e.repeat || e.altKey || e.ctrlKey || e.metaKey || !live || menuOpen || e.defaultPrevented) return;
        const action = { KeyF: 'race', KeyG: 'drift', Tab: 'next', Enter: 'accept', KeyX: 'cancel' }[e.code];
        if (!action || (e.code === 'Tab' && (!target || match))) return;
        if (e.code === 'KeyX' && !match?.pending) return; // surrender is explicit in the pause menu
        e.preventDefault();
        act(action);
    }

    function render() {
        let view;
        if (!live || result) view = '';
        else if (match?.pending) {
            const incoming = match.slot === 1;
            view = html`<small>${modes[match.mode]} · ${clock(match.until - time)}</small>
                <b>${incoming ? `${match.name} fordert dich heraus` : `Warte auf ${match.name}`}</b>
                <div>${incoming ? button('accept', '↵', 'Annehmen') : ''}${button('cancel', 'X', incoming ? 'Ablehnen' : 'Zurückziehen')}</div>`;
        } else if (match) {
            const points = n => match.mode === 'race' ? `${n} / ${match.route.gates.length}` : `${n} Pkt.`;
            view = html`<small>${modes[match.mode]} · ${clock(match.total - Math.max(0, time - match.start))}</small>
                <div class="duel-score"><b>Du</b><strong>${points(match.mine)}</strong></div>
                <div class="duel-score"><b>${match.name}</b><strong>${points(match.theirs)}</strong></div>`;
        } else if (target) {
            const next = candidates.length > 1 ? button('next', 'Tab', 'Wechseln') : '';
            view = html`<small>${target.human ? 'Online' : 'Tuner'} · <span data-range></span></small>
                <b>${target.name}</b><div>${button('race', 'F', 'Rennen')}${button('drift', 'G', 'Drift')}${next}</div>`;
        } else {
            const closest = visible.filter(o => !o.human && !o.state.busy).sort((a, b) => a.distance - b.distance)[0];
            view = html`<small>Spontane Duelle</small><span>${!closest ? 'Gerade sind alle Tuner im Duell.' : Number.isFinite(closest.distance) ?
                `${closest.name} · ${Math.round(closest.distance)} m · Orange auf der Karte` : 'Tuner findest du im Stadtplan mit M.'}</span>`;
        }
        if (view !== lastView) {
            panel.innerHTML = view;
            panel.hidden = !view;
            lastView = view;
        }
        const rangeEl = panel.querySelector('[data-range]');
        if (rangeEl) rangeEl.textContent = `${Math.round(target.distance)} m`;
    }

    return {
        ready: tuners.ready, list: tuners.list, receive, cancel,
        markers: () => visible,
        get npcBusy() { return !!match?.npc; },
        canCancel: () => !!match,
        menu(open) { menuOpen = open; },
        disconnected() {
            if (match) { match = null; hud.countdown(null); }
            toast('Verbindung unterbrochen. Versuche erneut beizutreten …');
        },
        ghost(car) {
            if (!match || match.pending) return !!car.remoteState.busy;
            return match.npc || match.rival !== car.seat || time < match.start + 1;
        },
        resetPoint() {
            if (!match || match.pending) return null;
            if (match.mode === 'drift') return match.route.spawn(match.slot);
            return match.route.gates[match.mine - 1] ?? match.route.spawn(match.slot);
        },
        mount(root, own, all, cameraRig, display) {
            host = root; me = own; cars = all; rig = cameraRig; hud = display;
            panel = document.createElement('aside');
            panel.className = 'city-duels hud-box';
            panel.hidden = true;
            panel.onclick = e => {
                const b = e.target.closest('button');
                if (b) { b.blur(); act(b.dataset.duel); }
            };
            host.appendChild(panel);
            if (options.online) {
                crew = document.createElement('button');
                crew.title = 'Raumcode kopieren';
                crew.onclick = () => { crew.blur(); copyInvite(options.code, 'Raumcode'); };
                crew.className = 'city-crew';
                host.appendChild(crew);
            }
            addEventListener('keydown', keydown);
        },
        beforeFrame(seconds, driving) {
            live = driving;
            time = seconds;
            if (!match || match.pending) return false;
            const countdown = Math.max(0, Math.ceil(match.start - time));
            if (countdown !== lastTick) {
                lastTick = countdown;
                hud.countdown(countdown);
                audio.ui(countdown ? 'countdown' : 'go');
            }
            if (time > match.start + 0.7 && lastTick === 0) hud.countdown(null);
            return countdown > 0;
        },
        update(dt, seconds, effects) {
            const npc = match?.npc && match;
            const remoteDuels = [];
            for (const car of cars) {
                if (car === me) continue;
                const d = car.snapshots.at(-1)?.d;
                if (!d?.[19]) continue;
                remoteDuels.push({ startAt: d[22], tunerId: d[19], routeId: d[20], mode: d[21] ? 'drift' : 'race', seconds: seconds - d[22] / 1000 });
            }
            tuners.update(dt, seconds, me.physics, effects, npc ? {
                startAt: Math.round(npc.start * 1000), tunerId: npc.rival, routeId: npc.route.id, mode: npc.mode, seconds: seconds - npc.start,
            } : null, remoteDuels);
            if (npc && seconds >= npc.start) {
                const opponent = tuners.list.find(t => t.id === npc.rival);
                const race = npc.mode === 'race';
                if (race) {
                    const gates = npc.route.gates;
                    if (npc.mine < gates.length && passedGate(gates[npc.mine], me.physics)) {
                        npc.mine++;
                        audio.ui('bank');
                    }
                    npc.theirs = Math.min(gates.length, opponent.passed);
                } else {
                    npc.mine = Math.max(0, Math.round(me.score.live - npc.base));
                    npc.theirs = Math.round(opponent.score);
                }
                if (seconds >= npc.start + npc.total || (race && Math.max(npc.mine, npc.theirs) >= npc.route.gates.length)) {
                    finish(npc.mine === npc.theirs ? 'UNENTSCHIEDEN' : npc.mine > npc.theirs ? 'SIEG' : 'VERLOREN',
                        `${modes[npc.mode]} · ${npc.mine} : ${npc.theirs} gegen ${npc.name}`);
                }
            }
            if (result && time >= result.until) { result = null; hud.banner(null); }
            if (match && !match.npc && time > (match.pending ? match.until : match.start + match.total) + 5) {
                match = null;
                hud.countdown(null);
            }
            if (time - lastRefresh > 0.1) { lastRefresh = time; refresh(); render(); }
            badges();
        },
        objective() {
            if (!match || match.pending) return null;
            const { route, mode, mine, total } = match;
            const race = mode === 'race';
            const remaining = total - Math.max(0, time - match.start);
            const target = race ? route.gates[mine] : null;
            return {
                title: `${route.name} · ${modes[mode]}`,
                label: race ? `Tor ${Math.min(mine + 1, route.gates.length)} von ${route.gates.length}` : 'Sammle Driftpunkte',
                detail: target ? `${Math.round(distance(me.physics, target))} m · ${clock(remaining)}` : clock(remaining),
                percent: 100 * (race ? mine / route.gates.length : 1 - Math.max(0, remaining) / total),
                target,
            };
        },
        dispose() {
            disposed = true;
            removeEventListener('keydown', keydown);
            tuners.dispose();
        },
    };
}
