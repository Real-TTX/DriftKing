// The same splines describe the road mesh, signs, barriers, GPS, civilian traffic and reset points.
// Endpoints common to several lines are junctions. +z points south, the river runs along the south rim.
const west = [-970, -385], southwest = [-940, 425], lakeside = [-240, -490], garden = [240, -490];
const wharf = [-240, 605], dock = [240, 605], works = [835, -385], freight = [810, 390];
export const pad = { x: 800, z: 0, r: 72 };
const lines = {
    lakeW: [[-371, -200], [-449, -200], [-529, -250], [-544, -342], [-654, -379], [-774, -310], [-851,-335], west],
    mountain: [west, [-1048, -363], [-1070, -274], [-1020, -207], [-816, -192], [-767, -137], [-792, -92],
        [-922, -38], [-967, 36], [-943, 98], [-745, 137], [-726, 181], [-775, 221], [-947, 229],
        [-1050, 269], [-1050, 363], southwest],
    ridge: [southwest, [-813, 403], [-688, 343], [-618, 215], [-535, 171], [-452, 200], [-371, 200]],
    northWest: [lakeside, [-372, -508], [-498, -600], [-620,-619], [-744, -736], [-879,-724], [-966,-626], [-981,-503], west],
    north: [[-240,-311],[-240,-391],lakeside, [-240,-610],[-232,-710],[-167,-789],[0,-865],
        [152,-807],[238,-709],[240,-608],garden,[240,-393],[240,-311]],
    express: [garden,[375,-501],[490,-643],[650,-665],[771,-578],[810,-490],works],
    workshops: [[371,-200],[458,-200],[536,-173],[642,-221],[698,-326],[754,-370],works],
    coast: [works,[956,-329],[1036,-218],[1101,10],[1063,172],[968,326],freight],
    docks: [freight,[671,340],[617,264],[543,204],[458,200],[371,200]],
    arena: [works,[852,-305],[800,-168],[800,0],[800,150],[850,289],freight],
    bayEast: [freight,[765,495],[644,541],[535,655],[435,678],[335,620],dock],
    bayWest: [wharf,[-346,605],[-536,667],[-718,669],[-843,587],southwest],
    bridge: [[-240,311],[-240,412],[-240,525],wharf,[-240,724],[-211,811],[-143,850],
        [0,850],[143,850],[211,811],[240,724],dock,[240,525],[240,412],[240,311]],
};
const smooth = u => u <= 0 ? 0 : u >= 1 ? 1 : u*u*(3 - 2*u);
export function heightAt(x,z) {
    return 43 * smooth((-x-420)/590) + 13 * smooth((z-623)/209) * smooth((430-Math.abs(x))/160);
}
const length = (a,b) => Math.hypot(a[0]-b[0], a[1]-b[1]);
function points(list) {
    const out = [];
    for (let i=0; i<list.length-1; i++) {
        const a=list[i-1] ?? list[i], b=list[i], c=list[i+1], d=list[i+2] ?? c;
        const span=length(b,c), count = Math.ceil(span / 5);
        const t0 = span / (length(a,b)+span), t1 = span / (span+length(c,d));
        for (let k=0; k<count; k++) {
            const t=k/count, f=smooth(t);
            const [x,z] = b.map((v,j) => v+(c[j]-v)*f+t*(1-t)*((1-t)*t0*(c[j]-a[j])-t*t1*(d[j]-v)));
            out.push({x,z,y:heightAt(x,z)});
        }
    }
    const [x,z] = list.at(-1);
    out.push({x,z,y:heightAt(x,z)});
    return out;
}
export const paths = Object.fromEntries(Object.entries(lines).map(([k,line])=>[k,points(line)]));
export const halfWidth = name => ({ mountain:7.8, lakeW:8.6, ridge:8.6, coast:11.5, bridge:10.7, north:9.5 }[name] ?? 9);

