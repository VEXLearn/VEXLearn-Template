import { manipulate } from './games.js';

// Centimeters, seconds and clockwise degrees. One controller update every 10 ms.
const dt = .01, rad = Math.PI / 180, gravity = 981;
const bound = (x,limit) => Math.min(limit,Math.max(-limit,x));
const wrap = degrees => (degrees % 360 + 360) % 360;
const shortest = a => a > 180 ? a-360 : a < -180 ? a+360 : a;
const slab = (x,y,width,length,height,color,canPush=false) => ({ x,y,width,length,height,color,canPush });

export function practiceField(name) {
  const blocks = [];
  let half = 180;
  if (name === 'practice') {
    half = 90;
    blocks.push(slab(-49,36,18,18,17,'red'), slab(52,-28,18,18,17,'blue'), slab(28,62,18,18,17,'gold',true));
  } else if (name === 'range') {
    blocks.push(slab(0,108,76,10,23,'blue'));
  } else if (name === 'push') {
    blocks.push(slab(0,62,20,20,20,'gold',true));
  } else if (name === 'gates') {
    blocks.push(slab(-61,50,60,13,17,'red'), slab(61,50,60,13,17,'blue'),
      slab(-39,115,16,16,19,'blue'), slab(73,115,16,16,19,'red'));
  }
  return { name, half, blocks };
}

export const defaultBody = { width:34.012, length:42.72, height:13.34 };
export const surfaces = {
  tile: { grip:.82, drag:.022 },
  carpet: { grip:1.04, drag:.06 },
  slick: { grip:.19, drag:.011 }
};

export function footprint(pose, model) {
  const { width, length } = model || defaultBody;
  const front = !model && pose.piston ? 5 : 0, rear = !model && pose.piston2 ? 5 : 0;
  const s = Math.sin(pose.h*rad), c = Math.cos(pose.h*rad);
  const offset = (front-rear)/2;
  const w = width/2, l = (length+front+rear)/2;
  return { x:pose.x+s*offset, y:pose.y+c*offset, s,c,w,l,
    dx:Math.abs(c)*w+Math.abs(s)*l, dy:Math.abs(s)*w+Math.abs(c)*l };
}

// Separating axes of an oriented chassis and a field-aligned box.
// The minimum translation moves the box away from the chassis.
function contact(body, box) {
  const x = box.x-body.x, y = box.y-body.y;
  const a = box.width/2, b = box.length/2;
  const { s,c,w,l } = body;
  const px = body.dx+a-Math.abs(x), py = body.dy+b-Math.abs(y);
  if (px < 1e-7 || py < 1e-7) return null;
  const across = c*x-s*y, along = s*x+c*y;
  const u = w+a*Math.abs(c)+b*Math.abs(s)-Math.abs(across);
  const v = l+a*Math.abs(s)+b*Math.abs(c)-Math.abs(along);
  if (u < 1e-7 || v < 1e-7) return null;
  const depth = Math.min(px,py,u,v);
  if (depth === px) return [Math.sign(x || 1)*px,0];
  if (depth === py) return [0,Math.sign(y || 1)*py];
  if (depth === u) return [c,-s].map(k=>k*Math.sign(across || 1)*u);
  return [s,c].map(k=>k*Math.sign(along || 1)*v);
}

function collide(pose, field, model, push) {
  const body = footprint(pose,model);
  if (Math.abs(body.x)+body.dx > field.half+1e-7 || Math.abs(body.y)+body.dy > field.half+1e-7) return 'wall';
  for (const object of field.blocks) {
    const box = object.canPush ? pose.crate : object;
    const gap = contact(body,box);
    if (!gap) continue;
    if (!object.canPush || !push) return 'barrier';
    const next = { ...box, x:box.x+gap[0], y:box.y+gap[1] };
    if (Math.abs(next.x)+box.width/2 > field.half || Math.abs(next.y)+box.length/2 > field.half ||
        field.blocks.some(b=>!b.canPush && Math.abs(b.x-next.x)<(b.width+box.width)/2 &&
          Math.abs(b.y-next.y)<(b.length+box.length)/2)) return 'blocked cube';
    pose.crate = next;
    pose.pushed = true;
  }
  return '';
}

// One ray from the front face. No reading beyond the V5 sensor's nominal 20 to 2000 mm range.
export function rangeCm(pose, field, model) {
  const sin = Math.sin(pose.h*rad), cos = Math.cos(pose.h*rad);
  const front = (model || defaultBody).length/2;
  const x = pose.x + sin*front, y = pose.y + cos*front;
  let nearest = Math.min(Math.abs(sin)<1e-9 ? Infinity : (Math.sign(sin)*field.half-x)/sin,
    Math.abs(cos)<1e-9 ? Infinity : (Math.sign(cos)*field.half-y)/cos);
  for (const object of field.blocks) {
    const box = object.canPush ? pose.crate : object;
    let near = 0, far = nearest;
    for (const [origin,direction,center,half] of [[x,sin,box.x,box.width/2],[y,cos,box.y,box.length/2]]) {
      if (Math.abs(direction)<1e-9) {
        if (Math.abs(origin-center)>half) far = -1;
      } else {
        const a = (center-half-origin)/direction, b = (center+half-origin)/direction;
        near = Math.max(near,Math.min(a,b));
        far = Math.min(far,Math.max(a,b));
      }
    }
    if (near <= far) nearest = near;
  }
  return nearest >= 2-1e-7 && nearest <= 200+1e-7 ? nearest : null;
}

