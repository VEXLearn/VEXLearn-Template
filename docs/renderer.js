import { equipment } from './arena.js?v=2';
import { nose } from './games.js';

// The website ships one self-contained GLB. Its four meshes use the same
// interleaved position, normal and color layout and 16-bit triangle indices.
async function drivebase(gl) {
  const response = await fetch(new URL('images/drivebase.glb', import.meta.url));
  if (!response.ok) throw new Error('Drivebase unavailable');
  const data = await response.arrayBuffer();
  const header = new DataView(data);
  const length = header.getUint32(12, true);
  if (header.getUint32(0, true) !== 0x46546c67 || header.getUint32(4, true) !== 2 ||
      header.getUint32(8, true) !== data.byteLength || length > data.byteLength - 28) {
    throw new Error('Invalid drivebase');
  }
  const file = JSON.parse(new TextDecoder().decode(new Uint8Array(data, 20, length)));
  function buffer(accessor, target) {
    const view = file.bufferViews[accessor.bufferView];
    const bytes = new Uint8Array(data, 28 + length + view.byteOffset, view.byteLength);
    gl.bindBuffer(target, gl.createBuffer());
    gl.bufferData(target, bytes, gl.STATIC_DRAW);
  }
  const meshes = file.meshes.map(mesh => {
    const { attributes, indices } = mesh.primitives[0];
    const positions = file.accessors[attributes.POSITION], elements = file.accessors[indices];
    if (file.bufferViews[positions.bufferView].byteStride !== 28 || elements.componentType !== gl.UNSIGNED_SHORT) {
      throw new Error('Unsupported drivebase mesh');
    }
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    buffer(positions, gl.ARRAY_BUFFER);
    buffer(elements, gl.ELEMENT_ARRAY_BUFFER);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 28, 12);
    gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, 28, 24);
    for (let i = 0; i < 3; i++) gl.enableVertexAttribArray(i);
    return { vao, count: elements.count };
  });
  gl.bindVertexArray(null);
  return file.nodes.map(node => ({
    ...meshes[node.mesh], name: node.name,
    offset: node.translation.map(v => v * 100), flip: node.rotation ? -1 : 1,
    wheel: node.name.startsWith('Wheel.')
  }));
}

const vertex = `
precision highp float;
layout(location=0) in vec3 position;
layout(location=1) in vec3 normal;
layout(location=2) in vec4 color;
uniform vec4 part;
uniform vec2 roll, heading;
uniform vec3 crate;
uniform vec3 base, eye, rightAxis, upAxis, forwardAxis;
uniform vec2 lens;
uniform float shadowSpan;
uniform float radius;
uniform int kind;
out vec3 world, norm, paint, lightCoord;
out float segment;
const vec3 sun = normalize(vec3(-0.56, 1.0, 0.43));
vec3 yaw(vec3 p) {
  return vec3(heading.x * p.x - heading.y * p.z, p.y, heading.y * p.x + heading.x * p.z);
}
vec3 local(vec3 p) {
  p.xz *= part.w;
  p.yz = mat2(roll.x, roll.y, -roll.y, roll.x) * p.yz;
  return p;
}
void main() {
  if (kind == 0) {
    world = base + yaw(local(100.0 * position) + part.xyz);
    norm = yaw(local(normal));
    paint = color.rgb;
  } else if (kind == 1) {
    vec2 v = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2.0 - 1.0;
    world = vec3(eye.x + v.x * radius * 12.0, 0.0, eye.z + v.y * radius * 12.0);
  } else if (kind == 2) {
    world = vec3(position.x, radius * 0.00065, position.y);
    segment = position.z;
  } else {
    world = position;
    if (kind == 4) world += crate;
    norm = normal;
    paint = color.rgb;
  }
  vec3 p = world - base;
  vec3 sx = normalize(cross(vec3(0.0,1.0,0.0), sun));
  lightCoord = vec3(dot(p,sx), dot(p,cross(sun,sx)), -dot(p,sun)) / shadowSpan;
#ifdef DEPTH
  gl_Position = vec4(lightCoord, 1.0);
#else
  vec3 d = world - eye;
  float z = dot(d, forwardAxis);
  gl_Position = vec4(vec2(dot(d,rightAxis),dot(d,upAxis)) * lens,
                     z * 1.00334 - 0.040067 * radius, z);
#endif
}
`;

