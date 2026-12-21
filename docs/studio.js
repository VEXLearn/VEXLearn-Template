import {cameraView} from './camera.js?v=5';
import {practiceField,startPose} from './physics.js?v=3';
import {poseAt} from './route.js?v=4';
import {gameField,seasons,referee} from './games.js';
import {robotSetup} from './robot.js';
import {checkName,readProject,zip} from './projects.js?v=2';
import {renderSource,syncScroll} from './editor.js';

const get=id=>document.getElementById(id);
const params=new URLSearchParams(location.search);
const source=get('source'), status=get('status'), scene=cameraView();
const parameters=[...document.querySelectorAll('.parameters input,.parameters select')];
const starter={
  'main.cpp':`#include <iostream>
#include "route.h"

int main() {
  int distance;
  if (!(std::cin >> distance)) return 1;
  driveRoute(distance);
}
`,
  'route.h':'#pragma once\nvoid driveRoute(int distance);\n',
  'route.cpp':`#include "learn.h"
#include "route.h"
#include <cstdio>

void driveRoute(int distance) {
  move(distance, 0, 6);
  turn(90, 5);
  printf("Heading: %.1f deg\\n", Inertial.heading());
}
`};
const demo={'main.cpp':`#include <cstdio>
int main() {
  double h;
  while (scanf("%lf", &h) == 1) {
    printf("Controller: %.1f deg\\n", h);
    printf("Brain: %.0f deg\\n", h);
  }
}
`};
let files,current,dirty=false,worker,timer,frame,model=null,options;
function message(text,error=false) {
  status.textContent=text;
  status.classList.toggle('error',error);
}
function entryFile(project) {
  const names=Object.keys(project);
  return names.find(f=>/(^|\/)main\.(cpp|cc|cxx)$/i.test(f)) ?? names.find(f=>/\.(cpp|cc|cxx)$/i.test(f)) ?? names[0];
}
function show(name) {
  current=name;
  get('filename').textContent=name;
  source.value=files[name];
  source.readOnly=/^LICENSE(\.txt)?$/.test(name);
  const sidebar=get('files');
  sidebar.replaceChildren();
  const folders=new Map([['',sidebar]]);
  for(const f of Object.keys(files)) {
    const folder=f.slice(0,f.lastIndexOf('/')+1);
    if(!folders.has(folder)) {
      const group=document.createElement('div');
      group.className='file-group';
      const label=document.createElement('strong');
      label.textContent=folder.slice(0,-1);
      group.append(label);
      folders.set(folder,group);
    }
    const button=document.createElement('button');
    button.textContent=f.slice(folder.length);
    button.title=f;
    button.setAttribute('aria-label',f);
    button.setAttribute('aria-pressed',String(f===name));
    button.onclick=()=>show(f);
    folders.get(folder).append(button);
  }
  for(const [folder,group] of folders) if(folder) sidebar.append(group);
  get('remove').disabled=source.readOnly || Object.keys(files).filter(f=>!/^LICENSE(\.txt)?$/.test(f)).length===1;
  renderSource();
}
function remember() {
  dirty=true;
  if (params.has('demo')) return;
  try {sessionStorage.setItem('vexlearn-project',JSON.stringify(files));}
  catch {message('Storage is full. Save a ZIP to keep your work.',true);}
}
function replace(next,template=false) {
  if (dirty && !confirm('Replace this project? Save a ZIP first to keep your edits.')) return;
  reset();
  files=next;
  show(entryFile(files));
  remember();
  if(template) {
    show(Object.keys(files).find(f=>/(^|\/)auto\.cpp$/.test(f)));
    const offset=source.value.indexOf('//movement code');
    if(offset>=0) {
      source.focus();
      source.setSelectionRange(offset,offset);
      source.scrollTop=Math.max(0,(source.value.slice(0,offset).split('\n').length-5)*parseFloat(getComputedStyle(source).lineHeight));
    }
    message('Add move(50, 0, 6); inside BlueRight(), then press Run.');
  }
}
get('starter').onclick=()=>replace({...starter});
get('template').onclick=async()=>{
  try {
    const response=await fetch('./lessons/template-v1.zip');
    if (!response.ok) throw Error('Template download failed.');
    replace(await readProject([new File([await response.blob()],'template.zip')]),true);
  } catch(e) {message(e.message,true);}
};
source.oninput=()=>{files[current]=source.value;renderSource();remember();};
source.onscroll=syncScroll;
source.onkeydown=e=>{
  if (e.key==='Enter' && (e.ctrlKey||e.metaKey)) {e.preventDefault();get('run').click();}
};
get('add').onclick=()=>{
  const name=prompt('New file name',current.slice(0,current.lastIndexOf('/')+1)+'drive.cpp');
  if(!name) return;
  try {checkName(name,files);} catch(e){message(e.message,true);return;}
  files[name]='';
  show(name);
  remember();
  source.focus();
};
get('remove').onclick=()=>{
  if(!confirm('Delete '+current+' from this project?')) return;
  delete files[current];
  show(entryFile(files));
  remember();
};
get('save').onclick=()=>{zip(files);dirty=false;};
get('import').onclick=()=>{
  if ('webkitdirectory' in get('project')) get('project').click();
  else message('This browser cannot select folders. Choose Open files or ZIP to load your project.',true);
};
get('open-files').onclick=()=>get('project-files').click();
get('project').onchange=get('project-files').onchange=async e=>{
  const selected=[...e.target.files];
  e.target.value='';
  if(!selected.length) return;
  try {replace(await readProject(selected));}
  catch(err){message('Cannot open project. '+err.message,true);}
};
get('load-drill').onclick=()=>replace({'main.cpp':`#include "learn.h"
#include "practice.h"

int main() {
  pickup();
  move(50, 0, 6);
  release();
}
`});

