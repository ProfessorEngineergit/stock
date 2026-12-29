import { state } from './lib.js';

// A few thousand points that take the shape of what you are looking for.
const COUNT = matchMedia('(max-width: 860px)').matches ? 7000 : 18000;
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const TAU = Math.PI * 2, rnd = Math.random;

// Every primitive returns [x, y, z, heat]. Heat 1 is orange.
const box = (x, y, z, w, h, d, heat = 0) => () => {
  const p = [rnd() - .5, rnd() - .5, rnd() - .5], edge = () => (rnd() < .5 ? -.5 : .5);
  const a = rnd() * 3 | 0;
  p[a] = edge();
  if (rnd() < .5) p[(a + 1) % 3] = edge();
  return [x + p[0] * w, y + p[1] * h, z + p[2] * d, heat];
};
const tube = (x, y, z, r, h, heat = 0, cap = .3) => () => {
  const t = rnd() * TAU, lid = rnd() < cap, q = lid ? r * Math.sqrt(rnd()) : r;
  return [x + Math.cos(t) * q, y + (lid ? (rnd() < .5 ? -.5 : .5) : rnd() - .5) * h, z + Math.sin(t) * q, heat];
};
const disc = (x, y, z, r0, r1, heat = 0) => () => {
  const t = rnd() * TAU, q = Math.sqrt(r0 * r0 + rnd() * (r1 * r1 - r0 * r0));
  return [x + Math.cos(t) * q, y + Math.sin(t) * q, z + (rnd() - .5) * .02, heat];
};
const barrel = (z0, z1, r, heat = 0) => () => { const t = rnd() * TAU; return [Math.cos(t) * r, Math.sin(t) * r, z0 + rnd() * (z1 - z0), heat]; };
const hex = (r, h, y, heat = 0) => () => {
  const side = rnd() * 6 | 0, k = rnd(), a = side * TAU / 6, b = a + TAU / 6, s = rnd() < .5 ? 1 : Math.sqrt(rnd());
  return [(Math.cos(a) * (1 - k) + Math.cos(b) * k) * r * s, y + (s < 1 ? (rnd() < .5 ? -.5 : .5) : rnd() - .5) * h, (Math.sin(a) * (1 - k) + Math.sin(b) * k) * r * s, heat];
};
const thread = (r, y0, y1, turns, heat) => () => { const k = rnd(), t = k * turns * TAU; return [Math.cos(t) * r, y0 + k * (y1 - y0), Math.sin(t) * r, heat]; };

// Flat things are shown from further above, or you only see their edge.
const TILT = { nut: .85, board: .8, light: .75, cabinet: .16, screw: .3, tool: .1 };

