import './shore.css';
import { CANVAS_W, PAGE_H } from './config';
import type { CardLayer, ShorePart } from './types';

/** Never drawn wider than this, so phones keep up. */
const MAX_PX = 1100;
const PARTS: readonly ShorePart[] = ['sea', 'sand', 'figure', 'pair', 'swimmer', 'field'];
/** When the front first appeared: the sea goes on where it was after an undo in the editor. */
let born = 0;

const VERT = 'attribute vec2 a; void main() { gl_Position = vec4(a, 0., 1.); }';

/**
 * Everything is in card units (1000 x 1414, y down). `field` holds the distance to the waterline (red, fine; blue, coarse)
 * and where the paint is white foam (green).
 */
const FRAG = `
precision highp float;
#define BIRDS 5
uniform vec2 res;
uniform float time;
uniform sampler2D sea, sand, figure, pair, swimmer, field;
uniform vec4 seaBox, sandBox, figureBox, pairBox, swimmerBox;
uniform vec4 birds[BIRDS]; // x, y, heading, size
uniform float flap[BIRDS];

const vec2 IN = vec2(-.87, .49); // up the beach

float hash2(vec2 p) { p = fract(p * vec2(.1031, .1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(hash2(i), hash2(i + vec2(1, 0)), f.x), mix(hash2(i + vec2(0, 1)), hash2(i + 1.), f.x), f.y);
}
float lum(vec3 c) { return dot(c, vec3(.3, .59, .11)); }
vec3 paint(vec2 p) { return texture2D(sea, (p - seaBox.xy) / seaBox.zw).rgb; }
vec3 map(vec2 p) { return texture2D(field, (p - seaBox.xy) / seaBox.zw).rgb; }
float shore(vec2 p) { return (map(p).r - .5) * 255.; }

/** How far the water has run up the beach: in fast, back slowly, never everywhere at once. */
float wash(vec2 p, float t) {
  float s = dot(p, vec2(.49, .87));
  float ph = t * .8 - s * .0032 + 2.2 * noise(vec2(s * .0045, t * .05));
  float w = sin(ph + .55 * sin(ph));
  return 9. + 21. * w + 9. * (noise(vec2(s * .02, t * .22)) - .5);
}

/** The slow swell that carries whole waves, plus a finer churn. */
vec2 swell(vec2 p, float white) {
  vec2 d = vec2(-.32, .95);
  float ph = dot(p, d) * .0125 - time * .85 + 2.4 * noise(p * .0038 + 7.);
  vec2 o = d * 10. * sin(ph) + vec2(d.y, -d.x) * 6. * cos(ph * .8 + p.x * .006);
  vec2 c = vec2(noise(p * .022 + vec2(time * .28, 0.)), noise(p * .022 + vec2(9., time * .31))) - .5;
  return o + c * mix(9., 5., white);
}

float seg(vec2 p, vec2 a, vec2 b, float ra, float rb) {
  vec2 ba = b - a, pa = p - a;
  float h = clamp(dot(pa, ba) / dot(ba, ba), 0., 1.);
  return length(pa - ba * h) - mix(ra, rb, h);
}

/** A gull from above, x forward. Returns distance; \`tip\` runs out along the wing. */
float gull(vec2 p, float f, out float tip) {
  float side = abs(p.y);
  vec2 q = vec2(p.x, side);
  float span = mix(.62, 1., f);
  vec2 wrist = vec2(7., 17. * span), end = vec2(mix(-9., -5., f), 43. * span);
  float d = min(seg(q, vec2(2., 0.), wrist, 6., 4.6), seg(q, wrist, end, 4.6, .5));
  tip = q.y / (43. * span);
  d = min(d, seg(p, vec2(-11., 0.), vec2(11., 0.), 2.6, 4.2));
  d = min(d, seg(q, vec2(-10., 0.), vec2(-19., 3.), 2., 1.6));
  return min(d, seg(p, vec2(12., 0.), vec2(18., 0.), 2.6, .5));
}

/** A gull standing on the sand, looking left at the bread. Feet at 0,0. */
vec4 beggar(vec2 p) {
  p += (vec2(noise(p * .5), noise(p * .5 + 5.)) - .5) * 1.1;
  float dip = smoothstep(.86, .9, noise(vec2(time * .5, 3.))) + smoothstep(.55, .75, sin(time * .37)) * (.5 + .5 * sin(time * 7.)) * .5;
  vec2 head = vec2(-12. - 3. * dip, -31. + 9. * dip);
  float legs = min(seg(p, vec2(-1., -10.), vec2(-1.5, 0.), .8, .7), seg(p, vec2(3., -10.), vec2(3.5, -.5), .8, .7));
  float beak = seg(p, head, head + vec2(-9., 1.5 + 2. * dip), 1.7, .7);
  float white = min(seg(p, vec2(-6., -17.), vec2(8., -14.), 7., 4.), min(seg(p, vec2(-8., -19.), head, 4.6, 3.6), length(p - head) - 4.4));
  float wing = seg(p, vec2(-2., -18.), vec2(16., -13.5), 4.6, 1.4);
  float tail = seg(p, vec2(12., -14.), vec2(22., -12.), 1.8, .5);
  float d = min(min(legs, beak), min(white, min(wing, tail)));
  float n = noise(p * vec2(.5, 1.6));
  vec3 c = vec3(.97, .96, .93) - .2 * smoothstep(-19., -9., p.y) + .1 * (n - .5);
  c = mix(c, vec3(.56, .63, .67) + .16 * (n - .5), smoothstep(.7, -.7, wing));
  c = mix(c, vec3(.13, .19, .23), smoothstep(.7, -.7, tail));
  c = mix(c, vec3(.91, .58, .2), smoothstep(.6, -.4, min(legs, beak)));
  c = mix(c, vec3(.08, .12, .15), smoothstep(1.4, .7, length(p - head - vec2(-1.2, -.8))));
  return vec4(c, smoothstep(.8, -.6, d));
}

/** Someone swimming: up to the chin in the painted water, rings running out from him. */
vec3 bathe(vec3 col, vec2 p) {
  vec2 bob = vec2(5. * sin(time * .31), 2.6 * sin(time * 1.15) + 1.2 * sin(time * 1.9 + 1.));
  vec2 size = swimmerBox.zw, c = swimmerBox.xy + size * vec2(.62, .95) + bob * vec2(1., .25);
  vec2 r = p - c;
  if (abs(r.x) > 130. || abs(r.y) > 85.) return col;
  // Rings, broken up like brush strokes, flatter towards the back.
  float e = length((r + vec2(12., 0.)) / vec2(1., .5));
  float broken = smoothstep(.25, .7, noise(vec2(atan(r.y * 2., r.x) * 3., e * .05 - time * .3)));
  float ring = sin(e * .22 - time * 2.1 + 1.5 * noise(p * .05)) * smoothstep(128., 55., e) * smoothstep(20., 40., e) * broken;
  col += ring * mix(vec3(.05, .08, .08), vec3(.20, .22, .21), step(0., ring));
  // His reflection, pulled apart by the ripples.
  float line = c.y + 1.6 * sin(p.x * .22 + time * 1.7) + 2.2 * (noise(vec2(p.x * .13, time * .6)) - .5);
  vec2 body = swimmerBox.xy + bob;
  vec2 m = vec2(p.x + 3.5 * sin(p.y * .55 - time * 2.4), line - (p.y - line) * 1.25);
  vec2 f = (m - body) / size;
  if (p.y > line && f.x > 0. && f.x < 1. && f.y > 0. && f.y < 1.) {
    vec4 pic = texture2D(swimmer, f);
    col = mix(col, (pic.rgb + col * (1. - pic.a)) * vec3(.42, .62, .66), pic.a * .5 * smoothstep(38., 2., p.y - line));
  }
  // Under the surface he shows through for a hand's breadth, then the painted water has him.
  float tilt = .035 * sin(time * 1.15 + .8);
  vec2 q = p - c; q = c + vec2(q.x + q.y * tilt, q.y - q.x * tilt);
  f = (q - body) / size;
  if (f.x > 0. && f.x < 1. && f.y > 0. && f.y < 1.) {
    vec4 pic = texture2D(swimmer, f);
    float dry = smoothstep(1., -1., p.y - line), wet = smoothstep(9., 0., p.y - line) * .45;
    col = mix(col, mix(pic.rgb * vec3(.55, .85, .9) + col * (1. - pic.a), pic.rgb + col * (1. - pic.a), dry), max(dry, wet));
    // Where the water touches him there's a lip of foam.
    float rim = texture2D(swimmer, vec2(f.x, min(f.y, .9))).a;
    col = mix(col, vec3(.94, .97, .96), .75 * rim * exp(-pow((p.y - line - .6) / 1.7, 2.)) * smoothstep(.2, .55, noise(vec2(p.x * .3 + time, time * .4))));
  }
  return col;
}

void main() {
  vec2 p = vec2(gl_FragCoord.x / res.x * 1000., (1. - gl_FragCoord.y / res.y) * 1414.);

  // ---- the sand, darker where the last waves have been
  vec3 col = texture2D(sand, (p - sandBox.xy) / sandBox.zw).rgb;
  float coarse = (map(p).b - .5) * 600.;
  float a = wash(p, time);
  if (coarse < 70.) {
    float wet = 0.;
    for (int i = 0; i < 6; i++) {
      float ago = float(i) * .9;
      wet = max(wet, smoothstep(-7., 5., shore(p - IN * wash(p, time - ago))) * (1. - ago / 6.));
    }
    vec3 damp = col * vec3(.74, .72, .72) + vec3(.0, .018, .03);
    damp += vec3(.75, .9, .95) * .16 * smoothstep(.62, .85, noise(p * vec2(.035, .06) + vec2(time * .12, 0.))) * wet;
    col = mix(col, damp, wet * .85);
    // The thick edge of the paint throws a shadow, like everywhere on the canvas.
    float sh = shore(p + vec2(9., -8.) - IN * a);
    col *= 1. - .34 * smoothstep(-9., 6., sh);
  }

  // ---- the water, sliding over it as one skin of paint
  vec2 q = p - IN * a * smoothstep(250., 20., coarse);
  float edge = shore(q);
  if (edge > -3.) {
    float white0 = map(q).g;
    float open = smoothstep(20., 170., coarse);
    vec2 s = swell(q, white0) * mix(.22, 1., open);
    q -= s;
    vec3 m = map(q);
    // Between the crests the brush strokes themselves flow: two copies carried along, each fading out before it tears.
    vec2 v = vec2(-.62, .42) + 1.5 * (vec2(noise(q * .006 + 2.), noise(q * .006 + 31.)) - .5);
    v *= 46. * open * (1. - smoothstep(.02, .3, m.g));
    float t0 = fract(time * .11 + noise(q * .004) * .6), t1 = fract(t0 + .5);
    vec2 q0 = q - v * (t0 - .5), q1 = q - v * (t1 - .5);
    float w0 = (1. - abs(2. * t0 - 1.)), w1 = 1. - w0;
    float free = 1. - smoothstep(.1, .4, m.g);
    w0 *= 1. - .97 * free * smoothstep(.05, .4, map(q0).g);
    w1 *= 1. - .97 * free * smoothstep(.05, .4, map(q1).g);
    vec3 water = (paint(q0) * (w0 + .002) + paint(q1) * (w1 + .002)) / (w0 + w1 + .004);
    // Wet paint: light wanders over the ridges, and in short strokes over the smooth water.
    vec2 px = vec2(2.2, -2.2);
    float ridge = lum(paint(q0 + px)) - lum(paint(q0 - px));
    float glint = smoothstep(.45, .8, noise(q * .012 + vec2(-time * .22, time * .16)));
    water += vec3(1., 1., .96) * clamp(-ridge, 0., .3) * glint * 1.1;
    vec2 k = q * vec2(.011, .021) + vec2(noise(q * .012 + time * .16), noise(q * .012 - time * .13)) * 1.7;
    float web = pow(1. - abs(2. * noise(k + time * .07) - 1.), 7.);
    web *= smoothstep(.35, .75, noise(q * vec2(.035, .16) + 3.)) * smoothstep(.3, .7, noise(q * .007 - time * .05));
    water += vec3(.7, .95, .92) * web * .12 * open * (1. - m.g) * (.35 + lum(water));
    float slope = cos(dot(q, vec2(-.32, .95)) * .0125 - time * .85 + 2.4 * noise(q * .0038 + 7.));
    water *= 1. + .055 * slope * open * (1. - m.g);
    // The lip of the wave swells a little as it runs in.
    water += .05 * smoothstep(16., 3., edge) * smoothstep(5., 28., a);
    col = mix(col, water, smoothstep(-1.2, 1.2, edge));
  }

  col = bathe(col, p);

  // ---- two standing by the water, one of them waving
  vec2 u = (p - pairBox.xy) / pairBox.zw;
  if (u.x > 0. && u.x < 1. && u.y > 0. && u.y < 1.) {
    float up = smoothstep(.9, .1, u.y);
    u.x += .0055 * up * up * sin(time * .7);
    u.y += .0016 * sin(time * 1.4 + step(.45, u.x) * 1.3) * smoothstep(.55, .2, u.y);
    float hand = smoothstep(.70, .98, u.x) * smoothstep(.42, .2, u.y);
    u += hand * vec2(.022, .010) * sin(time * 4.6) * smoothstep(-.1, .5, sin(time * .55));
    vec4 pic = texture2D(pair, u);
    // The longest waves run over their toes.
    pic *= 1. - .6 * smoothstep(0., 6., edge) * smoothstep(.835, .865, u.y);
    col = pic.rgb + col * (1. - pic.a);
  }

  // ---- three on a trunk, breathing
  vec2 b = vec2(434., 1322.);
  col *= 1. - .4 * smoothstep(1.15, .3, length((p - b - vec2(-5., 1.)) / vec2(17., 4.5)));
  vec2 f = (p - figureBox.xy) / figureBox.zw;
  if (f.x > 0. && f.x < 1. && f.y > 0. && f.y < 1.) {
    float who = floor(f.x * 3.2);
    f.y += .0042 * sin(time * (1.25 + .17 * who) + who * 2.1) * smoothstep(.55, .12, f.y);
    f.x += .0022 * sin(time * (.6 + .11 * who) + who * 1.7) * smoothstep(.5, .1, f.y);
    vec4 pic = texture2D(figure, f);
    col = pic.rgb + col * (1. - pic.a);
  }
  if (abs(p.x - b.x) < 40. && abs(p.y - b.y + 20.) < 40.) {
    vec4 g = beggar(p - b);
    col = mix(col, g.rgb, g.a);
  }

  // ---- gulls over it all, their shadows below
  float grain = noise(p * vec2(.9, .5));
  for (int i = 0; i < BIRDS; i++) {
    vec4 o = birds[i];
    vec2 r = p - o.xy;
    if (dot(r, r) > 14000.) continue;
    float c = cos(o.z), s = sin(o.z), tip;
    mat2 turn = mat2(c, -s, s, c);
    vec2 sh = turn * (r - vec2(-34., 46.)) / (o.w * .92);
    float d = gull(sh, flap[i], tip);
    col *= 1. - vec3(.34, .27, .22) * smoothstep(5., -4., d);
    vec2 l = turn * r / o.w;
    vec2 rough = l + (vec2(noise(l * .45), noise(l * .45 + 8.)) - .5) * 1.5;
    d = gull(rough, flap[i], tip);
    float streak = noise(vec2(rough.x * .9, abs(rough.y) * .16) + float(i) * 5.);
    vec3 g = mix(vec3(.98, .97, .94), vec3(.70, .77, .80), smoothstep(.1, .3, tip) * smoothstep(4., -3., rough.x - 5. * smoothstep(0., .4, tip)));
    g = mix(g, vec3(.12, .18, .22), smoothstep(.74, .84, tip + .06 * (streak - .5)));
    g = mix(g, vec3(.93, .62, .2), smoothstep(13.6, 14.6, rough.x) * step(tip, .1));
    g *= .86 + .26 * streak;
    // Thick paint: bright where it faces the light, darker on the far edge.
    float t2, up = gull(rough + turn * vec2(1.4, -1.4) / o.w, flap[i], t2) - d;
    g *= 1. + .13 * clamp(up, -1.5, 1.5);
    col = mix(col, g, smoothstep(.9, -.5, d));
  }
  gl_FragColor = vec4(col + (grain - .5) * .012, 1.);
}`;

