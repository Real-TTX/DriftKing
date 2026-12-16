// DriftKing · menu-garage.js – the garage: the own cars on the turntable (scenes/garage.js), tuning with the numbers before and after,
// the look (paint, rims, neon, design, number – live on the car, saved with one click) and the dealer.

import { api, session } from './api.js';
import { nav } from './nav.js';
import { PARTS, PAINTS, NEONS, DECALS, BODIES, DRIVES, MAX_LEVEL, specOf, formatMoney } from './catalog.js';
import { html, raw, $, $$, icon, toast, busy, pips, bar, confirmBox } from './ui.js';
import { frame, wireBack } from './menu.js';
import { audio } from './audio.js';
import { GEARS, gearLimit } from './car/physics.js';
import { EXHAUSTS, FACTORY } from './car/fitment.js';
import { LIVERIES, drawLiverySample } from './car/liveries.js';

const RIMS = ['#c9ccd6', '#16151f', '#ffb020', '#ff2e88', '#29e7ff', '#f4f2ff'];

export async function garageScreen(el, params) {
    const back = params.back ?? 'home';
    let tab = params.tab ?? 'tuning';
    let [garage, catalog] = await Promise.all([api.get('/garage'), api.get('/catalog')]);
    let selectedId = garage.selectedId;
    let viewId = selectedId;
    let look = null;
    const scene = await nav.scene('garage');

    el.innerHTML = frame('Garage', '', back);
    el.querySelector('.screen').classList.add('screen--garage');
    wireBack(el);
    const body = $('.screen-body', el);

    const current = () => garage.cars.find(c => c.car.id === viewId) ?? garage.cars[0];
    const dealer = carId => catalog.cars.find(c => c.id === carId);
    let angle = 'auto';
    let zoom = false;
    let preview = null;
    let keepColours = false;
    let stopSound = null;
    let lastTab;
    let saving = false;
    let loadingCar = 0;
    const updateFit = patch => { look = { ...look, fitment: { ...look.fitment, ...patch } }; };
    const dirty = () => {
        const car = current().car;
        return look && (['paint', 'rims', 'decal', 'number', 'neon'].some(k => look[k] !== car[k]) ||
            Object.keys(FACTORY).some(k => look.fitment[k] !== (car.fitment?.[k] ?? FACTORY[k])));
    };
    const mayLeave = () => !dirty() || confirmBox('Umbau verwerfen?', 'Deine Änderungen sind noch nicht gespeichert.',
        { yes: 'Verwerfen', no: 'Weiter bearbeiten', danger: true });
    const refreshSave = () => {
        const changes = dirty();
        const actions = $('.garage-save', body);
        actions.hidden = !changes && ['tuning', 'dealer'].includes(tab);
        $('[data-save]', actions).disabled = saving || !changes;
        $('[data-reset]', actions).disabled = !changes;
    };
    const showCar = async car => {
        const request = ++loadingCar;
        const stage = $('.garage-stage', body);
        stage.classList.add('loading-car');
        try {
            await scene?.show(car);
        } finally {
            if (request === loadingCar) stage.classList.remove('loading-car');
        }
    };

    const render = () => {
        const entry = current();
        const car = entry.car;
        const scroll = tab === lastTab ? $('.tab-body', body)?.scrollTop ?? 0 : 0;
        lastTab = tab;
        if (!look || look.id !== car.id) look = { id: car.id, paint: car.paint, rims: car.rims, neon: car.neon,
            decal: car.decal, number: car.number, fitment: { ...FACTORY, ...car.fitment } };
        const shown = tab === 'dealer' && preview ? preview : { ...car, ...look };
        $('.screen-sub', el).textContent = `${garage.cars.length} ${garage.cars.length === 1 ? 'Auto' : 'Autos'} · ${formatMoney(garage.money)}`;
        body.innerHTML = html`
            <aside class="garage-list">
                <select data-view aria-label="Deine Autos">${garage.cars.map(g => raw(html`<option value="${g.car.id}" ${g.car.id === viewId ? 'selected' : ''}>${g.car.name}${g.car.id === selectedId ? '  ✓' : ''}</option>`))}</select>
                <button class="btn btn--small btn--go" data-select ${car.id === selectedId ? 'disabled' : ''}>${car.id === selectedId ? 'Aktiv' : 'Damit fahren'}</button>
            </aside>
            <div class="garage-stage">
                <span class="car-loading">Modell wird geladen …</span>
                <div class="garage-camera">
                    <div class="camera-controls">${Object.entries({ auto: '360°', front: 'Front', side: 'Seite', rear: 'Heck' }).map(([k, v]) =>
                        raw(html`<button data-angle="${k}" aria-pressed="${angle === k}">${v}</button>`))}
                        <button data-zoom aria-pressed="${zoom}">Zoom</button>
                    </div>
                    <small>${preview && tab === 'dealer' ? `Vorschau · ${preview.name}` : 'Zum Drehen ziehen'}</small>
                </div>
            </div>
            <div class="panel garage-panel">
                <div class="tabs">${Object.entries({ tuning: 'Leistung', fit: 'Umbau', drive: 'Antrieb', look: 'Lack', dealer: 'Händler' }).map(([k, label]) =>
                    raw(html`<button class="tab ${tab === k ? 'active' : ''}" data-tab="${k}" aria-pressed="${tab === k}">${label}</button>`))}</div>
                <div class="tab-body">${raw(tab === 'tuning' ? tuning(entry) : tab === 'fit' ? fitPane() : tab === 'drive' ? drivePane(car) : tab === 'look' ? lookPane() : dealerPane())}</div>
                <div class="row garage-save">
                    <button class="btn btn--ghost btn--small" data-reset>Verwerfen</button>
                    <button class="btn btn--go" data-save>Alles speichern</button></div>
            </div>`;
        $('.tab-body', body).scrollTop = scroll;
        showCar(shown);
        wire(entry);
        refreshSave();
    };

    const tuning = entry => {
        const car = entry.car;
        const base = dealer(car.carId);
        const s = car.spec;
        const topSpeed = Math.round(gearLimit(s.topSpeedKmh, look.fitment.shorterDrive));
        const after = part => (base ? specOf(base, { ...car.levels, [part]: Math.min(MAX_LEVEL, car.levels[part] + 1) }) : s);
        return html`<h2 class="garage-name">${car.name}</h2><p class="hint">${entry.description}</p>
            <div class="specs">
                ${raw(bar('Leistung', s.powerKw, 400, 0, `${s.powerKw} kW`))}
                ${raw(bar('Spitze', topSpeed, 330, 0, `${topSpeed} km/h`))}
                ${raw(bar('Grip', s.gripFront - 0.8, 0.75, 0, s.gripFront.toFixed(2)))}
                ${raw(bar('Einschlag', s.steerLockDeg, 70, 0, `${Math.round(s.steerLockDeg)}°`))}
                ${raw(bar('Gewicht', s.massKg - 900, 800, 0, `${s.massKg} kg`))}
            </div>
            <ul class="parts">${entry.parts.map(p => {
                const next = after(p.key);
                const gain = p.key === 'engine' || p.key === 'turbo' ? `+${next.powerKw - s.powerKw} kW` : p.key === 'tires' ? `+${(next.gripFront - s.gripFront).toFixed(3)} Grip`
                    : p.key === 'steering' ? `+${Math.round(next.steerLockDeg - s.steerLockDeg)}°` : `+${Math.round((next.stability - s.stability) * 100)} % Ruhe`;
                return raw(html`<li><span><b>${p.name}</b><small>${PARTS[p.key]?.text ?? ''}</small></span>${raw(pips(p.level, MAX_LEVEL))}
                    ${p.nextPrice == null ? raw('<em class="tag tag--ok">Max</em>') : raw(html`<button class="btn btn--small ${garage.money >= p.nextPrice ? 'btn--go' : ''}" data-upgrade="${p.key}" ${garage.money >= p.nextPrice ? '' : 'disabled'} title="${gain}">
                        ${formatMoney(p.nextPrice)} <small>${gain}</small></button>`)}</li>`);
            })}</ul>`;
    };

    const slider = (key, label, max, step = 5, min = 0) => raw(html`<label class="setup-slider">
        <span>${label}</span><output>${fitValue(key, look.fitment[key])}</output>
        <input data-fit="${key}" type="range" min="${min}" max="${max}" step="${step}" value="${look.fitment[key]}"></label>`);

    const ratios = car => {
        const limit = gearLimit(car.spec.topSpeedKmh, look.fitment.shorterDrive);
        return GEARS.map((ratio, i) => raw(html`<div class="stat"><span>Gang ${i + 1}</span>
            <span class="stat-bar"><i style="width:${100 * ratio * limit / car.spec.topSpeedKmh}%"></i></span>
            <b>${Math.round(limit * ratio)} km/h</b></div>`));
    };
    const drivePane = car => html`<div class="fit-kit">
        <div class="row"><span class="kicker">Achsübersetzung</span><button class="chip" data-stock>Serie</button></div>
        <p class="hint">Kürzere Gänge liefern mehr Zug am Rad. Du erreichst den Begrenzer früher.</p>
        ${slider('shorterDrive', 'Gänge verkürzen', 20, 1)}
        <span class="kicker">Tempo bei 7.800 U/min</span>
        <div class="specs" data-ratios>${ratios(car)}</div>
        <span class="kicker">Reifendruck · kalt</span>
        <div class="fit-pairs">
            ${slider('pressureFront', 'Vorn', 32, 1, 16)}
            ${slider('pressureRear', 'Hinten', 32, 1, 16)}
        </div>
        <p class="hint">Mit 2,2 bar hast du den besten Grip. Mehr Druck hinten erleichtert das Ausbrechen. Weichere Reifen reagieren träger und werden schneller warm.</p>
    </div>`;

    const fitPane = () => {
        const f = look.fitment;
        return html`<div class="fit-kit">
            <div class="row"><span class="kicker">Fahrwerk</span><button class="chip" data-stock>Serie</button></div>
            <p class="hint">Spurplatten pro Rad, Sturz und Tieferlegung zusätzlich zum Fahrwerk.</p>
            <div class="fit-pairs">
                ${slider('spacerFront', 'Spurplatten vorn', 60)}${slider('spacerRear', 'Spurplatten hinten', 60)}
                ${slider('camberFront', 'Sturz vorn', 6, 1)}${slider('camberRear', 'Sturz hinten', 6, 1)}
            </div>
            ${slider('lowering', 'Tieferlegung', 45)}
            <div class="row"><span class="kicker">Auspuff</span><button class="chip" data-sound>${raw(icon('play'))} Hörprobe</button></div>
            <div class="seg">${Object.entries(EXHAUSTS).map(([k, v]) => raw(html`<button data-exhaust="${k}" class="${k === f.exhaust ? 'active' : ''}">${v.name}</button>`))}</div>
            <p class="hint">${EXHAUSTS[f.exhaust].text}</p>
            ${f.exhaust !== 'stock' ? raw(html`<span class="kicker">Endrohre</span>
                <div class="seg">${Object.entries({ steel: 'Edelstahl', titanium: 'Titanblau', black: 'Schwarz' }).map(([k, v]) =>
                    raw(html`<button data-finish="${k}" class="${k === f.finish ? 'active' : ''}">${v}</button>`))}</div>`) : ''}
        </div>`;
    };

    const swatches = (name, label, colors) => {
        const value = look[name];
        const custom = !colors.includes(value);
        return raw(html`<div class="coat-colours">
            <div class="coat-line"><span class="kicker">${label}</span><code>${value?.toUpperCase() ?? 'Aus'}</code></div>
            <div class="swatches" data-swatches="${name}">${colors.map(c => raw(html`<button type="button" class="swatch-btn ${c === value ? 'active' : ''}"
                data-value="${c ?? 'none'}" style="${c ? `background:${c}` : ''}" aria-pressed="${c === value}" aria-label="${label} ${c ?? 'aus'}">${c ? '' : raw(icon('close'))}</button>`))}
                <label class="swatch-btn swatch-custom ${custom ? 'active' : ''}" style="${custom ? `background:${value}` : ''}" title="Eigene Farbe">
                    <input type="color" aria-label="Eigene Farbe für ${label}" value="${value ?? '#ffffff'}" data-custom="${name}" />+
                </label>
            </div></div>`);
    };

    const lookPane = () => html`<div class="coat">
        <div class="coat-line">
            <span class="kicker">Komplettdesigns</span>
            <label class="coat-keep"><input type="checkbox" data-keep-colours ${keepColours ? 'checked' : ''}>Farben behalten</label>
        </div>
        <div class="coat-grid">${Object.entries(LIVERIES).map(([key, spec]) => raw(html`
            <button type="button" class="coat-sample" data-livery="${key}" aria-pressed="${look.decal === key}">
                <canvas width="312" height="114" aria-hidden="true"></canvas>
                <span>${DECALS[key]}<i aria-hidden="true" style="--base:${spec.paint};--rim:${spec.rims};--neon:${spec.neon}"></i></span>
            </button>`))}</div>
        <p class="hint" data-palette-help>${paletteHelp()}</p>
        <span class="kicker">Basisdesigns</span>
        <div class="chips">${Object.entries(DECALS).filter(([k]) => !Object.hasOwn(LIVERIES, k)).map(([k, v]) =>
            raw(html`<button type="button" class="chip ${k === look.decal ? 'active' : ''}" data-decal="${k}" aria-pressed="${look.decal === k}">${v}</button>`))}</div>
        <label class="coat-line number-field">Startnummer · mit Design sichtbar<input type="number" min="1" max="99" value="${look.number}" data-number /></label>
        ${swatches('paint', 'Lack', PAINTS)}
        ${swatches('rims', 'Felgen', RIMS)}
        ${swatches('neon', 'Neon', NEONS)}
    </div>`;

    const paletteHelp = () => keepColours ? 'Nur das Motiv wechselt.' : 'Mit passendem Lack, Felgen und Neon.';

    const dealerPane = () => html`<ul class="dealer">${catalog.cars.map(c => raw(html`<li class="${c.locked ? 'locked' : ''}">
        <span class="swatch" style="background:${c.paint}"></span>
        <span><b>${c.name}</b><small>${BODIES[c.body] ?? c.body} · ${DRIVES[c.drive] ?? c.drive} · ${c.spec.powerKw} kW · ${Math.round(c.spec.steerLockDeg)}°</small></span>
        ${c.owned ? raw('<em class="tag tag--ok">In der Garage</em>') : c.locked ? raw(`<span class="lock">${icon('lock')} Level ${c.unlockLevel}</span>`)
            : raw(html`<button class="btn btn--small ${garage.money >= c.price ? 'btn--go' : ''}" data-buy="${c.id}" data-name="${c.name}" data-price="${c.price}" ${garage.money >= c.price ? '' : 'disabled'}>${c.price ? formatMoney(c.price) : 'gratis'}</button>`)}
        <button class="icon-btn" data-preview="${c.id}" aria-label="${c.name} ansehen">${raw(icon('car'))}</button></li>`))}</ul>`;

    const wire = entry => {
        const cam = $('.garage-stage', body);
        const setAngle = next => {
            angle = next;
            if (next) scene?.angle(next);
            $$('[data-angle]', cam).forEach(b => b.setAttribute('aria-pressed', b.dataset.angle === next));
        };
        let drag = null;
        cam.onpointerdown = e => {
            if (e.target.closest('button')) return;
            drag = e.clientX;
            cam.setPointerCapture(e.pointerId);
        };
        cam.onpointermove = e => {
            if (drag === null) return;
            if (angle) setAngle(null);
            scene?.turn(e.clientX - drag);
            drag = e.clientX;
        };
        cam.onlostpointercapture = () => { drag = null; };
        $$('[data-angle]', cam).forEach(b => b.onclick = () => setAngle(b.dataset.angle));
        $('[data-zoom]', cam).onclick = e => {
            zoom = !zoom;
            e.currentTarget.setAttribute('aria-pressed', zoom);
            scene?.zoom(zoom);
        };
        $('[data-view]', body).onchange = async e => {
            const id = Number(e.target.value);
            if (!(await mayLeave())) {
                e.target.value = viewId;
                return;
            }
            viewId = id;
            look = preview = null;
            stopSound?.();
            if (tab === 'dealer') tab = 'tuning';
            render();
        };
        $$('[data-fit]', body).forEach(input => input.oninput = () => {
            const key = input.dataset.fit;
            updateFit({ [key]: Number(input.value) });
            refreshSave();
            input.previousElementSibling.textContent = fitValue(key, input.value);
            if (tab === 'drive') {
                $('[data-ratios]', body).innerHTML = html`${ratios(entry.car)}`;
                return;
            }
            if (angle === 'auto') setAngle(key === 'lowering' ? 'side' : key.endsWith('Front') ? 'front' : 'rear');
            scene?.show({ ...entry.car, ...look });
        });
        $$('[data-exhaust], [data-finish]', body).forEach(b => b.onclick = () => {
            stopSound?.();
            updateFit(b.dataset.exhaust ? { exhaust: b.dataset.exhaust } : { finish: b.dataset.finish });
            setAngle('rear');
            render();
        });
        $('[data-stock]', body)?.addEventListener('click', () => {
            stopSound?.();
            const driveKeys = ['pressureFront', 'pressureRear', 'shorterDrive'];
            updateFit(Object.fromEntries(Object.entries(FACTORY).filter(([k]) => driveKeys.includes(k) === (tab === 'drive'))));
            render();
        });
        $('[data-sound]', body)?.addEventListener('click', () => {
            stopSound?.();
            stopSound = previewEngine(entry.car, look.fitment.exhaust);
        });
        $$('[data-tab]', body).forEach(b => b.addEventListener('click', () => {
            stopSound?.();
            tab = b.dataset.tab;
            render();
        }));
        $('[data-select]', body)?.addEventListener('click', e => busy(e.currentTarget, async () => {
            garage = await api.put('/garage/select', { id: entry.car.id });
            selectedId = garage.selectedId;
            toast(`${entry.car.name} steht bereit.`, 'good');
            render();
        }));
        $$('[data-upgrade]', body).forEach(b => b.addEventListener('click', () => busy(b, async () => {
            garage = await api.post(`/garage/${entry.car.id}/upgrade`, { part: b.dataset.upgrade });
            audio.ui('buy');
            await refreshMoney();
            render();
        })));
        // the look: live on the car, saved on demand
        $$('[data-swatches]', body).forEach(group => $$('[data-value]', group).forEach(b => b.addEventListener('click', () => {
            const value = b.dataset.value === 'none' ? null : b.dataset.value;
            look = { ...look, [group.dataset.swatches]: value };
            render();
        })));
        $$('[data-custom]', body).forEach(input => input.addEventListener('change', () => {
            look = { ...look, [input.dataset.custom]: input.value };
            render();
        }));
        $('[data-keep-colours]', body)?.addEventListener('change', e => {
            keepColours = e.target.checked;
            $('[data-palette-help]', body).textContent = paletteHelp();
        });
        $$('[data-livery], [data-decal]', body).forEach(b => {
            const decal = b.dataset.livery ?? b.dataset.decal;
            if (b.dataset.livery) drawLiverySample($('canvas', b), decal);
            b.onclick = () => {
                const colourSet = b.dataset.livery && !keepColours;
                look = { ...look, ...(colourSet ? LIVERIES[decal] : { decal }) };
                if (angle === 'auto' || angle === 'rear') setAngle('side');
                const keyboard = b.matches(':focus-visible');
                render();
                if (keyboard) $(`[data-livery="${decal}"], [data-decal="${decal}"]`, body)?.focus({ preventScroll: true });
            };
        });
        $('[data-number]', body)?.addEventListener('input', e => {
            look = { ...look, number: Math.round(Math.max(1, Math.min(99, Number(e.target.value) || 1))) };
            refreshSave();
            scene?.show({ ...entry.car, ...look });
        });
        $('[data-number]', body)?.addEventListener('change', e => {
            e.target.value = look.number;
        });
        $('[data-reset]', body)?.addEventListener('click', () => {
            stopSound?.();
            look = null;
            render();
        });
        $('[data-save]', body)?.addEventListener('click', e => busy(e.currentTarget, async () => {
            // Keep the submitted values immutable. Edits made while the server replies remain unsaved.
            const requested = look;
            saving = true;
            try {
                garage = await api.put(`/garage/${entry.car.id}/look`, {
                    paint: look.paint, rims: look.rims, neon: look.neon ?? 'none',
                    decal: look.decal, number: look.number, fitment: look.fitment,
                });
            } finally {
                saving = false;
                if (body.isConnected) refreshSave();
            }
            if (!body.isConnected) return;
            const stored = garage.cars.find(c => c.car.id === requested.id)?.car;
            if (stored && !stored.fitment && Object.keys(FACTORY).some(k => FACTORY[k] !== requested.fitment[k])) {
                toast('Dieser Server unterstützt die neuen Umbauten noch nicht.', 'bad');
                return;
            }
            toast('Umbau und Lack gespeichert.', 'good');
            if (requested === look) look = null;
            render();
        }));
        // the dealer
        $$('[data-preview]', body).forEach(b => b.addEventListener('click', () => {
            const c = catalog.cars.find(x => x.id === Number(b.dataset.preview));
            if (c) {
                preview = dealerPreview(c);
                showCar(preview);
                $('.garage-camera small', body).textContent = `Vorschau · ${preview.name}`;
                $$('[data-preview]', body).forEach(button => button.closest('li').classList.toggle('preview', button === b));
            }
        }));
        $$('[data-buy]', body).forEach(b => b.addEventListener('click', async () => {
            if (!(await mayLeave())) return;
            if (!(await confirmBox(`${b.dataset.name} kaufen?`, `Für ${formatMoney(Number(b.dataset.price))}. Es kommt gleich in deine Garage.`, { yes: 'Kaufen' }))) return;
            busy(b, async () => {
                garage = await api.post('/garage/buy', { carId: Number(b.dataset.buy) });
                catalog = await api.get('/catalog');
                selectedId = garage.selectedId;
                viewId = selectedId;
                look = null;
                tab = 'tuning';
                audio.ui('buy');
                toast(`${b.dataset.name} gehört dir!`, 'good');
                await refreshMoney();
                render();
            });
        }));
    };

    render();
    return { mayLeave, leave() { stopSound?.(); } };
}

