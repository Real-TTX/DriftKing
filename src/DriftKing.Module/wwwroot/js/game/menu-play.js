// DriftKing · menu-play.js – the screens to start driving: alone against bots ("Fahren"), the competitions, and online rooms (lobby list,
// own room with seats, ready and start). A run starts when the room counts down (nav.run).

import { api, session, BASE } from './api.js';
import { nav } from './nav.js';
import { MAPS, MODES, formatMoney, formatPoints, formatTime } from './catalog.js';
import { html, raw, $, $$, icon, toast, busy, modal, medal } from './ui.js';
import { loadMaps } from './world/world.js';
import { Course } from './world/course.js';
import { CAMERAS, presetName } from './menu-setup.js';
import { settings } from './settings.js';
import { frame, wireBack } from './menu.js';

const DURATIONS = [60, 90, 120, 180, 300];

// ---------------------------------------------------------------- shared: map cards and run options

// Reuse the road centreline including its rounded corners and starting grid.
const routes = new Map();
async function loadRoutes() {
    if (routes.size) return;
    for (const def of await loadMaps()) {
        const c = new Course(def);
        const x0 = Math.min(...c.x), z0 = Math.min(...c.z);
        const w = Math.max(...c.x) - x0, h = Math.max(...c.z) - z0;
        const pts = [];
        for (let i = 0; i < c.count; i += 4) pts.push(`${Math.round(c.x[i] - x0)},${Math.round(c.z[i] - z0)}`);
        routes.set(def.key, html`<svg aria-hidden="true" class="track-route" viewBox="-20 -20 ${w + 40} ${h + 40}">
            <polygon points="${pts.join(' ')}" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-width="2" vector-effect="non-scaling-stroke" />
            <circle cx="${c.x[0] - x0}" cy="${c.z[0] - z0}" r="${Math.max(w, h) / 22}" fill="#ff2e88" />
        </svg>`);
    }
}

function mapCards(maps, selected) {
    return raw(maps.map(m => html`<button class="map-card map-card--${m.key} ${m.key === selected ? 'active' : ''}" aria-pressed="${m.key === selected}" data-map="${m.key}" ${m.locked ? 'disabled' : ''}>
        <img class="map-art" alt="" src="img/tracks/${m.key}.jpg" />
        ${raw(m.openWorld ? '' : routes.get(m.key) ?? '')}
        ${m.key === selected ? raw(`<span class="map-check">${icon('check')}</span>`) : ''}
        <span class="map-info"><b>${m.name}</b><small>${m.openWorld ? 'Open World · Duelle' : `${MAPS[m.key]?.kind ?? ''} · ${(m.lengthM / 1000).toLocaleString('de-DE', { maximumFractionDigits: 2 })} km · ${m.timeOfDay === 'dusk' ? 'Dämmerung' : 'Nacht'}`}</small></span>
        ${m.locked ? raw(`<span class="lock">${icon('lock')} ab Level ${m.unlockLevel}</span>`) : ''}
    </button>`).join(''));
}

/** The form of a run: mode, time or laps, bots and their skill. withBots = false for rooms where friends drive. */
function optionsForm(o, { withBots = true } = {}) {
    return html`<div class="options">
        <div class="field"><span>Modus</span><div class="seg">${Object.entries(MODES).map(([k, m]) => raw(html`<button type="button" class="${k === o.mode ? 'active' : ''}" data-mode="${k}" title="${m.text}">${m.name}</button>`))}</div>
            <small class="hint">${MODES[o.mode].text}</small></div>
        <div class="field" ${o.mode === 'score' ? '' : 'hidden'}><span>Zeit</span><div class="seg">${DURATIONS.map(d => raw(html`<button type="button" class="${d === o.durationS ? 'active' : ''}" data-duration="${d}">${Math.floor(d / 60)}:${String(d % 60).padStart(2, '0')} min</button>`))}</div></div>
        <div class="field" ${o.mode === 'race' ? '' : 'hidden'}><span>Runden</span><div class="seg">${[1, 2, 3, 4, 5, 8].map(l => raw(html`<button type="button" class="${l === o.laps ? 'active' : ''}" data-laps="${l}">${l}</button>`))}</div></div>
        <div class="field"><span>${withBots ? 'Gegner' : 'Bots dazu'}</span><div class="seg">${[0, 1, 2, 3, 5, 7].map(b => raw(html`<button type="button" class="${b === o.bots ? 'active' : ''}" data-bots="${b}">${b === 0 ? 'keine' : b}</button>`))}</div></div>
        <div class="field" ${o.bots > 0 ? '' : 'hidden'}><span>Können der Gegner <b data-skill-label>${o.botSkill}</b></span><input type="range" min="1" max="10" step="1" value="${o.botSkill}" data-skill /></div>
    </div>`;
}

