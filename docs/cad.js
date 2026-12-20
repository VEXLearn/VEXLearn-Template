// Read geometry only. No object material libraries, textures or URLs are opened.
const maxTriangles = 200000;
const complex = 'Simplify the mesh to at most 200,000 triangles and export it again.';
const invalidGLB = 'Invalid GLB geometry. Export a self-contained, uncompressed GLB 2.0 file.';
const staticGLB = 'Export the model as a static triangle mesh without rigging or compression.';

function requireValid(ok, message = invalidGLB) {
  if (!ok) throw new Error(message);
}

export function parseCAD(arrayBuffer, filename) {
  requireValid(arrayBuffer instanceof ArrayBuffer && arrayBuffer.byteLength, 'Choose a nonempty CAD mesh.');
  requireValid(arrayBuffer.byteLength <= 16 * 1024 * 1024, 'Use a file of 16 MiB or less.');
  const type = String(filename).toLowerCase().match(/\.([^.]+)$/)?.[1];
  requireValid(['obj', 'stl', 'glb'].includes(type), 'Export the model as STL, OBJ or GLB.');
  const positions = new Float32Array(maxTriangles * 9);
  let colors = null, attempted = 0, size = 0;
  function triangle(a, b, c) {
    requireValid(++attempted <= maxTriangles, complex);
    requireValid(a.every(Number.isFinite) && b.every(Number.isFinite) && c.every(Number.isFinite),
      'A vertex coordinate is invalid.');
    const x = b[0] - a[0], y = b[1] - a[1], z = b[2] - a[2];
    const u = c[0] - a[0], v = c[1] - a[1], w = c[2] - a[2];
    if (y*w === v*z && z*u === x*w && x*v === y*u) return;
    if (!colors && a.length > 3) colors = new Float32Array(positions.length).fill(1);
    for (const point of [a, b, c]) {
      for (let i = 0; i < 3; i++) {
        positions[size] = point[i];
        if (colors) colors[size] = point[i + 3] ?? 1;
        size++;
      }
    }
  }
  if (type === 'obj') readOBJ(arrayBuffer, triangle);
  if (type === 'stl') readSTL(arrayBuffer, triangle);
  if (type === 'glb') readGLB(arrayBuffer, triangle);
  requireValid(size, 'No triangles with area were found. Export a solid mesh.');
  return {
    positions: positions.slice(0, size), colors: colors && colors.slice(0, size),
    units: type === 'glb' ? 'm' : 'unknown', triangles: size / 9
  };
}

// Scan one line at a time so files full of whitespace cannot allocate millions of strings.
function* records(data) {
  const text = new TextDecoder().decode(data);
  requireValid(!text.includes('\0'), 'The file looks truncated or uses a different format. Export it again.');
  let count = 0;
  for (const match of text.matchAll(/[^\r\n]+/g)) {
    requireValid(++count <= 1500000 && match[0].length <= 16384, complex);
    const line = match[0].split('#', 1)[0].trim();
    if (!line) continue;
    yield line.split(/\s+/);
  }
}

function point(tokens) {
  const values = tokens.slice(1, 4);
  requireValid(values.length === 3 && values.every(s => /^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(s)),
    'A vertex needs three decimal coordinates.');
  const coords = values.map(s => Math.fround(Number(s)));
  requireValid(coords.every(Number.isFinite), 'A vertex coordinate is invalid.');
  return coords;
}

function readSTL(data, triangle) {
  const bytes = new DataView(data);
  const count = data.byteLength >= 84 ? bytes.getUint32(80, true) : 0;
  // A binary STL can also begin with the word "solid".
  if (data.byteLength === 84 + count * 50) {
    requireValid(count <= maxTriangles, complex);
    const vertex = i => [bytes.getFloat32(i, true), bytes.getFloat32(i + 4, true), bytes.getFloat32(i + 8, true)];
    for (let i = 96; i < data.byteLength; i += 50) triangle(vertex(i), vertex(i + 12), vertex(i + 24));
    return;
  }

  const reason = 'Incomplete STL. Export a complete ASCII or binary STL mesh.';
  let stage = 0;
  const expected = ['solid', 'facet', 'outer', 'vertex', 'vertex', 'vertex', 'endloop', 'endfacet'];
  const vertices = [];
  for (const row of records(data)) {
    const tag = row[0].toLowerCase();
    if (stage === 1 && tag === 'endsolid') {
      stage = 0;
      continue;
    }
    requireValid(tag === expected[stage], reason);
    if (tag === 'facet') requireValid(row[1]?.toLowerCase() === 'normal', reason);
    if (tag === 'outer') requireValid(row[1]?.toLowerCase() === 'loop', reason);
    if (tag === 'vertex') vertices.push(point(row));
    if (tag === 'endfacet') {
      triangle(...vertices);
      vertices.length = 0;
      stage = 1;
    } else stage++;
  }
  requireValid(stage === 0, reason);
}

