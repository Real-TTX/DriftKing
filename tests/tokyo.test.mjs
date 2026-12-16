import test from 'node:test';
import assert from 'node:assert/strict';
import { CHAPTERS, LOCATIONS, createStory, routeTo, respawn, distance, complete, progressOf } from '../src/DriftKing.Module/wwwroot/js/game/run/city-story.js';
import { Colliders } from '../src/DriftKing.Module/wwwroot/js/game/world/colliders.js';
import { parkingSurface } from '../src/DriftKing.Module/wwwroot/js/game/world/maps/tokyo-levels.js';
import { addCityWalls } from '../src/DriftKing.Module/wwwroot/js/game/world/maps/tokyo-plan.js';

function drivePath(start, goal) {
    const city = new Colliders();
    addCityWalls(city);
    const surface = parkingSurface(city);
    let at = start;
    let height = at.y;
    for (const next of routeTo(at, goal)) {
        const steps = Math.max(1, Math.ceil(distance(at, next)));
        for (let i = 1; i <= steps; i++) {
            const x = at.x + (next.x - at.x) * i / steps;
            const z = at.z + (next.z - at.z) * i / steps;
            const y = surface.groundAt(x, z, height);
            assert.ok(Math.abs(y - height) < 0.18, `jump at ${x},${z},${y}`);
            assert.equal(surface.collidersAt(x, z, y).contact(x, z, 1.1), null, `blocked at ${x},${z},${y}`);
            height = y;
        }
        assert.equal(height, next.y);
        at = next;
    }
    assert.deepEqual(at, goal);
}

test('Tokyo navigation connects every free drive start to every destination including the rooftop', () => {
    for (const from of LOCATIONS) for (const to of LOCATIONS) drivePath(from.spawn, to.point);
});

test('each story marker can be reached by following navigation on the street and on both ramp directions', () => {
    for (const chapter of CHAPTERS) {
        let start = chapter.start;
        for (const { point } of chapter.steps) {
            if (!point) continue;
            drivePath(start, point);
            start = point;
        }
    }
});

test('story advances once, only counts rooftop drifts at the top and requires banked points', () => {
    const finished = [];
    const story = createStory(0, n => finished.push(n));
    const score = { distance: 0, total: 0, live: 0 };
    for (const chapter of CHAPTERS) {
        assert.equal(story.chapter, chapter);
        for (const s of chapter.steps) {
            const pos = s.point ?? chapter.start;
            if (s.drift) {
                if (s.roof) {
                    score.distance += 88;
                    assert.equal(story.update({ ...pos, y: 10 }, score), false);
                    assert.equal(story.earned, 0);
                }
                score.distance += s.drift;
            } else if (s.score) {
                score.live += s.score;
                assert.equal(story.update(pos, score), false);
                score.total += s.score;
            } else {
                assert.equal(story.update({ ...pos, y: pos.y + 5 }, score), false);
            }
            assert.equal(story.update(pos, score), true);
        }
    }
    assert.equal(story.update(LOCATIONS[0].point, score), false);
    assert.deepEqual(finished, [1, 2, 3, 4, 5, 6]);
});

test('reset preserves each parking floor and replaying older chapters cannot undo unlocks', () => {
    for (const y of [0, 5, 10, 15]) assert.equal(respawn({ x: 258, z: 150, y }).y, y);
    const key = 'test-' + Math.random();
    complete(key, 6);
    complete(key, 2);
    assert.equal(progressOf(key), 6);
    assert.equal(progressOf(key + '.other'), 0);
});