/** Wires an options form: every change calls changed(o) after updating o. */
function wireOptions(el, o, changed) {
    $$('[data-mode]', el).forEach(b => b.addEventListener('click', () => changed({ ...o, mode: b.dataset.mode })));
    $$('[data-duration]', el).forEach(b => b.addEventListener('click', () => changed({ ...o, durationS: Number(b.dataset.duration) })));
    $$('[data-laps]', el).forEach(b => b.addEventListener('click', () => changed({ ...o, laps: Number(b.dataset.laps) })));
    $$('[data-bots]', el).forEach(b => b.addEventListener('click', () => changed({ ...o, bots: Number(b.dataset.bots) })));
    const skill = $('[data-skill]', el);
    skill?.addEventListener('input', () => ($('[data-skill-label]', el).textContent = skill.value));
    skill?.addEventListener('change', () => changed({ ...o, botSkill: Number(skill.value) }));
}

// ---------------------------------------------------------------- alone against bots

async function solo(el) {
    const [catalog, garage] = await Promise.all([api.get('/catalog'), api.get('/garage'), loadRoutes()]);
    const car = garage.cars.find(entry => entry.car.id === garage.selectedId)?.car;
    const maps = catalog.maps;
    const saved = nav.soloOptions ?? nav.lastSolo ?? {};
    let o = {
        map: maps.find(m => m.key === saved.map && !m.locked)?.key ?? maps.find(m => !m.locked)?.key,
        mode: saved.mode ?? 'score',
        durationS: saved.durationS ?? 120,
        laps: saved.laps ?? 3,
        bots: saved.bots ?? 3,
        botSkill: saved.botSkill ?? 4,
    };
    el.innerHTML = frame('Fahren', 'Strecke wählen und Lauf zusammenstellen');
    wireBack(el);
    const body = $('.screen-body', el);
    body.classList.add('run-setup');
    const render = () => {
        nav.soloOptions = { ...o };
        const track = maps.find(m => m.key === o.map);
        const focused = document.activeElement;
        const restore = ['map', 'mode', 'duration', 'bots', 'laps', 'skill'].find(k => focused?.dataset[k] != null);
        body.innerHTML = html`<div>
            <div class="map-grid">${mapCards(maps, o.map)}<button class="map-card city-link" data-tokyo>
                    <img class="map-art" alt="" src="img/tracks/tokyo.jpg" />
                    <span class="map-info"><b>Tokio bei Nacht</b><small>Open World · Story</small></span>
                </button></div>
            <div class="panel chosen-route">${raw(icon('route'))}<span><b>${track?.name}</b> ${track?.description}</span></div>
        </div>
        <div class="panel run-picker">
            <div class="run-links">
                <button data-garage>${raw(icon('car'))}<span>${car?.name ?? 'Garage'}</span>${raw(icon('wrench'))}</button>
                <button data-setup>${raw(icon('drift'))}<span>${presetName()} · ${CAMERAS[settings.get().camera]}</span>${raw(icon('settings'))}</button>
            </div>
            ${raw(optionsForm(o))}
            <button class="btn btn--go btn--big" data-start ${track ? '' : 'disabled'}>${raw(icon('play'))} Starten</button>
        </div>`;
        const grid = $('.map-grid', body);
        const selected = $('.map-card.active', grid);
        if (selected && grid.scrollWidth > grid.clientWidth) {
            grid.scrollLeft = selected.getBoundingClientRect().left - grid.getBoundingClientRect().left;
        }
        if (restore) $(restore === 'skill' ? '[data-skill]' : `[data-${restore}="${focused.dataset[restore]}"]`, body)?.focus({ preventScroll: true });
        $('[data-tokyo]', body).onclick = () => nav.show('tokyo', { back: 'solo' });
        $('[data-garage]', body).onclick = () => nav.show('garage', { back: 'solo' });
        $('[data-setup]', body).onclick = () => nav.show('settings', { back: 'solo' });
        $$('[data-map]', body).forEach(b => b.addEventListener('click', () => {
            o = { ...o, map: b.dataset.map };
            render();
        }));
        wireOptions(body, o, next => {
            o = next;
            render();
        });
        $('[data-start]', body).addEventListener('click', e => busy(e.currentTarget, () => startSolo(o)));
    };
    render();
}