const SHAPES = {
  screw: () => [[3, tube(0, .78, 0, .5, .42)], [1, hex(.24, .1, .98, 1)], [2, tube(0, -.2, 0, .24, 1.54, 0, .1)], [4, thread(.31, .5, -.97, 13, 1)]],
  nut: () => [[4, hex(.95, .5, 0)], [3, tube(0, 0, 0, .5, .54, 1, 0)], [2, thread(.46, -.25, .25, 4, 1)]],
  board: () => [[5, box(0, 0, 0, 1.9, .06, 1.05)], [2, box(-.35, .1, 0, .6, .14, .55, 1)], [1, box(.78, .08, 0, .26, .14, .34)],
    ...Array.from({ length: 24 }, (_, i) => [.1, box(-.85 + (i % 12) * .154, -.16, i < 12 ? .46 : -.46, .035, .3, .035, i % 3 ? 0 : 1)])],
  spool: () => [[3, disc(0, 0, .42, .28, 1)], [3, disc(0, 0, -.42, .28, 1)], [5, barrel(-.38, .38, .74, 1)], [1, barrel(-.42, .42, .28)]],
  plug: () => [[4, box(0, .1, 0, .95, .8, .55)], [1, tube(-.24, .78, 0, .09, .55, 1)], [1, tube(.24, .78, 0, .09, .55, 1)],
    [2, () => { const k = rnd(), t = rnd() * TAU; return [Math.sin(k * 5) * .35 * k + Math.cos(t) * .07, -.3 - k * .8, Math.cos(k * 4) * .3 * k + Math.sin(t) * .07, 0]; }]],
  light: () => [[4, box(0, 0, 0, 2.1, .05, .42)], ...Array.from({ length: 7 }, (_, i) => [.7, box(-.9 + i * .3, .07, 0, .17, .08, .17, 1)])],
  tool: () => [[3, box(0, -.3, 0, .26, 1.3, .14)], [3, () => { const t = -.9 + rnd() * 4.9 + Math.PI * .0, r = .3 + rnd() * .2; return [Math.cos(t - .5) * r, .65 + Math.sin(t - .5) * r, (rnd() < .5 ? -1 : 1) * .08, 1]; }]],
  box: () => drawer(),
  parcel: () => [[6, box(0, 0, 0, 1.35, 1, 1)], [2, box(0, .502, 0, .2, .01, 1, 1)], [1, box(0, 0, .502, .2, 1, .01, 1)]],
  lens: () => [[3, barrel(-.3, .3, .95)], [3, barrel(.1, .45, .7, 1)], [2, disc(0, 0, .45, .66, .95)], [2, () => { const t = rnd() * TAU, u = rnd(); return [Math.cos(t) * u * .6, Math.sin(t) * u * .6, .1 + .3 * Math.sqrt(1 - u * u * .8), 0]; }]],
  // The real cabinet: drawers with something in them are the warm ones.
  cabinet: () => {
    const rows = [...Map.groupBy(state.places, p => p.code.split('-')[0]).values()].slice(0, 7).map(r => r.slice(0, 6));
    if (!rows.length) return drawer();
    const cols = Math.max(...rows.map(r => r.length)), w = 2 / cols, h = 1.7 / rows.length;
    return [[rows.length * cols * .25, box(0, 0, -.2, 2.1, 1.8, .7)], ...rows.flatMap((row, y) => row.flatMap(({ code }, x) => {
      const full = state.parts.some(p => p.place === code), cx = (x - (cols - 1) / 2) * w, cy = ((rows.length - 1) / 2 - y) * h, out = full ? .3 : .18;
      return [[1, box(cx, cy, out, w * .86, h * .8, .06, full ? 1 : 0)], [.12, box(cx, cy - h * .18, out + .07, w * .25, .03, .04)]];
    }))];
  },
  dust: () => [[1, () => { const t = rnd() * TAU, u = rnd() * 2 - 1, r = 1.1 + rnd() * 1.5, q = Math.sqrt(1 - u * u); return [Math.cos(t) * q * r * 1.3, u * r, Math.sin(t) * q * r, rnd() < .04 ? 1 : 0]; }]],
};
function drawer() {
  return [[3, box(0, 0, .6, 1.5, .7, .08)], [1, box(0, -.02, .68, .4, .08, .08, 1)], [2, box(-.7, -.03, 0, .04, .56, 1.2)], [2, box(.7, -.03, 0, .04, .56, 1.2)], [2, box(0, -.32, 0, 1.4, .03, 1.2)], [1, box(0, -.03, -.6, 1.4, .56, .04)]];
}

function sample(name) {
  const pieces = SHAPES[name](), total = pieces.reduce((s, [w]) => s + w, 0), out = new Float32Array(COUNT * 4);
  let i = 0;
  pieces.forEach(([weight, point], n) => {
    const end = n === pieces.length - 1 ? COUNT : Math.min(COUNT, i + Math.round(COUNT * weight / total));
    for (; i < end; i++) out.set(point(), i * 4);
  });
  return out;
}

const canvas = document.querySelector('#cloud');
const gl = canvas.getContext('webgl', { alpha: true, antialias: false, premultipliedAlpha: true });

const VERTEX = `attribute vec4 p; attribute float s; uniform vec2 size; uniform float dpr; varying float heat; varying float depth;
void main() { heat = p.w; depth = clamp(.5 + p.z * .45, .12, 1.); gl_Position = vec4(p.x / size.x * 2. - 1., 1. - p.y / size.y * 2., 0., 1.); gl_PointSize = s * dpr * (.6 + depth * 1.1); }`;
const FRAGMENT = `precision mediump float; varying float heat; varying float depth; uniform float alpha;
void main() { float a = smoothstep(.5, .15, length(gl_PointCoord - .5)) * depth * alpha; vec3 c = mix(vec3(.80, .83, .88), vec3(1., .37, .13), heat); gl_FragColor = vec4(c * a, a); }`;

let show = () => {}, pulse = () => {}, stage = () => {};

