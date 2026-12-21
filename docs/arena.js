// Independent practice equipment. Coordinates in this mesh are in centimeters.
export function equipment(field) {
  const fixed = [], glass = [], cube = [], gold = [], cup = [], flag = [];
  const dark = [.029,.041,.052], charcoal = [.08,.104,.12], metal = [.47,.54,.59], bright = [.78,.82,.85];
  const colors = { red:[.67,.035,.039], blue:[.022,.156,.51], gold:[.92,.42,.021] };
  const halves = [[-1,-1],[1,-1],[1,1],[-1,1]];
  function box(list, center, size, paint) {
    for (let axis=0;axis<3;axis++) {
      const u=(axis+1)%3, v=(axis+2)%3;
      for (const face of [-1,1]) {
        const n = [0,0,0];
        n[axis] = face;
        for (const corner of [0,1,2,0,2,3]) {
          const p = [...center], [a,b] = halves[corner];
          p[axis] += face*size[axis]/2;
          p[u] += a*size[u]/2;
          p[v] += b*face*size[v]/2;
          list.push(...p,...n,...paint);
        }
      }
    }
  }

  // Sectioned perimeter with clear side panels, cap rails, posts and corner feet.
  const half = field.half, count = Math.round(half/30);
  for (const xSide of [true,false]) for (const sign of [-1,1]) {
    const accent = xSide ? (sign<0 ? colors.red : colors.blue) : charcoal;
    function beam(x,y,z,w,h,d,color,output=fixed) {
      const offset = (half+z)*sign;
      box(output,xSide ? [offset,y,x] : [x,y,offset], xSide ? [d,h,w] : [w,h,d],color);
    }
    beam(0,2.8,1.85,2*half,5.6,3.7,dark);
    beam(0,4.8,1.5,2*half,1.2,3.2,metal);
    beam(0,25.9,1.7,2*half,3.8,3.4,charcoal);
    beam(0,28,1.7,2*half+.8,1,4.2,dark);
    beam(0,26.25,-.06,2*half,.7,.18,metal);
    for (let j=0;j<count;j++) {
      const x = -half + (j+.5)*2*half/count;
      beam(x,14.8,1.48,2*half/count-1,19.6,.32,[.41,.66,.77],glass);
      beam(x,28.6,1.7,31,.25,3.36,accent);
      beam(x,25.84,3.48,31,1.96,.23,accent);
    }
    for (let j=0;j<=count;j++) {
      const x = -half+j*2*half/count;
      beam(x,14.25,1.86,3.1,28.5,3.72,dark);
      beam(x,14.3,.27,1.8,19.2,.76,metal);
      beam(x,14.24,3.91,2.5,23.3,.82,charcoal);
      beam(x,1.09,3.32,6.1,2.18,6.64,charcoal);
      beam(x,28.7,1.78,4.8,1.35,4.58,accent);
      for (const y of [6.8,22.82]) beam(x,y,-.20,.72,.72,.44,dark);
    }
  }
  if (field.name==='stakes') {
    for (let i=0;i<16;i++) {
      const start=cube.length, a=i*Math.PI/8;
      box(cube,[6,2.4,0],[3.7,4.8,2.95],colors.red);
      for (let k=start;k<cube.length;k+=9) for (const j of [k,k+3]) {
        const x=cube[j], z=cube[j+2];
        cube[j]=x*Math.cos(a)-z*Math.sin(a);
        cube[j+2]=x*Math.sin(a)+z*Math.cos(a);
      }
    }
  } else if (field.name==='override') {
    box(flag,[0,0,0],[9,13,28],colors.red);
    for(const s of [-1,1]) {
      box(cup,[s*7,7,0],[2,14,16],charcoal);
      box(cup,[0,7,s*7],[12,14,2],charcoal);
      box(cup,[s*7,12,0],[2.4,3,16],bright);
      box(cup,[0,12,s*7],[12,3,2.4],bright);
    }
    for (const [list,paint] of [[cube,colors.red],[gold,colors.gold]]) {
      box(list,[0,2,0],[12,4,12],paint);
      box(list,[0,10,0],[6,15,6],paint);
      box(list,[0,17,0],[10,3,10],paint);
      box(list,[0,14,0],[6.2,2,6.2],bright);
    }
  } else if (field.name==='pushback') {
    box(cube,[0,6,0],[11,11,11],colors.red);
    for (const y of [1,6,11]) box(cube,[0,y,0],[12,2,12],colors.red);
    box(cube,[0,11.7,0],[6,1,6],dark);
  }
  for (const item of field.blocks) {
    const paint = colors[item.color], { width:w, length:l, height:h } = item;
    const x = item.canPush ? 0 : item.x, z = item.canPush ? 0 : -item.y;
    const list = item.canPush ? cube : fixed;
    function part(a,b,c,width,height,depth,color) {
      box(list, [x+a,b,z+c], [width,height,depth],color);
    }
    if (item.kind==='toggle') {
      part(0,13,0,w,h,l,charcoal);
      part(0,18,0,8.5,12,27,paint);
    } else if (item.kind==='stake') {
      part(0,2,0,w,4,l,paint);
      part(0,h/2,0,3,h,3,charcoal);
      part(0,h,0,4,2,4,paint);
    } else if (item.kind==='socket') {
      part(0,4,0,w,8,l,charcoal);
      for (const s of [-1,1]) {
        part(s*13,13,0,10,10,l,paint);
        part(0,13,s*9,17,10,4,paint);
        part(s*13,18,0,11,1,l,bright);
      }
    } else if (item.kind) {
      part(0,h-11,0,w,2,l,dark);
      for (const s of [-1,1]) {
        part(s*(w/2-2),h/2,0,4,h,l,metal);
        part(0,h-2,s*(l/2-1),w,3,2,paint);
        part(0,h-2,s*(l/2-1),44,3.1,2.1,bright);
      }
    } else if (item.canPush) {
      // Open-topped practice crate with injection-molded ribs and cutouts.
      part(0,.92,0,w-1,1.84,l-1,paint);
      for (const side of [-1,1]) {
        for (const other of [-1,1]) part((w/2-1.2)*side,h/2,(l/2-1.2)*other,2.4,h,2.4,paint);
        for (const y of [2.4,h/2,h-1.3]) {
          part(0,y,(l/2-1)*side,w,2.6,2,paint);
          part((w/2-1)*side,y,0,2,2.6,l,paint);
        }
        for (const i of [-1,0,1]) {
          part(i*4,h/2,(l/2-1.4)*side,1.4,h-2,1.8,paint);
          part((w/2-1.4)*side,h/2,i*4,1.8,h-2,1.4,paint);
        }
      }
    } else if (w > 25) {
      // Bolted barrier with parallel rails and end brackets.
      for (const sign of [-1,1]) {
        part(sign*(w/2-2.36),1,0,4.72,2,l,dark);
        part(sign*(w/2-2.36),h/2,0,3.85,h,l-.8,metal);
        part(sign*(w/2-2.36),h-.8,0,4.63,1.6,l,paint);
        for (const zSide of [-1,1]) for (const y of [5,h-5]) {
          part(sign*(w/2-2.36),y,zSide*(l/2-.25),1.2,1.2,.5,dark);
        }
      }
      part(0,h/2,0,w-8,h-5,l-3,paint);
      for (const y of [2.8,h-2.8]) part(0,y,0,w-8,1.7,l-1,bright);
      for (let i=-2;i<=2;i++) part(i*w/8,h/2,0,w/20,1.5,l-2,bright);
    } else {
      part(0,h/2,0,w-1,h-.8,l-1,paint);
      for (const y of [1.1,h-1.1]) part(0,y,0,w,2.2,l,paint);
      part(0,h*.63,0,w-.5,2,l-.5,bright);
      part(0,h-.35,0,w-5,.7,l-5,dark);
      part(0,h-.06,0,w-6,.62,l-6,paint);
    }
  }
  return { fixed:new Float32Array(fixed), glass:new Float32Array(glass), cube:new Float32Array(cube), gold:new Float32Array(gold), cup:new Float32Array(cup), flag:new Float32Array(flag) };
}