/** Starts a solo run (also "Nochmal" from the results). */
export async function startSolo(o) {
    nav.lastSolo = { ...o };
    const room = await api.invoke('Solo', {
        map: o.map ?? null,
        mode: o.mode ?? null,
        laps: o.laps ?? null,
        durationS: o.durationS ?? null,
        bots: o.bots ?? null,
        botSkill: o.botSkill ?? null,
        isPrivate: true,
        competitionId: o.competitionId ?? null,
    });
    await nav.run(room);
}

// ---------------------------------------------------------------- competitions

function goalText(goals, value) {
    return goals.metric === 'time' ? formatTime(value) : formatPoints(value);
}

async function competitions(el) {
    const list = await api.get('/competitions');
    el.innerHTML = frame('Wettbewerbe', 'Feste Aufgaben mit Medaillen – jede Medaille zahlt einmal Preisgeld.');
    wireBack(el);
    const body = $('.screen-body', el);
    if (!list.length) {
        body.innerHTML = '<div class="panel"><p class="hint">Gerade läuft kein Wettbewerb.</p></div>';
        return;
    }
    body.innerHTML = html`<div class="comp-grid">${list.map(c => raw(html`<article class="panel comp-card ${c.locked ? 'locked' : ''}">
        <header><span class="kicker">${c.map.name} · ${MODES[c.mode]?.name ?? c.mode} · ${c.mode === 'race' ? `${c.laps} Runden` : `${c.durationS} s`}</span>
            <h2>${c.name}</h2>${c.mine ? raw(medal(c.mine.medal)) : ''}</header>
        <p>${c.description}</p>
        <ul class="goals">
            ${['gold', 'silver', 'bronze'].map(k => raw(html`<li class="${c.mine && rank(c.mine.medal) >= rank(k) ? 'reached' : ''}">${raw(medal(k))}<b>${goalText(c.goals, c.goals[k])}</b><em>${formatMoney(c.rewards[k])}</em></li>`))}
        </ul>
        <footer>
            <span class="hint">${c.mine ? `Bestwert: ${c.goals.metric === 'time' ? (c.mine.bestTimeMs ? formatTime(c.mine.bestTimeMs) : '–') : formatPoints(c.mine.bestScore)} · ${c.mine.attempts}× gefahren` : `${c.bots} Gegner · Können ${c.botSkill}`}${c.endDate ? ` · bis ${new Date(c.endDate).toLocaleDateString('de-DE')}` : ''}</span>
            <div class="row">
                <button class="btn btn--small btn--ghost" data-board="${c.id}" data-name="${c.name}" data-metric="${c.goals.metric}">Rangliste</button>
                ${c.locked ? raw(`<span class="lock">${icon('lock')} ab Level ${c.unlockLevel}</span>`) : raw(html`<button class="btn btn--go btn--small" data-enter="${c.id}">${raw(icon('play'))} Starten</button>`)}
            </div>
        </footer></article>`))}</div>`;
    $$('[data-enter]', body).forEach(b => b.addEventListener('click', () => busy(b, () => startSolo({ competitionId: Number(b.dataset.enter) }))));
    $$('[data-board]', body).forEach(b => b.addEventListener('click', () => busy(b, async () => {
        const rows = await api.get(`/competitions/${b.dataset.board}/leaderboard`);
        const time = b.dataset.metric === 'time';
        modal(html`<h2 class="title">${b.dataset.name}</h2>${rows.length ? raw(html`<table class="table"><thead><tr><th class="num">#</th><th>Fahrer</th><th class="num">${time ? 'Zeit' : 'Punkte'}</th><th>Medaille</th></tr></thead><tbody>
            ${rows.map(r => raw(html`<tr class="${r.isMe ? 'me' : ''}"><td class="num"><span class="place place--${r.rank}">${r.rank}</span></td><td>${r.name}</td>
            <td class="num">${time ? formatTime(r.timeMs) : formatPoints(r.value)}</td><td>${raw(medal(r.medal))}</td></tr>`))}</tbody></table>`) : raw('<p class="hint">Noch niemand mit Konto ist angetreten.</p>')}`);
    })));
}

