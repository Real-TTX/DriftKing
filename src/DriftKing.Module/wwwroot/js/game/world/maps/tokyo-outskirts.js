// Roads outside central Tokyo. The shoulder, poles and guardrails follow the grade of the asphalt.
import * as THREE from 'three';
import { buildPort } from './tokyo-port.js';
import { buildNature } from './tokyo-nature.js';
import { drawLast, canvasTexture } from '../../render/kit.js';
import { buildLamps } from '../props.js';
import { planarUVs } from './city-kit.js';
import { paths, heightAt, edges, pad, sideAt, clear } from './tokyo-roads.js';

function mesh(vertices) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    g.computeVertexNormals();
    return g;
}

function quad(out,a,b,c,d,dy=0) {
    for (const p of [a,b,c,a,c,d]) out.push(p.x,p.y+dy,p.z);
}
function ribbon(out,a,b,offsetA,offsetB,width,dy) {
    quad(out, sideAt(a,offsetA-width/2),sideAt(b,offsetB-width/2),
        sideAt(b,offsetB+width/2),sideAt(a,offsetA+width/2),dy);
}

export function buildOutskirts(city) {
    const {root,materials,paint,props,lit} = city;
    const lamps = [], asphalt = [], white = [], amber = [], concrete = [], reflectors = [];
    for (const [name,line] of Object.entries(paths)) {
        const forest = ['mountain','lakeW','northWest','ridge','bayWest'].includes(name);
        for (let i=1;i<line.length;i++) {
            const a=line[i-1], b=line[i];
            const outer = q => sideAt(q,q.width+0.12), inner = q => sideAt(q,-q.width-0.12);
            quad(asphalt,inner(a),inner(b),outer(b),outer(a),0.018);
            if (!clear(a.x,a.z,3,name)) continue;
            if (forest || i%3===0) ribbon(amber,a,b,0,0,0.17,0.042);
            if (!forest && i%3===0) {
                for (const s of [-1,1]) ribbon(white,a,b,s*4.43,s*4.43,0.145,0.042);
            }
            if (i%7===0) {
                const side = i%14===0 ? -1 : 1;
                const p=sideAt(b,side*(b.width+0.35));
                if (!clear(p.x,p.z,1.3,name)) continue;
                (forest || name==='north' ? lamps : city.lamps).push({...p, yaw:b.yaw-side*Math.PI/2});
            }
        }
    }
    const deck = materials.asphalt({wet:0.47,puddles:0,scale:2.7});
    const floor = new THREE.Mesh(planarUVs(mesh(asphalt)),deck);
    floor.receiveShadow=true;
    root.add(drawLast(floor));
    const arena = new THREE.CircleGeometry(pad.r+0.2,128).rotateX(-Math.PI/2).translate(pad.x,0.023,0);
    root.add(drawLast(new THREE.Mesh(planarUVs(arena),deck)));
    for (const r of [12,28,47,66]) {
        paint.add(new THREE.RingGeometry(r,r+0.19,128).rotateX(-Math.PI/2).translate(pad.x,0.043,0),r===47?0xffbc41:0xf2eee6);
    }
    for (const {a,b,name,side,i} of edges) {
        const bridge = name==='bridge' && a.z>622;
        const park = name==='north';
        const forest = name==='mountain' || name==='ridge' || name==='lakeW';
        const h = bridge ? 0.94 : park ? 0.22 : forest ? 0.56 : 0.46;
        const dx = b.x-a.x, dz = b.z-a.z, n=side/Math.hypot(dx,dz);
        const point = (p,w,y) => ({x:p.x+dz*n*w,z:p.z-dx*n*w,y:p.y+y});
        const bottom = bridge ? -1.65 : -0.5;
        const lowA=point(a,0,bottom),lowB=point(b,0,bottom),topA=point(a,0,h),topB=point(b,0,h);
        const hiA=point(a,0.48,h),hiB=point(b,0.48,h);
        if (side===1) {
            quad(concrete,lowA,lowB,topB,topA);
            quad(concrete,topA,topB,hiB,hiA);
        } else {
            quad(concrete,lowB,lowA,topA,topB);
            quad(concrete,topB,topA,hiA,hiB);
        }
        if (name==='pad') continue;
        const path=paths[name];
        const from=path[i-1],to=path[i];
        ribbon(white,from,to,(from.width-0.78)*side,(to.width-0.78)*side,0.195,0.042);
        if (bridge || i%4===0) {
            const past = point(a,0.045,h+0.04);
            quad(reflectors,topA,{...topA,x:a.x+dx*0.37,z:a.z+dz*0.37,y:topA.y+0.37*(b.y-a.y)},
                {...past,x:past.x+dx*0.37,z:past.z+dz*0.37,y:past.y+0.37*(b.y-a.y)},past);
        }
        if ((forest || bridge) && i%3===0) {
            props.box(0.13,0.65,0.13,a.x,a.y+h+0.28,a.z,0,0x959084);
            lit.box(0.155,0.15,0.155,a.x,a.y+h+0.58,a.z,0,side>0?0xff7332:0xffe6ac,{gain:3});
        }
    }
    paint.add(mesh(white),0xf3efe4);
    paint.add(mesh(amber),0xffb03e);
    props.add(mesh(concrete),0x777678);
    lit.add(mesh(reflectors),0xffb55e,{gain:1.75});
    buildLamps(root,lamps,city.glows,city.pools,{materials,lights:city.lights,height:7.3,arm:2.7,strength:0.67,colour:0xffc583,preset:'sodium'});
    suspension(city);
    exits(city);
    const nature=buildNature(city,paths,clear,heightAt);
    const port=buildPort(city,paths,clear);
    return (dt,eye) => { nature(dt,eye); port(dt,eye); };
}