// An edge frame every five metres. Widen the mouths to meet the 22 m downtown roads.
const cell = 32, bins = new Map(), key = (i,j) => i*256+j;
export const beyondCity = (x,z) => Math.abs(x) > 371 || Math.abs(z) > 311;
for (const [name,line] of Object.entries(paths)) {
    let length = 0;
    for (const [i,p] of line.entries()) {
        const a = line[i-1] ?? p, b = line[i+1] ?? p;
        const span = Math.hypot(b.x-a.x,b.z-a.z);
        p.nx = (b.z-a.z)/span;
        p.nz = (a.x-b.x)/span;
        p.yaw = Math.atan2(-p.nz,p.nx);
        const w = halfWidth(name);
        p.width = w + (11-w)*(1-smooth(Math.max(Math.abs(p.x)-371,Math.abs(p.z)-311)/39));
        p.s = length += Math.hypot(p.x-a.x,p.z-a.z);
        p.name = name;
        const id = key(Math.floor(p.x/cell), Math.floor(p.z/cell));
        if (!bins.has(id)) bins.set(id,[]);
        bins.get(id).push(p);
    }
}
export function sideAt(p, d) {
    const x = p.x + p.nx*d, z = p.z + p.nz*d;
    return { x, z, y:heightAt(x,z) };
}
export function clear(x,z,margin=0,ignore=null) {
    if (Math.abs(x)<371+margin && Math.abs(z)<311+margin) return false;
    if ((x-pad.x)**2+z*z < (pad.r+margin)**2) return false;
    const r = 13+margin;
    for (let i=Math.floor((x-r)/cell); i<=Math.floor((x+r)/cell); i++) {
        for (let j=Math.floor((z-r)/cell); j<=Math.floor((z+r)/cell); j++) {
            const bin=bins.get(key(i,j));
            if (!bin) continue;
            for (const p of bin) {
                if (p.name !== ignore && (x-p.x)**2+(z-p.z)**2 < (p.width+margin)**2) return false;
            }
        }
    }
    return true;
}
export function closestRoad(x,z) {
    let closest, best=Infinity;
    for (const path of Object.values(paths)) for (const p of path) {
        const d=(p.x-x)**2+(p.z-z)**2;
        if (d<best) { best=d; closest=p; }
    }
    return closest;
}

// Cut the guardrails wherever another road touches this one. Collisions and metalwork use the identical cuts.
export const edges = [];
for (const [name,line] of Object.entries(paths)) {
    for (let i=1; i<line.length; i++) {
        const q=line[i-1], p=line[i];
        for (const side of [-1,1]) {
            const a=sideAt(q,q.width*side), b=sideAt(p,p.width*side);
            if (!clear((a.x+b.x)/2,(a.z+b.z)/2,0.65,name)) continue;
            edges.push({a,b,name,side,i});
        }
    }
}
const rim = t => ({ x:pad.x+pad.r*Math.cos(t), y:0, z:pad.r*Math.sin(t) });
for(let i=0; i<128; i++) {
    const point=rim((i+0.5)*Math.PI/64);
    if (Math.abs(point.x-pad.x) < halfWidth('arena')+0.6) continue;
    edges.push({a:rim(i*Math.PI/64),b:rim((i+1)*Math.PI/64),name:'pad',side:1,i});
}

// Trimming on the sample grid leaves short gaps between rows of barriers at a fork.
// Join adjacent ends from different roads at a common corner, keeping all eight exits open.
const tips = new Map();
for (const {a,b,name} of edges) {
    for (const point of [a,b]) {
        const key = Math.round(point.x*1000)+':'+Math.round(point.z*1000);
        if (!tips.delete(key)) tips.set(key, {point,name});
    }
}
const ends = [...tips.values()];
while (ends.length) {
    const {point:a,name} = ends.pop();
    const i = ends.findIndex(({point:b,name:other}) => name !== other && Math.hypot(a.x-b.x,a.z-b.z)<5);
    if (i<0) continue;
    const {point:b} = ends.splice(i,1)[0];
    const x=(a.x+b.x)/2;
    const z=name==='pad' ? Math.sign(a.z)*Math.sqrt(pad.r**2-(x-pad.x)**2) : (a.z+b.z)/2;
    Object.assign(a,{x,z,y:heightAt(x,z)});
    Object.assign(b,a);
}
