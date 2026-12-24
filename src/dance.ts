import { CANVAS_W, PAGE_H } from './config';
import { mountCollage } from './collage';
import type { CardLayer } from './types';

/**
 * A moodboard front with a party on top: two flowers and a pink fellow, drawn live as jointed puppets in the ink style
 * of their originals, while a real bottle (the `pour` layer) fills the orange flower's glass, which drinks it and starts over.
 * Everything is in card units (1000 x 1414, y down); the puppets use the units of the drawings they come from.
 */
type P = readonly [x: number, y: number];
type Paint = (c: CanvasRenderingContext2D) => void;

const MAX_PX = 1200;
const BEAT = 60 / 112;
/** One round: tip, pour, drink, party. */
const LOOP = BEAT * 32;
const POUR_FROM = 1.5;
const POUR_TO = 6.7;
const FALL = 0.42;
const DRINK = 7.7;
const DRUNK = 10.2;
/** Where the bottle's mouth is while pouring; its picture is made upright with the mouth on this point. */
const MOUTH: P = [668, 432];
const POUR_TILT = -2.12;
const HOLD: P = [641, 1000];
const FLOOR = 1402;

const INK = '#0d0b0a';
const EDGE = '#f8f1e6';
const PINK = '#ffb3cd';
const HUGO = '#efe17c';

const { PI, sin, cos, hypot, max, min, abs, floor } = Math;
const clamp = (v: number) => min(1, max(0, v));
const ease = (a: number, b: number, t: number) => { const u = clamp((t - a) / (b - a)); return u * u * (3 - 2 * u); };
const mix = (a: number, b: number, u: number) => a + (b - a) * u;
const mixP = (a: P, b: P, u: number): P => [mix(a[0], b[0], u), mix(a[1], b[1], u)];
const turn = (p: P, a: number): P => [p[0] * cos(a) - p[1] * sin(a), p[0] * sin(a) + p[1] * cos(a)];
const add = (a: P, b: P): P => [a[0] + b[0], a[1] + b[1]];

/** Lines are redrawn a little differently a few times a second, like drawings on paper. */
let boil = 0;
const wobble = (p: P, i: number, k = 0.35): P => [p[0] + k * sin(i * 12.99 + boil * 78.2), p[1] + k * sin(i * 39.35 + boil * 47.1)];

/** A closed outline with softened corners. */
function outline(points: readonly P[], round = 0.3): Path2D {
  const pts = points.map((p, i) => wobble(p, i));
  const path = new Path2D();
  pts.forEach((p, i) => {
    const a = mixP(p, pts[(i + pts.length - 1) % pts.length], round);
    const b = mixP(p, pts[(i + 1) % pts.length], round);
    if (i) path.lineTo(...a);
    else path.moveTo(...a);
    path.quadraticCurveTo(...p, ...b);
  });
  path.closePath();
  return path;
}

