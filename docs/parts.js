import {primitives,geometries,transforms} from './lib/jscad.js';
import {convertMesh} from './robot.js';

// Nominal grams. The part editor accepts measured replacements.
export const catalog={
  rail:['32-hole aluminum channel',66],
  cross:['20-hole aluminum channel',41],
  wheel:['3.25 in wheel',60,8.255],
  omni:['4 in omni wheel',78,10.16],
  motor:['11 W motor',192],
  brain:['Brain',379],
  battery:['Battery',394],
  gyro:['Inertial sensor',23],
  range:['Distance sensor',19],
  radio:['Radio',17],
  weight:['Ballast',250]
};
export const part=(type,x=0,y=0,z=5,yaw=0)=>({type,x,y,z,yaw,grams:catalog[type][1]});

export function chassis() {
  const parts=[];
  for(const s of [-1,1]) {
    parts.push(part('rail',s*12.7,0,4.13,s===1?180:0),part('cross',0,s*17.78,6.67,90));
    for(const y of [-12.7,0,12.7]) parts.push(part('wheel',s*15.24,y,4.1275),part('motor',s*8.2,y,4.13,s===1?180:0));
  }
  return [...parts,part('cross',0,4,6.67,90),part('cross',0,-9,6.67,90),part('brain',0,5,10.1),part('battery',0,-9,9.5),part('range',0,18,10),part('gyro',-9,11,9.3),part('radio',9,-11,9.5)];
}

const cache=new Map();
function geometry(type) {
  if(cache.has(type)) return cache.get(type);
  const vertices=[];
  const dark=[.035,.042,.051],rubber=[.012,.016,.021],gray=[.19,.22,.25],metal=[.58,.65,.73];
  const red=[.7,.028,.023],blue=[.026,.25,.53],white=[.93,.95,1];
  function add(shape,color) {
    for(const {vertices:v} of geometries.geom3.toPolygons(shape)) {
      for(let i=2;i<v.length;i++) for(const p of [v[0],v[i-1],v[i]]) vertices.push(...p,...color);
    }
  }
  function box(x,y,z,w,h,d,c,angle=0) {
    let shape=primitives.cuboid({size:[w,h,d]});
    if(angle) shape=transforms.rotateX(angle,shape);
    add(transforms.translate([x,y,z],shape),c);
  }
  function axle(x,radius,height,c) {
    const shape=primitives.cylinder({radius,height,segments:32});
    add(transforms.translate([x,0,0],transforms.rotateY(Math.PI/2,shape)),c);
  }
  const diameter=catalog[type][2];
  if(diameter) {
    const r=diameter/2;
    axle(0,r-.28,2.4,rubber);
    for(const s of [-1,1]) {
      axle(s*1.21,r-.97,.18,gray);
      axle(s*1.32,r-1.32,.1,dark);
      axle(s*1.48,1.18,.34,red);
      axle(s*1.69,.62,.15,metal);
      box(s*1.79,0,0,.08,.38,.38,rubber);
      for(let i=0;i<8;i++){
        const a=i*Math.PI/4;
        box(s*1.4,Math.cos(a)*1.91,Math.sin(a)*1.91,.21,r-2.1,.34,gray,a);
      }
    }
    const n=type==='omni'?16:36;
    for(let i=0;i<n;i++) {
      const a=i*2*Math.PI/n;
      box(0,(r-.24)*Math.cos(a),(r-.24)*Math.sin(a),2.65,.48,type==='omni'?1.44:.45,dark,a);
    }
  } else if(type==='rail'||type==='cross') {
    const count=type==='rail'?32:20, length=count*1.27;
    for(const side of [-1,1]) {
      box(0,side*1.19,0,2.54,.16,length,metal);
      for(let i=0;i<count;i++) {
        const z=(i+.5-count/2)*1.27;
        for(const x of [-.62,.62]) box(x,side*1.27,z,.48,.035,.48,gray);
      }
    }
    // Spaces in the web form the axle holes on the half-inch pitch.
    for(const y of [-.79,.79]) box(-1.19,y,0,.16,.65,length,metal);
    for(let i=1;i<count;i++) box(-1.19,0,i*1.27-length/2,.16,.94,.6,metal);
  } else if(type==='motor') {
    box(0,0,0,6.5,4.8,3.5,dark);
    box(-2.72,0,0,1.42,4.96,3.65,red);
    axle(-3.49,1.46,.29,gray);
    axle(-4.46,.34,1.83,metal);
    for(let i=-1;i<=1;i++) box(.6,2.41,i*.68,2.6,.12,.29,gray);
    box(3.25,.62,0,.24,1.28,1.6,red);
  } else if(type==='brain') {
    box(0,0,0,14.6,4.2,9.8,dark);
    box(0,2.1,0,12.8,.38,8.3,gray);
    box(-.45,2.32,0,10.4,.16,6.42,[.012,.049,.106]);
    for(let x=-1;x<=1;x++) for(const z of [-1,1]) box(2.69*x-.45,2.44,1.42*z,1.78,.12,1.76,x===1?red:blue);
    box(5.56,2.36,0,.73,.26,1.16,white);
    for(const s of [-1,1]) for(let i=-4;i<=4;i++) box(i*1.43,0,4.9*s,1.04,1.59,.1,rubber);
  } else if(type==='battery') {
    box(0,0,0,14.6,3.18,6.2,dark);
    box(0,1.62,0,12.9,.15,5.24,gray);
    box(-5,1.72,0,1.57,.14,4.68,red);
    for(let i=0;i<4;i++) box(i*.68+2,1.73,0,.39,.11,.72,[.15,.72,.29]);
  } else if(type==='range') {
    box(0,0,0,3.7,4.4,2.24,dark);
    box(0,0,-1.14,3.25,3.75,.13,red);
    for(const y of [-.8,.8]) add(primitives.cylinder({center:[0,y,-1.28],radius:.68,height:.25,segments:16}),rubber);
  } else if(type==='gyro'||type==='radio') {
    box(0,0,0,3.36,2.58,4.85,dark);
    box(0,1.36,0,2.7,.19,3.65,type==='gyro'?red:gray);
    box(0,1.48,-.83,.66,.15,.66,white);
  } else box(0,0,0,6,2,3,gray);
  cache.set(type,vertices);
  return vertices;
}