function readOBJ(data, triangle) {
  const vertices = [];
  const badFace = 'Invalid OBJ face. Triangulate the mesh on export.';
  let work = 4000000;
  for (const row of records(data)) {
    if (row[0] === 'v') {
      requireValid(vertices.length < 600000, complex);
      vertices.push(point(row));
    }
    if (row[0] !== 'f') continue;
    requireValid(row.length >= 4 && row.length <= 257, badFace);
    const face = row.slice(1).map(ref => {
      requireValid(/^[+-]?\d+(?:\/[+-]?\d+|\/(?:[+-]?\d+)?\/[+-]?\d+)?$/.test(ref), badFace);
      const i = Number(ref.split('/')[0]);
      const p = vertices[i < 0 ? vertices.length + i : i - 1];
      requireValid(p, 'An OBJ face refers to a missing vertex.');
      return p;
    });
    if (face.length > 3 && face[0] === face.at(-1)) face.pop();
    if (face.length > 3) {
      // Project onto the plane with the largest area, then clip ears for concave faces.
      const areas = [0, 1, 2].map(i => {
        const j = (i + 1) % 3;
        return face.reduce((sum, p, k) => sum + p[i] * (face[(k + 1) % face.length][j] - face.at(k - 1)[j]), 0);
      });
      const x = areas.map(Math.abs).indexOf(Math.max(...areas.map(Math.abs))), y = (x + 1) % 3;
      const sign = Math.sign(areas[x]);
      requireValid(sign, badFace);
      const side = (a, b, c) => sign * ((b[x] - a[x]) * (c[y] - a[y]) - (b[y] - a[y]) * (c[x] - a[x]));
      while (face.length > 3) {
        const ear = face.findIndex((b, i) => {
          const a = face.at(i - 1), c = face[(i + 1) % face.length];
          requireValid((work -= face.length) > 0, badFace);
          if (side(a, b, c) <= 0) return false;
          return !face.some(p => p !== a && p !== b && p !== c &&
            side(a, b, p) >= 0 && side(b, c, p) >= 0 && side(c, a, p) >= 0);
        });
        requireValid(ear >= 0, badFace);
        triangle(face.at(ear - 1), face[ear], face[(ear + 1) % face.length]);
        face.splice(ear, 1);
      }
    }
    triangle(...face);
  }
}

const uint = n => Number.isSafeInteger(n) && n >= 0;

function item(list, index) {
  requireValid(Array.isArray(list) && uint(index) && list[index] && typeof list[index] === 'object');
  return list[index];
}

function vector(values, length) {
  requireValid(Array.isArray(values) && values.length === length && values.every(Number.isFinite));
  return values;
}

// glTF matrices are column-major. A node's local transform is translation * rotation * scale.
function transform(node, parent) {
  let local;
  if (node.matrix !== undefined) {
    local = vector(node.matrix, 16);
    requireValid(!node.rotation && !node.scale && !node.translation &&
      local[3] === 0 && local[7] === 0 && local[11] === 0 && local[15] === 1);
  } else {
    const [x,y,z,w] = vector(node.rotation ?? [0,0,0,1], 4);
    const [a,b,c] = vector(node.scale ?? [1,1,1], 3);
    const offset = vector(node.translation ?? [0,0,0], 3);
    requireValid(Math.abs(x*x + y*y + z*z + w*w - 1) < .001);
    local = [
      a*(1-2*(y*y+z*z)), a*2*(x*y+w*z), a*2*(x*z-w*y), 0,
      b*2*(x*y-w*z), b*(1-2*(x*x+z*z)), b*2*(y*z+w*x), 0,
      c*2*(x*z+w*y), c*2*(y*z-w*x), c*(1-2*(x*x+y*y)), 0,
      ...offset, 1
    ];
  }
  if (!parent) return local;
  return local.map((_, k) => {
    const row = k % 4, col = k - row;
    return parent[row] * local[col] + parent[row+4] * local[col+1] +
      parent[row+8] * local[col+2] + parent[row+12] * local[col+3];
  });
}