/** Points along a bendy limb of length `len` between two joints; `side` says which way it bends, `wave` 1 makes it a full S. */
function hose(a: P, b: P, len: number, side: number, wave = 0): P[] {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const d = hypot(dx, dy) || 1;
  const h = (Math.sqrt(max(0, len * len - d * d)) * 0.62 + 4) * side;
  const n: P = [(-dy / d) * h, (dx / d) * h];
  const c1 = add(mixP(a, b, 0.25), n);
  const c2 = add(mixP(a, b, 0.75), [n[0] * (1 - 2 * wave), n[1] * (1 - 2 * wave)]);
  return bezier(a, c1, c2, b);
}
function bezier(a: P, c1: P, c2: P, b: P): P[] {
  return Array.from({ length: 23 }, (_, i) => {
    const u = i / 22;
    return mixP(mixP(mixP(a, c1, u), mixP(c1, c2, u), u), mixP(mixP(c1, c2, u), mixP(c2, b, u), u), u);
  });
}
/** A tube of changing thickness along a line; `widths` are half widths, spread evenly. */
function tube(line: P[], widths: number[], capped = true): Path2D {
  const left: P[] = [];
  const right: P[] = [];
  const last = line.length - 1;
  let end = 0;
  line.forEach((p, i) => {
    const q = line[min(last, i + 1)];
    const o = line[max(0, i - 1)];
    const a = Math.atan2(q[1] - o[1], q[0] - o[0]);
    const f = (i / last) * (widths.length - 1);
    const w = mix(widths[floor(f)], widths[min(widths.length - 1, floor(f) + 1)], f % 1);
    left.push([p[0] - sin(a) * w, p[1] + cos(a) * w]);
    right.push([p[0] + sin(a) * w, p[1] - cos(a) * w]);
    end = a;
  });
  const path = new Path2D();
  left.forEach((p, i) => (i ? path.lineTo(...p) : path.moveTo(...p)));
  if (capped) path.arc(...line[last], widths[widths.length - 1], end + PI / 2, end - PI / 2, true);
  right.reverse().forEach((p) => path.lineTo(...p));
  path.closePath();
  return path;
}
const disc = (x: number, y: number, rx: number, ry = rx, a = 0) => { const p = new Path2D(); p.ellipse(x, y, rx, ry, a, 0, 2 * PI); return p; };

/** Runs a drawing twice: first as a light paper edge around everything, then for real. */
class Pen {
  edge = false;
  constructor(readonly c: CanvasRenderingContext2D) {}
  sticker(draw: () => void): void {
    for (const e of [true, false]) { this.edge = e; draw(); }
  }
  shape(path: Path2D, fill: string, line = 5): void {
    const { c } = this;
    c.lineJoin = c.lineCap = 'round';
    c.strokeStyle = this.edge ? EDGE : INK;
    c.lineWidth = this.edge ? line + 6 : line;
    if (line || this.edge) c.stroke(path);
    if (this.edge) return;
    c.fillStyle = fill;
    c.fill(path);
  }
  /** Colour without a line, to join parts of one body. */
  fill(path: Path2D, fill: string): void {
    if (this.edge) return;
    this.c.fillStyle = fill;
    this.c.fill(path);
  }
  line(path: Path2D, w = 3, color = INK): void {
    if (this.edge) return;
    this.c.strokeStyle = color;
    this.c.lineWidth = w;
    this.c.lineCap = 'round';
    this.c.stroke(path);
  }
  at(p: P, a: number, sx: number, sy: number, draw: Paint): void {
    this.c.save();
    this.c.translate(...p);
    this.c.rotate(a);
    this.c.scale(sx, sy);
    draw(this.c);
    this.c.restore();
  }
}

// ---- shoes, traced from the drawings: ankle at 0,0, standing flat, toes to the right ----
const from = (o: P, tilt: number, flip: number, pts: number[]): P[] => {
  const out: P[] = [];
  for (let i = 0; i < pts.length; i += 2) { const q = turn([pts[i] - o[0], pts[i + 1] - o[1]], tilt); out.push([q[0] * flip, q[1]]); }
  return out;
};
const clog = (...p: number[]) => from([312, 468], 0.56, 1, p);
const CLOG_FOOT = clog(305, 459, 315, 463, 325, 455, 340, 452, 358, 456, 362, 468, 345, 471, 330, 480, 318, 491, 306, 481, 299, 468);
const CLOG_SOLE = clog(320, 490, 332, 479, 346, 471, 365, 469, 381, 462, 399, 451, 407, 459, 401, 466, 376, 481, 355, 479, 345, 482, 341, 490, 346, 495, 360, 495, 353, 500, 333, 512, 331, 498);
const CLOG_STRAP = clog(359, 457, 371, 457, 372, 468, 359, 470);
const CLOG_TOES = clog(371, 458, 393, 447, 399, 451, 381, 463, 372, 466);
const BOOT = from([125, 319.5], 0.52, -1, [117, 319, 128, 318, 137, 332, 158, 329, 170, 335, 177, 343, 151, 377, 151, 347, 140, 363, 141, 378, 145, 393, 123, 406, 108, 407, 101, 397, 112, 380, 128, 365, 129, 346]);

