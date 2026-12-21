// One-robot scoring drills. Positions are centimeters from the center of the practice mat.
export const seasons = {
  override: 'Deliver a red pin for 5 points. Alternate pins and cups to build a stack. Use a wall toggle to claim yellow pins on that side for 10 each.',
  pushback: 'Deliver a block for 3 points. Fill a long goal’s marked zone for 10 more, the upper center for 8 or the lower center for 6.',
  stakes: 'Stack red rings on stakes. The top ring counts for 3, each ring below it for 1. A positive corner doubles the stack.'
};

export function gameField(name) {
  const blocks = [], pieces = [];
  function station(x,y,width,length,height,kind,color,bonus=0) {
    blocks.push({x,y,width,length,height,kind,color,bonus});
  }
  for (const sign of [-1,1]) {
    if (name==='override') {
      station(0,105*sign,38,22,18,'socket',sign===1?'red':'blue');
      station(sign*110,0,38,22,18,'socket','gold');
      station(sign*176,0,8,37,24,'toggle','gold');
      for(const x of [-32,32]) pieces.push({x,y:sign*70,color:'red',cup:true});
    } else if (name==='pushback') {
      station(0,105*sign,134,20,26,'long','red',10);
      station(sign*86,0,66,19,sign===1?44:19,'center','blue',sign===1?8:6);
    } else {
      station(0,105*sign,26,26,46,'stake','gold');
      for (const x of [-148,148]) station(x,148*sign,26,26,46,'stake',sign===1?'red':'blue',sign);
    }
    for (const x of [0,-55,55]) pieces.push({x,y:sign*32,color:'red'});
    for (const y of [-68,0,68]) pieces.push({x:sign*120,y,color:name==='override'?'gold':'red'});
  }
  // Keep pickups out of the fixed goals.
  return {name,half:180,blocks,pieces:pieces.filter(p=>!blocks.some(b=>
    Math.abs(p.x-b.x)<b.width/2+7 && Math.abs(p.y-b.y)<b.length/2+7))};
}

export function nose(pose,length) {
  const a=pose.h*Math.PI/180, reach=length/2+7;
  return {x:pose.x+Math.sin(a)*reach,y:pose.y+Math.cos(a)*reach};
}

export function manipulate(field,pose,length,action) {
  if (!pose.game) throw Error('Select a season field to use practice.h.');
  const {pieces,held,switches}=pose.game;
  const front=nose(pose,length);
  const distance=p=>Math.hypot(p.x-front.x,p.y-front.y);
  const goal=field.blocks.findIndex(b=>Math.abs(front.x-b.x)<=b.width/2+9 && Math.abs(front.y-b.y)<=b.length/2+9);
  const target=field.blocks[goal];
  const game={...pose.game};
  if (action==='pickup') {
    const p=pieces.filter(p=>p.goal===undefined && distance(p)<=15).sort((a,b)=>distance(a)-distance(b))[0];
    if (held) game.note='Already holding a piece.';
    else if (!p) game.note='No loose piece at the intake.';
    else {
      game.held=p;
      game.pieces=pieces.filter(item=>item!==p);
      game.note=p.cup?'Picked up a cup.':'Picked up a '+p.color+' piece.';
    }
  } else if (action==='toggle') {
    if (target?.kind!=='toggle') game.note='Move to a gold switch at the side wall.';
    else {
      game.switches={...switches,[target.x>0]:!switches[target.x>0]};
      game.note=game.switches[target.x>0]?'Switch set to red.':'Switch cleared.';
    }
  } else if (!held) game.note='Intake empty.';
  else {
    const stack=pieces.filter(p=>p.goal===goal).length;
    const fits=target && target.kind!=='toggle' && (target.kind!=='socket' ||
      (target.color!=='blue' && (stack%2 ? held.cup : !held.cup && (target.color==='gold'||held.color==='red'))));
    const capacity=target?.kind==='socket'?9:target?.kind==='stake'?6:Math.floor(target?.width/14);
    const scored=fits && stack<capacity;
    const p={...held,...front};
    if (scored) {
      p.goal=goal;
      p.y=target.y;
      p.x=target.x;
      p.lift=target.height-10;
      if (target.kind==='stake') p.lift=5+stack*5;
      else if (target.kind==='socket') p.lift+=stack*11;
      else p.x+=Math.ceil(stack/2)*(stack%2?14:-14);
    } else {
      for (const axis of ['x','y']) p[axis]=Math.max(-172,Math.min(172,p[axis]));
    }
    game.held=null;
    game.pieces=[...pieces,p];
    game.note=scored?'Delivered to goal.':'Dropped outside a compatible open goal.';
  }
  return {...pose,game};
}

export function referee(field,game) {
  let points=0;
  const breakdown=[];
  field.blocks.forEach((b,i)=>{
    const stack=game.pieces.filter(p=>p.goal===i);
    if (!stack.length) return;
    let score;
    if (b.kind==='socket') {
      score=0;
      for (const pin of stack) {
        if (pin.cup) continue;
        if (pin.color==='red') score+=5;
        else if (game.switches[b.x>0]) score+=10;
      }
    }
    else if (b.kind==='stake') score=(stack.length+2)*(b.bonus===1?2:b.bonus===-1?-1:1);
    else score=stack.length*3+(stack.filter(p=>Math.abs(p.x-b.x)<=15).length>=3?b.bonus:0);
    points+=score;
    breakdown.push(`Goal ${i+1} earns ${score}`);
  });
  return [`${points} pts`,...breakdown,game.note].filter(Boolean).join('   ');
}
