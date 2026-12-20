import { plan, poseAt } from './route.js?v=4';
import { field, format } from './field.js?v=5';
import { cameraView } from './camera.js?v=4';
import { drivetrain, practiceField, startPose } from './physics.js?v=2';
import { robotSetup } from './robot.js';

const scene = cameraView();
let model = null;
const params = new URL(location.href).searchParams;
const starter = params.get('starter') === '1';

const get = id => document.getElementById(id);
const source = get('source'), example = get('example'), heading = get('heading');
const run = get('run'), step = get('step'), speed = get('speed');
const ink = get('ink'), lines = get('lines'), status = get('status'), feedback = get('feedback');
const mode = get('motion'), layout = get('layout'), surface = get('surface'), beam = get('show-beam');
const parameters = [...document.querySelectorAll('.parameters input, .parameters select')];
const options = [mode,layout,surface,...parameters];
const examples = {
  first: {
    source: 'move(60, 0, 8);\nturn(90, 6);\nmove(20, 90, 6);',
    goal: { x: 60, y: 60 },
    task: 'Run the route, then change one distance to reach the green marker at (60, 60) cm.'
  },
  turns: {
    source: 'move(40, 0, 6);\nturn(90, 6);\nmove(40, 0, 6);\nturn(90, 6);\nmove(40, 0, 6);',
    task: 'Which way does the robot face after line 4? Change one heading to finish at (40, 0) cm.',
    goal: { x: 40, y: 0 }
  },
  speed: {
    source: 'int speed = 5;\nspeed += 2;\nif (speed > 6) {\n  speed = 6;\n}\nmove(60, 0, speed);',
    task: 'Step through the assignments. What voltage limit reaches the move? Try starting at 3 instead.'
  },
  angle: {
    source: 'move(100, 0, 8);\nturn(90, 6);\nmove(50, 90, 6);',
    heading: 30,
    task: 'Start at 30°. How far does turn(90, 6) rotate the robot? Compare the result with a 0° start.'
  },
  loop: {
    source: 'int side = 60;\nfor (int i = 1; i <= 3; i++) {\n  move(side, 0, 6);\n  turn((90 * i) % 360, 6);\n}',
    task: 'This loop draws three sides. Make it trace a complete square and face up at the start.'
  },
  reverse: {
    source: 'move(70, 0, 6);\nPistons.set(true);\nwait(500, msec);\nmove(-35, 0, 6);\nPistons.set(false);',
    goal: { x: 0, y: 20 },
    task: 'Watch the front bar extend. Change the reverse distance to finish at (0, 20) cm.'
  },
  driver: {
    field: 'open',
    source: 'int drive = 30;\nint steer = 34;\nint left = drive + steer;\nint right = drive - steer;\nif (abs(left) < 5) left = 0;\nif (abs(right) < 5) right = 0;\nLeftMotor_group.spin(forward, left * 0.12, volt);\nRightMotor_group.spin(forward, right * 0.12, volt);\nwait(500, msec);\nLeftMotor_group.stop(brake);\nRightMotor_group.stop(brake);\nwait(600, msec);',
    task: 'Step through the right motor calculation. Change steer from 34 to 35. Which side gets a reverse voltage request?'
  },
  sensor: {
    field: 'range', beam: true,
    source: 'while (DistanceSensor.isObjectDetected() &&\n       DistanceSensor.objectDistance(cm) > 30) {\n  move(5, 0, 4);\n}\ndouble heading = Inertial.heading();',
    task: 'Approach the blue barrier in short moves. Why can the final reading be under 30 cm? Try 2 cm moves.'
  },
  tuning: {
    field: 'open', source: 'turn(90, 6);\ndouble reading = Inertial.heading();',
    task: 'Run the turn. Under Drivetrain and sensors, change Turn Kd from 1 to 5. Compare overshoot, final heading and time.'
  },
  traction: {
    field: 'open', source: 'move(100, 0, 8);\ndouble rotation = LeftMotor_group.position(deg);',
    task: 'Predict the stopping point. Compare foam tile and carpet at 8 V, then reduce the limit to 4 V. Keep the start fixed.'
  },
  push: {
    field: 'push', source: 'move(70, 0, 6);\nwait(300, msec);\nmove(-30, 0, 5);',
    task: 'Push the gold cube, then reverse. Try a longer first move. What happens to the encoders when the cube meets the wall?'
  },
  gates: {
    field: 'gates', goal: { x: 38, y: 115 },
    source: 'move(40, 0, 5);\nturn(90, 5);\nmove(25, 0, 5);',
    task: 'Clear the gate, turn right and finish within 10 cm of (38, 115) without contact. Adjust the route one change at a time.'
  },
  free: { source: '', field: 'practice', task: get('task').textContent }
};
const readings = {
  free: 0, speed: 1, driver: 3, first: 4, turns: 4, angle: 4, loop: 4,
  tuning: 5, sensor: 6, traction: 6, reverse: 7, push: 7, gates: 7
};
const lessonNumbers = ['1.1', '1.2', '1.3', '2.1', '2.2', '3.1', '3.2', '3.3'];

