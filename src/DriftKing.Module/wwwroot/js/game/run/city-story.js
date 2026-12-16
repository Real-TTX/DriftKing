// The same metre coordinates drive the HUD, route line, spawn selector and story.
import { ROAD_X, ROAD_Z, garageBounds } from '../world/maps/tokyo-plan.js';

import { paths, closestRoad, beyondCity } from '../world/maps/tokyo-roads.js';
const east = Math.PI / 2;
const pin = (x, z, y = 0, yaw = 0) => ({ x, z, y, yaw });
const roof = pin(286, 150, 15, east);
const cross = pin(0, 0);
const gate = pin(143, 150, 0, Math.PI);
const tower = pin(-240, -100, 0, east);
const quay = pin(0, 300, 0, Math.PI);
const entry = pin(120, 150, 0, east);
function landmark(name, x, z, direction, text) {
    const p = closestRoad(x,z);
    const point = pin(p.x,p.z,p.y,p.yaw + (direction < 0 ? Math.PI : 0));
    return { name, spawn:point, point, text };
}
export const LOCATIONS = [
    { name: 'Shibuya', spawn: pin(0, -62), point: cross, text: 'Diagonalstreifen, Leuchtreklamen und Platz für weite Drifts.' },
    { name: 'Parkhaus', spawn: pin(120, 150, 0, east), point: gate, text: 'Durch die Einfahrt, an der ersten Kurve links. Drei Rampen führen aufs Dach.' },
    { name: 'Dach', spawn: roof, point: roof, text: 'Zwei Driftkreise hoch über der Stadt. Nimm die Rampen zurück auf die Straße.' },
    { name: 'Fernsehturm', spawn: tower, point: tower, text: 'Vom Turm unter der Bahn durch bis ins Zentrum.' },
    { name: 'Ufer', spawn: pin(-100, 300, 0, east), point: quay, text: 'Lange Geraden entlang der südlichen Uferstraße.' },
    landmark('Sakura-Park', -240, -451, 1, 'Am See entlang unter Kirschblüten. Am Westufer zweigt die Straße zum Pass ab.'),
    landmark('Mori-Pass', -825, -194, 1, 'Erst die enge Kehre, dann die lange S-Kurve zwischen den Bäumen. Vom Kamm sind es 43 Höhenmeter hinunter in die Stadt.'),
    landmark('Bergwald', -410, -200, 1, 'Folge dem gelben Mittelstreifen durch den Wald hinauf zur Passstraße.'),
    landmark('Hafenbrücke', -165, 842, 1, 'Über die Bucht zwischen den beiden Brückentürmen. Hinter der zweiten Kurve geht es hinunter zum Kai.'),
    landmark('Containerhafen', 240, 692, -1, 'Zwischen Kränen und Lagerhallen geht es zurück in die Stadt oder weiter nach Osten.'),
    landmark('East Yard', 800, -56, 1, 'Freie Fläche für Donuts und Tandems. Trefft euch im großen Kreis bei den Werkstätten.'),
    landmark('Küstenstraße', 1023, -246, 1, 'Lange Bögen am östlichen Stadtrand. Hier kannst du den Drift lange stehen lassen.'),
];

const drive = (text, point, radius = 15) => ({ text, point, radius });
export const CHAPTERS = [
    { title: 'Die letzte Rolle', who: 'Nao', start: LOCATIONS[0].spawn,
        line: 'Morgen macht unser Fotoladen dicht. Ein Film ist noch in der Kamera. Komm zur großen Kreuzung, ich will die Crew ein letztes Mal zusammenbringen.',
        steps: [drive('Fahr zur Shibuya-Kreuzung', cross, 20)] },
    { title: 'Unter den Gleisen', who: 'Nao', start: pin(0, 0, 0, -east),
        line: 'Erkennst du den blauen Blitz auf dem alten Foto? Das ist meine Schwester Rei. Sie ist seit dem Streit nicht mehr mitgefahren. Am Turm kennt man sie.',
        steps: [drive('Richtung Westen zur Bahn', pin(-120, 0)), { text: 'Drifte insgesamt 35 m', drift: 35 }, drive('Treffpunkt am Fernsehturm', tower)] },
    { title: 'Ein Licht auf dem Dach', who: 'Ren', start: tower,
        line: 'Rei fährt noch. Jeden Abend, wenn auf dem Parkhaus das Licht angeht. Sag ihr, Nao hat den zweiten Helm immer noch dabei.',
        steps: [drive('Fahr zur Parkhauseinfahrt', entry, 12), drive('Links zur ersten Rampe', pin(160, 123), 12),
            drive('Bis ins 1. OG', pin(231, 139, 5), 24), drive('Kehre hoch ins 2. OG', pin(148, 160, 10), 22), drive('Ganz nach oben aufs Dach', roof, 30)] },
    { title: 'Doppelbelichtung', who: 'Rei', start: roof,
        line: 'Sie hat den Helm noch? Dann mach mir Platz für ein Foto. Zieh einen langen Bogen um die Kreise. Ich nehme das Gegenlicht.',
        steps: [{ text: 'Drifte 45 m auf dem Dach', drift: 45, roof: true, point: roof }] },
    { title: 'Abwärts', who: 'Rei', start: pin(286, 150, 15, -east),
        line: 'Auf dem Bild sehe ich genauso aus wie sie. Nao wartet am Wasser, oder? Ich bringe ihr den Film. Fahr du vor.',
        steps: [drive('Rampe runter ins 2. OG', pin(148, 139, 10), 22), drive('Kehre runter ins 1. OG', pin(235, 166, 5), 21),
            drive('Zur Ausfahrt im EG', gate, 13), drive('Raus zum Südufer', quay, 19)] },
    { title: 'Bis zum ersten Zug', who: 'Nao', start: quay,
        line: 'Rei hat den Film entwickelt. Ein Bild fehlt noch für die Wand im neuen Laden. Hol dir den Platz zwischen uns. Wir treffen uns wieder in Shibuya.',
        steps: [{ text: 'Sichere 250 Driftpunkte', score: 250 }, drive('Zurück zur Kreuzung', cross, 21)] },
];
export const FINALE = 'Nao und Rei haben den alten Laden in eine Werkstatt verwandelt. Deine Fotos hängen über der Werkbank. Unter dem Rahmen liegt der Schlüssel zum 350Z.';