/** Each gull crosses the card and comes back much later: from, to, seconds, head start, size, sway. */
const FLIGHTS = [
  { a: [1120, 620], b: [-120, 160], s: 27, o: 0.42, k: 1.12, w: 46 },
  { a: [1130, 690], b: [-110, 230], s: 27, o: 0.35, k: 0.92, w: 40 },
  { a: [-120, 1130], b: [1130, 330], s: 34, o: 0.72, k: 1.02, w: 70 },
  { a: [930, -120], b: [640, 1540], s: 38, o: 0.12, k: 0.96, w: 80 },
  { a: [1130, 1240], b: [420, -130], s: 31, o: 0.9, k: 0.84, w: 60 },
] as const;

/** Position, heading and size of a gull, and how far its wings are spread. */
function fly(i: number, t: number): [number, number, number, number, number] {
  const f = FLIGHTS[i];
  const at = (u: number): [number, number] => {
    const k = (((u / f.s + f.o) % 1) + 1) % 1;
    const dx = f.b[0] - f.a[0];
    const dy = f.b[1] - f.a[1];
    const len = Math.hypot(dx, dy);
    const sway = Math.sin(k * 7 + i * 2) * f.w;
    return [f.a[0] + dx * k - (dy / len) * sway, f.a[1] + dy * k + (dx / len) * sway];
  };
  const [x, y] = at(t);
  const ahead = at(t + 0.05);
  const back = Math.hypot(ahead[0] - x, ahead[1] - y) > 200; // just starting over, outside the card
  const heading = back ? 0 : Math.atan2(ahead[1] - y, ahead[0] - x);
  // A few beats, then a long glide.
  const beating = smooth(0.1, 0.5, Math.sin(t * 0.8 + i * 1.9));
  const spread = 1 - beating * (0.5 + 0.5 * Math.sin(t * (8.5 + i * 0.4)));
  return [x, y, heading, f.k, spread];
}