const GREEN = '#36a97c';
const MOSS = '#35835f';

function clogShoe(pen: Pen, p: P, a: number, flip: number): void {
  pen.at(p, a, flip, 1, () => {
    pen.shape(outline(CLOG_TOES), MOSS);
    pen.shape(outline(CLOG_FOOT), GREEN);
    pen.shape(outline(CLOG_SOLE, 0.2), '#9c74a9');
    pen.shape(outline(CLOG_STRAP), '#9c74a9');
  });
}

const smile = (x: number, y: number, r: number, open: number) => {
  const p = new Path2D();
  p.moveTo(x - r, y);
  p.quadraticCurveTo(x, y + r * (1.5 + open), x + r, y);
  return p;
};

interface Beat { b: number; /** 0..1 how wild */ wild: number; }

/** Lifts and lands once per step; `right` and `left` take turns. */
function steps(b: number): { right: number; left: number; bounce: number; lean: number } {
  const p = (((b / 2) % 2) + 2) % 2;
  const hop = (u: number) => (u > 0 && u < 1 ? sin(PI * ease(0, 1, u)) : 0);
  return { right: hop(p), left: hop(p - 1), bounce: abs(sin(PI * b)), lean: sin((PI * b) / 2) };
}

function orangeFlower(pen: Pen, { b, wild }: Beat, x: number, S: number, hand: P, sip: number): void {
  const s = steps(b);
  const spin = ease(24, 28, b) * 2 * PI;
  const jump = max(0, sin(PI * ease(28, 30, b))) * 26;
  const kick = mix(0.55, 1, wild);
  const hip: P = [-10 * s.lean, -188 + 9 * s.bounce - jump];
  const head: P = add(hip, [26 - 10 * s.lean, -112 + 5 * s.bounce]);
  const chest = mixP(hip, head, 0.55);
  const local: P = [(hand[0] - x) / S, (hand[1] - FLOOR) / S];
  const plantR: P = [14, -46 - jump];
  const plantL: P = [-34, -46 - jump];
  const footR = add(plantR, [118 * s.right * kick, -92 * s.right * kick]);
  const footL = add(plantL, [-92 * s.left * kick, -84 * s.left * kick]);
  const wave = sin(PI * b);
  const palm = add(chest, [-96 + 14 * wave + 10 * s.lean, -88 - 26 * sin((PI * b) / 2 + 0.8)]);

  pen.at([x, FLOOR], 0, S, S, () => pen.sticker(() => {
    const leg = [6, 5, 4.6, 5, 6];
    pen.shape(tube(hose(chest, palm, 146, 1), [4, 4, 4, 4.5, 5, 9.5, 8, 4, 3]), GREEN);
    pen.shape(tube(hose(hip, footL, 150, 1, 0.75 * (1 - s.left)), leg), GREEN);
    pen.shape(tube(hose(hip, footR, 150, -1, 0.75 * (1 - s.right)), leg), GREEN);
    clogShoe(pen, footL, 0.95 * s.left * kick, -1);
    clogShoe(pen, footR, -0.95 * s.right * kick, 1);
    pen.fill(disc(...footL, 6), GREEN);
    pen.fill(disc(...footR, 6), GREEN);
    pen.shape(tube(bezier(hip, add(hip, [-6, -30]), add(head, [-26, 40]), head), [6.5, 5.5, 5]), GREEN);
    pen.fill(disc(hip[0], hip[1], 5.6), GREEN);
    pen.shape(tube(hose(chest, local, 128, -1), [4, 4, 4, 4.5]), GREEN);

    pen.at(head, 0.12 * s.lean + spin, 1, 1, () => {
      const petals = Array.from({ length: 10 }, (_, i) => {
        const a = (i / 10) * 2 * PI + 0.05 * sin(PI * b + i * 1.9);
        const len = 72 + 5 * sin(i * 4.3) + 4 * sin(PI * b * 2 + i * 0.63);
        return outline(([[8, -5], [len * 0.55, -10.5], [len - 7, -12], [len, -5], [len, 5], [len - 7, 12], [len * 0.55, 10.5], [8, 5]] as P[]).map((q) => turn(q, a)), 0.42);
      });
      if (pen.edge) petals.forEach((p) => pen.shape(p, ''));
      else {
        petals.forEach((p) => pen.line(p, 5.5));
        petals.forEach((p) => pen.fill(p, '#e8602c'));
      }
    });
    pen.at(head, 0.16 * s.lean, 1, 1, () => {
      pen.shape(disc(0, 0, 19.5), '#f3ad4b', 4.5);
      const happy = sip > 0.4 || b % 8 > 7.7;
      for (const ex of [-5.5, 3.5]) {
        if (happy) { const e = new Path2D(); e.arc(ex, -5, 2.8, PI * 1.05, PI * 1.95); pen.line(e, 2.2); }
        else pen.fill(disc(ex, -6.5, 2.1), INK);
      }
      if (sip > 0.4) pen.fill(disc(4, 6, 3.6), INK);
      else pen.line(smile(-0.5, 2, 12, 0.2 * s.bounce), 2.8);
    });
  }));
}

