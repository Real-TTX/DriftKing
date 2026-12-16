// Shared by the main settings screen and pause menu. Store changes immediately but don't replace a slider while it has pointer capture.
import { settings } from './settings.js';
import { audio } from './audio.js';
import { HANDLING_PRESETS, HANDLING_SLIDERS, handlingPreset } from './car/handling.js';
import { html, raw, icon, $, $$ } from './ui.js';

export const CAMERAS = { chase: 'Verfolger', near: 'Nah', hood: 'Haube', cockpit: 'Cockpit' };
export const presetName = () => HANDLING_PRESETS.find(p => p.id === handlingPreset(settings.get()))?.title ?? 'Individuell';

const PANES = {
    driving: ['drift', 'Fahrverhalten'],
    view: ['gauge', 'Kamera & HUD'],
    fx: ['settings', 'Bild & Ton'],
    input: ['flag', 'Steuerung'],
};
const yesNo = { true: 'An', false: 'Aus' };

function display(key, value) {
    return key === 'cockpitFov' ? `${value}°` : `${Math.round(value * 100)} %`;
}

function slider({ key, label, min = 0, max = 1, step = 0.05, hint }) {
    const value = settings.get()[key];
    return raw(html`<label class="setup-slider"><span>${label}</span><output>${display(key, value)}</output>
        <input type="range" min="${min}" max="${max}" step="${step}" name="${key}" value="${value}">
        ${hint ? raw(html`<small>${hint}</small>`) : ''}
    </label>`);
}

function choice(key, label, values = yesNo) {
    return raw(html`<div class="setup-choice"><span>${label}</span>
        <div class="seg" role="group" aria-label="${label}">${Object.entries(values).map(([v, name]) =>
            raw(html`<button data-option="${key}" value="${v}" aria-pressed="${String(settings.get()[key]) === v}">${name}</button>`))}</div></div>`);
}

const panes = {
    driving: () => html`<div class="setup-modes">${HANDLING_PRESETS.map(p => raw(html`
        <button data-preset="${p.id}"><b>${p.title}</b><small>${p.description}</small></button>`))}
        </div>
        ${choice('transmission', 'Getriebe', { auto: 'Automatik', manual: 'Manuell · Q / E' })}
        <div class="setup-ranges">${HANDLING_SLIDERS.map(slider)}</div>`,
    view: () => html`${choice('camera', 'Perspektive · C', CAMERAS)}
        <div class="setup-ranges">
            ${slider({ key: 'cockpitFov', label: 'Sichtfeld im Cockpit', min: 60, max: 84, step: 1 })}
            ${slider({ key: 'cameraMotion', label: 'Kamerabewegung' })}
        </div>
        ${choice('unit', 'Geschwindigkeit', { kmh: 'km/h', mph: 'mph' })}
        ${choice('minimap', 'Streckenkarte')}
        ${choice('instruments', 'Zusatzinstrumente außen')}
        ${choice('telemetry', 'Live-Telemetrie')}
        <p class="hint">Die Telemetrie zeigt Reifentemperaturen, Querbeschleunigung, Schlupf und Kupplung. Im Cockpit liest du Tempo, Drehzahl und Driftwinkel direkt am Armaturenbrett ab.</p>`,
    fx: paused => html`${paused ? '' : choice('quality', 'Grafikqualität', { low: 'Schnell', medium: 'Mittel', high: 'Hoch' })}
        ${choice('weather', 'Wettereffekt', { clear: 'Klar', rain: 'Regen' })}
        ${choice('traffic', 'Verkehr in Tokio', { off: 'Aus', light: 'Wenig', normal: 'Normal', busy: 'Dicht' })}
        ${choice('trafficCollisions', 'Kollisionen mit dem Verkehr')}
        ${choice('speedLines', 'Tempolinien')}
        ${choice('backfire', 'Auspuffflammen')}
        <div class="setup-ranges">
            ${slider({ key: 'smokeRate', label: 'Reifenrauch', max: 2, step: 0.1 })}
            ${slider({ key: 'volume', label: 'Gesamtlautstärke' })}
            ${slider({ key: 'music', label: 'Musik' })}
        </div>
        <p class="hint">Der Regen verändert die Sicht. Die Haftung bleibt für alle Fahrer gleich.</p>`,
    input: () => html`<dl class="keys">
        <dt>W / ↑</dt><dd>Gas</dd><dt>S / ↓</dt><dd>Bremsen und rückwärts fahren</dd>
        <dt>A D / ← →</dt><dd>Lenken</dd><dt>Leertaste</dt><dd>Handbremse</dd>
        <dt>Umschalt</dt><dd>Kupplung</dd><dt>Q / E</dt><dd>Runter- und hochschalten</dd>
        <dt>C</dt><dd>Kamera wechseln</dd><dt>R</dt><dd>Zurück auf die Strecke</dd><dt>Esc</dt><dd>Pause</dd>
        <dt>M</dt><dd>Stadtplan und Navi in der freien Fahrt</dd>
        <dt>F / G</dt><dd>Tokio · Rennen oder Driftduell anbieten</dd>
        <dt>Tab</dt><dd>Nächsten Fahrer in Reichweite wählen</dd>
        <dt>Enter / X</dt><dd>Duell annehmen oder ablehnen</dd>
        <dt>Gamepad</dt><dd>RT Gas · LT Bremse · Stick lenken · A Handbremse · X Kupplung · LB/RB schalten · Y Kamera</dd>
    </dl>
    <h3>Drift einleiten</h3><p>Lenk in die Kurve und zieh kurz die Handbremse. Wenn das Heck ausbricht, lenk gegen und halte den Winkel mit dem Gas.</p>
    <h3>Clutch Kick</h3><p>Halte beim Einlenken die Kupplung kurz gedrückt, gib Gas und lass die Kupplung los. Der Drehzahlsprung bringt die Hinterräder zum Durchdrehen.</p>`,
};