const defaults = feedback.textContent;
let steps = [], index = 0, elapsed = 0, frame = 0, lastTime = 0, draw;
let current, goal, settings;
const drafts = new Map();

function remember() {
  const draft = { text: source.value, heading: heading.value, beam: beam.checked,
    options:Object.fromEntries(options.map(input => [input.id,input.value])) };
  drafts.set(current, draft);
  if (starter) return;
  try { sessionStorage.setItem('vex-ide.' + current, JSON.stringify(draft)); }
  catch { get('draft-note').textContent = 'Browser storage unavailable. Save a copy before leaving this page.'; }
}

function openExample(name, restore = false) {
  current = Object.hasOwn(examples, name) ? name : 'free';
  get('restore').textContent = current === 'free' ? 'Clear editor' : 'Restore example';
  const item = examples[current];
  example.value = current;
  get('starter').href = 'ide.html?example=' + current + '&starter=1';
  get('copied').textContent = '';
  if (starter) get('draft-note').textContent = 'Class copy. Changes last until you leave the page. Save a copy to keep your code.';
  if (!restore) scene.example(current);
  let draft = drafts.get(current);
  if (!draft && !starter) {
    try { draft = JSON.parse(sessionStorage.getItem('vex-ide.' + current)); }
    catch { draft = null; }
  }
  if (restore || typeof draft?.text !== 'string' || draft.text.length > 12000) draft = null;
  source.value = draft?.text ?? item.source;
  source.setSelectionRange(source.value.length, source.value.length);
  source.scrollTop = source.scrollLeft = 0;
  heading.value = draft?.heading ?? item.heading ?? 0;
  for (const input of options) {
    const value = draft?.options?.[input.id];
    if (typeof value === 'string') {
      input.value = value;
      if (input.validity.valid && input.value) continue;
    }
    if (input === mode) mode.value = item.field ? 'physics' : 'ideal';
    else if (input === layout) layout.value = item.field || 'open';
    else input.value = input.defaultValue ?? (input === surface ? 'tile' : '600');
  }
  beam.checked = draft?.beam ?? item.beam ?? false;
  get('drivetrain').open = current === 'tuning';
  const lesson = readings[current];
  get('reading').href = 'lesson-' + lesson + '.html';
  get('reading').textContent = current === 'free' ? 'Start with the template' : 'Lesson ' + lessonNumbers[lesson];
  get('task').textContent = item.task;
  goal = item.goal;
  renderSource();
  reset();
  if (restore) remember();
}

function syncScroll() {
  ink.scrollTop = lines.scrollTop = source.scrollTop;
  ink.scrollLeft = source.scrollLeft;
}