function daisy(pen: Pen, { b, wild }: Beat, x: number, S: number): void {
  const s = steps(b + 1);
  const jump = max(0, sin(PI * ease(29, 31, b))) * 30;
  const k = mix(0.75, 1, wild);
  const hip: P = [9 * s.lean, -166 + 11 * s.bounce - jump];
  const head = add(hip, [-14 + 12 * s.lean, -84 + 6 * s.bounce]);
  const footR = add([36, -64 - jump], [46 * s.right * k, -58 * s.right * k]);
  const footL = add([-40, -64 - jump], [-40 * s.left * k, -62 * s.left * k]);
  const shake = sin(PI * 2 * b);
  const grip = add(head, [-78 + 8 * s.lean, -76 - 10 * shake]);
  const palm = add(head, [102 + 8 * shake, -52 - 26 * sin((PI * b) / 2)]);

  pen.at([x, FLOOR], 0, S, S, () => pen.sticker(() => {
    const leg = [6, 6, 7, 7.5, 6, 5];
    // The hand curls over at the end.
    const arm = hose(add(head, [22, 24]), palm, 150, -1);
    const curl = bezier(palm, add(palm, [4, -16]), add(palm, [-2 + 6 * shake, -30]), add(palm, [-17, -24 + 4 * shake]));
    pen.shape(tube([...arm, ...curl.slice(1)], [4.5, 4.5, 4.5, 4.5, 5, 8.5, 7, 5, 1.5]), MOSS);
    pen.shape(tube(hose(add(head, [-30, 0]), grip, 92, 1), [4.5, 4.5, 4.5, 4.5]), MOSS);
    for (const [foot, lift, flip] of [[footR, s.right, 1], [footL, s.left, -1]] as const) {
      pen.shape(tube(hose(hip, foot, 112, -flip, 0.45 * (1 - lift)), leg), MOSS);
      pen.at(foot, flip * 0.75 * lift * k, flip, 1, () => pen.shape(outline(BOOT, 0.25), '#4a7deb'));
    }
    pen.shape(tube(bezier(hip, add(hip, [2, -20]), add(head, [16, 40]), head), [6.5, 5.5, 5]), MOSS);
    pen.fill(disc(...hip, 5.4), MOSS);

    pen.at(grip, 0.12 + 0.2 * shake, 1, 1, () => {
      pen.shape(outline([[-7, 26], [-9, 0], [-7, -20], [-3, -34], [-4, -62], [5, -62], [4, -34], [8, -20], [10, 0], [8, 26]], 0.2), '#ff808b');
      pen.shape(outline([[-7, 18], [8, 18], [8, 27], [-7, 27]], 0.3), '#c4161f', 4);
      pen.shape(outline([[-12, -4], [-2, -13], [12, -9], [16, 2], [10, 9], [-10, 8]], 0.42), MOSS);
    });

    pen.at(head, -0.12 + 0.13 * s.lean, 1, 1, () => {
      const petals = Array.from({ length: 8 }, (_, i) => (i / 8) * 2 * PI + b * 0.12).sort((p, q) => sin(p) - sin(q));
      for (const a of petals) {
        const r = 1 + 0.05 * sin(PI * b * 2 + a * 2);
        pen.shape(disc(cos(a) * 40 * r, sin(a) * 23 * r, 22, 14.5, Math.atan2(sin(a) * 0.55, cos(a))), '#fff', 4.5);
      }
      pen.shape(disc(0, -1, 22, 13.5, -0.1), '#f7a644', 4.5);
      if (b % 6 > 5.75) { const e = new Path2D(); e.moveTo(-9, -5); e.lineTo(-4, -5); e.moveTo(4, -6); e.lineTo(9, -6); pen.line(e, 2.2); }
      else { pen.fill(disc(-6, -5, 2), INK); pen.fill(disc(5, -6, 2), INK); }
      pen.line(smile(-0.5, 0, 11, -0.4), 2.6);
    });
  }));
}