if (gl) {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source); gl.compileShader(shader); gl.attachShader(program, shader);
  }
  gl.linkProgram(program); gl.useProgram(program);
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  const at = name => gl.getUniformLocation(program, name), uSize = at('size'), uDpr = at('dpr'), uAlpha = at('alpha');
  const attribute = (name, width, data, usage) => {
    const where = gl.getAttribLocation(program, name);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, data, usage);
    gl.enableVertexAttribArray(where); gl.vertexAttribPointer(where, width, gl.FLOAT, false, 0, 0);
  };

  const sizes = Float32Array.from({ length: COUNT }, () => 1.1 + rnd() * rnd() * 2.6);
  const pace = Float32Array.from({ length: COUNT }, () => .035 + rnd() * .075);
  const now = sample('dust'), out = new Float32Array(COUNT * 4), push = new Float32Array(COUNT * 2);
  attribute('s', 1, sizes, gl.STATIC_DRAW);
  attribute('p', 4, out, gl.DYNAMIC_DRAW); // stays bound, it is rewritten every frame

  let target = now.slice(), name = '', where = 'hero', w = 0, h = 0, dpr = 1, kick = 0, frame = 0, last = 0;
  let mx = -9999, my = -9999, tiltX = 0, tiltY = 0, alpha = 0, cx = 0, cy = 0, scale = 1, lean = .3;

  const resize = () => {
    w = innerWidth; h = innerHeight; dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = w * dpr; canvas.height = h * dpr;
    gl.viewport(0, 0, canvas.width, canvas.height);
    cx = 0;
  };

  function draw(time) {
    frame = 0;
    if (document.hidden) return;
    // The same pace on a 60 Hz and a 120 Hz screen, and after a pause.
    const dt = Math.min(12, Math.max(.2, (time - last) / 16.7)), slow = .9 ** dt; last = time;
    const narrow = w < 860, hero = where === 'hero';
    // On the first page the picture fills the space the layout leaves for it, so it scrolls along.
    const box = hero && document.querySelector('#stage')?.getBoundingClientRect();
    const goalX = box ? box.left + box.width / 2 : narrow ? w - 62 : Math.min(w * .84, w / 2 + 470);
    const goalY = box ? box.top + box.height / 2 : (narrow ? 66 : 190) - scrollY * .6;
    const goalScale = box ? Math.min(box.height * .41, box.width * .4) : narrow ? 36 : 105;
    const goalAlpha = (hero ? 1 : narrow ? .8 : .7) * Math.max(0, 1 - scrollY / (hero ? h * .9 : 420));
    const ease = cx && !still ? Math.min(1, .09 * dt) : 1;
    cx += (goalX - cx) * ease; cy = goalY; scale += (goalScale - scale) * ease; lean += ((TILT[name] ?? .3) - lean) * (still ? 1 : Math.min(1, .06 * dt)); alpha += (goalAlpha - alpha) * (still ? 1 : Math.min(1, .08 * dt));

    if (alpha > .004) {
      const near = mx > -999;
      tiltY += ((near ? (mx - cx) / w : 0) * 1.1 - tiltY) * Math.min(1, .05 * dt);
      tiltX += ((near ? (my - cy) / h : 0) * .8 - tiltX) * Math.min(1, .05 * dt);
      const ry = tiltY + (still ? -.5 : Math.sin(time * .00028) * .5 - .35), rx = tiltX + lean;
      const sy = Math.sin(ry), cosy = Math.cos(ry), sx = Math.sin(rx), cosx = Math.cos(rx), reach = narrow ? 80 : hero ? 190 : 110;
      kick *= .93 ** dt;
      for (let i = 0, a = 0, b = 0; i < COUNT; i++, a += 4, b += 2) {
        const k = still ? 1 : Math.min(1, pace[i] * dt);
        for (let c = 0; c < 4; c++) now[a + c] += (target[a + c] - now[a + c]) * k;
        const grow = 1 + kick * pace[i] * 7, x = now[a] * grow, y = now[a + 1] * grow, z = now[a + 2] * grow;
        const x1 = x * cosy + z * sy, z1 = z * cosy - x * sy, y1 = y * cosx - z1 * sx, z2 = y * sx + z1 * cosx;
        const far = 4.2 / (4.2 - z2), px = cx + x1 * scale * far, py = cy - y1 * scale * far;
        const dx = px + push[b] - mx, dy = py + push[b + 1] - my, d = Math.hypot(dx, dy) || 1;
        if (d < reach && !still) { const f = (1 - d / reach) ** 2 * 13 * Math.min(dt, 2); push[b] += dx / d * f; push[b + 1] += dy / d * f; }
        push[b] *= slow; push[b + 1] *= slow;
        out[a] = px + push[b]; out[a + 1] = py + push[b + 1]; out[a + 2] = z2;
        out[a + 3] = Math.min(1, now[a + 3] + Math.hypot(push[b], push[b + 1]) * .018);
      }
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, out);
      gl.uniform2f(uSize, w, h); gl.uniform1f(uDpr, dpr); gl.uniform1f(uAlpha, alpha * .85);
      gl.clear(gl.COLOR_BUFFER_BIT); gl.drawArrays(gl.POINTS, 0, COUNT);
    } else gl.clear(gl.COLOR_BUFFER_BIT);
    if (!still) wake();
  }
  function wake() { frame ||= requestAnimationFrame(draw); }

  show = next => { if (next === name && next !== 'cabinet') return; name = next; target = sample(next); wake(); };
  pulse = () => { if (!still) kick = 1; };
  stage = next => { where = next; wake(); };

  addEventListener('resize', () => { resize(); wake(); });
  addEventListener('scroll', wake, { passive: true });
  addEventListener('pointermove', e => { mx = e.clientX; my = e.clientY; }, { passive: true });
  addEventListener('pointerup', e => { if (e.pointerType !== 'mouse') mx = my = -9999; });
  document.documentElement.addEventListener('pointerleave', () => { mx = my = -9999; });
  document.addEventListener('visibilitychange', wake);
  resize();
}

export const cloud = { show, pulse, stage };