function rank(medalKind) {
    return { none: 0, bronze: 1, silver: 2, gold: 3 }[medalKind] ?? 0;
}

// ---------------------------------------------------------------- online rooms

async function online(el, params) {
    el.innerHTML = frame(params.tokyo ? 'Tokio mit Freunden' : 'Online', 'Raum eröffnen, Code teilen und zusammen losfahren.', params.tokyo ? 'tokyo' : 'home');
    wireBack(el);
    const body = $('.screen-body', el);
    if (session.mode !== 'online') {
        body.innerHTML = html`<div class="panel"><p>Online-Räume brauchen eine Verbindung zu einem Server.</p>
            ${api.isApp ? raw('<button class="btn" data-servers>Server wählen</button>') : ''}</div>`;
        $('[data-servers]', body)?.addEventListener('click', () => nav.show('servers'));
        return null;
    }
    const code = params.code ?? null;
    if (code) {
        history.replaceState(null, '', location.pathname);
        const joined = await busy(null, () => api.invoke('JoinRoom', code));
        if (joined) nav.room = joined;
    }
    if (nav.room?.map.key === 'tokyo' && ['countdown', 'running'].includes(nav.room.status)) {
        await nav.run(nav.room);
        return;
    }
    if (nav.room && nav.room.status === 'lobby') return roomScreen(el, body);
    nav.room = null;
    if (params.tokyo && !params.publicRooms) return friendsScreen(body);
    return lobbyScreen(body, params.tokyo);
}