/** The magic poster's dancer, in the poster's own pixels. */
function pinkFellow(c: CanvasRenderingContext2D, b: number): void {
  const sway = sin((PI * b) / 2);
  const bounce = abs(sin(PI * b));
  const hip: P = [492 + 20 * sway, 508 + 12 * bounce];
  const head: P = [424 - 26 * sway, 352 + 14 * bounce];
  const belly = mixP(hip, head, 0.45);
  const wave = sin(PI * b);
  const handL: P = [352 + 22 * wave - 16 * sway, 214 + 22 * sway];
  const handR: P = [634 - 6 * wave, 324 - 60 * sway + 14 * wave];
  const stepL = max(0, sway) * 26;
  const stepR = max(0, -sway) * 34;
  const footL: P = [300, 672 - stepL];
  const footR: P = [560, 682 - stepR];
  const part = (p: Path2D) => { c.fillStyle = PINK; c.fill(p); };
  part(tube(bezier(head, mixP(head, belly, 0.4), add(belly, [-6, 0]), hip), [79, 84, 90, 88, 74]));
  part(disc(...head, 80, 79));
  part(disc(hip[0] + 4, hip[1] - 4, 92, 78, 0.35));
  part(tube(bezier(add(head, [-14, 92]), add(head, [-104, 40]), add(handL, [-44, 92]), handL), [56, 48, 34, 24, 18, 15, 12, 11]));
  part(tube(bezier(add(belly, [14, -4]), add(belly, [84, -2]), add(handR, [-70, 40]), handR), [66, 52, 34, 22, 17, 13, 10]));
  part(tube(bezier(add(hip, [-34, 14]), add(hip, [-64, 60]), add(footL, [70, -56]), footL), [58, 40, 30, 23, 17, 13]));
  part(tube(bezier(add(hip, [40, 6]), add(hip, [84, 58]), add(footR, [14, -70]), footR), [56, 40, 28, 21, 17, 14]));
  for (const [p, a] of [[footL, 0.1], [footR, 0.12]] as const) {
    part(disc(p[0] - (p === footL ? 6 : -4), p[1] + 5, 22, 10, a));
    for (let i = 0; i < 3; i++) part(disc(p[0] + (p === footL ? -24 : 10) + i * 7, p[1] + 9 - (p === footL ? 6 - i * 2 : i * 2), 5));
  }
  for (const [p, a] of [[handL, -1.1], [handR, -0.2]] as const) for (let i = -1; i < 2; i++) part(disc(p[0] + cos(a + i * 0.8) * 10, p[1] + sin(a + i * 0.8) * 10, 5.5));
  const tilt = 0.42 - 0.2 * sway;
  c.save();
  c.translate(head[0] + 18, head[1] - 34);
  c.rotate(tilt);
  c.fillStyle = c.strokeStyle = '#171516';
  if (b % 7 > 6.75) { c.fillRect(-42, -1, 11, 3); c.fillRect(32, -1, 11, 3); }
  else { c.fill(disc(-37, 0, 5)); c.fill(disc(37, 0, 5)); }
  c.lineWidth = 4.5;
  c.lineCap = 'round';
  c.beginPath();
  c.moveTo(-16, 9);
  c.quadraticCurveTo(0, 10 + 9 * bounce, 16, 9);
  c.stroke();
  c.restore();
}

