import './molten.css';
import { CANVAS_W, PAGE_H } from './config';
import type { CardLayer } from './types';

/** Never drawn wider than this, so phones keep up. */
const MAX_PX = 800;
/** When the front first appeared: the strands reach out once, not after every undo in the editor. */
let born = 0;

const VERT = 'attribute vec2 a; void main() { gl_Position = vec4(a, 0., 1.); }';

/** Everything is in card units (1000 x 1414, y down). `field` holds outlines as distances (friends in the photo, the two figures) and where an arm turns to light. */
const FRAG = `
precision highp float;
uniform vec2 res;
uniform float time, grow;
uniform sampler2D photo, figure, field;
uniform vec4 photoBox, figureBox;

float hash2(vec2 p) { p = fract(p * vec2(.1031, .1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(hash2(i), hash2(i + vec2(1, 0)), f.x), mix(hash2(i + vec2(0, 1)), hash2(i + 1.), f.x), f.y);
}
float smin(float a, float b, float k) { float h = max(k - abs(a - b), 0.) / k; return min(a, b) - h * h * k * .25; }

vec3 heat(float h) {
  vec3 c = mix(vec3(.012, .003, .002), vec3(.22, .025, .004), smoothstep(0., .22, h));
  c = mix(c, vec3(.74, .17, .005), smoothstep(.15, .5, h));
  c = mix(c, vec3(1., .5, .03), smoothstep(.42, .8, h));
  return mix(c, vec3(1., .78, .2), smoothstep(.75, 1.1, h));
}

/** A strand pulled out between two bodies: wide where it leaves them, thin in the middle. */
float strand(vec2 p, vec2 a, vec2 b, float sag, float bend, float thin, float wide, float seed) {
  float t = (p.x - a.x) / (b.x - a.x);
  float u = clamp(t, 0., 1.), e = abs(2. * u - 1.), arch = 4. * u * (1. - u);
  float y = mix(a.y, b.y, u) + sag * arch + bend * sin(u * 6.283)
    + arch * (7. * sin(time * .7 + seed) + 4. * sin(u * 9. - time * 1.1 + seed * 2.));
  float w = thin + wide * e * e * e * e;
  float d = max(abs(p.y - y) - w, 0.);
  float out_ = max(max(a.x - p.x, p.x - b.x), 0.);
  d = length(vec2(d, out_ * .6));
  float reach = smoothstep(0., .12, grow * .64 - min(u, 1. - u));
  // Light runs along it, both ways.
  float pulse = .82 + .3 * pow(.5 + .5 * sin(u * 7. - time * 1.5 + seed), 6.) + .3 * pow(.5 + .5 * sin(u * 7. + time * 1.2 + seed), 6.);
  return reach * pulse * (.8 * exp(-d / 7.) + .22 * exp(-d / 26.)) * smoothstep(0., .1, u + .06) * smoothstep(0., .1, 1.06 - u);
}

/** Where the one stream runs, and how wide it is: a wide sheet that narrows, then spreads into the strands. */
const float POOL = 1120.;
float streamX(float y) { return 470. + 26. * sin(y * .007 - time * .16) + 9. * sin(y * .016 - time * .27); }
float streamW(float y, float base) {
  return 13. + 3. * sin(y * .02 - time * .8) + 175. * exp(-max(y - base + 40., 0.) / 74.) + 70. * exp(-max(POOL - y, 0.) / 20.);
}

/** Distance to the molten sheet: long, slow waves and one stream, no separate drips. */
float melt(vec2 p, float base) {
  float a = p.x * .0072 + time * .13, b = p.x * .0131 - time * .19 + 1.7;
  float swell = .45 + .55 * grow;
  float edge = base + swell * (34. * sin(a) + 17. * sin(b));
  float slope = swell * (34. * .0072 * cos(a) + 17. * .0131 * cos(b));
  // Two soft tongues at the sides, breathing.
  float l = (p.x - 128. - 14. * sin(time * .17)) / 74., q = (p.x - 838. + 16. * sin(time * .14)) / 92.;
  float lh = swell * (88. + 22. * sin(time * .31)) * exp(-l * l), qh = swell * (64. + 20. * sin(time * .26 + 2.)) * exp(-q * q);
  edge += lh + qh;
  slope += -2. * l / 74. * lh - 2. * q / 92. * qh;
  float d = (p.y - edge) / sqrt(1. + slope * slope);
  float w = streamW(p.y, base), dw = (streamW(p.y + 2., base) - w) * .5;
  float s = (abs(p.x - streamX(p.y)) - w) / sqrt(1. + dw * dw);
  float tip = mix(base, POOL + 6., grow);
  return smin(d, max(s, p.y - tip), 70.);
}

/** Folds of light that follow the liquid down into the stream. */
float silk(vec2 p, float base) {
  float w = streamW(p.y, base);
  float u = (p.x - streamX(p.y)) / (w + 130. * smoothstep(base + 190., base, p.y));
  float n = noise(vec2(u * 1.6 + 7., p.y * .005 - time * .16)) + .5 * noise(vec2(u * 3.1, p.y * .009 - time * .27));
  float fold = .5 + .5 * sin(u * 3.4 + n * 7.5 + time * .12);
  float fine = .5 + .5 * sin(u * 7.5 - n * 9. + time * .2);
  return .72 * fold * fold + .28 * fine * fold;
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, res.y - gl_FragCoord.y) / res * vec2(${CANVAS_W}., ${PAGE_H}.);
  vec3 dist = (texture2D(field, p / vec2(${CANVAS_W}., ${PAGE_H}.)).rgb * 255. - 128.);
  float breathe = .9 + .1 * sin(time * .9);

  // ---- below: two friends and what holds them together
  float link = 0.;
  if (p.y > 960. && p.x > 150. && p.x < 850.) {
    if (p.y < 1320.) link += strand(p, vec2(235, 1078), vec2(752, 1060), 54., 0., 3.5, 15., 0.)
      + strand(p, vec2(235, 1158), vec2(790, 1150), -8., 0., 3.5, 24., 2.1);
    if (p.y > 1090.) link += .5 * strand(p, vec2(230, 1275), vec2(790, 1240), 34., 16., 1.5, 18., 4.3);
  }
  float h = link + (.5 * exp(-max(dist.g, 0.) / 9.) + .2 * exp(-max(dist.g, 0.) / 34.)) * breathe;
  h += .16 * exp(-pow((p.y - 1356.) / 16., 2.)) * (exp(-pow((p.x - 212.) / 90., 2.)) + exp(-pow((p.x - 805.) / 90., 2.)));

  // ---- above: the photo, melting
  float base = photoBox.w * .92;
  float m = p.y < base - 110. ? p.y - base : p.y > 1240. ? 400. : melt(p, base);
  h += (.42 * exp(-max(m, 0.) / 11.) + .2 * exp(-max(m, 0.) / 46.)) * breathe;
  h = 1.12 * (1. - exp(-1.35 * h));
  float grain = hash2(gl_FragCoord.xy + floor(time * 12.) * 17.) - .5;
  vec3 col = heat(h + grain * .13 * smoothstep(.02, .3, h));

  // The liquid: silky, brightest along its folds, darker towards the edge like something round.
  float body = clamp(-m / 26., 0., 1.);
  float glow = 0.;
  if (m < 2.) glow = .3 + .82 * silk(p, base) * (.55 + .45 * body) + .22 * (1. - body) + .5 * smoothstep(POOL - 90., POOL, p.y);
  // It pours into the strands without an edge.
  if (m < 2.) col = mix(col, mix(heat(glow + grain * .05), max(col, heat(glow)), smoothstep(POOL - 60., POOL - 10., p.y)), smoothstep(1.5, -1.5, m) * smoothstep(POOL + 6., POOL - 26., p.y));

  // The figures stand in front, lit from between them.
  vec2 fuv = (p - figureBox.xy) / figureBox.zw;
  if (fuv.x > 0. && fuv.x < 1. && fuv.y > 0. && fuv.y < 1.) {
    vec4 f = texture2D(figure, fuv);
    vec3 pic = f.rgb;
    float left = step(fuv.x, .5);
    vec3 lit = mix(pic * vec3(1.1, .87, .68), pow(pic, vec3(.95)) * vec3(1.5, 1.12, .86), left);
    float toward = left > .5 ? smoothstep(110., 300., p.x) : smoothstep(930., 740., p.x);
    float arm = dist.b / 255. + .5019;
    lit += heat(.95) * (.7 * exp(-abs(dist.g) / 4.) * step(arm, .03) + .2 * exp(min(dist.g, 0.) / 18.)) * (.35 + .8 * toward) * breathe;
    // One arm becomes the connection.
    lit = mix(lit, heat(.98 + .1 * sin(p.x * .05 + time * 1.4) + grain * .1), smoothstep(.0, .9, arm + .25 * (noise(p * .07 + time * .2) - .5) * step(.02, arm)));
    col = mix(col, lit, f.a * mix(smoothstep(1.5, -1.5, dist.g), smoothstep(1., .45, arm), step(.03, arm)));
  }

  if (m < 2. && p.y < photoBox.w) {
    // Below the hands the picture is pulled down like something soft.
    float soft = photoBox.w * .76, over = max(p.y - soft, 0.), room = photoBox.w - soft;
    vec2 q = vec2(p.x + (noise(vec2(p.x * .018, p.y * .006 - time * .12)) - .5) * min(over, 160.) * .5, min(p.y, soft) + room * .98 * (1. - exp(-over / room)));
    vec3 pic = texture2D(photo, (q - photoBox.xy) / photoBox.zw).rgb;
    float who = smoothstep(2., -2., dist.r);
    float lum = dot(pic, vec3(.3, .59, .11));
    // The room sinks into embers, the three friends keep their colours.
    vec3 room_ = mix(pic * vec3(.62, .42, .3), heat(lum * .8), .5);
    vec3 top = mix(room_, pic * vec3(1.1, 1.0, .9), who);
    float upper = smoothstep(photoBox.w * .86, photoBox.w * .66, p.y);
    float bond = 0.;
    if (p.y > 330. && p.y < 660. && who < 1.) {
      if (p.x < 640.) bond = strand(p, vec2(262, 500), vec2(600, 480), 22., 0., 2.5, 13., 1.)
        + strand(p, vec2(320, 545), vec2(585, 535), -14., 0., 2.5, 11., 3.);
      else bond = strand(p, vec2(690, 395), vec2(800, 400), 20., 0., 2.5, 14., 5.)
        + strand(p, vec2(790, 500), vec2(905, 540), 8., 0., 2.5, 14., 2.);
    }
    float rim = (.62 * exp(-max(dist.r, 0.) / 6.) + .3 * exp(-max(dist.r, 0.) / 30.)) * breathe;
    float g = 1.12 * (1. - exp(-1.35 * (rim + bond) * upper)) * (1. - who);
    top = mix(top, heat(g + grain * .13 * g), smoothstep(.1, .75, g));
    top += heat(.9) * exp(-abs(dist.r) / 2.5) * who * .55 * upper * grow;
    top *= smoothstep(-160., 130., p.y);
    // The liquid rises in front of the table in slow tongues and takes over; cooler where it starts.
    float rise = noise(vec2(p.x * .006 + 3., time * .11)) * 60. + noise(vec2(p.x * .014, time * .17 + 9.)) * 26.;
    float k = smoothstep(photoBox.w * .84, photoBox.w * .96, p.y + rise * .8 - 20.);
    k = max(k, smoothstep(-34., 0., m));
    float lum2 = lum * (1. - k);
    top = top * (1. - smoothstep(.0, .8, k)) + heat((glow + .3 * lum2 + grain * .05) * smoothstep(0., .75, k)) * smoothstep(0., .3, k);
    col = mix(col, top, smoothstep(1.5, -1.5, m));
  }
  gl_FragColor = vec4(col + grain * .018, 1.);
}`;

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
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(s));
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  return gl.getProgramParameter(p, gl.LINK_STATUS) ? p : null;
}

