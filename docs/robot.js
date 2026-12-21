// Source coordinates become a right-handed frame with Y up and -Z forward.
// Keep dimensions in centimeters and pass vertex positions to WebGL in meters.
export function convertMesh(mesh, scale, up, direction, part=false) {
  const axis = { X:0, Y:1, Z:2 };
  const y = axis[up], z = axis[direction.slice(-1)], x = 3 - y - z;
  if (x === y || y === z || !Number.isInteger(x) || ![.1,1,2.54,100].includes(scale)) {
    throw new Error('Choose perpendicular up and forward axes and a valid unit.');
  }
  const zSign = direction.startsWith('-') ? 1 : -1;
  const xSign = ((y+1)%3 === z ? 1 : -1) * zSign;
  const { positions: src, colors } = mesh;
  const low = [Infinity, Infinity, Infinity], high = [-Infinity,-Infinity,-Infinity];
  for (let i = 0; i < src.length; i++) {
    const k = i%3;
    low[k] = Math.min(low[k], src[i]);
    high[k] = Math.max(high[k], src[i]);
  }
  const size = high.map((v,i) => (v-low[i]) * scale);
  const width = size[x], height = size[y], length = size[z];
  const dimensions = [width,length,height].map(v => +v.toFixed(2)).join(' × ') + ' cm';
  if ((!part && (width < 3 || length < 3)) || height < .1 || Math.max(...size) > 150) {
    throw new Error('This measures ' + dimensions + '. Check units and orientation. Use a complete robot up to 150 cm per side.');
  }
  const cx = (low[x]+high[x])/2, cz = (low[z]+high[z])/2;
  const vertices = new Float32Array(src.length * 3);
  const metal = [.35,.47,.58];
  let n = 0;
  for (let i = 0; i < src.length; i += 9) {
    const a = src[i+3+x] - src[i+x], b = src[i+3+y] - src[i+y], c = src[i+3+z] - src[i+z];
    const d = src[i+6+x] - src[i+x], e = src[i+6+y] - src[i+y], f = src[i+6+z] - src[i+z];
    const nx = (b*f-c*e)*zSign, ny = (c*d-a*f)*xSign*zSign, nz = (a*e-b*d)*xSign;
    const norm = Math.hypot(nx,ny,nz);
    if (!norm) continue;
    for (let j = i; j < i+9; j += 3) {
      vertices[n++] = (src[j+x]-cx)*xSign*scale/100;
      vertices[n++] = (src[j+y]-low[y])*scale/100;
      vertices[n++] = (src[j+z]-cz)*zSign*scale/100;
      vertices[n++] = nx/norm;
      vertices[n++] = ny/norm;
      vertices[n++] = nz/norm;
      for (let k = 0; k < 3; k++) vertices[n++] = colors ? colors[j+k] : metal[k];
    }
  }
  if (!n) throw new Error('The file needs at least one triangle with area.');
  return { vertices:vertices.subarray(0,n), width, length, height, dimensions };
}

export function robotSetup(change) {
  const get = id => document.getElementById(id);
  const file = get('model-file'), unit = get('model-unit'), up = get('model-up'), front = get('model-front');
  const note = get('model-status'), form = get('orient'), apply = get('apply-model');
  let mesh, candidate, worker, timer, version = 0;

  function orient() {
    front.replaceChildren();
    const standard = { Z:'+Y', Y:'-Z', X:'-Z' }[up.value];
    for (const axis of ['X','Y','Z']) {
      if (axis === up.value) continue;
      for (const sign of ['+','-']) front.add(new Option(sign+axis,sign+axis));
    }
    front.value = standard;
  }

  function measure() {
    if (!mesh) return;
    try {
      candidate = convertMesh(mesh, Number(unit.value), up.value, front.value);
      note.textContent = 'Width × length × height is ' + candidate.dimensions + '. Check the size before applying.';
      apply.disabled = false;
    } catch (error) {
      candidate = null;
      apply.disabled = true;
      note.textContent = error.message;
    }
  }

  function clear() {
    version++;
    clearTimeout(timer);
    worker?.terminate();
    worker = mesh = candidate = null;
    file.value = '';
    form.hidden = true;
    apply.disabled = true;
  }

  file.addEventListener('change', async () => {
    const selected = file.files[0];
    if (!selected) return;
    clear();
    const ticket = version;
    if (!/\.(stl|obj|glb)$/i.test(selected.name) || selected.size > 16*1024*1024 || !selected.size) {
      note.textContent = 'Choose a nonempty STL, OBJ or GLB file of 16 MiB or less.';
      return;
    }
    note.textContent = 'Reading the assembly on this device…';
    function failed(message) {
      if (ticket !== version) return;
      clear();
      note.textContent = message;
    }
    try {
      const buffer = await selected.arrayBuffer();
      if (ticket !== version) return;
      worker = new Worker(new URL('cad-worker.js', import.meta.url), { type:'module' });
      timer = setTimeout(() => failed('This file took too long. Export a simpler mesh.'), 15000);
      worker.onerror = () => failed('Unable to load the mesh reader. Reload the page and try again.');
      worker.onmessage = ({data}) => {
        if (ticket !== version) return;
        if (data.error) return failed(data.error);
        clearTimeout(timer);
        worker.terminate();
        worker = null;
        mesh = data;
        unit.value = mesh.units === 'm' ? '100' : '0.1';
        up.value = mesh.units === 'm' ? 'Y' : 'Z';
        get('model-name').textContent = selected.name + ' (' + mesh.triangles.toLocaleString('en-US') + ' triangles)';
        form.hidden = false;
        orient();
        measure();
      };
      worker.postMessage({ buffer, name:selected.name }, [buffer]);
    } catch { failed('Could not read that local file. Try a smaller mesh.'); }
  });
  up.addEventListener('change', orient);
  form.addEventListener('change', measure);
  apply.addEventListener('click', () => {
    if (!candidate) return;
    change(candidate);
    get('robot-name').textContent = 'Imported robot (' + candidate.dimensions + ')';
    note.textContent = 'Using this robot. The front arrow should match your intended direction. Adjust the axes here if needed.';
  });
  get('default-model').addEventListener('click', () => {
    clear();
    note.textContent = 'The six-wheel model is active again.';
    get('robot-name').textContent = 'VEXLearn six-wheel chassis';
    change(null);
  });
}