/** [x, y, size]; the small ones are dots. */
const STARS = [[219, 271, 11], [200, 321, 11], [206, 391, 12], [182, 257, 4], [169, 296, 4], [207, 291, 3], [165, 340, 3], [198, 357, 4], [231, 367, 3], [253, 452, 5], [543, 182, 13], [623, 479, 16], [644, 440, 7], [591, 441, 3], [660, 500, 4], [638, 539, 8]];
function stars(c: CanvasRenderingContext2D, t: number): void {
  c.fillStyle = '#fbf6e8';
  STARS.forEach(([x, y, r], i) => {
    const k = r * (0.72 + 0.45 * sin(t * 2.6 + i * 2.1));
    c.beginPath();
    for (let j = 0; j < 8; j++) { const a = (j * PI) / 4 + 0.15 * sin(t + i); const q = j % 2 ? k * 0.3 : k; c.lineTo(x + cos(a) * q, y + sin(a) * q); }
    c.fill();
  });
}

const DROP: P[] = [[0, -9], [5, 1], [3, 6], [-3, 6], [-5, 1]];

/** The glass, held by the stem at `hand`. */
function glass(pen: Pen, hand: P, tilt: number, level: number, t: number): void {
  const { c } = pen;
  const bowl = () => {
    const p = new Path2D();
    p.moveTo(-29, -104);
    p.bezierCurveTo(-44, -66, -36, -26, 0, -24);
    p.bezierCurveTo(36, -26, 44, -66, 29, -104);
    return p;
  };
  pen.at(hand, tilt, 1, 1, () => pen.sticker(() => {
    pen.shape(tube([[0, -24], [0, 10], [0, 36]], [3, 2.5, 3], false), '#fff', 5);
    pen.shape(disc(0, 38, 24, 5.5), '#fff', 5);
    const shut = bowl();
    shut.closePath();
    if (pen.edge) return pen.shape(shut, '', 6);
    pen.fill(shut, 'rgba(255,255,255,.5)');
    c.save();
    c.clip(shut);
    // The drink stays level however the glass is held.
    c.rotate(-tilt);
    const reach = mix(64, 104, cos(tilt));
    const top = -24 - level * (reach - 24 - 12);
    if (level > 0.02) {
      const w = new Path2D();
      w.moveTo(-120, 60);
      for (let x = -120; x <= 120; x += 8) w.lineTo(x, top + 2.2 * sin(x * 0.12 + t * 7));
      w.lineTo(120, 60);
      w.closePath();
      pen.fill(w, HUGO);
      pen.line(w, 3.5);
      const deep = -28 - top;
      for (let i = 0; i < 7; i++) {
        const u = (t * (0.5 + 0.07 * i) + i * 0.37) % 1;
        if (deep > 8) pen.line(disc(-20 + i * 7 + 2 * sin(t * 4 + i), -28 - u * (deep - 5), 1.4 + (i % 3) * 0.7), 1.6, '#fffbe0');
      }
    }
    c.restore();
    if (level > 0.12) {
      // Lime and mint float on top.
      c.save();
      c.clip(shut);
      pen.at([11, -34 - level * 48], 0.3 + 0.08 * sin(t * 2), 1, 1, () => {
        pen.shape(disc(0, 0, 13), '#7dbb42', 3);
        pen.fill(disc(0, 0, 9.5), '#dcec9a');
        for (let i = 0; i < 3; i++) { const l = new Path2D(); l.moveTo(...turn([-9, 0], i * 1.05)); l.lineTo(...turn([9, 0], i * 1.05)); pen.line(l, 1.8, '#7dbb42'); }
      });
      for (const [mx, a] of [[-14, -0.7], [-6, 0.5]] as const) pen.at([mx, -36 - level * 50], a, 1, 1, () => pen.shape(outline([[0, -13], [6, -4], [5, 5], [0, 9], [-5, 5], [-6, -4]], 0.4), GREEN, 3));
      c.restore();
    }
    pen.line(bowl(), 5);
    pen.line(disc(0, -104, 29, 5), 4);
    const shine = new Path2D();
    shine.moveTo(-28, -80);
    shine.quadraticCurveTo(-32, -60, -25, -46);
    pen.line(shine, 4, '#fff');
    pen.shape(outline([[-15, -12], [-4, -20], [12, -17], [17, -6], [11, 6], [-12, 6]], 0.42), GREEN, 6);
  }));
}

