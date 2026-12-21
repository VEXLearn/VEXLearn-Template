import {catalog,part,chassis,assemble,validate} from './parts.js';
import {cameraView} from './camera.js?v=5';
import {save} from './projects.js';

const get=id=>document.getElementById(id);
const scene=cameraView(),list=get('parts'),status=get('status');
const coords=['x','y','z','yaw','grams'];
let parts=chassis(),index=-1,dirty=false;
for (const [type,[name]] of Object.entries(catalog)) get('catalog').add(new Option(name,type));

function message(text,error=false) {
  status.textContent=text;
  status.classList.toggle('error',error);
}
function remember() {
  sessionStorage.setItem('vexlearn-cad',JSON.stringify(parts));
}
function preview(next,selection,changed=true) {
  try {
    validate(next);
    const robot=next.length?assemble(next,selection):null;
    parts=next;
    index=selection;
    list.replaceChildren(...parts.map((p,i)=>new Option(`${i+1}. ${catalog[p.type][0]} (${p.grams} g)`,i)));
    list.selectedIndex=index;
    const selected=parts[index];
    get('coords').disabled=get('copy').disabled=get('remove').disabled=!selected;
    get('run').disabled=get('obj').disabled=!robot;
    for (const key of coords) get(key).value=selected?.[key]??'';
    get('position').textContent=robot?`${robot.model.dimensions}     ${robot.mass} kg`+(robot.track?`     Track ${robot.track} cm`:''):'Empty assembly';
    get('world').hidden=!robot;
    if (robot) {
      scene.route([],null,{left:0,right:0,bottom:0,top:0},robot.model,null);
      scene.pose({x:0,y:0,h:0},null,0);
    }
    message(selected?'Selected part is orange. Change a value and press Enter.':'Choose a part to add or select one in the list.');
    if (changed) {
      dirty=true;
      try {remember();} catch {message('Storage unavailable. Save a JSON copy.',true);}
    }
  } catch(e){message(e.message,true);}
}
const canReplace=()=>!dirty||confirm('Replace this assembly? Save first to keep a copy.');
get('sample').onclick=()=>{if(canReplace()) preview(chassis(),-1);};
get('blank').onclick=()=>{if(canReplace()) preview([],-1);};
list.onchange=()=>preview(parts,list.selectedIndex,false);
get('coords').onchange=e=>{
  if(!e.target.reportValidity()||!parts[index]) return;
  const next={...parts[index]};
  for(const key of coords) next[key]=get(key).valueAsNumber;
  if(get('snap').checked) for(const key of ['x','y']) next[key]=+(Math.round(next[key]/1.27)*1.27).toFixed(2);
  preview(parts.map((p,i)=>i===index?next:p),index);
};
get('add').onclick=()=>preview([...parts,part(get('catalog').value)],parts.length);
get('copy').onclick=()=>{
  const current=parts[index];
  preview([...parts,{...current,x:current.x+(current.x>54?-5.08:5.08)}],parts.length);
};
get('remove').onclick=()=>preview(parts.filter((_,i)=>i!==index),-1);
get('save').onclick=()=>{save('chassis.json',JSON.stringify(parts,null,2));dirty=false;};
get('open').onclick=()=>get('project').click();
get('project').onchange=async e=>{
  const file=e.target.files[0];
  e.target.value='';
  if(!file||!canReplace()) return;
  try {
    if(file.size>65536) throw Error('Choose an assembly under 64 KB.');
    preview(JSON.parse(await file.text()),-1);
  } catch(e){message('Cannot open assembly. '+e.message,true);}
};
get('obj').onclick=()=>{
  const {positions:v}=assemble(parts);
  let obj='# cm, Y up, -Z forward\n';
  for(let i=0;i<v.length;i+=3) obj+='v '+v.slice(i,i+3).map(n=>n.toFixed(4)).join(' ')+'\n';
  for(let i=1;i<=v.length/3;i+=3) obj+=`f ${i} ${i+1} ${i+2}\n`;
  save('chassis.obj',obj);
};
get('run').onclick=()=>{
  try {
    const {mass,model}=assemble(parts);
    if(mass<.5||mass>30||Math.min(model.width,model.length)<3) throw Error('Build a robot from 0.5 to 30 kg, at least 3 cm wide and long.');
    remember();
    location.href='studio.html?robot=cad';
  } catch(e){message(e.message,true);}
};
try {
  const stored=JSON.parse(sessionStorage.getItem('vexlearn-cad'));
  if(stored) {validate(stored);parts=stored;dirty=true;}
} catch { /* Use the example when local storage is unavailable. */ }
preview(parts,-1,false);
scene.inspect();