function renderSource() {
  lines.replaceChildren();
  ink.replaceChildren();
  const text = source.value;
  const count = text.split('\n').length;
  for (let i = 1; i <= count; i++) {
    const number = document.createElement('span');
    number.textContent = i;
    lines.append(number);
  }
  const color = /(?<comment>\/\/[^\n]*|\/\*[\s\S]*?\*\/)|(?<word>\b(?:int|double|bool|void|true|false|for|if|else|while|msec|sec)\b)|(?<call>\b\w+(?=\s*\())|(?<number>\b\d+(?:\.\d*)?)/g;
  let start = 0;
  for (const match of text.matchAll(color)) {
    const token = document.createElement('span');
    token.className = Object.keys(match.groups).find(key => match.groups[key]);
    token.textContent = match[0];
    ink.append(text.slice(start, match.index), token);
    start = match.index + match[0].length;
  }
  ink.append(text.slice(start) + '\n');
  source.classList.add('colored');
  syncScroll();
}

function mark(line, error = false) {
  lines.querySelector('span[class]')?.removeAttribute('class');
  source.setAttribute('aria-invalid', String(error));
  status.classList.toggle('error', error);
  if (line) {
    const row = parseFloat(getComputedStyle(source).lineHeight);
    const top = (line - 1) * row + parseFloat(getComputedStyle(source).paddingTop);
    lines.children[line - 1].className = error ? 'mistake' : 'active';
    if (top < source.scrollTop || top + row > source.scrollTop + source.clientHeight) {
      source.scrollTop = Math.max(0, top - source.clientHeight / 2);
    }
    ink.style.setProperty('--mark-color', error ? '#fbe2e2' : '#fff2bf');
    ink.style.setProperty('--mark', top - source.scrollTop + 'px');
  } else ink.style.removeProperty('--mark');
  syncScroll();
}

function controls() {
  run.textContent = frame ? 'Pause' : steps.length && index < steps.length ? 'Resume' : 'Run';
  run.setAttribute('aria-label', run.textContent);
  run.disabled = step.disabled = get('reset').disabled = false;
  get('count').textContent = steps.length ? '(' + index + ' of ' + steps.length + ')' : '';
  get('csv').disabled = !index;
}

function stop() {
  cancelAnimationFrame(frame);
  frame = 0;
  lastTime = 0;
  controls();
}

function reset() {
  steps = [];
  index = elapsed = 0;
  stop();
  mark(0);
  get('trace').replaceChildren();
  status.textContent = 'Ready. Press Run or use Step to read one statement at a time.';
  get('watch').textContent = current === 'speed' ? 'speed = ?' : '';
  feedback.classList.remove('hit');
  const h = heading.validity.valid ? heading.valueAsNumber : 0;
  const physical = mode.value === 'physics';
  for (const id of ['field-options','drivetrain','sensors','csv']) get(id).hidden = !physical;
  document.querySelector('.workbench').classList.toggle('physical',physical);
  settings = physical ? {
    ...Object.fromEntries(parameters.map(input => [input.name || input.id,Number(input.value)])),
    heading:h, model, beam:beam.checked,
    field:practiceField(layout.value), surface:surface.value
  } : null;
  feedback.classList.remove('warning');
  feedback.textContent = physical ? (settings.field.half*2) + ' cm field. ' +
    (layout.value === 'practice' ? 'Push the gold cube. The red and blue blocks stay fixed.' :
      'Distance measures from the front of the robot. Speed follows the center of the chassis.') : defaults;
  draw = field([], goal, scene, model, settings);
  draw(physical ? startPose(h,settings.field,model) : {x:0,y:0,h});
}

function prepare() {
  if (index < steps.length) return true;
  reset();
  if (!heading.reportValidity()) return false;
  if (settings) {
    const invalid = parameters.find(input => !input.validity.valid);
    if (invalid) {
      get('drivetrain').open = true;
      invalid.reportValidity();
      return false;
    }
  }
  try {
    steps = plan(source.value, heading.valueAsNumber, settings && drivetrain(settings));
    draw = field(steps, goal, scene, model, settings);
    draw(steps[0].from);
    if (matchMedia('(max-width: 780px)').matches && get('position').getBoundingClientRect().bottom > innerHeight) {
      document.querySelector('.workspace').scrollIntoView({ block: 'start', behavior: 'instant' });
    }
    if (!settings && steps.some(s => s.distance && s.delta)) feedback.textContent = 'A steering move draws an illustrative arc. Turn first to make the path straight.';
    return true;
  } catch (error) {
    if (!error.line) throw error;
    mark(error.line, true);
    status.textContent = 'Line ' + error.line + '. ' + error.message;
    return false;
  }
}

function describe(s) {
  const { name, args, variables } = s;
  if (name.endsWith('.spin')) return (name.startsWith('Left') ? 'Left' : 'Right') + ' motor request ' + format(args[0]*args[1]) + ' V';
  if (name.endsWith('.stop')) return (name.startsWith('Left') ? 'Left' : 'Right') + ' motors ' + args[0];
  if (s.samples && name === 'turn') return 'Turn toward ' + format(args[0]) + '° at a limit of ' + format(s.volts) + ' V';
  if (s.samples && name === 'move') return 'Request ' + format(args[0]) + ' cm at a limit of ' + format(s.volts) + ' V';
  if (name === 'turn') return 'Turn to ' + format(s.to.h) + '° (' + format(s.delta) + '° change)';
  if (name === 'move') return 'Move ' + format(s.distance) + ' cm at a limit of ' + format(s.volts) + ' V';
  if (name === 'wait') return 'Wait ' + format(args[0]) + ' ' + args[1];
  if (name.includes('.set')) return name + '(' + Boolean(args[0]) + ')';
  const value = variables.find(([key]) => key === name)[1];
  return name + ' = ' + (typeof value === 'boolean' ? value : format(value));
}

function begin(s) {
  mark(s.line);
  status.textContent = 'Line ' + s.line + '. ' + describe(s) + '.';
  get('watch').textContent = s.variables.map(([key, value]) =>
    key + ' = ' + (typeof value === 'boolean' ? value : format(value))).join(', ');
}

function outcome(s) {
  const parts = [];
  if (s.contact) parts.push('Contact with ' + s.contact + '.');
  if (s.timeout) parts.push('Timed out.');
  if (s.pushed) parts.push('Cube pushed.');
  if (s.brakeAt && s.name === 'move' && !s.contact) {
    const roll = Math.hypot(s.to.x-s.brakeAt.x, s.to.y-s.brakeAt.y);
    parts.push(format(roll) + ' cm after braking began.');
  }
  if (s.name === 'turn') {
    parts.push('Finished at ' + format(s.to.h) + '°.');
    parts.push('Overshoot ' + format(s.overshoot) + '°.');
  }
  return parts.join(' ');
}

function finish(s) {
  draw(s.to, s, 1);
  const row = get('trace').insertRow();
  const values = [index+1, s.line, describe(s), format(s.to.x), format(s.to.y), format(s.to.h) + '°'];
  if (settings) {
    const result = outcome(s);
    values.push(s.to.seconds.toFixed(2), s.to.range === null ? 'No reading' : format(s.to.range), format(s.to.gyro) + '°', result);
    if (result && !feedback.classList.contains('warning')) feedback.textContent = 'Line ' + s.line + '. ' + result;
    if (s.contact || s.timeout) feedback.classList.add('warning');
  }
  for (const value of values) row.insertCell().textContent = value;
  index++;
  elapsed = 0;
  if (index >= steps.length) {
    stop();
    status.textContent = 'Finished. Line ' + s.line + '. ' + describe(s) + '.';
    if (goal && !feedback.classList.contains('warning')) {
      const error = Math.hypot(s.to.x - goal.x, s.to.y - goal.y);
      const hit = settings ? error <= 10 : error < .01;
      feedback.classList.toggle('hit', hit);
      feedback.textContent = (hit ? 'On target.' : format(error) + ' cm from the marker.') +
        (!settings && steps.some(a => a.distance && a.delta) ? ' This route uses an illustrative steering arc.' : '');
    } else if (!settings && current === 'loop') {
      feedback.textContent = Math.hypot(s.to.x, s.to.y) < .01 && s.to.h === 0 ?
        'Back at the start facing up. Check the log for four equal sides and four right turns.' :
        'Compare the final position and heading with (0, 0) and 0°.';
    }
  }
  controls();
}

function play(now) {
  const rate = Number(speed.value);
  let remaining = rate ? (lastTime ? Math.min(100, now - lastTime) * rate : 0) : Infinity;
  lastTime = now;
  do {
    const s = steps[index];
    if (!elapsed) begin(s);
    if (elapsed + remaining < s.duration) {
      elapsed += remaining;
      const t = elapsed / s.duration;
      const fraction = s.samples ? t : t * t * (3 - 2 * t);
      draw(poseAt(s, fraction), s, fraction);
      break;
    }
    remaining -= s.duration - elapsed;
    finish(s);
  } while (index < steps.length && remaining > 0);
  if (index < steps.length) frame = requestAnimationFrame(play);
}

run.addEventListener('click', () => {
  if (frame) return stop();
  if (!prepare()) return;
  frame = requestAnimationFrame(play);
  controls();
});
step.addEventListener('click', () => {
  stop();
  if (!prepare()) return;
  begin(steps[index]);
  finish(steps[index]);
});
get('reset').addEventListener('click', reset);
get('restore').addEventListener('click', () => {
  const message = current === 'free' ? 'Clear your route code from this tab?' : 'Replace the code in this example with its original version?';
  if (source.value !== examples[current].source && !confirm(message)) return;
  openExample(current, true);
});
example.addEventListener('change', () => {
  openExample(example.value);
  history.replaceState(null, '', '?example=' + current + (starter ? '&starter=1' : ''));
});
source.addEventListener('input', () => { renderSource(); remember(); reset(); });
source.addEventListener('scroll', () => {
  const active = lines.querySelector('span[class]');
  if (active) ink.style.setProperty('--mark', active.offsetTop - source.scrollTop + 'px');
  syncScroll();
});
heading.addEventListener('input', () => { remember(); reset(); });
for (const input of [...options,beam]) input.addEventListener('input', () => {
  remember();
  reset();
});
get('factory').addEventListener('click', () => {
  for (const input of parameters) input.value = input.defaultValue ?? '600';
  remember();
  reset();
});
source.addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
    e.preventDefault();
    run.click();
  }
});
document.querySelectorAll('[data-code]').forEach(button => button.addEventListener('click', () => {
  const end = source.value.indexOf('\n', source.selectionEnd);
  const at = end < 0 ? source.value.length : end;
  const before = source.value.slice(0, at);
  const extra = (before && !before.endsWith('\n') ? '\n' : '') + button.dataset.code;
  if (source.value.length + extra.length > source.maxLength) {
    status.textContent = 'This example is full. Save a copy and shorten the route.';
    return;
  }
  source.setRangeText(extra, at, at, 'end');
  source.dispatchEvent(new Event('input'));
  source.focus();
  const row = parseFloat(getComputedStyle(source).lineHeight);
  source.scrollTop = Math.max(0, source.value.slice(0, source.selectionEnd).split('\n').length * row + 12 - source.clientHeight);
}));
function download(contents, type, extension) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([contents], {type}));
  link.download = 'VEXLearn-' + current + '.' + extension;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