function draw(c: CanvasRenderingContext2D, bottle: HTMLImageElement, box: CardLayer, time: number): void {
  const t = time % LOOP;
  const b = t / BEAT;
  boil = floor(time * 7) % 97;
  const pen = new Pen(c);

  c.save();
  c.beginPath();
  c.rect(0, 946, 360, 468);
  c.clip();
  c.translate(0, 955);
  c.scale(360 / 736, 360 / 736);
  stars(c, time);
  pinkFellow(c, b);
  c.restore();

  const tip = ease(0.1, POUR_FROM, t) * (1 - ease(POUR_TO, POUR_TO + 1.3, t));
  const raise = ease(POUR_TO + 0.5, DRINK + 0.3, t) * (1 - ease(DRUNK, DRUNK + 0.8, t));
  const sip = ease(DRINK, DRINK + 0.5, t) * (1 - ease(DRUNK - 0.2, DRUNK + 0.3, t));
  const level = ease(POUR_FROM + FALL, POUR_TO + FALL, t) * (1 - ease(DRINK + 0.5, DRUNK - 0.1, t));
  const wild = ease(DRUNK, DRUNK + 1, t) * (1 - ease(LOOP - 1, LOOP, t));

  // The stream: falls from the mouth, and its tail follows when the bottle comes back up.
  const front = clamp((t - POUR_FROM) / FALL);
  const tail = clamp((t - POUR_TO) / FALL);
  const sway: P = [4 * sin(PI * b), 4 * abs(sin(PI * b))];
  const party: P = [16 * sin((PI * b) / 2) * wild, -18 * abs(sin((PI * b) / 2)) * wild];
  const hold = add(add(HOLD, sway), party);
  if (front > tail) {
    const goal: P = [hold[0], hold[1] - 34 - level * 62];
    const line = Array.from({ length: 30 }, (_, i): P => {
      const u = mix(tail, front, i / 29);
      return [mix(MOUTH[0], goal[0], 1 - (1 - u) * (1 - u)) + 1.6 * u * sin(u * 11 - t * 13), mix(MOUTH[1], goal[1], 0.3 * u + 0.7 * u * u)];
    });
    const thick = Array.from({ length: 12 }, (_, i) => mix(10, 6.5, i / 11) + 1.3 * sin(i * 1.5 - t * 19));
    pen.sticker(() => pen.shape(tube(line, thick), HUGO, 6));
    pen.line(tube(line.slice(2, -2).map((p): P => [p[0] - 2.5, p[1]]), [0.6, 0.4]), 1.8, '#fffbe0');
  }

  // Bottle: stands on its satin, then comes down and tips over.
  const rest: P = [102, -366];
  c.save();
  c.translate(MOUTH[0] + rest[0] * (1 - tip), MOUTH[1] + rest[1] * (1 - tip) + 3 * sin(t * 2.2));
  c.rotate(mix(-0.36, POUR_TILT, tip) + 0.02 * sin(PI * b) * tip);
  c.drawImage(bottle, box.x - MOUTH[0], box.y - MOUTH[1], box.w, box.h);
  c.restore();

  daisy(pen, { b, wild }, 838, 1.34);
  // The glass goes to the face to drink (same place as `head` in orangeFlower).
  const s = steps(b);
  const S = 1.34;
  const face: P = [470 + (16 - 20 * s.lean) * S, FLOOR + (-300 + 14 * s.bounce) * S];
  const hand = mixP(hold, add(face, [128, 68]), raise);
  const tiltGlass = 0.05 * sin(PI * b) * (1 - raise) - 1.02 * sip;
  orangeFlower(pen, { b, wild }, 470, S, hand, sip);
  glass(pen, hand, tiltGlass, level, t);

  // Splashes at the rim while it fills, and one big one when the party starts.
  const splash = front >= 1 && tail < 1 ? mix(0.5, 1.1, level) : 0;
  for (let i = 0; i < 9 && splash; i++) {
    const life = 0.62 + (i % 3) * 0.1;
    const u = ((t + i * 0.173) % life) / life;
    const dir = (i % 2 ? 1 : -1) * (14 + ((i * 37) % 30)) * splash;
    const p: P = [hold[0] + dir * (0.6 + 1.5 * u), hold[1] - 104 - 130 * splash * u * (1 - u) + 46 * u * u];
    const size = sin(PI * u) * (0.65 + (i % 3) * 0.2);
    if (size > 0.1) pen.at(p, dir * 0.02 * (1 - 2 * u), size, size, () => pen.sticker(() => pen.shape(outline(DROP, 0.4), i % 3 ? HUGO : '#f3b553', 4)));
  }
}