export function startPose(heading, field, model) {
  const pose = { x:0, y:0, h:heading, gyro:heading, angle:heading, left:0, right:0,
    encoderL:0,encoderR:0,velocity:0,seconds:0,piston:false,piston2:false,
    crate:field.blocks.find(b=>b.canPush), contact:'', pushed:false };
  if (field.pieces) pose.game={pieces:field.pieces,switches:{}};
  pose.range = rangeCm(pose,field,model);
  return pose;
}

// Motor and wheel inertia respond before tire grip transfers momentum to the chassis.
function side(force, free, surface, inertia) {
  let wheel = 0, ground = 0;
  return {
    drive(volts) {
      const drag = surface.drag * gravity * dt;
      ground -= bound(ground,drag);
      if (volts !== null) {
        const response = -Math.expm1(-force*dt/(inertia*free));
        wheel += (free*volts/12 - wheel)*response;
      }
      const transfer = bound((wheel-ground)*inertia/(1+inertia), surface.grip*gravity*dt);
      ground += transfer;
      wheel -= transfer/inertia;
      return { wheel, ground };
    },
    impact() { ground = 0; }
  };
}

export function drivetrain(settings) {
  const { moveP=1, moveI=0, moveD=1, field, model, track, rpm, diameter, gear, mass, motors, drift, heading, kp, ki=0, kd } = settings;
  if (![track,rpm,diameter,gear,mass,motors,drift,heading,kp,ki,kd].every(Number.isFinite) ||
      track < 5 || track > 100 || ![100,200,600].includes(rpm) || diameter < 2 || diameter > 20 ||
      gear < .25 || gear > 10 || mass < .5 || mass > 30 || !Number.isInteger(motors) ||
      motors < 1 || motors > 8 || Math.abs(drift) > 10 || heading < 0 || heading >= 360 ||
      [kp,ki,kd,moveP,moveI,moveD].some(k => !Number.isFinite(k) || k < 0 || k > 30) || !Object.hasOwn(surfaces,settings.surface)) {
    error({line:1},'Check the drivetrain and sensor settings before running.');
  }
  const surface = surfaces[settings.surface];
  const cmPerTurn = Math.PI*diameter/gear, free = cmPerTurn*rpm/60;
  // Nominal 2.1 Nm at 100 rpm. Gear and drivetrain losses are approximations.
  const torque = 2.1 * 100/rpm * gear * motors * .85;
  const force = torque / (diameter/200) / (mass/2) * 100;
  const inertia = .8 / mass;
  const left = side(force,free,surface,inertia), right = side(force,free,surface,inertia);
  let pose = startPose(heading,field,model);
  let ticks = 0, demandL = 0, demandR = 0;
  function error(step, message) { throw Object.assign(new Error(message),{line:step.line}); }
  if (collide(pose,field,model,false)) error({line:1},'The robot overlaps an object at the start. Choose the open field or a different heading.');

  function advance(step, voltsL, voltsR) {
    if (++ticks > 12000) error(step,'This run exceeds two simulated minutes. Split it into shorter tests.');
    const L = left.drive(voltsL), R = right.drive(voltsR);
    const ds = (L.ground+R.ground)*dt/2, turn = (L.ground-R.ground)*dt/track;
    const body = model || defaultBody;
    const radius = Math.hypot(body.width,body.length)/2 + 5;
    const parts = Math.max(1, Math.ceil((Math.abs(ds)+radius*Math.abs(turn))/.5));
    let hit = '';
    const a = turn/parts;
    const d = ds/parts * (a ? Math.sin(a/2)/(a/2) : 1);
    let next = { ...pose, pushed:false };
    for (let j = 0; j < parts; j++) {
      const mid = next.angle*rad + a/2;
      const candidate = { ...next, angle:next.angle+a/rad, h:wrap(next.angle+a/rad),
        x:next.x+d*Math.sin(mid), y:next.y+d*Math.cos(mid) };
      hit = collide(candidate,field,model,true);
      if (hit) { left.impact(); right.impact(); break; }
      next = candidate;
    }
    next.contact = hit;
    if (hit) step.contact = hit;
    if (next.pushed) step.pushed = true;
    next.seconds = ticks*dt;
    next.gyro = wrap(next.angle+drift*next.seconds);
    next.velocity = hit ? 0 : ds/dt;
    next.voltsL = voltsL;
    next.voltsR = voltsR;
    next.left += L.wheel*dt;
    next.right += R.wheel*dt;
    next.encoderL += L.wheel*dt*360/cmPerTurn;
    next.encoderR += R.wheel*dt*360/cmPerTurn;
    next.range = rangeCm(next,field,model);
    step.samples.push(next);
    pose = next;
    return Math.max(Math.abs(L.wheel),Math.abs(R.wheel),Math.abs(L.ground),Math.abs(R.ground));
  }

  function motion(step) {
    const { args, volts } = step;
    const move = step.name === 'move';
    const requested = move ? args[1] : args[0];
    const target = move && requested === 0 ? pose.gyro : requested;
    const stop = Boolean(args[move ? 4 : 2] ?? true);
    const total = Math.abs(args[0]) * 360/cmPerTurn;
    let previous = 0, integral = 0, lastVoltage = 0, settled = 0, complete = false;
    pose = { ...pose, encoderL:0, encoderR:0 };
    for (let i = 0; i < (move ? 701 : 200); i++) {
      const correction = shortest(target-pose.gyro);
      let l, r;
      if (move) {
        const progress = (Math.abs(pose.encoderL)+Math.abs(pose.encoderR))/2;
        if (progress >= total) { complete = true; break; }
        const error = Math.sign(args[0])*(total-progress);
        if (Math.abs(lastVoltage) < volts) integral += error;
        let base = bound(moveP*error + moveI*integral + moveD*(error-previous),volts);
        if (!stop && progress >= total/2 && Math.abs(base)<args[3]) base = Math.sign(base || error)*args[3];
        lastVoltage = base;
        const steer = bound(correction * (requested === 0 ? .7 : 3), Math.abs(base)*.8);
        l = bound(base+steer,volts);
        r = bound(base-steer,volts);
        previous = error;
      } else {
        if (Math.abs(lastVoltage) < volts) integral += correction;
        if (correction*previous < 0) integral = 0;
        l = bound(kp*correction + ki*integral + kd*(correction-previous),volts);
        lastVoltage = l;
        r = -l;
        previous = correction;
        settled = Math.abs(correction)<2 ? settled+1 : 0;
      }
      advance(step,l,r);
      if (settled >= 10) { complete = true; break; }
    }
    if (!complete) step.timeout = true;
    step.brakeAt = stop ? pose : null;
    demandL = demandR = stop ? 0 : null;
    if (stop) {
      // Unlike the hardware loop, the teaching model bounds the stabilization wait.
      for (let i = 0; i < 200; i++) {
        if (advance(step,0,0) < free*.01) break;
        if (i === 199) step.timeout = true;
      }
      for (let i = 0; i < 10; i++) advance(step,0,0);
    }
    if (!move) {
      // Measure past the target in the direction of the turn, including roll after braking.
      const change = shortest(target - step.from.h);
      const goal = step.from.angle + change;
      step.overshoot = step.samples.reduce((peak, p) =>
        Math.max(peak, (p.angle - goal) * Math.sign(change)), 0);
    }
  }

  return {
    read(name,unit,token) {
      if (name === 'Inertial.heading') return pose.gyro;
      if (name === 'DistanceSensor.isObjectDetected') return Number(pose.range !== null);
      if (name === 'DistanceSensor.objectDistance') {
        if (pose.range === null) error(token,'No distance reading. Check DistanceSensor.isObjectDetected() first.');
        return pose.range * (unit === 'mm' ? 10 : unit === 'inches' ? 1/2.54 : 1);
      }
      const encoder = name.startsWith('Left') ? pose.encoderL : pose.encoderR;
      return ['turns','rev'].includes(unit) ? encoder/360 : encoder;
    },
    apply(step) {
      step.from = pose;
      step.samples = [pose];
      if (step.name === 'turn' || step.name === 'move') {
        motion(step);
      } else if (['pickup','release','toggle'].includes(step.name)) {
        pose=manipulate(field,pose,(model||defaultBody).length,step.name);
        step.samples.push(pose);
      } else if (step.name === 'wait') {
        const count = Math.round(step.duration/10);
        for (let i = 0; i < count; i++) advance(step,demandL,demandR);
      } else if (step.name.endsWith('.spin')) {
        const value = step.args[0] * step.args[1];
        if (Math.abs(value)>12) error(step,'Keep the motor request between -12 and 12 V.');
        if (step.name.startsWith('Left')) demandL = value;
        else demandR = value;
      } else if (step.name.endsWith('.stop')) {
        const value = step.args[0] === 'coast' ? null : 0;
        if (step.name.startsWith('Left')) demandL = value;
        else demandR = value;
      } else if (step.name.endsWith('.set')) {
        const key = step.name.startsWith('Pistons2') ? 'piston2' : 'piston';
        const next = { ...pose, [key]:Boolean(step.args[0]) };
        if (collide(next,field,model,false)) step.contact = 'blocked bar';
        else pose = next;
        step.samples.push(pose);
      }
      step.to = pose;
      step.delta = pose.angle-step.from.angle;
      step.distance = Math.hypot(pose.x-step.from.x, pose.y-step.from.y);
      const elapsed = Math.round(1000*(pose.seconds-step.from.seconds));
      step.duration = elapsed || (step.name === 'wait' ? 0 : 180);
    }
  };
}
