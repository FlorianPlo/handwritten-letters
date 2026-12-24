import './flow.css';
import { CANVAS_W, PAGE_H } from './config';
import type { CardLayer, FlowPart } from './types';

/** Never drawn wider than this, so phones keep up. */
const MAX_PX = 1040;
/** Neighbours in a stream lie this far over each other and melt together there (card units). */
const OVER = 150;
/** Empty space after the last cut-out before the first one comes round again. */
const FRONT_GAP = 350;

/** Nearer things move further: `depth` per unit of push, `drift` in card units per second on their own. */
const STREAMS: { part: FlowPart; depth: number; drift: number }[] = [
  { part: 'lower', depth: 1, drift: 30 },
  { part: 'upper', depth: 0.72, drift: -36 },
  { part: 'front', depth: 1.5, drift: -54 },
];

const VERT = `
attribute vec2 a;
uniform vec4 box;
uniform float turn;
varying vec2 uv, p;
void main() {
  uv = a;
  vec2 c = (a - .5) * box.zw, m = box.xy + box.zw * .5;
  p = m + vec2(c.x * cos(turn) - c.y * sin(turn), c.x * sin(turn) + c.y * cos(turn));
  gl_Position = vec4(p.x / ${CANVAS_W / 2}. - 1., 1. - p.y / ${PAGE_H / 2}., 0., 1.);
}`;

/** Photos are only bent, smeared and lit where they meet, so faces stay as they are. */
const FRAG = `
precision highp float;
varying vec2 uv, p;
uniform sampler2D pic;
uniform vec4 box;
uniform float time, speed, edge, part;

float hash(vec2 q) { q = fract(q * vec2(.1031, .1030)); q += dot(q, q.yx + 33.33); return fract((q.x + q.y) * q.x); }
float noise(vec2 q) {
  vec2 i = floor(q), f = fract(q);
  f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.), f.x), f.y);
}

void main() {
  if (part > 1.5) { gl_FragColor = texture2D(pic, uv); return; }
  float rush = min(abs(speed) / 1600., 1.);
  float x = p.x - box.x, right = box.x + box.z - p.x;
  // Left side: melts over the neighbour. Right side: lies under the next one.
  float wl = 17. * sin(p.y * .011 + time * .5 + box.w * 3.) + 26. * (noise(vec2(p.y * .012, time * .22 + part * 9.)) - .5);
  float l = x - ${OVER / 2}. - wl;
  float al = smoothstep(-44., 44., l);
  float ab = 1., b = 999.;
  if (part < .5) {
    b = edge + 22. * sin(p.x * .0085 + time * .45) + 40. * (noise(vec2(p.x * .009 + 5., time * .2)) - .5) - p.y;
    ab = smoothstep(-52., 52., b);
    // The next one may end higher up: no corner of this one below it.
    ab *= mix(smoothstep(0., 90., right), 1., smoothstep(50., 170., b));
  }
  float a = al * ab;
  if (a < .003) discard;
  float near = max(max(smoothstep(110., 0., abs(l)), smoothstep(130., 0., abs(b))), smoothstep(${OVER}., 30., right));

  vec3 c;
  // Most of a photo is just itself; the costly part is only for the seams.
  if (near < .004) c = texture2D(pic, uv).rgb;
  else {
    vec2 bend = vec2(noise(p * .011 + vec2(0, time * .25)), noise(p * .011 + vec2(40., -time * .21))) - .5;
    vec2 at = uv + near * (46. + 90. * rush) * bend / box.zw;
    float smear = near * (10. + 150. * rush) / box.z;
    c = vec3(0);
    for (int i = 0; i < 7; i++) c += texture2D(pic, clamp(at + vec2(smear * (float(i) / 6. - .5), 0.), .002, .998)).rgb;
    c /= 7.;
  }

  // One light for all of them: warm above, cooler below.
  float low = smoothstep(420., 1150., p.y);
  c *= mix(vec3(1.05, 1., .94), vec3(.96, 1., 1.05), low);
  // A thread of fire where they touch: embers above, the blue flames of the volcano below.
  float vein = pow(4. * al * (1. - al), 5.) * ab + pow(4. * ab * (1. - ab), 5.) * al;
  float flick = vein < .004 ? 0. : smoothstep(.42, .85, noise(vec2(p.x * .012 + time * .3, p.y * .012 - time * .55)));
  vec3 fire = mix(vec3(1., .55, .16), vec3(.25, .5, 1.), low);
  gl_FragColor = vec4(c * a + fire * vein * flick * (.34 + .4 * rush), a);
}`;

// The card's movement, shared by whoever turns or swipes it (letter/main.ts) and the picture that's showing.
let push = 0;
let held = false;

/** Moves the pictures along, in card units; when let go they glide on. */
export function stirFlow(dx: number): void {
  push += dx;
}
export function holdFlow(on: boolean): void {
  held = on;
}

function program(gl: WebGLRenderingContext): WebGLProgram | null {
  const p = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(s));
    gl.attachShader(p, s);
  }
  gl.bindAttribLocation(p, 0, 'a');
  gl.linkProgram(p);
  return gl.getProgramParameter(p, gl.LINK_STATUS) ? p : null;
}

const mod = (a: number, n: number) => ((a % n) + n) % n;