/** `at` freezes one moment. */
export function mountDance(el: HTMLElement, background: string, layers: CardLayer[], at?: number): void {
  const box = layers.find((l) => l.motion === 'pour');
  mountCollage(el, background, layers.filter((l) => l !== box), 'dance');
  if (!box) return;
  const root = el.firstElementChild as HTMLElement;
  const canvas = document.createElement('canvas');
  canvas.className = 'dance';
  root.insertBefore(canvas, root.querySelector('.flair'));
  const c = canvas.getContext('2d')!;
  const bottle = new Image();
  bottle.src = box.src;
  void bottle.decode().then(() => {
    const still = at ?? (matchMedia('(prefers-reduced-motion: reduce)').matches ? 5.6 : undefined);
    const frame = (time: number) => {
      const w = Math.round(min(MAX_PX, root.clientWidth * devicePixelRatio)) || 1;
      if (canvas.width !== w) { canvas.width = w; canvas.height = Math.round((w * PAGE_H) / CANVAS_W); }
      c.setTransform(w / CANVAS_W, 0, 0, w / CANVAS_W, 0, 0);
      c.clearRect(0, 0, CANVAS_W, PAGE_H);
      draw(c, bottle, box, time);
    };
    if (still !== undefined) {
      new ResizeObserver(() => frame(still)).observe(root);
      return frame(still);
    }
    let start = 0;
    const tick = (now: number) => {
      if (!root.isConnected) return;
      start ||= now;
      frame((now - start) / 1000);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, () => canvas.remove());
}