function readGLB(data, triangle) {
  const header = new DataView(data);
  const word = i => header.getUint32(i, true);
  requireValid(data.byteLength >= 28 && word(0) === 0x46546c67 && word(4) === 2 &&
    word(8) === data.byteLength && word(16) === 0x4e4f534a);
  const jsonSize = word(12), offset = 28 + jsonSize;
  requireValid(jsonSize <= 4194304 && jsonSize % 4 === 0 && offset <= data.byteLength &&
    word(offset - 4) === 0x004e4942 && word(offset - 8) === data.byteLength - offset);
  let file;
  try {
    file = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array(data, 20, jsonSize)));
  } catch {
    throw new Error(invalidGLB);
  }
  const buffer = item(file?.buffers, 0);
  requireValid(file.asset?.version === '2.0' && file.buffers.length === 1 && buffer.uri === undefined &&
    uint(buffer.byteLength) && Math.ceil(buffer.byteLength / 4) * 4 === data.byteLength - offset);
  requireValid(!file.images || (Array.isArray(file.images) && file.images.every(img => img?.uri === undefined)),
    'Export a GLB with embedded resources. External images are unavailable.');
  requireValid(!file.animations?.length && !file.skins?.length, staticGLB);
  const bin = new DataView(data, offset, buffer.byteLength);

  function accessor(id, purpose) {
    const a = item(file.accessors, id);
    requireValid(!a.sparse && uint(a.count) && a.count > 0, staticGLB);
    const view = item(file.bufferViews, a.bufferView);
    requireValid(view.buffer === 0 && !view.extensions?.EXT_meshopt_compression, staticGLB);
    const type = a.componentType;
    if (purpose === 'index') {
      requireValid(a.type === 'SCALAR' && [5121,5123,5125].includes(type) && !a.normalized && !view.byteStride);
    } else if (purpose === 'position') {
      requireValid(a.type === 'VEC3' && type === 5126 && !a.normalized, staticGLB);
    } else {
      requireValid(['VEC3','VEC4'].includes(a.type) && (type === 5126 ? !a.normalized :
        [5121,5123].includes(type) && a.normalized === true));
    }
    const bytes = type === 5121 ? 1 : type === 5123 ? 2 : 4;
    const width = bytes * (a.type === 'SCALAR' ? 1 : a.type === 'VEC3' ? 3 : 4);
    const start = view.byteOffset ?? 0, skip = a.byteOffset ?? 0, stride = view.byteStride ?? width;
    requireValid(uint(start) && uint(skip) && uint(stride) && uint(view.byteLength) &&
      (start + skip) % bytes === 0 && stride >= width && stride <= 252 && stride % bytes === 0 &&
      start + view.byteLength <= bin.byteLength && skip + (a.count - 1) * stride + width <= view.byteLength);
    const method = type === 5126 ? 'getFloat32' : 'getUint' + bytes * 8;
    const scale = a.normalized ? 2 ** (8 * bytes) - 1 : 1;
    return {
      count: a.count,
      read(i, component = 0) {
        requireValid(i < a.count);
        return bin[method](start + skip + stride * i + component * bytes, true) / scale;
      }
    };
  }

  function draw(primitive, m) {
    requireValid(primitive && (primitive.mode ?? 4) === 4 && !primitive.targets &&
      !primitive.extensions?.KHR_draco_mesh_compression, staticGLB);
    const attr = primitive.attributes;
    const position = accessor(attr?.POSITION, 'position');
    const index = primitive.indices !== undefined && accessor(primitive.indices, 'index');
    const color = attr.COLOR_0 !== undefined && accessor(attr.COLOR_0, 'color');
    const material = primitive.material !== undefined && item(file.materials, primitive.material);
    const base = material?.pbrMetallicRoughness?.baseColorFactor;
    if (base) requireValid(vector(base, 4).every(x => x >= 0 && x <= 1));
    requireValid(!color || color.count === position.count);
    const count = index ? index.count : position.count;
    requireValid(count % 3 === 0);
    requireValid(count / 3 <= maxTriangles, complex);
    const det = m[0]*(m[5]*m[10]-m[6]*m[9]) - m[4]*(m[1]*m[10]-m[2]*m[9]) + m[8]*(m[1]*m[6]-m[2]*m[5]);
    function vertex(k) {
      const i = index ? index.read(k) : k;
      const x = position.read(i), y = position.read(i, 1), z = position.read(i, 2);
      const point = [];
      for (let j = 0; j < 3; j++) {
        point[j] = Math.fround(m[j]*x + m[4+j]*y + m[8+j]*z + m[12+j]);
        if (color || base) {
          const channel = color ? color.read(i, j) : 1;
          requireValid(channel >= 0 && channel <= 1);
          point[3+j] = (base?.[j] ?? 1) * channel;
        }
      }
      return point;
    }
    // A mirrored instance needs reversed winding when its transform is baked into the vertices.
    for (let i = 0; i < count; i += 3) {
      if (det < 0) triangle(vertex(i), vertex(i+2), vertex(i+1));
      else triangle(vertex(i), vertex(i+1), vertex(i+2));
    }
  }

  const seen = new Set();
  function visit(id, parent, depth) {
    const node = item(file.nodes, id);
    requireValid(!seen.has(id), 'The GLB assembly contains a repeated parent or cycle.');
    requireValid(depth <= 64 && seen.size < 16384, complex);
    seen.add(id);
    requireValid(node.skin === undefined && !node.extensions?.EXT_mesh_gpu_instancing, staticGLB);
    const matrix = transform(node, parent);
    if (node.mesh !== undefined) {
      const primitives = item(file.meshes, node.mesh).primitives;
      requireValid(Array.isArray(primitives) && primitives.length);
      for (const primitive of primitives) draw(primitive, matrix);
    }
    if (node.children !== undefined) {
      requireValid(Array.isArray(node.children));
      for (const child of node.children) visit(child, matrix, depth + 1);
    }
  }
  const roots = item(file.scenes, file.scene ?? 0).nodes;
  requireValid(Array.isArray(roots));
  for (const id of roots) visit(id, null, 0);
}