const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

function program(gl: WebGLRenderingContext): WebGLProgram | null {
  const p = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) console.error(gl.getShaderInfoLog(s));
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  return gl.getProgramParameter(p, gl.LINK_STATUS) ? p : null;
}

/**
 * A painted beach that has come alive: the water washes over the sand, the brush strokes flow, gulls pass. Drawn live with WebGL.
 * `still` is shown instead when the browser can't do it or the reader prefers no motion. `at` freezes one moment.
 */
export function mountShore(el: HTMLElement, still: string, layers: CardLayer[], at?: number): void {
  const root = document.createElement('div');
  root.className = 'shore';
  el.replaceChildren(root);
  const showStill = () => {
    const img = document.createElement('img');
    img.alt = '';
    img.src = still;
    root.replaceChildren(img);
  };
  const frozen = at !== undefined;
  const parts = PARTS.map((m) => layers.find((l) => l.motion === m)).filter((l) => l !== undefined);
  if (parts.length < PARTS.length || (!frozen && matchMedia('(prefers-reduced-motion: reduce)').matches)) return showStill();

  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false, preserveDrawingBuffer: frozen });
  const prog = gl && program(gl);
  if (!gl || !prog) return showStill();
  // The still fills the card until the pictures are decoded.
  if (still) showStill();
  canvas.addEventListener('webglcontextlost', () => root.isConnected && showStill());

  void Promise.all(
    parts.map(async (l) => {
      const img = new Image();
      img.src = l.src;
      await img.decode();
      return img;
    }),
  ).then((imgs) => {
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(gl.getAttribLocation(prog, 'a'), 2, gl.FLOAT, false, 0, 0);
    const loc = (n: string) => gl.getUniformLocation(prog, n);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    PARTS.forEach((n, i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, n === 'figure' || n === 'pair' || n === 'swimmer');
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, imgs[i]);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.uniform1i(loc(n), i);
      if (n !== 'field') gl.uniform4f(loc(`${n}Box`), parts[i].x, parts[i].y, parts[i].w, parts[i].h);
    });
    const [uRes, uTime, uBirds, uFlap] = ['res', 'time', 'birds', 'flap'].map(loc);

    const draw = (t: number) => {
      const w = frozen ? root.clientWidth : Math.round(Math.min(MAX_PX, root.clientWidth * devicePixelRatio)) || 1;
      if (canvas.width !== w) {
        canvas.width = w;
        canvas.height = Math.round((w * PAGE_H) / CANVAS_W);
      }
      const flock = FLIGHTS.map((_, i) => fly(i, t));
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform1f(uTime, t);
      gl.uniform4fv(uBirds, flock.flatMap((b) => b.slice(0, 4)));
      gl.uniform1fv(uFlap, flock.map((b) => b[4]));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    root.replaceChildren(canvas);
    if (frozen) return draw(at);

    born ||= performance.now();
    const tick = (now: number) => {
      // Replaced by another design or side: give the context back, browsers only allow a few.
      if (!root.isConnected) return gl.getExtension('WEBGL_lose_context')?.loseContext();
      if (!gl.isContextLost()) {
        draw(Math.max(0, (now - born) / 1000));
        requestAnimationFrame(tick);
      }
    };
    requestAnimationFrame(tick);
  }, showStill);
}
