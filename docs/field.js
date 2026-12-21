import { poseAt, divisions } from './route.js?v=4';
import { defaultBody } from './physics.js?v=3';

export const format = n => String(Math.round(n * 100) / 100);

const byId = id => document.getElementById(id);
const translate = (x, y) => 'translate(' + x + ' ' + y + ')';
function rectangle(group, x, y, width, height, fill, stroke, line) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
  for (const [key,value] of Object.entries({x:x-width/2, y:y-height/2, width, height, fill, stroke, 'stroke-width':line})) {
    node.setAttribute(key,value);
  }
  group.append(node);
  return node;
}

// Fit the full route, including the inside of curved moves, before the first frame.
export function field(steps, goal, scene, model, settings) {
  let left = 0, right = 0, top = 0, bottom = 0;
  function include(point) {
    left = Math.min(left, point.x);
    right = Math.max(right, point.x);
    top = Math.max(top, point.y);
    bottom = Math.min(bottom, point.y);
  }
  if (goal) include(goal);
  for (const step of steps) {
    const n = divisions(step);
    for (let i = 1; i <= n; i++) include(poseAt(step, i / n));
  }
  const span = model ? Math.hypot(model.width, model.length) + 10 : 0;
  const arena = settings?.field;
  const scale = arena ? 156/arena.half : Math.min(3.5, 442 / (right - left + span), 252 / (top - bottom + span));
  const x0 = arena ? 280 : 280 - (left + right) * scale / 2;
  const y0 = arena ? 181 : 185 + (top + bottom) * scale / 2;
  const xy = p => [x0 + p.x * scale, y0 - p.y * scale];
  const spacing = [10, 20, 25, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000, 100000].find(n => n * scale >= 44);
  const size = spacing * scale;
  const grid = byId('grid');
  grid.setAttribute('x', x0);
  grid.setAttribute('y', y0);
  grid.setAttribute('width', size);
  grid.setAttribute('height', size);
  byId('square').setAttribute('d', 'M' + size + ' 0H0V' + size);
  byId('grid-size').textContent = spacing.toLocaleString('en-US') + ' cm per square';
  scene.route(steps, goal, { left, right, top, bottom }, model, settings);
  const objects = byId('objects'), beam = byId('beam');
  objects.replaceChildren();
  let cube;
  if (arena) {
    const size = arena.half*scale*2;
    rectangle(objects,x0,y0,size+6,size+6,'none','#374c5a',6);
    for (const item of arena.blocks) {
      const [x,y] = item.canPush ? [0,0] : xy(item);
      const color = {red:'#be4146',blue:'#2269ae',gold:'#ffba35'}[item.color];
      const box = rectangle(objects,x,y,item.width*scale,item.length*scale,color,'#253740',1.25);
      if (item.canPush) cube = box;
    }
  }
  beam.setAttribute('visibility','hidden');
  byId('x-axis').setAttribute('transform', translate(0, y0));
  byId('y-axis').setAttribute('transform', translate(x0, 0));
  byId('origin').setAttribute('transform', translate(x0, y0));
  byId('goal').setAttribute('visibility', goal ? 'visible' : 'hidden');
  if (goal) byId('goal').setAttribute('transform', translate(...xy(goal)) + (arena ? ' scale(' + 10*scale/15 + ')' : ''));

  const labels = byId('numbers');
  labels.replaceChildren();
  function label(x, y, value, anchor = 'middle') {
    const node = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    node.setAttribute('x', x);
    node.setAttribute('y', y);
    node.setAttribute('text-anchor', anchor);
    node.textContent = value;
    labels.append(node);
  }
  for (let k = -12; k <= 12; k++) {
    const x = x0 + k * size, y = y0 - k * size;
    if (x > 30 && x < 515 && (size > 55 || !(k % 2))) label(x, 359, k * spacing);
    if (y > 35 && y < 325) label(5, y + 4, k * spacing, 'start');
  }
  label(546, 359, 'X');
  label(7, 19, 'Y', 'start');

  let path = 'M' + x0 + ' ' + y0;
  const track = byId('track');
  track.setAttribute('d', path);
  const robot = byId('robot'), x = byId('pos-x'), y = byId('pos-y'), heading = byId('pos-h');
  const hull = byId('hull');
  robot.style.display = model ? 'none' : '';
  hull.setAttribute('visibility', model ? 'visible' : 'hidden');
  if (model) {
    const w = model.width*scale, l = model.length*scale;
    const box = byId('outline');
    for (const [key,value] of Object.entries({ x:-w/2, y:-l/2, width:w, height:l })) box.setAttribute(key, value);
    byId('front-arrow').setAttribute('d', 'M0 '+(-l/2-8)+'l-6 12 6 -3 6 3Z');
  }

  function draw(pose, step = null, fraction = 0) {
    scene.pose(pose, step, fraction);
    if (step?.distance || step?.samples?.length > 1) {
      let active = path;
      const n = divisions(step);
      for (let i = 1; i < n * fraction; i++) active += 'L' + xy(poseAt(step, i / n)).join(' ');
      active += 'L' + xy(pose).join(' ');
      track.setAttribute('d', active);
      if (fraction === 1) path = active;
    }
    const transform = translate(...xy(pose)) + ' rotate(' + pose.h + ')';
    const fit = arena && !model ? ' scale(' + scale*defaultBody.width/46 + ' ' + scale*defaultBody.length/44 + ')' : '';
    (model ? hull : robot).setAttribute('transform', transform + fit);
    if (arena) {
      if (cube) cube.setAttribute('transform',translate(...xy(pose.crate)));
      if (settings.beam && pose.range !== null) {
        const front = (model || defaultBody).length/2;
        beam.setAttribute('transform',transform);
        beam.setAttribute('y1',-front*scale);
        beam.setAttribute('y2',-(front+pose.range)*scale);
        beam.setAttribute('visibility','visible');
      } else beam.setAttribute('visibility','hidden');
      byId('time').textContent = pose.seconds.toFixed(2) + ' s';
      byId('range').textContent = pose.range === null ? 'No reading' : format(pose.range) + ' cm';
      byId('gyro').textContent = format(pose.gyro) + '°';
      byId('velocity').textContent = format(pose.velocity) + ' cm/s';
      byId('encoder-l').textContent = format(pose.encoderL) + '°';
      byId('encoder-r').textContent = format(pose.encoderR) + '°';
    }
    byId('arm').setAttribute('visibility', pose.piston ? 'visible' : 'hidden');
    byId('arm2').setAttribute('visibility', pose.piston2 ? 'visible' : 'hidden');
    x.textContent = format(pose.x) + ' cm';
    y.textContent = format(pose.y) + ' cm';
    heading.textContent = format(pose.h) + '°';
  }
  return draw;
}