// Private Tokyo rooms are ordinary MatGame rooms. Starting and joining skip the ready-up screen.
async function friendsScreen(body) {
    const { car } = await api.get('/home');
    const master = new URL(session.server || location.origin, location.origin);
    body.innerHTML = html`<div class="grid-2 friends-grid">
        <section class="panel friends-host">
            <div class="city-lobby-image"><span>東京 · SHIBUYA</span><b>Private Fahrt</b></div>
            <div class="friends-actions">
                <p>Starte in Shibuya. Deinen Raumcode siehst du während der Fahrt und in der Pause.</p>
                <button class="btn btn--go" data-open-tokyo>${raw(icon('users'))} Raum starten</button>
                <small class="hint">${session.serverName || 'MatGame'} · ${master.host}</small>
            </div>
        </section>
        <section class="panel friends-join">
            <span class="kicker">Einladung erhalten</span><h2>Freunden beitreten</h2>
            <form data-tokyo-code>
                <input name="code" class="code-input" aria-label="Vierstelliger Raumcode" required placeholder="CODE"
                    autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="4" minlength="4" />
                <button class="btn btn--go" type="submit">${raw(icon('play'))} Mitfahren</button>
            </form>
            <p class="hint">Dein Auto · ${car.name}</p>
            <button class="btn btn--ghost" data-public-rooms>Öffentliche Tokio-Räume</button>
        </section>
    </div>`;
    const form = $('[data-tokyo-code]', body);
    const input = form.elements.code;
    let pending = false;
    const enter = (button, ...args) => busy(button, async () => {
        if (pending) return;
        pending = true;
        try {
            const room = await api.invoke(...args);
            await nav.run(room);
        } finally { pending = false; }
    });
    input.oninput = () => { input.value = input.value.toUpperCase(); };
    input.onpaste = event => {
        const text = event.clipboardData?.getData('text')?.trim() || '';
        const code = /[?&]raum=([a-z0-9]{4})(?:[&#]|$)/i.exec(text)?.[1] ?? text;
        event.preventDefault();
        input.value = /^[a-z0-9]{4}$/i.test(code) ? code.toUpperCase() : '';
        if (!input.value) toast('Gib den vierstelligen MatGame-Code ein.', 'bad');
    };
    form.onsubmit = event => {
        event.preventDefault();
        enter(event.submitter, 'JoinTokyo', input.value.trim().toUpperCase());
    };
    $('[data-open-tokyo]',body).onclick = e => enter(e.currentTarget,'OpenTokyo');
    $('[data-public-rooms]',body).onclick = () => nav.show('online', { tokyo:true, publicRooms:true });
    return { mayLeave: () => !pending };
}

async function lobbyScreen(body, tokyo) {
    const [catalog] = await Promise.all([api.get('/catalog'), loadRoutes()]);
    const maps = [{ key: 'tokyo', ...MAPS.tokyo }, ...catalog.maps.filter(m => m.key !== 'tokyo')];
    let o = { map: tokyo ? 'tokyo' : catalog.maps.find(m => !m.locked)?.key, mode: 'score', durationS: 120, laps: 3, bots: 0, botSkill: 5, isPrivate: !!tokyo };
    let timer = null;
    const renderList = async () => {
        const list = (await api.invoke('ListRooms').catch(() => [])).filter(r => !tokyo || r.map.key === 'tokyo');
        const host = $('[data-rooms]', body);
        if (!host) return;
        host.innerHTML = list.length
            ? html`<ul class="room-list">${list.map(r => raw(html`<li><span><b>${r.host}</b><small>${r.map.name} · ${r.map.key === 'tokyo' ? 'Open World' : MODES[r.mode]?.name ?? r.mode}${r.bots ? ` · ${r.bots} Bots` : ''}</small></span>
                <span class="room-count">${r.humans}/${r.maxPlayers}</span><span class="code">${r.code}</span><button class="btn btn--small btn--go" data-join="${r.code}">Beitreten</button></li>`))}</ul>`
            : '<p class="hint">Gerade ist kein offener Raum da – mach einen auf!</p>';
        $$('[data-join]', host).forEach(b => b.addEventListener('click', () => busy(b, () => join(b.dataset.join))));
    };
    const join = async code => {
        nav.room = await api.invoke('JoinRoom', code);
        nav.show('online');
    };
    const render = () => {
        body.innerHTML = html`<div class="grid-2 room-picker ${tokyo ? 'is-tokyo' : ''}">
            <div class="panel">
                ${!tokyo ? raw(html`<button class="city-friends" data-tokyo-friends>${raw(icon('users'))}<span><b>Tokio mit Freunden</b><small>Private Fahrt mit Raumcode</small></span>${raw(icon('play'))}</button>`) : ''}
                <span class="kicker">Mit Code beitreten</span>
                <form class="row join-form" data-code><input name="code" maxlength="4" placeholder="CODE" autocomplete="off" aria-label="Raum-Code" class="code-input" required /><button class="btn" type="submit">Beitreten</button></form>
                <div class="row row--between"><span class="kicker">Offene Räume</span><button class="icon-btn" data-refresh aria-label="Aktualisieren">${raw(icon('route'))}</button></div>
                <div data-rooms><p class="hint">Suche Räume …</p></div>
            </div>
            <div class="panel">
                <span class="kicker">Neuer Raum</span>
                ${tokyo ? raw('<div class="city-lobby-image"><b>Tokio bei Nacht</b><span>Open World · Freie Fahrt</span></div>') :
                    raw(html`<div class="map-grid map-grid--small">${mapCards(maps, o.map)}</div>`)}
                ${o.map === 'tokyo' ? raw(html`<p class="city-room-note">${raw(icon('users'))}<span><b>Gemeinsam durch Tokio</b>Fahrt mit euren eigenen Autos. Freunde können auch später einsteigen. Rennen und Driftduelle startet ihr direkt auf der Straße.</span></p>`) : raw(optionsForm(o, { withBots: false }))}
                <label class="check"><input type="checkbox" data-private ${o.isPrivate ? 'checked' : ''} /> Privat (nur mit Code)</label>
                <div class="row row--end"><button class="btn btn--go" data-create>${raw(icon('plus'))} Raum eröffnen</button></div>
            </div></div>`;
        $$('[data-map]', body).forEach(b => b.addEventListener('click', () => {
            o = { ...o, map: b.dataset.map };
            render();
        }));
        wireOptions(body, o, next => {
            o = next;
            render();
        });
        $('[data-tokyo-friends]', body)?.addEventListener('click', () => nav.show('online', { tokyo:true }));
        $('[data-private]', body).addEventListener('change', e => (o.isPrivate = e.target.checked));
        $('[data-refresh]', body).addEventListener('click', renderList);
        $('[data-code]', body).addEventListener('submit', e => {
            e.preventDefault();
            busy(e.submitter, () => join(String(new FormData(e.target).get('code')).trim().toUpperCase()));
        });
        $('[data-create]', body).addEventListener('click', e => busy(e.currentTarget, async () => {
            const city = o.map === 'tokyo';
            nav.room = await api.invoke('CreateRoom', { ...o, ...(city ? { mode: 'freeride', bots: 0 } : {}), competitionId: null });
            nav.show('online');
        }));
        renderList();
    };
    render();
    timer = setInterval(renderList, 5000);
    return { leave: () => clearInterval(timer) };
}

function roomScreen(el, body) {
    const me = session.player?.id;
    const render = room => {
        if (!body.isConnected || room.status !== 'lobby') return;
        nav.room = room;
        const mine = room.seats.find(s => s.playerId === me);
        const isHost = mine && mine.seat === room.hostSeat;
        const others = room.seats.filter(s => s.kind === 'human' && s.seat !== room.hostSeat);
        const allReady = others.every(s => s.ready);
        const link = invitationUrl(room.code);
        const city = room.map.key === 'tokyo';
        body.innerHTML = html`<div class="grid-2">
            <div class="panel">
                <div class="room-code"><span class="kicker">Raum-Code</span><b class="code code--big">${room.code}</b>
                    <button class="btn btn--small" data-copy>${raw(icon('link'))} Einladung kopieren</button></div>
                <dl class="room-facts"><dt>Strecke</dt><dd>${room.map.name}</dd><dt>Modus</dt><dd>${city ? 'Open World' : MODES[room.mode]?.name ?? room.mode}</dd>
                    <dt>${room.mode === 'race' ? 'Runden' : 'Zeit'}</dt><dd>${room.mode === 'race' ? room.laps : room.mode === 'score' ? `${room.durationS} s` : 'ohne Uhr'}</dd>
                    <dt>${city ? 'Einstieg' : 'Bots'}</dt><dd>${city ? 'jederzeit' : room.bots ? `${room.bots} (Können ${room.botSkill})` : 'keine'}</dd><dt>Plätze</dt><dd>${room.seats.length}/${room.maxPlayers}</dd></dl>
            </div>
            <div class="panel">
                <span class="kicker">Fahrer</span>
                ${city ? raw('<p class="hint">Start in Shibuya · F für ein Rennen, G für ein Driftduell. In der Pause kannst du Freunde zum Raum einladen.</p>') : ''}
                <ul class="seat-list">${room.seats.map(s => raw(html`<li class="${s.playerId === me ? 'me' : ''}">
                    <span class="swatch" style="background:${s.car.paint}"></span><span><b>${s.name}</b><small>${s.car.name}</small></span>
                    ${s.seat === room.hostSeat ? raw(`<em class="tag">${icon('crown')} Gastgeber</em>`) : raw(`<em class="tag ${s.ready ? 'tag--ok' : ''}">${s.ready ? 'bereit' : 'wartet'}</em>`)}</li>`))}</ul>
                <div class="row row--end">
                    <button class="btn btn--ghost" data-leave>Verlassen</button>
                    <button class="btn" data-car>Auto wechseln</button>
                    ${isHost ? raw(html`<button class="btn btn--go" data-start ${allReady ? '' : 'disabled'} title="${allReady ? '' : 'Noch nicht alle sind bereit'}">${raw(icon('play'))} Start</button>`)
                        : raw(html`<button class="btn ${mine?.ready ? '' : 'btn--go'}" data-ready>${mine?.ready ? 'Doch nicht' : 'Bereit!'}</button>`)}
                </div>
            </div></div>`;
        $('[data-copy]', body).addEventListener('click', () => {
            if (navigator.clipboard) navigator.clipboard.writeText(link).then(() => toast('Einladung kopiert.', 'good'), () => toast(link, 'info', 8000));
            else toast(link, 'info', 8000);
        });
        $('[data-leave]', body).addEventListener('click', e => busy(e.currentTarget, async () => {
            await api.invoke('LeaveRoom');
            nav.room = null;
            nav.show('online');
        }));
        $('[data-car]', body).addEventListener('click', () => nav.show('garage', { back: 'online' }));
        $('[data-ready]', body)?.addEventListener('click', e => busy(e.currentTarget, async () => render(await api.invoke('Ready', !mine.ready))));
        $('[data-start]', body)?.addEventListener('click', e => busy(e.currentTarget, () => api.invoke('StartRoom')));
    };
    render(nav.room);
    const off = api.on('Room', room => {
        if (room.code !== nav.room?.code) return;
        if (room.status === 'lobby') render(room);
    });
    // after a garage visit the room takes the selected car
    api.invoke('ChangeCar').then(render, () => {});
    return { leave: off };
}

export function invitationUrl(code) {
    const origin = session.server ? new URL(session.server, location.origin).origin : location.origin;
    return `${origin}${BASE}?raum=${encodeURIComponent(code)}`;
}

export const playScreens = { solo, competitions, online };
