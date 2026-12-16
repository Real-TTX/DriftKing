import test from 'node:test';
import assert from 'node:assert/strict';
import sprints from '../src/DriftKing.Module/wwwroot/data/tokyo-sprints.json' with { type: 'json' };
import { Colliders } from '../src/DriftKing.Module/wwwroot/js/game/world/colliders.js';
import { paths, heightAt, pad, edges } from '../src/DriftKing.Module/wwwroot/js/game/world/maps/tokyo-roads.js';
import { addCityWalls, isStreet } from '../src/DriftKing.Module/wwwroot/js/game/world/maps/tokyo-plan.js';
import { parkingSurface } from '../src/DriftKing.Module/wwwroot/js/game/world/maps/tokyo-levels.js';
import { routeTo, respawn, distance } from '../src/DriftKing.Module/wwwroot/js/game/run/city-story.js';

const walls = new Colliders();
addCityWalls(walls);
const surface = parkingSurface(walls);

test('all eight city exits and the full hillside network have continuous physical surfaces', () => {
    let portals = 0;
    for (const [name, line] of Object.entries(paths)) {
        for (const p of line) {
            assert.ok(isStreet(p.x,p.z), name);
            assert.equal(walls.contact(p.x,p.z,2.4), null, name);
            assert.ok(Math.abs(p.x)<1130 && Math.abs(p.z)<890 && p.y<45);
            assert.equal(surface.groundAt(p.x,p.z), p.y);
            assert.ok((surface.slopeAt(p.x,p.z)?.slope ?? 0)<0.12);
            if (Math.abs(p.x)===371 || Math.abs(p.z)===311) portals++;
        }
    }
    assert.equal(portals,8);
    assert.equal(walls.contact(pad.x,pad.z,pad.r-1),null);
    assert.ok(Object.values(paths).reduce((n,line)=>n+line.at(-1).s,0)>12000);
});

test('guardrails meet at forks and have no open ends beyond the eight portals', () => {
    const open = new Map();
    for (const {a,b} of edges) for (const p of [a,b]) {
        const key = Math.round(p.x*1000)+':'+Math.round(p.z*1000);
        if (!open.delete(key)) open.set(key,p);
    }
    assert.equal(open.size,16);
    for (const p of open.values()) {
        assert.ok(Math.abs(Math.abs(p.x)-371)<0.6 || Math.abs(Math.abs(p.z)-311)<0.6);
    }
});

test('each multiplayer sprint has a two-car grid and reproducible, navigable elevated gates', () => {
    assert.deepEqual(sprints.map(r=>r.id),[4,5,6,7]);
    for (const sprint of sprints) {
        const [a,b]=sprint.spawns;
        assert.ok(distance(a,b)>4);
        for (const point of [...sprint.spawns,...sprint.gates]) {
            assert.ok(Math.abs(point.y-heightAt(point.x,point.z))<0.001);
            assert.equal(walls.contact(point.x,point.z,2.5),null);
            const reset = respawn(point);
            assert.ok(distance(reset,point)<4);
        }
        let from = a;
        for (const gate of sprint.gates) {
            assert.ok(distance(from,gate)>32);
            const route = routeTo(from,gate);
            assert.deepEqual(route.at(-1),gate);
            for (const next of route) {
                for (let i=0;i<20;i++) {
                    const x=from.x+(next.x-from.x)*i/20, z=from.z+(next.z-from.z)*i/20;
                    assert.equal(walls.contact(x,z,1.3),null,sprint.name);
                }
                from=next;
            }
        }
    }
});