export function mountSetup(host, { paused = false, initial = 'driving' } = {}) {
    host.innerHTML = html`<div class="setup-tabs">${Object.entries(PANES).map(([k, [symbol, label]]) =>
        raw(html`<button data-pane-id="${k}">${raw(icon(symbol))}${label}</button>`))}
        </div><div class="setup-content">
            <div class="setup-head"><strong class="kicker" data-setup-title></strong><button class="chip" data-defaults>Standardwerte</button></div>
            <div data-setup-options></div>
        </div>`;
    const body = $('[data-setup-options]', host);
    let active;
    const sync = () => {
        const s = settings.get();
        $('[data-setup-title]', host).textContent = active === 'driving' ? `Drift-Setup · ${presetName()}` : PANES[active][1];
        $$('[data-pane-id]', host).forEach(b => b.setAttribute('aria-pressed', b.dataset.paneId === active));
        $$('[data-option]', host).forEach(b => b.setAttribute('aria-pressed', String(s[b.dataset.option]) === b.value));
        $$('[data-preset]', host).forEach(b => b.setAttribute('aria-pressed', handlingPreset(s) === b.dataset.preset));
        $$('input', body).forEach(t => {
            const value = s[t.name];
            if (Number(t.value) !== value) t.value = value;
            t.previousElementSibling.textContent = display(t.name, value);
        });
    };
    const open = key => {
        active = key;
        body.innerHTML = panes[active](paused);
        $('[data-defaults]', host).hidden = active === 'input';
        sync();
    };
    host.oninput = e => {
        const t = e.target;
        if (t.type !== 'range') return;
        settings.set({ [t.name]: Number(t.value) });
        if (t.name === 'music') audio.music(Number(t.value) > 0);
        sync();
    };
    host.onclick = e => {
        const b = e.target.closest('button');
        if (!b) return;
        if (b.dataset.paneId) return open(b.dataset.paneId);
        if (b.dataset.preset) settings.set(HANDLING_PRESETS.find(p => p.id === b.dataset.preset).values);
        if (b.dataset.option) {
            const key = b.dataset.option;
            settings.set({ [key]: typeof settings.defaults[key] === 'boolean' ? b.value === 'true' : b.value });
        }
        if (b.hasAttribute('data-defaults')) {
            const keys = $$('input, [data-option]', body).map(t => t.name || t.dataset.option);
            settings.set(Object.fromEntries(keys.map(k => [k, settings.defaults[k]])));
            if (keys.includes('music')) audio.music(settings.get().music > 0);
        }
        sync();
    };
    open(initial);
}