function fitValue(key, value) {
    if (key.startsWith('pressure')) return `${(value / 10).toFixed(1).replace('.', ',')} bar`;
    if (key === 'shorterDrive') return `${value} %`;
    return key.startsWith('camber') ? `${Number(value) ? '−' : ''}${value}°` : `${value} mm`;
}

/** One brief throttle blip with the same synthesis as in the race. */
function previewEngine(car, exhaust) {
    audio.unlock();
    const voice = audio.engine({ own: true, body: car.body, turbo: car.levels.turbo, exhaust });
    const start = performance.now();
    const stop = () => {
        clearInterval(timer);
        voice.dispose();
    };
    const timer = setInterval(() => {
        const t = (performance.now() - start) / 1000;
        const load = Math.max(0, Math.min(1, (t - 0.18) / 0.75)) * Math.exp(-Math.max(0, t - 0.93) * 2.9);
        voice.update({ rpm: 920 + 5900 * load, throttle: t > 0.18 && t < 0.93 ? 0.95 : 0, speed: 0, gear: 1 });
        if (t > 2.2) stop();
    }, 24);
    return stop;
}

/** A car of the dealer as the turntable shows it (factory paint, no parts). */
function dealerPreview(c) {
    return {
        id: 0, carId: c.id, key: c.key, name: c.name, body: c.body, drive: c.drive, paint: c.paint, rims: '#c9ccd6', neon: null, decal: 'none', number: 0,
        levels: { engine: 0, turbo: 0, suspension: 0, tires: 0, steering: 0 }, spec: c.spec,
    };
}

async function refreshMoney() {
    const s = await api.get('/session').catch(() => null);
    if (s?.player) {
        session.player = s.player;
        api.changed();
    }
}
