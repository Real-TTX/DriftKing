// The room embeds this same file. Only a Tokyo session loads it.
import { duelRoute } from './tuner-driver.js';

const response = await fetch(new URL('../../../data/tokyo-duels.json', import.meta.url), { cache: 'no-cache' });
if (!response.ok) throw new Error('Duelldaten für Tokio konnten nicht geladen werden.');
export const DUEL_ROUTES = (await response.json()).map(duelRoute);
// The mountain, park, bridge and coast are point-to-point races for two players.
const sprintFile = await fetch(new URL('../../../data/tokyo-sprints.json', import.meta.url), { cache: 'no-cache' });
if (!sprintFile.ok) throw new Error('Die Sprints für Tokio konnten nicht geladen werden.');
export const PLAYER_ROUTES = [...DUEL_ROUTES, ...(await sprintFile.json()).map(r => ({
    ...r, spawn: slot => r.spawns[slot],
}))];
export { passedGate } from './tuner-driver.js';

export function nearestRoute(p) {
    const distance = r => Math.hypot(p.x - r.gates.at(-1).x, p.z - r.gates.at(-1).z);
    return DUEL_ROUTES.reduce((a, b) => distance(a) <= distance(b) ? a : b);
}