export function storyKey(session) {
    return `driftking.tokyo.1.${session.server ?? session.mode}.${session.player.id}`;
}
const recent = new Map();
export function progressOf(key) {
    let count = recent.get(key) ?? 0;
    try { count = Math.max(count, Number(localStorage.getItem(key)) || 0); } catch { /* session only */ }
    return Math.max(0, Math.min(CHAPTERS.length, Math.floor(count)));
}
export function complete(key, count) {
    if (count <= progressOf(key)) return;
    recent.set(key, count);
    try { localStorage.setItem(key, String(count)); } catch { /* keep progress until closed */ }
}

/** Keep at most one local frame per chapter. Never capture the desktop, UI, account name or chat. */
const negatives = new Map();
export function takePhoto(key, index, source) {
    const id = `${key}.photo.${index}`;
    if (!source.width || !source.height) return;
    const frame = document.createElement('canvas');
    const scale = 864 / Math.max(source.width, source.height);
    frame.width = Math.round(source.width * scale);
    frame.height = Math.round(source.height * scale);
    try {
        frame.getContext('2d').drawImage(source, 0, 0, frame.width, frame.height);
        const data = frame.toDataURL('image/jpeg', 0.84);
        negatives.set(id, data);
        localStorage.setItem(id, data);
    } catch { /* a full quota or a blocked canvas must never interrupt a drive */ }
}
export function photoOf(key, index) {
    const id = `${key}.photo.${index}`;
    let data = negatives.get(id);
    try { data ??= localStorage.getItem(id); } catch { /* session only */ }
    return data?.startsWith('data:image/jpeg;base64,') ? data : null;
}

/** Progress never depends on the circuit lap counter. Drift distance is accumulated only on the requested floor. */
export function createStory(index, onComplete) {
    let step = 0, earned = 0, lastScore = 0, lastDistance = 0;
    return {
        get chapter() { return CHAPTERS[index]; },
        get index() { return index; },
        get goal() { return CHAPTERS[index]?.steps[step]; },
        get step() { return step; },
        get earned() { return Math.floor(earned); },
        update(p, score) {
            const goal = this.goal;
            if (!goal) return false;
            if (goal.drift && (!goal.roof || p.y >= 14.8)) earned += Math.max(0, score.distance - lastDistance);
            if (goal.score) earned += Math.max(0, score.total - lastScore);
            lastScore = score.total;
            lastDistance = score.distance;
            const hit = goal.drift || goal.score ? earned >= (goal.drift ?? goal.score)
                : Math.abs(goal.point.y - p.y) < 1.5 && distance(p, goal.point) < goal.radius;
            if (!hit) return false;
            earned = 0;
            if (++step === this.chapter.steps.length) {
                step = 0;
                onComplete(++index);
            }
            return true;
        },
    };
}

export const inGarage = p => p.x >= garageBounds.minX && p.x <= garageBounds.maxX &&
    p.z >= garageBounds.minZ && p.z <= garageBounds.maxZ;
