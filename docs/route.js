// The Robot IDE interprets a small set of statements. Student text never runs as JavaScript.
function fail(token, message) {
  const error = new Error(message);
  error.line = token.line;
  throw error;
}

function tokenize(text) {
  if (text.length > 12000) fail({ line: 1 }, 'Keep a route under 12,000 characters.');
  const lex = /\s+|\/\/[^\n]*|\/\*[\s\S]*?\*\/|[A-Za-z_]\w*|\d+(?:\.\d*)?|\.\d+|\+\+|--|[+\-*/%!=<>]=|&&|\|\||[+\-*/%!=<>(){};,.]/y;
  const tokens = [];
  let line = 1;
  while (lex.lastIndex < text.length) {
    const at = lex.lastIndex;
    const match = lex.exec(text);
    if (!match) fail({ line }, 'Unexpected character “' + text[at] + '”. Use the commands listed below.');
    const value = match[0];
    if (!/^\s|^\/[/*]/.test(value)) tokens.push({ value, line });
    line += value.split('\n').length - 1;
    if (tokens.length > 1600) fail({ line }, 'Split this program into shorter routes.');
  }
  tokens.push({ value: '', line });
  return tokens;
}

const precedence = new Map([
  ['||', 1], ['&&', 2], ['==', 3], ['!=', 3],
  ['<', 4], ['>', 4], ['<=', 4], ['>=', 4],
  ['+', 5], ['-', 5], ['*', 6], ['/', 6], ['%', 6]
]);

function convert(value, type, token) {
  if (!Number.isFinite(value)) fail(token, 'This calculation is too large.');
  if (type === 'bool') return Number(Boolean(value));
  if (type === 'double') return value;
  const integer = Math.trunc(value);
  if (integer < -2147483648 || integer > 2147483647) fail(token, 'This value is outside the range of a 32-bit int.');
  return integer;
}

function binary(op, left, right) {
  const key = op.value;
  const type = precedence.get(key) <= 4 ? 'bool' :
    left.type === 'double' || right.type === 'double' ? 'double' : 'int';
  if (key === '%' && type === 'double') fail(op, 'Use integers on both sides of %.');
  return { type, read() {
    const a = left.read();
    if (key === '&&') return Number(Boolean(a && right.read()));
    if (key === '||') return Number(Boolean(a || right.read()));
    const b = right.read();
    if ((key === '/' || key === '%') && !b) fail(op, 'Cannot divide by zero.');
    switch (key) {
      case '+': return convert(a + b, type, op);
      case '-': return convert(a - b, type, op);
      case '*': return convert(a * b, type, op);
      case '/': return convert(a / b, type, op);
      case '%': return a % b;
      case '<': return Number(a < b);
      case '>': return Number(a > b);
      case '<=': return Number(a <= b);
      case '>=': return Number(a >= b);
      case '==': return Number(a === b);
      case '!=': return Number(a !== b);
    }
  }};
}

const signatures = new Map([
  ['move', [3, 5]], ['turn', [1, 3]], ['wait', [2, 2]],
  ['Pistons.set', [1, 1]], ['Pistons2.set', [1, 1]]
]);

const readings = new Map([
  ['Inertial.heading', ['', 'deg', 'degrees']],
  ['DistanceSensor.isObjectDetected', ['']],
  ['DistanceSensor.objectDistance', ['cm','mm','inches']],
  ['LeftMotor_group.position', ['deg','degrees','turns','rev']],
  ['RightMotor_group.position', ['deg','degrees','turns','rev']]
]);

export function interpret(source, apply, read) {
  const tokens = tokenize(source);
  const steps = [];
  let pos = 0, budget = 2000;
  let scope = new Map();
  const peek = () => tokens[pos];
  const take = () => tokens[pos++];
  const accept = value => peek().value === value && Boolean(take());
  function expect(value) {
    if (!accept(value)) {
      const previous = tokens[pos - 1];
      if (value === ';' && previous) fail(previous, 'End the statement with a semicolon (;).');
      fail(peek(), 'Expected “' + value + '” here.');
    }
  }

  function atom(depth) {
    if (depth > 40) fail(peek(), 'Use fewer nested expressions.');
    const token = take(), key = token.value;
    if (key === '(') {
      const result = expression(1, depth + 1);
      expect(')');
      return result;
    }
    if (key === '-' || key === '+' || key === '!') {
      const child = atom(depth + 1);
      const type = key === '!' ? 'bool' : child.type === 'double' ? 'double' : 'int';
      return { type, read: () => key === '!' ? Number(!child.read()) :
        convert((key === '-' ? -1 : 1) * child.read(), type, token) };
    }
    if (key === 'true' || key === 'false') return { type: 'bool', read: () => Number(key === 'true') };
    if (/^[\d.]/.test(key) && key !== '.') {
      const type = key.includes('.') ? 'double' : 'int';
      if (type === 'int' && /^0\d/.test(key)) fail(token, 'Write a decimal integer without leading zeroes.');
      const n = convert(Number(key), type, token);
      return { type, read: () => n };
    }
    if ((key === 'abs' || key === 'fabs') && accept('(')) {
      const arg = expression(1, depth + 1);
      expect(')');
      return { type: key === 'fabs' ? 'double' : arg.type, read: () => Math.abs(arg.read()) };
    }
    if (accept('.')) {
      const name = key + '.' + take().value;
      const units = readings.get(name);
      if (!units) fail(token, 'Unsupported sensor reading. See the command reference.');
      expect('(');
      const unit = peek().value === ')' ? '' : take().value;
      if (!units.includes(unit)) fail(token, 'Check the unit for ' + name + '().');
      expect(')');
      return { type:name.endsWith('Detected') ? 'bool' : 'double', read: () => {
        if (!read) fail(token,'Choose Physics mode to read a sensor.');
        return read(name,unit,token);
      }};
    }
    if (scope.has(key)) return scope.get(key);
    fail(token, key ? 'Expected a number or a declared variable here. Check “' + key + '”.' : 'Missing a value at the end of the program.');
  }

  function expression(minimum = 1, depth = 0) {
    let left = atom(depth);
    while (precedence.get(peek().value) >= minimum) {
      const op = take();
      left = binary(op, left, expression(precedence.get(op.value) + 1, depth + 1));
    }
    return left;
  }

  function action(token, name, values) {
    const visible = [...scope];
    return () => {
      if (steps.length >= 500) fail(token, 'Stopped at 500 steps. Check the loop condition or use a shorter route.');
      const args = values();
      const variables = visible.map(([key, binding]) => [key, binding.type === 'bool' ? Boolean(binding.read()) : binding.read()]);
      const step = { line: token.line, name, args, variables };
      apply?.(step);
      steps.push(step);
    };
  }

  function assignment(allowDeclaration = true) {
    const token = take();
    if (['int', 'double', 'bool'].includes(token.value)) {
      if (!allowDeclaration) fail(token, 'Update the loop variable here, for example i++.');
      const id = take(), key = id.value;
      if (!/^[A-Za-z_]\w*$/.test(key) || /^(int|bool|double|true|false|if|else|while|for|void|return|wait|move|turn|Pistons2?|sec|msec)$/.test(key)) {
        fail(id, 'Choose a variable name such as distance.');
      }
      if (['Inertial','DistanceSensor','LeftMotor_group','RightMotor_group'].includes(key)) fail(id, 'Choose a name other than a device.');
      if (scope.has(key)) fail(id, 'This variable already exists. Assign a new value without the type.');
      if (scope.size >= 32) fail(id, 'Use at most 32 variables at a time.');
      expect('=');
      const init = expression();
      const binding = { type: token.value, read: () => binding.value };
      scope.set(key, binding);
      return action(token, key, () => [binding.value = convert(init.read(), binding.type, id)]);
    }
    const prefix = ['++', '--'].includes(token.value);
    const id = prefix ? take() : token;
    if (!scope.has(id.value)) fail(id, 'Unknown command or variable “' + id.value + '”. See the supported commands below.');
    const binding = scope.get(id.value), op = prefix ? token : take();
    if (!['=', '+=', '-=', '*=', '/=', '%=', '++', '--'].includes(op.value)) fail(op, 'Use = to assign a value or += to add to it.');
    const increment = ['++', '--'].includes(op.value);
    if (increment && binding.type === 'bool') fail(op, 'Set a bool to true or false.');
    const rhs = increment ? { type: 'int', read: () => 1 } : expression();
    const next = op.value === '=' ? rhs : binary({ ...op, value: op.value[0] }, binding, rhs);
    return action(id, id.value, () => [binding.value = convert(next.read(), binding.type, id)]);
  }

  function command(token, name) {
    const signature = signatures.get(name);
    if (!signature) fail(token, 'Use Pistons.set(true) or Pistons.set(false).');
    expect('(');
    const args = [];
    if (peek().value !== ')') {
      do {
        if (name === 'wait' && args.length === 1) {
          const unit = take();
          if (!['sec', 'msec'].includes(unit.value)) fail(unit, 'Use sec or msec for the wait duration.');
          args.push({ read: () => unit.value });
        } else args.push(expression());
      } while (accept(','));
    }
    expect(')');
    if (args.length < signature[0] || args.length > signature[1]) {
      fail(token, 'Check the arguments for ' + name + '(). See the reference below the editor.');
    }
    expect(';');
    return action(token, name, () => args.map(arg => arg.read()));
  }

  function block(depth) {
    if (depth > 20) fail(peek(), 'Use fewer nested blocks.');
    const braces = accept('{'), parent = scope;
    scope = new Map(scope);
    const body = braces ? statements(depth) : [statement(depth)];
    if (braces) expect('}');
    scope = parent;
    return () => { for (const run of body) run(); };
  }

  function statement(depth) {
    const token = peek();
    if (accept('if')) {
      expect('(');
      const test = expression();
      expect(')');
      const yes = block(depth + 1), no = accept('else') ? block(depth + 1) : null;
      return () => test.read() ? yes() : no?.();
    }
    if (accept('for') || accept('while')) {
      const isFor = token.value === 'for', parent = scope;
      scope = new Map(scope);
      expect('(');
      const init = isFor ? assignment() : null;
      if (isFor) expect(';');
      const test = expression();
      if (isFor) expect(';');
      const increment = isFor ? assignment(false) : null;
      expect(')');
      const body = block(depth + 1);
      scope = parent;
      return () => {
        init?.();
        while (test.read()) {
          if (--budget < 0) fail(token, 'Loop limit reached. Check that the condition can become false.');
          body();
          increment?.();
        }
      };
    }
    if (accept('LeftMotor_group') || accept('RightMotor_group')) {
      expect('.');
      const verb = take();
      if (!['spin','stop'].includes(verb.value)) fail(verb, 'Use spin or stop for a drive command.');
      const name = token.value + '.' + verb.value;
      expect('(');
      let args;
      if (verb.value === 'spin') {
        const dir = take();
        if (!['forward','fwd','reverse','rev'].includes(dir.value)) fail(dir,'Use forward or reverse.');
        expect(',');
        const volts = expression();
        expect(',');
        expect('volt');
        args = () => [dir.value.startsWith('f') ? 1 : -1, volts.read()];
      } else {
        const brake = take();
        if (!['brake','coast'].includes(brake.value)) fail(brake,'Use brake or coast.');
        args = () => [brake.value];
      }
      expect(')');
      expect(';');
      return action(token,name,args);
    }
    if (accept('Pistons') || accept('Pistons2')) {
      expect('.');
      return command(token, token.value + '.' + take().value);
    }
    if (signatures.has(token.value)) return command(take(), token.value);
    if (token.value === '{') return block(depth + 1);
    const set = assignment();
    expect(';');
    return set;
  }

  function statements(depth) {
    const body = [];
    while (peek().value && peek().value !== '}') body.push(statement(depth));
    return body;
  }

  if (accept('void')) {
    if (!/^[A-Za-z_]\w*$/.test(peek().value)) fail(peek(), 'Give this routine a name.');
    take();
    expect('(');
    accept('void');
    expect(')');
    if (peek().value !== '{') fail(peek(), 'Place your commands inside braces.');
    const routine = block(1);
    if (peek().value) fail(peek(), 'Run one routine at a time.');
    routine();
  } else {
    const program = statements(0);
    if (peek().value) fail(peek(), 'Extra closing brace.');
    for (const run of program) run();
  }
  if (!steps.length) fail(tokens[0], 'No steps ran. Try move(40, 0, 6);');
  return steps;
}

export function divisions(step) {
  if (step.samples) return Math.max(1,Math.ceil((step.samples.length-1)/3));
  return step.distance && step.delta ? Math.ceil(Math.abs(step.delta) / 5) : 1;
}

// Integrate distance along a straight line or a constant-curvature teaching arc.
// The real template uses feedback, so a steering move has no unique predicted endpoint.
export function poseAt(step, fraction) {
  if (step.samples) return step.samples[Math.round((step.samples.length - 1)*fraction)];
  const pose = { ...step.from };
  const change = step.delta * fraction;
  if (step.distance) {
    const half = change * Math.PI / 360;
    const bearing = pose.h * Math.PI / 180 + half;
    const chord = step.distance * fraction * (half ? Math.sin(half) / half : 1);
    pose.x += chord * Math.sin(bearing);
    pose.y += chord * Math.cos(bearing);
  }
  if (change) {
    pose.h += change;
    if (pose.h < 0) pose.h += 360;
    if (pose.h >= 360) pose.h -= 360;
  }
  if (fraction === 1 && step.target !== undefined) pose.h = step.target;
  if (step.name === 'Pistons.set') pose.piston = Boolean(step.args[0]);
  if (step.name === 'Pistons2.set') pose.piston2 = Boolean(step.args[0]);
  return pose;
}

export function plan(source, heading = 0, physics = null) {
  if (!(heading >= 0 && heading < 360) || !Number.isFinite(heading)) fail({line:1}, 'Start between 0° and 359.99°.');
  let pose = { x: 0, y: 0, h: heading, piston: false, piston2: false };
  function apply(step) {
    const { name, args } = step;
    const moving = name === 'move';
    step.from = pose;
    step.delta = step.distance = 0;
    step.duration = 360;
    if (moving || name === 'turn') {
      if (moving) step.distance = args[0];
      const target = args[moving ? 1 : 0];
      step.volts = args[moving ? 2 : 1] ?? 12;
      if (target < 0 || target > 360) fail(step, 'Choose a heading from 0° to 360° in this editor.');
      if (Math.abs(step.distance) > 1000) fail(step, 'Use a travel distance of at most 1,000 cm per move in this editor.');
      if (step.volts <= 0 || step.volts > 12) fail(step, 'The voltage limit must be greater than 0 and at most 12.');
      if (moving && args.length >= 4 && (args[3] < 0 || args[3] > step.volts)) {
        fail(step, 'Choose an exit voltage between zero and the voltage limit.');
      }
      if (!moving || (target !== 0 && step.distance !== 0)) {
        step.target = target === 360 ? 0 : target;
        step.delta = target - pose.h;
        // Preserve the sign at a half-turn despite decimal round-off.
        if (Math.abs(Math.abs(step.delta) - 180) < 1e-10) step.delta = Math.sign(step.delta) * 180;
        if (step.delta > 180) step.delta -= 360;
        if (step.delta < -180) step.delta += 360;
      }
      // Playback time is for reading the trace. It is not a drivetrain speed estimate.
      const amount = moving ? Math.abs(step.distance) : Math.abs(step.delta) / 2;
      step.duration = Math.min(4000, 450 + 110 * amount / step.volts);
    } else if (name === 'wait') {
      const ms = args[0] * (args[1] === 'sec' ? 1000 : 1);
      if (ms < 0 || ms > 10000) fail(step, 'For playback, use waits between 0 and 10 seconds.');
      step.duration = ms;
    }
    if (physics) {
      physics.apply(step);
      pose = step.to;
    } else {
      if (name.endsWith('.spin') || name.endsWith('.stop')) fail(step,'Choose Physics mode for individual drive motors.');
      pose = step.to = poseAt(step, 1);
    }
  }
  return interpret(source, apply, (name,unit,token) => {
    if (physics) return physics.read(name,unit,token);
    if (name === 'Inertial.heading') return pose.h;
    fail(token,'Choose Physics mode for range and encoder readings.');
  });
}