get('save').addEventListener('click', () => download(source.value,'text/plain','cpp'));
get('csv').addEventListener('click', () => {
  const rows = ['Step,Line,Seconds,X_cm,Y_cm,Heading_deg,Inertial_deg,Range_cm,Speed_cm_s,Left_deg,Right_deg,Left_V,Right_V,Contact,Cube_X_cm,Cube_Y_cm'];
  for (let i=0; i<index; i++) {
    const step = steps[i];
    for (const p of step.samples) {
      const data = [i+1,step.line,p.seconds,p.x,p.y,p.h,p.gyro,p.range,p.velocity,p.encoderL,p.encoderR,p.voltsL,p.voltsR,p.contact,p.crate?.x,p.crate?.y];
      rows.push(data.map(value => typeof value === 'number' ? format(value) : value).join(','));
    }
  }
  download(rows.join('\r\n'),'text/csv','csv');
});
if (matchMedia('(prefers-reduced-motion: reduce)').matches) speed.value = '0';
get('present').addEventListener('click', () => {
  const enabled = document.querySelector('.workbench').classList.toggle('present');
  get('present').setAttribute('aria-pressed', String(enabled));
  get('present').textContent = enabled ? 'Exit class view' : 'Class view';
  const active = lines.querySelector('span[class]');
  if (active) mark(Number(active.textContent), active.classList.contains('mistake'));
  syncScroll();
});
get('copy-starter').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(get('starter').href);
    get('copied').textContent = 'Starter link copied.';
  } catch {
    get('copied').textContent = 'Copy the address from the clean example link.';
    get('starter').focus();
  }
});
robotSetup(robot => {
  model = robot;
  reset();
  scene.inspect();
  document.querySelector('.field-panel').scrollIntoView({ block:'center', behavior:'instant' });
});
openExample(params.get('example'));
