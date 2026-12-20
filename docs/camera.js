import { poseAt } from './route.js';

const get = id => document.getElementById(id);
const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
const dot = (a,b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];

// Build a strip with a step number at each end so playback can reveal it progressively.
function track(steps, width) {
  const ribbon = [], offsets = new Map();
  let left = 0, right = 0;
  steps.forEach((step, index) => {
    const arc = 15.24 * step.delta * Math.PI / 180;
    offsets.set(step, { index, left, right, arc });
    left += step.distance + arc;
    right += step.distance - arc;
    if (!step.distance) return;
    let a = step.from;
    const count = Math.max(1, Math.ceil(Math.abs(step.delta) / 5));
    for (let i = 1; i <= count; i++) {
      const b = poseAt(step, i / count);
      const dx = b.x - a.x, dy = b.y - a.y;
      const weight = width / Math.hypot(dx,dy);
      const x = dy * weight, z = dx * weight;
      const start = index + (i-1)/count, end = index + i/count;
      const p = [a.x+x,-a.y+z,start], q = [a.x-x,-a.y-z,start];
      const r = [b.x+x,-b.y+z,end], s = [b.x-x,-b.y-z,end];
      ribbon.push(...p, ...q, ...s, ...p, ...s, ...r);
      a = b;
    }
  });
  return { ribbon: new Float32Array(ribbon), offsets };
}