/**
 * A photo that melts into one stream, which feeds the glowing strands between two figures. Drawn live with WebGL.
 * `still` is shown instead when the browser can't do it or the reader prefers no motion. `at` freezes one moment.
 */
export function mountMolten(el: HTMLElement, still: string, layers: CardLayer[], at?: number): void {
  const root = document.createElement('div');
  root.className = 'molten';
  el.replaceChildren(root);
  const showStill = () => {
    const img = document.createElement('img');
    img.alt = '';
    img.src = still;
    root.replaceChildren(img);
  };
  const melt = layers.find((l) => l.motion === 'melt');
  const figure = layers.find((l) => l.motion === 'figure');
  const field = layers.find((l) => l.motion === 'field');
  const frozen = at !== undefined;
  if (!melt || !figure || !field || (!frozen && matchMedia('(prefers-reduced-motion: reduce)').matches)) return showStill();

  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false, preserveDrawingBuffer: frozen });
  const prog = gl && program(gl);
  if (!gl || !prog) return showStill();
  root.append(canvas);
  canvas.addEventListener('webglcontextlost', () => root.isConnected && showStill());

  void Promise.all(
    [melt, figure, field].map(async (l) => {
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
    const at_ = (n: string) => gl.getUniformLocation(prog, n);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    ['photo', 'figure', 'field'].forEach((n, i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, imgs[i]);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.uniform1i(at_(n), i);
    });
    gl.uniform4f(at_('photoBox'), melt.x, melt.y, melt.w, melt.h);
    gl.uniform4f(at_('figureBox'), figure.x, figure.y, figure.w, figure.h);
    const [uRes, uTime, uGrow] = ['res', 'time', 'grow'].map(at_);

    const draw = (t: number) => {
      const w = Math.round(Math.min(MAX_PX, root.clientWidth * devicePixelRatio)) || 1;
      const h = Math.round((w * PAGE_H) / CANVAS_W);
      if (frozen ? canvas.width !== root.clientWidth : canvas.width !== w) {
        canvas.width = frozen ? root.clientWidth : w;
        canvas.height = frozen ? root.clientHeight : h;
      }
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform1f(uTime, t);
      gl.uniform1f(uGrow, smooth(0.6, 4.6, t));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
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