const fragment = `
precision highp float;
precision highp int;
precision highp sampler2DShadow;
in vec3 world, norm, paint, lightCoord;
in float segment;
uniform vec3 base, eye;
uniform vec2 heading;
uniform int kind;
uniform float radius, progress;
uniform float boundary, beam;
uniform int material, objects;
uniform vec4 obstacles[12];
uniform vec3 goal;
uniform vec2 footprint;
uniform bool custom;
uniform bool shadows, showGrid;
uniform sampler2DShadow shadowMap;
out vec4 outColor;
const vec3 sun = normalize(vec3(-0.56, 1.0, 0.43));
float shade(vec3 n) {
  if (!shadows) return 1.0;
  vec3 q = lightCoord * 0.5 + 0.5;
  if (any(lessThan(q,vec3(0.005))) || any(greaterThan(q,vec3(.995)))) return 1.0;
  q.z -= 0.001 + 0.002 * (1.0 - max(dot(n, sun),0.0));
  vec3 a = vec3(.00115,0,0), b = a.yxz;
  return .25 * (texture(shadowMap, q + a) + texture(shadowMap, q - a)
              + texture(shadowMap, q + b) + texture(shadowMap, q - b));
}
float band(float dist, float halfWidth, float aa) {
  return 1.0 - smoothstep(halfWidth-aa, halfWidth+aa, abs(dist));
}
vec3 floorColor() {
  vec2 p = world.xz;
  float aa = max(length(fwidth(p)) * .43, .026);
  vec2 tile = abs(mod(p + 30.0 + mod(boundary,60.0),60.0) - 30.0);
  vec2 grid = abs(mod(p + 10.0,20.0) - 10.0);
  float seam = min(tile.x, tile.y);
  float light = shade(vec3(0,1,0));
  float fleck = fract(sin(dot(floor(p*4.0),vec2(12.98,78.23))) * 437.54);
  vec3 c = vec3(.825,.854,.872) + (fleck-.5)*.035;
  if (boundary > 0.0) {
    float edge = boundary - max(abs(p.x),abs(p.y));
    if (edge < 0.0) return mix(vec3(.28,.33,.37),vec3(.62,.68,.72),smoothstep(0.0,90.0,-edge));
    c = material == 1 ? vec3(.57,.606,.63) + (fleck-.5)*.13 :
        material == 2 ? vec3(.70,.77,.81) + .065*band(dot(p,vec2(.6,.8)),18.0,9.0) :
        vec3(.664,.69,.716) + (fleck-.5)*.052;
    if (material == 0) {
      float tooth = smoothstep(2.2,2.9,abs(mod(tile.x+tile.y,10.0)-5.0));
      seam = abs(seam-.77*tooth);
      c -= .15*band(seam,.21,aa);
      c += .06*band(seam-.41,.16,aa);
    }
    c *= 1.0-.27*exp(-.18*edge);
  }
  if (showGrid) {
    c -= .08 * band(min(grid.x, grid.y), .12, aa);
    if (boundary == 0.0) {
      c -= .14 * band(seam,.20,aa);
      c += .06 * band(seam-.36,.12,aa);
    }
    c = mix(c,vec3(.97),band(min(abs(p.x),abs(p.y)),.55,aa));
  }
  float line = boundary > 0.0 ? boundary - 28.0 : 117.0;
  vec3 tape = p.x < 0.0 ? vec3(.72,.22,.23) : vec3(.16,.39,.63);
  c = mix(c,tape,band(abs(p.x)-line,1.5,aa) * (1.0-smoothstep(line-2.0,line+1.0,abs(p.y))));
  c = mix(c,vec3(.99),band(abs(p.y)-line,1.5,aa) * (1.0-smoothstep(line,line+1.0,abs(p.x))));
  for (int i=0; i<objects; i++) {
    vec4 b = obstacles[i];
    vec2 excess = abs(p-b.xy)-b.zw;
    c *= 1.0-.5*exp(-.29*length(max(excess,vec2(0.0))));
  }
  float r = length(p-goal.xy);
  if (goal.z > 0.0) {
    c = mix(c,vec3(.69,.87,.71),band(r,10.0,aa));
    c = mix(c,vec3(.065,.45,.238),max(max(band(r-10.0,.82,aa),band(r-5.3,.7,aa)),band(r,1.6,aa)));
  }
  c = mix(c,vec3(.15,.32,.49),band(length(p)-3.7,.64,aa));
  vec2 q = p - base.xz;
  vec2 local = vec2(dot(q,heading),dot(q,vec2(-heading.y,heading.x)));
  vec2 v = abs(local);
  if (beam>0.0 && -local.y >= footprint.y && -local.y <= footprint.y+beam) {
    c = mix(c,vec3(.05,.41,.25),band(v.x,.65,aa)*step(1.2,mod(local.y,5.0)));
  }
  float contact = exp(-.16*length(max(v-footprint*.76,vec2(0))));
  float wheel = exp(-.62*length(vec2(max(0.0,abs(v.x-15.24)-1.6),
    min(abs(v.y-11.43),v.y))));
  if (custom) {
    wheel = 0.0;
    vec2 gap = v-footprint;
    float edge = max(gap.x,gap.y);
    c = mix(c,vec3(.81,.37,.08),band(edge,.48,aa));
    float tip = -local.y-footprint.y;
    if (tip>1.0 && tip<8.0 && v.x < .67*(8.0-tip)) c=vec3(.76,.13,.13);
  }
  c *= (.68 + .32 * light) * (1.0-.33*contact-.4*wheel);
  return mix(c, vec3(.86,.9,.93), smoothstep(1.6,4.3,length(world-eye)/radius));
}
void main() {
  vec3 rgb;
  if (kind == 1) {
    rgb = floorColor();
  } else if (kind == 2) {
    if (segment > progress) discard;
    rgb = vec3(.08,.36,.64) * (.75 + .25 * shade(vec3(0,1,0)));
  } else {
    vec3 n = normalize(norm);
    if (custom && kind == 0 && !gl_FrontFacing) n = -n;
    vec3 v = normalize(eye - world);
    float diffuse = max(0.0,dot(n,sun));
    float direct = shade(n);
    float sky = .39 + .21*n.y + .09*n.x;
    float occlusion = .74 + .26*smoothstep(0.0,8.0,world.y);
    float shine = smoothstep(.09,.38,paint.b);
    vec3 lit = paint * (sky*occlusion + .83 * diffuse * direct);
    float spec = pow(max(0.0,dot(n,normalize(v+sun))),mix(24.0,52.0,shine));
    lit += vec3(.92,.96,1.0) * spec * direct * (.08 + .32*shine);
    float rim = pow(1.0-max(0.0,dot(n,v)),3.0);
    lit += vec3(.62,.79,1.0)*rim*(.025+.22*shine);
    rgb = pow(max(lit,vec3(0)),vec3(1.0/2.2));
  }
  outColor = vec4(rgb,kind == 5 ? .14 : 1.0);
}
`;

