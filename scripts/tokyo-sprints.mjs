// Run from the repo root after moving a district road. Export the same grids and mountain elevations to C# and JS.
import { writeFileSync } from 'node:fs';
import { paths, sideAt } from '../src/DriftKing.Module/wwwroot/js/game/world/maps/tokyo-roads.js';

const tracks = [['mountain','Mori-Pass'],['north','Kirschblüten-Runde'],['bridge','Über die Bucht'],['coast','Küstenstraße']];
const round = n => Number(n.toFixed(3));
const lines = tracks.map(([key,name], i) => {
    const path = paths[key], end = path.at(-1).s;
    const pose = (p,yaw) => JSON.stringify({x:round(p.x),z:round(p.z),y:round(p.y),yaw:round(yaw)});
    const start = path.find(p => p.s>=25);
    const spawns = [-2.5,2.5].map(d=>pose(sideAt(start,d),start.yaw));
    const gates = [];
    let last = start;
    for (const p of path) {
        if (p.s-last.s<48 || end-p.s<55) continue;
        const bend = Math.abs(Math.sin(p.yaw-last.yaw));
        if (bend<0.44 && p.s-last.s<115) continue;
        gates.push(pose(p,p.yaw));
        last=p;
    }
    const finish = path.find(p=>p.s>=end-19);
    gates.push(pose(finish,finish.yaw));
    return `  {
    "id": ${4+i}, "name": "${name}",
    "spawns": [${spawns.join(', ')}],
    "gates": [
      ${gates.join(',\n      ')}
    ]
  }`;
});
writeFileSync('src/DriftKing.Module/wwwroot/data/tokyo-sprints.json', '[\n'+lines.join(',\n')+'\n]\n');
