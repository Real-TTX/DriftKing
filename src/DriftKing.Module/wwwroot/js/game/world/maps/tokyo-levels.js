// Tokyo / Sky Park. Metres, +X east, +Z south. Opposing ramps meet flat landings at both ends.
// The very same profiles cut the slabs, steer the suspension and place every guard wall.
import { beyondCity, heightAt } from './tokyo-roads.js';
import { Colliders } from '../colliders.js';

export const WEST = 132, EAST = 348, NORTH = 112, SOUTH = 188;
export const HEIGHT = 5, START = 165, END = 215, HALF_WIDTH = 9;
export const RAMPS = [
    { z: 123, from: 0, dir: 1 },
    { z: 177, from: 1, dir: -1 },
    { z: 123, from: 2, dir: 1 },
];

export function rise(x) {
    const t = (x - START) / (END - START);
    return HEIGHT * t * t * (3 - 2 * t);
}

/** Floor-specific barriers are queried together with the city grid, including its garage perimeter walls. */
class Storey extends Colliders {
    constructor(city) {
        super();
        this.city = city;
    }
    near(x, z, reach, fn) {
        this.city.near(x, z, reach, fn);
        super.near(x, z, reach, fn);
    }
}

export function parkingSurface(city) {
    const floors = Array.from({ length: 4 }, () => new Storey(city));
    city.addBox(EAST, 150, 0.26, 38);
    for (const z of [NORTH, SOUTH]) city.addBox(240, z, 108, 0.26);
    for (const z of [125.5, 174.5]) city.addBox(WEST, z, 0.26, 13.5);
    for (const z of [123, 177]) {
        for (const side of [-1, 1]) city.addBox(190, z + side * HALF_WIDTH, 25.2, 0.27);
    }
    for (let i = 1; i < 4; i++) floors[i].addBox(WEST, 150, 0.26, 11);
    for (const { from, z, dir } of RAMPS) {
        floors[from].addBox(dir > 0 ? END : START, z, 0.27, HALF_WIDTH);
        floors[from + 1].addBox(dir > 0 ? START : END, z, 0.27, HALF_WIDTH);
    }

    // Only the two ramp shafts have a non-integer floor. The nearest surface to the previous height is continuous
    // even when reversing mid-ramp. No branch depends on direction of travel or the car's speed.
    function rampAt(x, z, y) {
        if (x < START || x > END) return null;
        if (Math.abs(z - 123) <= HALF_WIDTH) return y < HEIGHT * 1.5 ? RAMPS[0] : RAMPS[2];
        if (Math.abs(z - 177) <= HALF_WIDTH && y > HEIGHT * 0.5 && y < HEIGHT * 2.5) return RAMPS[1];
        return null;
    }
    return {
        floors,
        groundAt(x, z, y = 0) {
            if (x < WEST || x > EAST || z < NORTH || z > SOUTH) return heightAt(x,z);
            const ramp = rampAt(x, z, y);
            if (ramp) return ramp.dir > 0 ? HEIGHT * ramp.from + rise(x) : HEIGHT * (ramp.from + 1) - rise(x);
            return HEIGHT * Math.max(0, Math.min(3, Math.round(y / HEIGHT)));
        },
        collidersAt(x, z, y = 0) {
            // Extend queries past the facade so a camera, bumper or wheel can meet a barrier before the car's centre.
            if (x < WEST - 10 || x > EAST + 10 || z < NORTH - 10 || z > SOUTH + 10) return city;
            return floors[Math.max(0, Math.min(3, Math.round(y / HEIGHT)))];
        },
        slopeAt(x, z, y = 0) {
            if (beyondCity(x,z)) {
                const dx = heightAt(x+0.5,z)-heightAt(x-0.5,z);
                const dz = heightAt(x,z+0.5)-heightAt(x,z-0.5);
                const slope = Math.hypot(dx,dz);
                return slope < 0.0001 ? null : { slope, tx:dx/slope, tz:dz/slope };
            }
            const ramp = rampAt(x, z, y);
            if (!ramp) return null;
            const t = (x - START) / (END - START);
            return { slope: 6 * HEIGHT * t * (1 - t) / (END - START), tx: ramp.dir, tz: 0 };
        },
    };
}