function program(gl, depth) {
  const handle = gl.createProgram();
  function attach(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, '#version 300 es\n' + (depth ? '#define DEPTH\n' : '') + source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    gl.attachShader(handle, shader);
    gl.deleteShader(shader);
  }
  attach(gl.VERTEX_SHADER, vertex);
  attach(gl.FRAGMENT_SHADER, depth ? 'void main() {}' : fragment);
  gl.linkProgram(handle);
  if (!gl.getProgramParameter(handle, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(handle));
  const loc = {};
  for (let i = 0; i < gl.getProgramParameter(handle, gl.ACTIVE_UNIFORMS); i++) {
    const { name } = gl.getActiveUniform(handle, i);
    loc[name] = gl.getUniformLocation(handle, name);
  }
  return { handle, loc };
}

export async function renderer(gl) {
  const parts = await drivebase(gl);
  const depth = program(gl, true), main = program(gl, false);
  const map = gl.createTexture(), framebuffer = gl.createFramebuffer();
  const resolution = 768;
  gl.bindTexture(gl.TEXTURE_2D, map);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, resolution, resolution);
  for (const [key, value] of [
    [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL],
    [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
    [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]
  ]) gl.texParameteri(gl.TEXTURE_2D, key, value);
  gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, map, 0);
  gl.drawBuffers([gl.NONE]);
  gl.readBuffer(gl.NONE);
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('No depth buffer');
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.enable(gl.DEPTH_TEST);
  const trail = gl.createVertexArray(), path = gl.createBuffer();
  gl.bindVertexArray(trail);
  gl.bindBuffer(gl.ARRAY_BUFFER, path);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  gl.enableVertexAttribArray(0);
  function mesh() {
    const vao = gl.createVertexArray(), buffer = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    for (let i = 0; i < 3; i++) {
      gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 36, 12*i);
      gl.enableVertexAttribArray(i);
    }
    gl.bindVertexArray(null);
    let count = 0;
    return {
      upload(vertices) {
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.bufferData(gl.ARRAY_BUFFER, vertices ?? 0, gl.STATIC_DRAW);
        count = vertices ? vertices.length / 9 : 0;
      },
      draw(u, kind) {
        if (!count) return;
        gl.uniform1i(u.kind, kind);
        gl.bindVertexArray(vao);
        gl.drawArrays(gl.TRIANGLES, 0, count);
        gl.bindVertexArray(null);
      }
    };
  }
  const imported = mesh(), fixed = mesh(), glass = mesh(), cube = mesh(), gold = mesh(), cup = mesh(), flag = mesh();
  const boxes = new Float32Array(48);
  let lastTrail, uploaded, layout;
  function solids(u, state) {
    if (!state.field) return;
    fixed.draw(u,3);
    const game=state.pose.game;
    if (game) {
      function piece(p) {
        gl.uniform3f(u.crate,p.x,p.lift||0,-p.y);
        (p.cup?cup:p.color==='gold'?gold:cube).draw(u,4);
      }
      for (const item of state.field.blocks) {
        if (item.kind!=='toggle' || !game.switches[item.x>0]) continue;
        gl.uniform3f(u.crate,item.x,18,-item.y);
        flag.draw(u,4);
      }
      game.pieces.forEach(piece);
      if (game.held) piece({...game.held,...nose(state.pose,state.model?.length??42.72),lift:8});
    }
    const box = state.pose.crate;
    if (box) {
      gl.uniform3f(u.crate,box.x,0,-box.y);
      cube.draw(u,4);
    }
  }
  function robot(pass, state) {
    const { pose, left, right } = state, u = pass.loc;
    const angle = pose.h * Math.PI / 180;
    gl.useProgram(pass.handle);
    gl.uniform1i(u.kind, 0);
    gl.uniform3f(u.base, pose.x, 0, -pose.y);
    gl.uniform2f(u.heading, Math.cos(angle), Math.sin(angle));
    gl.uniform1f(u.shadowSpan, state.model ? Math.max(15,Math.hypot(state.model.width,state.model.length,state.model.height)) : 43);
    if (state.model) {
      gl.uniform4f(u.part, 0, 0, 0, 1);
      gl.uniform2f(u.roll, 1, 0);
      imported.draw(u,0);
      return;
    }
    for (const part of parts) {
      const [x,y,z] = part.offset;
      const spin = part.wheel ? (x < 0 ? left : right) : 0;
      const extended = part.name === 'Front bar' && pose.piston ? -5 :
        part.name === 'Rear bar' && pose.piston2 ? 5 : 0;
      gl.uniform4f(u.part, x, y, z + extended, part.flip);
      gl.uniform2f(u.roll, Math.cos(spin), Math.sin(spin));
      gl.bindVertexArray(part.vao);
      gl.drawElements(gl.TRIANGLES, part.count, gl.UNSIGNED_SHORT, 0);
    }
    gl.bindVertexArray(null);
  }
  return (state, camera) => {
    const { goal, ribbon, progress, field, pose } = state;
    const { width, height } = gl.canvas, u = main.loc;
    if (state.model !== uploaded) {
      imported.upload(state.model?.vertices);
      uploaded = state.model;
    }
    if (field && layout !== field.name) {
      const pieces = equipment(field);
      fixed.upload(pieces.fixed);
      glass.upload(pieces.glass);
      cube.upload(pieces.cube);
      gold.upload(pieces.gold);
      cup.upload(pieces.cup);
      flag.upload(pieces.flag);
      layout = field.name;
    }
    if (state.shadows) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
      gl.viewport(0, 0, resolution, resolution);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      robot(depth, state);
      solids(depth.loc, state);
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, width, height);
    gl.clearColor(.86,.9,.93,1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(main.handle);
    gl.uniform3fv(u.eye, camera.eye);
    gl.uniform3fv(u.rightAxis, camera.right);
    gl.uniform3fv(u.upAxis, camera.up);
    gl.uniform3fv(u.forwardAxis, camera.forward);
    gl.uniform2f(u.lens, 2.5 * height / width, 2.5);
    gl.uniform1f(u.radius, camera.radius);
    gl.uniform1f(u.boundary, field?.half ?? 0);
    gl.uniform1f(u.beam, state.beam ? pose.range ?? 0 : 0);
    gl.uniform1i(u.material, state.surface === 'carpet' ? 1 : state.surface === 'slick' ? 2 : 0);
    gl.uniform1i(u.objects, field?.blocks.length ?? 0);
    if (field) {
      field.blocks.forEach((item,i) => {
        const box = item.canPush ? pose.crate : item;
        boxes.set([box.x, -box.y, box.width/2, box.length/2], i*4);
      });
      gl.uniform4fv(u['obstacles[0]'],boxes);
    }
    gl.uniform3f(u.goal, goal?.x ?? 0, -(goal?.y ?? 0), goal ? 1 : 0);
    gl.uniform1i(u.shadowMap, 0);
    gl.uniform1i(u.shadows, state.shadows);
    gl.uniform1i(u.showGrid, state.grid);
    gl.uniform1i(u.custom, Boolean(state.model));
    gl.uniform2f(u.footprint, state.model ? state.model.width/2 : 17, state.model ? state.model.length/2 : 21.36);
    gl.uniform1f(u.progress, progress);
    robot(main, state);
    solids(u, state);
    gl.uniform1i(u.kind, 1);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    if (ribbon.length && progress > 0) {
      gl.uniform1i(u.kind, 2);
      gl.bindVertexArray(trail);
      if (lastTrail !== ribbon) {
        gl.bindBuffer(gl.ARRAY_BUFFER, path);
        gl.bufferData(gl.ARRAY_BUFFER, ribbon, gl.STATIC_DRAW);
        lastTrail = ribbon;
      }
      gl.drawArrays(gl.TRIANGLES, 0, ribbon.length / 3);
      gl.bindVertexArray(null);
    }
    if (field) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      glass.draw(u,5);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }
  };
}