// Twin suspension towers, the two full cables follow a parabola with independent vertical hangers.
function suspension({props,lit,glows}) {
    for (const side of [-1,1]) {
        const z=850+side*15.25;
        for (const x of [-111,111]) {
            props.box(5.5,86,4.7,x,37,z,0,0xb7bdca);
            lit.box(0.22,71,0.45,x,45,z-side*2.39,0,0x36c8ff,{gain:3});
            lit.box(0.86,0.66,0.86,x,80.5,z,0,0xff293a,{gain:4});
            glows.add(x,81,z,5,0xff1423,0.7);
            props.box(8,19,7,x,2,z,0,0x52576c);
            if (side===1) {
                for (const y of [71,49]) {
                    props.box(4.7,3.8,30,x,y,850,0,0xb7bfca);
                    lit.box(4.85,0.14,30,x,y-1.6,850,0,0x66cbff,{gain:3});
                }
                for (const sign of [-1,1]) props.rod({x,y:51,z:850-13*sign},{x,y:69,z:850+13*sign},0.66,0x9ca5c3);
            }
        }
        const cable=x=>({x,y:24+53*(x/111)**2,z});
        for (let i=-16;i<=16;i++) {
            const p=cable(i*111/16);
            if(i<16) props.rod(p,cable((i+1)*111/16),0.38,0xc0c7d7);
            props.rod(p,{...p,y:12},0.105,0xb1bdcb);
            lit.box(0.49,0.36,0.49,p.x,p.y+0.38,p.z,0,0x41eaff,{gain:5});
        }
        for(const sign of [-1,1]) {
            const anchor={x:sign*212,y:9,z:811+side*16};
            props.rod(cable(sign*111),anchor,0.43,0xb8c3ce);
            props.box(6,19,5,anchor.x,3,anchor.z,0,0x71798a);
        }
    }
}

function exits({root,props}) {
    const names = [['桜公園','Sakura Park'],['峠道','Mori Pass'],['工業地区','East Yard'],['東京港','Bay Bridge']];
    for (const [i,[jp,en]] of names.entries()) {
        const image=canvasTexture(512,192,g=>{
            g.fillStyle='#064a43'; g.fillRect(0,0,512,192);
            g.fillStyle=g.strokeStyle='#f4faee'; g.lineWidth=7; g.strokeRect(6,6,500,180);
            g.font='800 61px sans-serif'; g.textAlign='center'; g.fillText(jp,306,81);
            g.font='bold 48px sans-serif'; g.fillText(en,306,148);
            g.font='bold 125px sans-serif'; g.fillText('↑',66,132);
        });
        const material=new THREE.MeshBasicMaterial({map:image,color:new THREE.Color(1.6,1.8,1.75)});
        const yaw = [Math.PI,-Math.PI/2,Math.PI/2,0][i];
        for (const side of [-1,1]) {
            const x = [side*240,-400,400,side*240][i], z = [-338,side*200,side*200,338][i];
            for (const d of [-11.5,11.5]) props.cylinder(0.16,0.16,8.5,x+d*Math.cos(yaw),-0.35,z-d*Math.sin(yaw),0x849199);
            props.box(23.4,0.24,0.24,x,7.63,z,yaw,0x97a5ab);
            const board=new THREE.Mesh(new THREE.PlaneGeometry(8,3),material);
            board.position.set(x+4*Math.cos(yaw)-0.25*Math.sin(yaw),7.4,z-4*Math.sin(yaw)-0.25*Math.cos(yaw));
            board.rotation.y=yaw+Math.PI;
            root.add(board);
        }
    }
}