export function cameraView() {
  const canvas = get('world'), holder = canvas.parentElement;
  const two = get('view2'), three = get('view3'), note = get('view-note');
  const state = {};
  let draw, gl, loading = false, mode = '2D', yaw = .68, pitch = .79, zoom = 1, follow = false;
  let label = '', drag, refresh = 0;

  function camera() {
    const { pose, area } = state, sy = Math.sin(yaw), cy = Math.cos(yaw);
    const sp = Math.sin(pitch), cp = Math.cos(pitch);
    const right = [cy,0,-sy], up = [-sy*sp,cp,-cy*sp], forward = [-sy*cp,-sp,-cy*cp];
    const robot = state.model;
    const ratio = robot ? Math.max(Math.hypot(robot.width,robot.length)/55, robot.height/22) : 1;
    const center = follow ? [pose.x,robot ? robot.height/2 : 5,-pose.y] :
      [(area.left+area.right)/2,robot ? robot.height/2 : 4,-(area.top+area.bottom)/2];
    let radius = (follow ? 78 : 93) * ratio;
    const lensX = 2.5 * canvas.height / canvas.width;
    if (!follow) {
      for (const x of [area.left, area.right]) for (const y of [area.bottom, area.top]) {
        const delta = [x-center[0],0,-y-center[2]];
        const padding = Math.max((Math.abs(dot(delta,right))+27*ratio)*lensX, (Math.abs(dot(delta,up))+23*ratio)*2.5);
        radius = Math.max(radius, padding - dot(delta,forward) + 24*ratio);
      }
    }
    radius = Math.max(46*ratio, radius / zoom);
    return { eye: center.map((v,i) => v-radius*forward[i]), right, up, forward, radius };
  }

  function render() {
    refresh = 0;
    if (!draw || !state.pose || holder.hidden || !holder.clientWidth || !holder.clientHeight) return;
    const pixel = Number(get('pixels').value);
    const width = Math.round(holder.clientWidth * pixel), height = Math.round(holder.clientHeight * pixel);
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    draw(state, camera());
  }

  function redraw() {
    if (!refresh && mode === '3D') refresh = requestAnimationFrame(render);
  }

  function select(next) {
    mode = next;
    const enabled = next === '3D' && Boolean(draw);
    holder.hidden = !enabled;
    two.setAttribute('aria-pressed', String(!enabled));
    three.setAttribute('aria-pressed', String(enabled));
    get('grid-size').textContent = enabled ? 'Drag to orbit' : state.grid ? label : '';
    note.hidden = true;
    redraw();
  }

  function fallback() {
    select('2D');
    note.textContent = '3D is unavailable here. The same program runs in the 2D view.';
    note.hidden = false;
  }

  async function choose(next, remember = true) {
    if (remember) {
      try { sessionStorage.setItem('vex-ide-view', next); } catch { /* Keep this selection for the current visit. */ }
    }
    select(next);
    if (next !== '3D' || draw || loading) return;
    loading = true;
    note.textContent = 'Loading the 3D chassis…';
    note.hidden = false;
    try {
      gl = canvas.getContext('webgl2', { antialias: true, alpha: false });
      if (!gl || gl.isContextLost()) return fallback();
      const { renderer } = await import('./renderer.js?v=3');
      draw = await renderer(gl);
      select(mode);
    } catch (error) {
      console.warn('3D view unavailable', error);
      fallback();
    } finally {
      loading = false;
    }
  }

  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    draw = null;
    if (mode === '3D') fallback();
  });
  new ResizeObserver(redraw).observe(holder);
  two.addEventListener('click', () => choose('2D'));
  three.addEventListener('click', () => choose('3D'));

  function preset(close) {
    follow = close;
    yaw = close ? (state.model ? 2.18 : .95) : .68;
    pitch = close ? (state.model ? .65 : .52) : .79;
    zoom = 1;
    get('fit').setAttribute('aria-pressed', String(!close));
    get('follow').setAttribute('aria-pressed', String(close));
    redraw();
  }
  function orbit(dx, dy) {
    yaw -= dx;
    pitch = clamp(pitch+dy,.18,1.55);
    redraw();
  }
  function magnify(factor) {
    zoom = clamp(zoom * factor,.25,6);
    redraw();
  }
  get('fit').addEventListener('click', () => preset(false));
  get('follow').addEventListener('click', () => preset(true));
  get('in').addEventListener('click', () => magnify(1.22));
  get('out').addEventListener('click', () => magnify(1/1.22));
  canvas.addEventListener('pointerdown', event => {
    if (event.button || !event.isPrimary) return;
    canvas.setPointerCapture(event.pointerId);
    drag = event;
  });
  canvas.addEventListener('pointermove', event => {
    if (!drag || drag.pointerId !== event.pointerId) return;
    orbit((event.clientX-drag.clientX)*.009, (event.clientY-drag.clientY)*.009);
    drag = event;
  });
  canvas.addEventListener('lostpointercapture', () => { drag = null; });
  canvas.addEventListener('wheel', event => {
    if (document.activeElement !== canvas || event.ctrlKey) return;
    event.preventDefault();
    magnify(event.deltaY < 0 ? 1.12 : 1/1.12);
  }, { passive:false });
  canvas.addEventListener('keydown', event => {
    if (event.ctrlKey || event.altKey || event.metaKey) return;
    switch (event.key) {
      case 'ArrowLeft': orbit(-.14,0); break;
      case 'ArrowRight': orbit(.14,0); break;
      case 'ArrowUp': orbit(0,.12); break;
      case 'ArrowDown': orbit(0,-.12); break;
      case '+': case '=': magnify(1.22); break;
      case '-': magnify(1/1.22); break;
      case 'Home': preset(false); break;
      default: return;
    }
    event.preventDefault();
  });

  function graphics() {
    state.shadows = get('cast').checked;
    state.grid = get('show-grid').checked;
    get('grid-lines').setAttribute('visibility', state.grid ? 'visible' : 'hidden');
    if (holder.hidden) get('grid-size').textContent = state.grid ? label : '';
    redraw();
  }
  get('quality').addEventListener('change', () => {
    const value = get('quality').value;
    if (value !== 'custom') {
      get('pixels').value = { low:'0.75', normal:'1.25', high:'2' }[value];
      get('cast').checked = value !== 'low';
    }
    graphics();
  });
  for (const id of ['pixels','cast','show-grid']) get(id).addEventListener('change', () => {
    if (id !== 'show-grid') get('quality').value = 'custom';
    graphics();
  });
  graphics();
  return {
    example(name) {
      preset(false);
      let view = '3D';
      if (['turns','speed','angle','loop'].includes(name)) view = '2D';
      if (name === 'free') {
        try { view = sessionStorage.getItem('vex-ide-view') || view; } catch { /* Storage is optional. */ }
      }
      choose(navigator.connection?.saveData ? '2D' : view, false);
    },
    inspect() {
      preset(true);
      choose('3D', false);
    },
    route(steps, goal, area, model) {
      label = get('grid-size').textContent;
      get('grid-size').textContent = holder.hidden ? state.grid ? label : '' : 'Drag to orbit';
      const width = Math.max(.83, Math.max(area.right-area.left,area.top-area.bottom)*.004);
      Object.assign(state, track(steps, width), { goal, area, model });
    },
    pose(pose, step, fraction) {
      state.pose = pose;
      const prior = state.offsets.get(step);
      state.progress = prior ? prior.index + fraction : 0;
      // Opposite wheel travel in a turn, with a 30.48 cm track and 3.25 inch tires.
      state.left = prior ? -(prior.left + (step.distance+prior.arc)*fraction)/4.1275 : 0;
      state.right = prior ? -(prior.right + (step.distance-prior.arc)*fraction)/4.1275 : 0;
      redraw();
    }
  };
}
