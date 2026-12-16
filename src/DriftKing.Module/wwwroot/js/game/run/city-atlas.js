// The overview uses the same road samples and destination coordinates as the driving HUD.
import { html, raw } from '../ui.js';
import { blocks } from '../world/maps/tokyo-plan.js';
import { paths, pad, beyondCity, closestRoad } from '../world/maps/tokyo-roads.js';
import { LOCATIONS, distance, routeTo } from './city-story.js';

const coords = p => [Math.round(p.x), Math.round(p.z)];
const points = line => line.map(p => coords(p).join(',')).join(' ');
const number = i => String(i+1).padStart(2,'0');

export function atlas(host, view, setDestination, exit) {
    const {p, friends, tuners} = view;
    const places = [...LOCATIONS, ...friends.map(c => ({point:c.remoteState, name:c.name, id:c.playerId}))];
    const svgRoads = Object.values(paths).map(line => `<polyline points="${points(line)}"/>`).join('');
    const pins = places.map(({name,point,id},i) => {
        const [x,z] = coords(point);
        const label = id ? '◆' : number(i);
        return raw(html`<g data-place="${i}" transform="translate(${x},${z})" class="${id ? 'friend' : ''}">
            <circle r="39"/><text y="14">${label}</text><title>${name}</title></g>`);
    });
    host.innerHTML = html`<div class="atlas-head"><div><small class="kicker">東京 · Freie Fahrt</small><h2 class="title">Stadtplan</h2></div>
        <button class="btn" data-close-map>Zurück</button></div>
        <div class="atlas-body">
        <svg viewBox="-1280 -1010 2560 2020" class="atlas-cartography" aria-label="Stadtplan mit auswählbaren Zielen">
            <path fill="#142d34" d="M-1280 -1010H470L365 -311H-371V790L-1280 920Z"/>
            <path fill="#152445" d="M-1280 960L-370 786H645L1090 424L1230 -300L1280 -420V1010H-1280Z"/>
            <ellipse cx="0" cy="-596" rx="186" ry="174" fill="#204162"/>
            <g class="atlas-labels"><text x="0" y="-574">SAKURA</text><text x="-705" y="12">MORI</text>
                <text x="733" y="-486">EAST YARD</text><text x="0" y="665">TOKYO BAY</text></g>
            <g fill="none" stroke="#818fae" stroke-width="20" stroke-linecap="round" stroke-linejoin="round">${raw(svgRoads)}</g>
            <circle cx="${pad.x}" r="${pad.r}" fill="#818fae"/>
            <rect x="-371" y="-311" width="742" height="622" fill="#818fae"/>
            ${blocks.map(b=>raw(html`<polygon points="${points(b.outline)}" fill="#17132d"/>`))}
            <rect x="131" y="111" width="218" height="78" fill="#593b6f"/>
            <polyline data-path stroke="#26eeff" fill="none" stroke-width="16" stroke-linejoin="round"/>
            ${tuners.map(t=>raw(html`<circle cx="${Math.round(t.state.x)}" cy="${Math.round(t.state.z)}" r="13" fill="#ffb24e"/>`))}
            <g class="atlas-pins">${pins}</g>
            <path transform="translate(${coords(p).join(',')}) rotate(${-p.yaw*180/Math.PI})" d="M0 39L-32 -36L0 -19L32 -36Z" fill="#ff3487" stroke="white" stroke-width="6" pointer-events="none"/>
            <circle data-waypoint r="21" stroke="#0a1125" stroke-width="6" fill="#29ebff" pointer-events="none"/>
        </svg>
        <section><div class="atlas-list">
            ${places.map(({name,id},i)=>raw(html`<button data-place="${i}"><strong>${id?'◆':number(i)}</strong>${name}</button>`))}
        </div><span class="hint">Wähle ein Ziel oder tippe auf eine Straße. Orange Punkte markieren Tuner.</span></section></div>
        <div class="atlas-footer"><span data-length></span><button class="btn btn--ghost" data-clear>Ziel löschen</button>
            <button class="btn btn--go" data-navigate>Route starten</button></div>`;
    const svg=host.querySelector('svg');
    let pick, idx;
    function select(i,place=places[i]) {
        idx=i;
        pick=place;
        const dest=place?.point;
        const route=dest ? routeTo(p,dest) : [];
        const metres=route.reduce((n,q,j)=>n+distance(q,route[j-1]??p),0);
        const path=host.querySelector('[data-path]');
        path.setAttribute('points',points([p,...route]));
        const dot=host.querySelector('[data-waypoint]');
        dot.setAttribute('visibility',dest && i===-1?'visible':'hidden');
        dot.setAttribute('cx', dest?.x??0);
        dot.setAttribute('cy', dest?.z??0);
        for(const el of host.querySelectorAll('[data-place]')) el.classList.toggle('picked',Number(el.dataset.place)===i);
        host.querySelector('[data-length]').textContent=dest ? `${place.name} · ${Math.round(metres)} m` : 'Freie Fahrt';
        host.querySelector('[data-navigate]').disabled=!dest;
    }
    host.querySelectorAll('[data-place]').forEach(el => el.onclick=()=>select(Number(el.dataset.place)));
    svg.onclick = e => {
        if(e.target.closest('[data-place]')) return;
        const q=new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM().inverse());
        const x=Math.min(360,Math.max(-360,Math.round(q.x/120)*120));
        const z=Math.min(300,Math.max(-300,Math.round(q.y/100)*100));
        const point=beyondCity(q.x,q.y) ? closestRoad(q.x,q.y) : {x,z,y:0};
        select(-1,{point,name:'Wegpunkt'});
    };
    host.querySelector('[data-navigate]').onclick=()=>{ if (pick) setDestination(idx,pick); };
    host.querySelector('[data-clear]').onclick=()=>setDestination(-1,null);
    host.querySelector('[data-close-map]').onclick=exit;
    select(view.following != null ? places.findIndex(o=>o.id===view.following) : view.destination,view.waypoint?{point:view.waypoint,name:'Wegpunkt'}:undefined);
}