function draw(pose,step,fraction=0) {
  scene.pose(pose,step,fraction);
  const values=[`X ${pose.x.toFixed(1)} cm`,`Y ${pose.y.toFixed(1)} cm`,`Heading ${pose.h.toFixed(1)}°`,
    `Time ${pose.seconds.toFixed(2)} s`,'Range '+(pose.range===null?'n/a':pose.range.toFixed(1)+' cm')];
  get('position').replaceChildren(...values.map(textContent=>Object.assign(document.createElement('span'),{textContent})));
  if (pose.game) {
    const frozen=pose.seconds>options.deadline;
    get('score').textContent=frozen ? 'Score at '+options.deadline+' s: '+referee(options.field,options.snapshot)
      : referee(options.field,pose.game);
  }
}
function route(steps) {
  const area={left:0,right:0,top:0,bottom:0};
  for(const step of steps) for(const p of step.samples) {
    area.left=Math.min(area.left,p.x);
    area.right=Math.max(area.right,p.x);
    area.top=Math.max(area.top,p.y);
    area.bottom=Math.min(area.bottom,p.y);
  }
  scene.route(steps,null,area,model,options);
}
function finish(text,error=false) {
  clearTimeout(timer);
  cancelAnimationFrame(frame);
  get('run').disabled=false;
  get('stop').disabled=true;
  message(text,error);
}
function stop(text='Stopped.',error=false) {
  worker?.terminate();
  worker=null;
  finish(text,error);
}
function reset() {
  if(get('run').disabled) stop();
  const name=get('layout').value;
  const field=seasons[name]?gameField(name):practiceField(name);
  get('drill').hidden=get('score').hidden=!field.pieces;
  get('rules').textContent=seasons[name]||'';
  options={deadline:+get('clock').value,heading:+get('heading').value,competition:true,field,beam:get('show-beam').checked,
    model:model?{width:model.width,height:model.height,length:model.length}:null,surface:get('surface').value};
  for(const input of parameters) options[input.name||input.id]=+input.value;
  route([]);
  draw(startPose(options.heading,field,model));
  get('output').value='';
  message('Ready. Press Run to compile with Clang.');
}
function play({steps,log,status}) {
  clearTimeout(timer);
  get('output').value=log;
  const notes=[...new Set(steps.flatMap(s=>[s.contact,s.timeout?'motion timeout':'']).filter(Boolean))];
  const result=['Exit code '+status,...notes].join(', ');
  message('Playing the recorded run…');
  if(options.field.pieces) {
    options.snapshot=startPose(options.heading,options.field,model).game;
    for(const step of steps) {
      if (step.to.seconds>options.deadline) break;
      options.snapshot=step.to.game;
    }
  }
  route(steps);
  let index=0,elapsed=0,then=performance.now();
  function tick(now) {
    const speed=+get('speed').value;
    elapsed+=speed?(now-then)*speed:Infinity;
    then=now;
    while(index<steps.length && elapsed>=steps[index].duration) elapsed-=steps[index++].duration;
    if(index===steps.length) {
      if(index) draw(steps.at(-1).to,steps.at(-1),1);
      finish(result,status!==0);
      return;
    }
    const step=steps[index], fraction=elapsed/step.duration;
    draw(poseAt(step,fraction),step,fraction);
    frame=requestAnimationFrame(tick);
  }
  tick(then);
}
function fail(reason) {
  get('output').value=reason;
  stop('Run failed. Check Output.',true);
}
function limit(ms) {
  clearTimeout(timer);
  timer=setTimeout(()=>fail(ms===5000?'Execution limit reached. Check loops.':'Compiler timed out. Check your connection and project size.'),ms);
}
get('run').onclick=()=>{
  for(const input of [get('heading'),...parameters]) {
    if (!input.checkValidity()) {get('drivetrain').open=true;input.reportValidity();return;}
  }
  reset();
  message('Compiling with Clang. The first run downloads about 27 MB…');
  get('run').disabled=true;
  get('stop').disabled=false;
  try {
    worker??=new Worker('./compile.js?v=2',{type:'module'});
    worker.onerror=e=>fail(e.message||'Cannot start compiler.');
    worker.onmessage=({data})=>{
      if(data.running){message('Running…');limit(5000);}
      else if(data.error) fail(data.error);
      else play(data);
    };
    limit(90000);
    worker.postMessage({files,options,input:get('input').value});
  } catch(e){fail(e.message);}
};
get('stop').onclick=()=>stop();
get('reset').onclick=reset;
get('factory').onclick=()=>{
  for(const input of parameters) input.value=input.defaultValue??'600';
  get('show-beam').checked=false;
  reset();
};
for(const input of [...parameters,get('clock'),get('layout'),get('heading'),get('surface'),get('show-beam')]) input.onchange=reset;
robotSetup(next=>{model=next;reset();scene.inspect();});

files={...starter};
if (params.get('demo')==='screen') {files=demo;get('input').value='89.64\n89.96';}
else {
  try {
    const stored=JSON.parse(sessionStorage.getItem('vexlearn-project'));
    if(stored && Object.keys(stored).length) {files=stored;dirty=true;}
  } catch { /* Storage is optional. */ }
}
show(entryFile(files));
reset();
scene.inspect();
get('fit').click();
if (params.get('robot')==='cad') {
  try {
    const {assemble}=await import('./parts.js');
    const robot=assemble(JSON.parse(sessionStorage.getItem('vexlearn-cad')));
    model=robot.model;
    get('mass').value=robot.mass;
    if(robot.track) get('track-width').value=robot.track;
    if(robot.diameter) get('diameter').value=robot.diameter;
    get('robot-name').textContent='Web CAD assembly ('+model.dimensions+')';
    reset();
    scene.inspect();
    message(`Web CAD robot loaded. ${robot.mass} kg. Check drivetrain settings before running.`);
  } catch(e){message('Could not load the assembly. '+e.message,true);}
}
