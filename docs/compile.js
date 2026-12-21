import { WASI, OpenFile, File, ConsoleStdout } from './lib/runtime.js';
import { drivetrain, startPose } from './physics.js?v=3';

function bridge(options, steps) {
  const robot = drivetrain(options);
  let pose = startPose(options.heading,options.field,options.model);
  const origins = [0,0,0], rates = [0,0,0];
  let groups = 0, offset = 0;
  function apply(name,args,volts) {
    if (steps.length >= 16000) throw Error('Too many motor commands. Add a wait inside loops.');
    const step = {name,args,volts,duration:name==='wait'?args[0]:0};
    const before = pose;
    robot.apply(step);
    pose = step.to;
    if (step.name==='wait' && step.samples.length>1) {
      const tail = step.samples.at(-2);
      for(const side of [1,2]) {
        const key=side===1?'encoderL':'encoderR';
        rates[side]=(pose[key]-tail[key])*100/360*60/options.rpm/.01;
      }
    }
    if (pose.seconds===before.seconds) step.duration=0;
    steps.push(step);
  }
  return (id,a,b,c,d,e)=>{
    if (![a,b,c,d,e].every(Number.isFinite)) throw Error('A device received a non-finite value.');
    const side = a===1?'LeftMotor_group':'RightMotor_group';
    const encoder = a===1?pose.encoderL:pose.encoderR;
    switch(id){
      case 0: return pose.seconds;
      case 1:
        if(a<0||a>120000) throw Error('Invalid wait duration.');
        if(a) apply('wait',[Math.max(10,a)]);
        break;
      case 2: return ((pose.gyro+offset)%360+360)%360;
      case 3: offset=a-pose.gyro; break;
      case 4: return pose.range??-1;
      case 5: if(a===1||a===2) apply(side+'.spin',[1,Math.max(-12,Math.min(12,b))]); break;
      case 6: if(a===1||a===2) apply(side+'.stop',[b?'brake':'coast']); break;
      case 7: if (a===1||a===2) origins[a]=encoder; break;
      case 8: return encoder-(origins[a]||0);
      case 9: return rates[a]||0;
      case 10: return (a===1?pose.voltsL:pose.voltsR)||0;
      case 11: return ++groups;
      case 15: return options.rpm;
      case 12: apply(a===3?'Pistons2.set':'Pistons.set',[b]); break;
      case 13:
      case 14:
        if (Math.abs(a)>1000 || b<0 || b>360 || c<=0 || c>12 || d<0 || d>c) throw Error('Check distance, heading and voltage limits.');
        if(id===13) apply('move',[a,b,c,d,e],c);
        else apply('turn',[b,c,e],c);
        break;
      case 30: return Number(options.competition && pose.seconds>=.2);
      case 31: apply('pickup',[]);break;
      case 32: apply('release',[]);break;
      case 33: apply('toggle',[]);break;
      default: throw Error('Unknown device call.');
    }
    return 0;
  };
}
const support = `#pragma once
#include "v5.h"
using namespace vex;
inline void move(double distance,double heading,double volts,double exitVoltage=0,bool stop=true){sim(13,distance,heading,volts,exitVoltage,stop);}
inline void turn(double heading,double volts=6,bool stop=true){sim(14,0,heading,volts,0,stop);}
inline inertial Inertial(PORT9);
inline distance DistanceSensor(PORT10);
inline digital_out Pistons(4),Pistons2(3);
inline brain Brain;
inline motor leftDrive(PORT1),rightDrive(PORT4);
inline motor_group LeftMotor_group(leftDrive),RightMotor_group(rightDrive);
`;
let last, binary;
self.onmessage=async ({data:{files,input,options}})=>{
  const decoder=new TextDecoder();
  let log='';
  const write=bytes=>{if(bytes){log+=decoder.decode(bytes,{stream:true});if(log.length>64000) throw Error('Output exceeds 64 KB.');}};
  try{
    const key=JSON.stringify(files);
    if(!binary || key!==last){
      const {runClang}=await import('./lib/clang.mjs');
      const res=await fetch('./v5-sim.h');
      if(!res.ok) throw Error('Cannot load the simulator headers.');
      const tree={'v5.h':await res.text(),'v5_vcs.h':'','vex.h':'#include "v5.h"\n','learn.h':support,
        'practice.h':'#pragma once\n#include "v5.h"\ninline void pickup(){sim(31);}\ninline void release(){sim(32);}\ninline void toggle(){sim(33);}\n'};
      // YoWASP expects nested directories. Keep quoted includes relative to their source.
      const includes=new Set();
      for (const [path,contents] of Object.entries(files)) {
        const folders=path.split('/');
        const name=folders.pop();
        let dir=tree;
        for (const [i,folder] of folders.entries()) {
          if (!Object.hasOwn(dir,folder)) dir[folder]={};
          dir=dir[folder];
          if (folder.toLowerCase()==='include') includes.add('-I'+folders.slice(0,i+1).join('/'));
        }
        dir[name]=contents;
      }
      const sources=Object.keys(files).filter(f=>/\.(cpp|cc|cxx)$/i.test(f));
      if(!sources.length) throw Error('Add a .cpp file with main().');
      await runClang(null,{}, {fetchProgress:()=>{}});
      const out=await runClang(['clang++','-std=c++17','-O0',...includes,'-I.','-ferror-limit=5',...sources,'-Wl,--max-memory=67108864','-o','robot.wasm'],tree,{stderr:write,stdout:write,fetchProgress:()=>{}});
      binary=await WebAssembly.compile(out['robot.wasm']);
      last=key;
    }
    self.postMessage({running:true});
    const steps=[];
    const stdout=new ConsoleStdout(write);
    const wasi=new WASI(['robot'],[],[new OpenFile(new File(new TextEncoder().encode(input))),stdout,stdout]);
    const instance=await WebAssembly.instantiate(binary,{wasi_snapshot_preview1:wasi.wasiImport,robot:{call:bridge(options,steps)}});
    const status=wasi.start(instance);
    self.postMessage({log:log+decoder.decode(),steps,status});
  }catch(e){ self.postMessage({error:log+'\n'+e.message}); }
};