/**
 * Photos in two streams that melt into each other, with cut-outs drifting past in front. Drawn live with WebGL.
 * They follow `stirFlow` and glide on. `still` is shown when the browser can't do it or the reader prefers no motion.
 * `frozen` draws one moment only.
 */
export function mountFlow(el: HTMLElement, still: string, layers: CardLayer[], frozen?: { t: number; pan: number; speed: number }): void {
  const root = document.createElement('div');
  root.className = 'flow';
  el.replaceChildren(root);
  const showStill = () => {
    const img = document.createElement('img');
    img.alt = '';
    img.src = still;
    root.replaceChildren(img);
  };
  if (!frozen && matchMedia('(prefers-reduced-motion: reduce)').matches) return showStill();

  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false, preserveDrawingBuffer: !!frozen });
  const main = gl && program(gl);
  if (!gl || !main) return showStill();
  // Seen until the pictures are decoded.
  if (still) showStill();
  canvas.addEventListener('webglcontextlost', () => root.isConnected && showStill());

  void Promise.all(
    layers.map(async (l) => {
      const img = new Image();
      img.src = l.src;
      await img.decode();
      return img;
    }),
  ).then((imgs) => {
    if (!frozen && !root.isConnected) return gl.getExtension('WEBGL_lose_context')?.loseContext();
    root.replaceChildren(canvas);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    const textures = imgs.map((img) => {
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      return tex;
    });
    const streams = STREAMS.map((s) => {
      const items = layers.map((l, i) => ({ ...l, tex: textures[i] })).filter((l) => l.motion === s.part);
      const end = Math.max(0, ...items.map((l) => l.x + l.w));
      return { ...s, items, length: Math.max(1, s.part === 'front' ? end + FRONT_GAP : end - OVER) };
    });

    const quad = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const [uBox, uTurn, uTime, uSpeed, uEdge, uPart] = ['box', 'turn', 'time', 'speed', 'edge', 'part'].map((n) => gl.getUniformLocation(main, n));

    const draw = (t: number, pan: number, speed: number) => {
      const w = Math.round(Math.min(MAX_PX, root.clientWidth * devicePixelRatio)) || 1;
      if (canvas.width !== w) {
        canvas.width = w;
        canvas.height = Math.round((w * PAGE_H) / CANVAS_W);
      }
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.useProgram(main);
      gl.bindBuffer(gl.ARRAY_BUFFER, quad);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.uniform1f(uTime, t);
      gl.uniform1f(uSpeed, speed);
      streams.forEach((s, part) => {
        // In the shader: 0 upper, 1 lower, 2 in front.
        gl.uniform1f(uPart, [1, 0, 2][part]);
        const shift = pan * s.depth + t * s.drift;
        s.items
          .flatMap((l, i) => {
            const x = mod(l.x + shift + l.w, s.length) - l.w;
            // A stream may be short enough for a picture to be on both sides at once.
            return [{ l, i, x }, { l, i, x: x + s.length }];
          })
          .filter(({ l, x }) => x < CANVAS_W + 40 && x + l.w > -40)
          .sort((a, b) => a.x - b.x)
          .forEach(({ l, i, x }) => {
            const front = s.part === 'front';
            // People standing on the lower edge only lean; the others float.
            const floats = front && l.y + l.h < PAGE_H - 40;
            const lean = Math.max(-0.09, Math.min(0.09, speed / 14000));
            gl.uniform4f(uBox, x, l.y + (floats ? 14 * Math.sin(t * 0.8 + i * 2) : front ? 4 * Math.sin(t * 1.1 + i) : 0), l.w, l.h);
            gl.uniform1f(uTurn, front ? lean + (floats ? 0.035 : 0.01) * Math.sin(t * 0.6 + i) : 0);
            // Every picture ends at its own height.
            gl.uniform1f(uEdge, l.y + l.h - 70 - 36 * (i % 3));
            gl.bindTexture(gl.TEXTURE_2D, l.tex);
            gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
          });
      });
    };
    if (frozen) return draw(frozen.t, frozen.pan, frozen.speed);

    // Tilting the phone sways them too, where the browser shares it without asking.
    let tilt = 0;
    let lean = 0;
    let rest: number | null = null;
    const onTilt = (e: DeviceOrientationEvent) => {
      if (e.gamma === null) return;
      rest = rest === null ? e.gamma : rest + (e.gamma - rest) * 0.01;
      tilt = Math.max(-25, Math.min(25, e.gamma - rest)) * 9;
    };
    window.addEventListener('deviceorientation', onTilt);

    push = 0;
    let pan = 0;
    let speed = 0;
    let time = 0;
    let last = performance.now();
    const tick = (now: number) => {
      // Replaced by another design or side: give the context back, browsers only allow a few.
      if (!root.isConnected || gl.isContextLost()) {
        window.removeEventListener('deviceorientation', onTilt);
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return;
      }
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;
      time += dt;
      if (held || push) {
        pan += push;
        speed += (push / dt - speed) * (1 - Math.exp(-dt * 18));
        push = 0;
      } else {
        pan += speed * dt;
        speed *= Math.exp(-dt * 1.7);
      }
      speed = Math.max(-3200, Math.min(3200, speed));
      lean += (tilt - lean) * (1 - Math.exp(-dt * 5));
      draw(time, pan + lean, speed);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, showStill);
}