export const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const floors = [gate, pin(240, 150, 5), pin(146, 150, 10, Math.PI), roof];
const closest = (n, roads) => roads.reduce((a, b) => Math.abs(n - a) <= Math.abs(n - b) ? a : b);
export function respawn(p, target) {
    if (inGarage(p)) {
        const spot = floors[Math.max(0, Math.min(3, Math.round(p.y / 5)))];
        const down = target ? target.y < spot.y || !inGarage(target) : false;
        return { ...spot, yaw: spot === gate && down ? -east : spot.yaw + (down ? Math.PI : 0) };
    }
    if (beyondCity(p.x,p.z)) {
        const q = closestRoad(p.x,p.z);
        const dir = target ? routeTo(q,target)[0] : null;
        const yaw = dir ? Math.atan2(dir.x-q.x,dir.z-q.z) : p.yaw;
        return pin(q.x,q.z,q.y,q.yaw+(Math.cos(q.yaw-yaw)<0 ? Math.PI : 0));
    }
    const x = closest(p.x, ROAD_X), z = closest(p.z, ROAD_Z);
    const yaw = target ? Math.atan2(target.x - x, target.z - z) : p.yaw;
    return pin(x, z, 0, Math.round(yaw / east) * east);
}

// The parking ramp is a chain of connected landings, not four intersecting 2D roads.
const grid = ROAD_X.flatMap(x => ROAD_Z.map(z => pin(x, z)));
const ramps = [entry, gate, pin(145, 123), pin(165, 123), pin(215, 123, 5), pin(238, 123, 5),
    floors[1], pin(238, 177, 5), pin(215, 177, 5), pin(165, 177, 10), pin(146, 177, 10), floors[2],
    pin(146, 123, 10), pin(165, 123, 10), pin(215, 123, 15), pin(246, 123, 15), roof];
const nodes = [...grid, ...ramps];
const links = nodes.map(() => []);
function connect(i, j) {
    links[i].push(j);
    links[j].push(i);
}
for (const [i, a] of grid.entries()) {
    for (const [j, b] of grid.entries()) {
        if (b.x - a.x === 120 && a.z === b.z) connect(i, j);
        if (b.z - a.z === 100 && a.x === b.x && !(a.z === 100 && (a.x === 240 || a.x === 120))) connect(i, j);
    }
    if (a.x === 120 && Math.abs(a.z - entry.z) === 50) connect(i, grid.length);
}
for (let i = grid.length + 1; i < nodes.length; i++) connect(i - 1, i);

// Shared samples form junctions. Reducing the resolution on the long smooth roads keeps
// the navigation graph small while retaining every branch, curve and vertical transition.
const firstOutside = nodes.length;
const junction = new Map();
for (const path of Object.values(paths)) for (const p of path) {
    const key = p.x + ',' + p.z;
    junction.set(key, (junction.get(key) ?? 0) + 1);
}
const indices = new Map();
for (const path of Object.values(paths)) {
    let previous;
    for (const [k,p] of path.entries()) {
        const key = p.x + ',' + p.z;
        if (k%3 && k !== path.length-1 && junction.get(key) === 1) continue;
        if (!indices.has(key)) {
            indices.set(key,nodes.length);
            nodes.push(p);
            links.push([]);
        }
        const id = indices.get(key);
        if (previous != null) connect(previous,id);
        if (!beyondCity(p.x,p.z)) {
            const street = grid.findIndex(q => distance(p,q) <= 11.01);
            if (street >= 0) connect(id,street);
        }
        previous = id;
    }
}
// Recompute only when the destination changes, including when a tracked friend moves.
let goalNode = -1;
const hop = new Int32Array(nodes.length), cost = new Float64Array(nodes.length);
function navigateTo(end) {
    if (goalNode===end) return;
    goalNode=end;
    hop.fill(-1);
    cost.fill(Infinity);
    cost[end]=0;
    const queue=[end];
    for (let k=0;k<queue.length;k++) {
        const i=queue[k];
        for (const j of links[i]) {
            const next=cost[i]+distance(nodes[i],nodes[j]);
            if (next>=cost[j]) continue;
            cost[j]=next;
            hop[j]=i;
            queue.push(j);
        }
    }
}

function nearby(p) {
    let best = Infinity, at = 0;
    const inside = inGarage(p);
    for (let i = 0; i < nodes.length; i++) {
        if (inside !== (i > grid.length && i < firstOutside)) continue;
        const d = distance(p, nodes[i]) + (inside ? 25 : 1) * Math.abs(p.y - nodes[i].y);
        if (d < best) { best = d; at = i; }
    }
    return at;
}

export function routeTo(p, target) {
    if (!target) return [];
    let i = nearby(p);
    const end = nearby(target);
    navigateTo(end);
    const path = [nodes[i]];
    while (i !== end) {
        i = hop[i];
        if (i < 0) return [target];
        path.push(nodes[i]);
    }
    // Skip a junction already behind the car, but never cut across a city block.
    if (path.length > 1 && distance(p, path[1]) < distance(path[0], path[1]) &&
        (Math.abs(p.x - path[1].x) < 14 || Math.abs(p.z - path[1].z) < 14)) path.shift();
    if (distance(path.at(-1), target) < 20 && path.at(-1).y === target.y) path.pop();
    path.push(target);
    while (path.length > 1 && distance(path[0], p) < 10) path.shift();
    return path;
}
