import { api, session } from './api.js';
import { nav } from './nav.js';
import { specOf } from './catalog.js';
import { $, $$, html, raw, icon, busy, modal } from './ui.js';
import { frame, wireBack } from './menu.js';
import { LIVERIES } from './car/liveries.js';
import { CHAPTERS, LOCATIONS, FINALE, progressOf, storyKey, photoOf } from './run/city-story.js';

const loans = [
    { key: 'kitsune', style: 'ember', number: 7, after: 0 },
    { key: 'yurei', style: 'voltage', number: 15, after: 2 },
    { key: 'z33', style: 'steel', number: 33, after: 6 },
];
const picks = new Map();

function loanCar(c, loan) {
    const levels = { engine: 2, turbo: 2, suspension: 2, tires: 1, steering: 3 };
    return {
        ...c, ...LIVERIES[loan.style], number: loan.number, levels, spec: specOf(c, levels),
        fitment: { spacerFront: 25, spacerRear: 35, camberFront: 3, camberRear: 2, lowering: 15,
            exhaust: loan.key === 'z33' ? 'twin' : 'race', finish: 'titanium', shorterDrive: 8, pressureFront: 22, pressureRear: 25 },
    };
}

export async function tokyoScreen(el, params) {
    const [garage, catalog] = await Promise.all([api.get('/garage'), api.get('/catalog')]);
    const key = storyKey(session);
    const unlocked = progressOf(key);
    const photos = CHAPTERS.map((c, i) => ({ ...c, index: i, image: photoOf(key, i) })).filter(c => c.image);
    const owned = garage.cars.find(c => c.car.id === garage.selectedId)?.car ?? garage.cars[0].car;
    const pool = [{ car: owned, after: 0 }];
    for (const loan of loans) {
        const c = catalog.cars.find(c => c.key === loan.key);
        if (c) pool.push({ car: loanCar(c, loan), after: loan.after });
    }
    const choice = picks.get(key) ?? { story: false, location: 0, car: 0 };
    picks.set(key, choice);
    let chapter = Math.min(unlocked, CHAPTERS.length - 1);
    el.innerHTML = frame('Tokio bei Nacht', 'Open World · Solo oder mit Freunden', params.back ?? 'home');
    wireBack(el);
    const body = $('.screen-body', el);
    body.classList.add('tokyo-picker');
    const render = () => {
        const section = CHAPTERS[chapter];
        const place = LOCATIONS[choice.location];
        const finished = unlocked === CHAPTERS.length;
        const story = choice.story;
        const car = pool[choice.car].car;
        const preview = new URL(`img/tracks/place-${story ? [0,3,1,2,4,0][chapter] : choice.location}.jpg`, document.baseURI);
        body.innerHTML = html`
            <section class="panel tokyo-feature">
                <div class="tokyo-image" style="--preview:url('${preview.href}')">
                    <div class="kicker">東京 · ${story ? `Kapitel ${chapter + 1} / ${CHAPTERS.length}` : 'Freie Fahrt'}</div>
                    <h2>${story ? section.title : place.name}</h2>
                    <p>${story ? section.who + ' — ' + section.line : place.text}</p>
                </div>
                <div class="city-choices">
                    <div class="row"><span class="kicker">${story ? 'Bis zum ersten Zug' : 'Startpunkt'}</span>
                        <small class="hint">${story ? unlocked + ' / 6 geschafft' : 'Ohne Zeitlimit'}</small></div>
                    <div class="city-pins">${(story ? CHAPTERS : LOCATIONS).map((c, i) => raw(html`<button data-pin="${i}" aria-pressed="${i === (story ? chapter : choice.location)}" ${story && i > unlocked ? 'disabled' : ''}>
                        ${raw(icon(story ? i < unlocked ? 'check' : i > unlocked ? 'lock' : 'play' : 'route'))}${story ? (i + 1) + ' · ' + c.title : c.name}</button>`))}</div>
                    ${photos.length ? raw(html`<button class="city-album" data-album><span>Fotoalbum · ${photos.length} / 6</span>
                        ${photos.map(c => raw(html`<img src="${c.image}" alt="" />`))}</button>`) : ''}
                    <p class="hint">${story ? finished ? FINALE : 'Dein Fortschritt und ein Foto aus jedem Kapitel bleiben auf diesem Gerät gespeichert.' : 'Fordere Tuner in der Nähe mit F zum Rennen oder mit G zum Driftduell heraus. Mit M öffnest du den Stadtplan.'}</p>
                </div>
            </section>
            <section class="panel city-options">
                <div class="seg" aria-label="Spielmodus">
                    <button data-free aria-pressed="${!story}" class="${story ? '' : 'active'}">Freie Fahrt</button>
                    <button data-story aria-pressed="${story}" class="${story ? 'active' : ''}">Story · ${unlocked}/6</button>
                </div>
                <button class="city-friends" data-friends>${raw(icon('users'))} <span><b>Mit Freunden fahren</b><small>MatGame · Per Raumcode</small></span>${raw(icon('play'))}</button>
                <div class="row"><span class="kicker">Dein Auto</span>
                    <button class="chip" data-garage>${raw(icon('wrench'))} Garage</button></div>
                <div class="city-cars">${pool.map(({ car: c, after }, i) => raw(html`<button data-loan="${i}" aria-pressed="${i === choice.car}" ${after > unlocked ? 'disabled' : ''}>
                    <i style="--paint:${c.paint}"></i>
                    <span><b>${c.name}</b><small>${after > unlocked ? `Nach Kapitel ${after}` : `${i ? 'Leihwagen' : 'Garage'} · ${c.spec.powerKw} kW · ${c.drive}`}</small></span>
                    ${raw(icon(after > unlocked ? 'lock' : i === choice.car ? 'check' : 'car'))}</button>`))}</div>
                <button class="btn btn--go btn--big" data-city-start>${raw(icon('play'))}
                    ${story ? chapter < unlocked ? 'Kapitel wiederholen' : 'Story starten' : 'Losfahren'}</button>
            </section>`;
        $('[data-album]', body)?.addEventListener('click', () => showAlbum(photos));
        $('[data-story]', body).onclick = () => { choice.story = true; render(); };
        $('[data-free]', body).onclick = () => { choice.story = false; render(); };
        $('[data-friends]', body).onclick = () => nav.show('online', { tokyo: true });
        $('[data-garage]', body).onclick = () => nav.show('garage', { back: 'tokyo' });
        $$('[data-pin]', body).forEach(b => b.onclick = () => {
            if (story) chapter = Number(b.dataset.pin);
            else choice.location = Number(b.dataset.pin);
            render();
        });
        $$('[data-loan]', body).forEach(b => b.onclick = () => { choice.car = Number(b.dataset.loan); render(); });
        $('[data-city-start]', body).onclick = e => busy(e.currentTarget, () => nav.run({
            token: Symbol('city'), map: { key: 'tokyo', name: 'Tokio bei Nacht', timeOfDay: 'night' },
            city: { story, chapter, location: choice.location, key },
            isSolo: true, mode: 'freeride', seats: [{ seat: 0, kind: 'me', name: session.player.displayName, car }],
        }));
    };
    render();
}

function showAlbum(photos) {
    const dialog = modal(html`<section class="night-film">
        <span class="kicker">Bis zum ersten Zug · Fotoalbum</span>
        <h2 class="title"></h2>
        <img class="night-still" alt="Aufnahme von deiner Fahrt" />
        <div class="city-album">${photos.map((c, i) => raw(html`<button data-photo="${i}" aria-label="${c.title}"><img src="${c.image}" alt="" /></button>`))}</div>
    </section>`, { wide: true });
    const shots = $$('[data-photo]', dialog.el);
    const show = i => {
        const c = photos[i];
        $('.night-film h2', dialog.el).textContent = `${c.index + 1} · ${c.title}`;
        $('.night-still', dialog.el).src = c.image;
        shots.forEach((b, n) => b.setAttribute('aria-pressed', n === i));
    };
    shots.forEach((b, n) => b.onclick = () => show(n));
    show(photos.length - 1);
    shots.at(-1).focus();
}