export function validate(parts) {
  if (!Array.isArray(parts)||parts.length>80) throw Error('Use a Web CAD assembly of up to 80 parts.');
  for(const p of parts) {
    if (!p||typeof p.type!=='string'||!Object.hasOwn(catalog,p.type)||
      ![p.x,p.y,p.z,p.yaw,p.grams].every(Number.isFinite)||Math.max(Math.abs(p.x),Math.abs(p.y))>60||
      p.z<0||p.z>100||Math.abs(p.yaw)>360||p.grams<1||p.grams>10000) throw Error('Check part dimensions, position and grams.');
  }
}

export function assemble(parts,highlight=-1) {
  validate(parts);
  if(!parts.length) throw Error('Add a part first.');
  const positions=[],colors=[];
  let grams=0;
  parts.forEach((p,index)=>{
    const a=p.yaw*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
    const v=geometry(p.type);
    grams+=p.grams;
    for(let j=0;j<v.length;j+=6) {
      positions.push(p.x+c*v[j]-s*v[j+2],p.z+v[j+1],-p.y+s*v[j]+c*v[j+2]);
      if(index===highlight) colors.push(.96,.52,.05);
      else colors.push(v[j+3],v[j+4],v[j+5]);
    }
  });
  const wheels=parts.filter(p=>catalog[p.type][2] && p.yaw%180===0);
  const xs=wheels.map(w=>w.x);
  const span=Math.max(...xs)-Math.min(...xs);
  const track=span>=5 && span<=100?+span.toFixed(3):null;
  const diameter=track && wheels.every(p=>p.type===wheels[0].type)?catalog[wheels[0].type][2]:null;
  const model=convertMesh({positions,colors},1,'Y','-Z',true);
  return {model,positions,mass:+(grams/1000).toFixed(4),track,diameter};
}
