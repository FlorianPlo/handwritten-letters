/**
 * Front-side card designs. Each is an SVG in the card's logical coordinates
 * (1000 × 1414) drawn behind the handwriting. `ink` is the colour that reads best on it.
 * Animations are SMIL inside the SVG; they're left out for thumbnails and reduced motion.
 * The middle of each card is kept calm, so there's room for a name or a few words.
 */
import { ART, artUrl } from './cards';
import { mountCollage } from './collage';
import { mountDance } from './dance';
import { mountFlow } from './flow';
import { mountMolten } from './molten';
import { mountShore } from './shore';
import { formatOf } from './format';
import type { CardFormat, Surface } from './types';

export type PresetGroup = 'love' | 'birthday' | 'wedding' | 'thinking' | 'winter' | 'simple';

/** What the write page needs to know about a design, drawn or picture. */
export interface Design {
  id: string;
  group: PresetGroup;
  ink: string;
  dark: boolean;
}

interface Preset extends Design {
  /** `h` is the card height: 1414 for portrait, 707 for landscape. */
  svg: (animated: boolean, h: number) => string;
  /** Landscape: which part of the portrait drawing to show (its top edge). Without it, `svg` draws for `h` itself. */
  cropY?: number;
}

/** Small deterministic random generator, so designs look the same everywhere. */
function rng(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

const W = 1000;
const H = 1414;
const f = (n: number) => n.toFixed(1);
const wrap = (body: string, defs = '', h = H) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${h}" preserveAspectRatio="xMidYMid slice">${defs ? `<defs>${defs}</defs>` : ''}${body}</svg>`;

// ---------------------------------------------------------------- building blocks

function snow(seed: number, count: number, color: string, animated: boolean, maxR = 5, top = 0, bottom = H): string {
  const r = rng(seed);
  let out = '';
  for (let i = 0; i < count; i++) {
    const x = r() * W;
    const y = top + r() * (bottom - top);
    const rad = 1.5 + r() * maxR;
    const dur = 16 + r() * 14;
    const drift = (r() - 0.5) * 90;
    const op = 0.35 + r() * 0.5;
    out += animated
      ? `<circle r="${f(rad)}" fill="${color}" opacity="${op.toFixed(2)}"><animateTransform attributeName="transform" type="translate" values="${f(x)} -20; ${f(x + drift)} ${H + 20}" dur="${f(dur)}s" begin="-${f(r() * dur)}s" repeatCount="indefinite"/></circle>`
      : `<circle cx="${f(x)}" cy="${f(y)}" r="${f(rad)}" fill="${color}" opacity="${op.toFixed(2)}"/>`;
  }
  return out;
}

/** A fir tree with layered, slightly drooping branches. */
function fir(x: number, base: number, h: number, color: string, snowCap?: string): string {
  const tiers = 4;
  let out = `<rect x="${f(x - h * 0.03)}" y="${f(base - h * 0.07)}" width="${f(h * 0.06)}" height="${f(h * 0.09)}" fill="#3d2b20"/>`;
  for (let i = 0; i < tiers; i++) {
    const top = base - h + (i * h * 0.85) / tiers;
    const bottom = top + h * 0.36;
    const half = h * (0.12 + i * 0.075);
    out += `<path d="M${f(x)} ${f(top)} Q${f(x + half * 0.5)} ${f(bottom - h * 0.12)} ${f(x + half)} ${f(bottom)} Q${f(x)} ${f(bottom - h * 0.05)} ${f(x - half)} ${f(bottom)} Q${f(x - half * 0.5)} ${f(bottom - h * 0.12)} ${f(x)} ${f(top)}Z" fill="${color}"/>`;
    if (snowCap)
      out += `<path d="M${f(x - half * 0.85)} ${f(bottom - 2)} Q${f(x)} ${f(bottom - h * 0.09)} ${f(x + half * 0.85)} ${f(bottom - 2)} Q${f(x)} ${f(bottom - h * 0.055)} ${f(x - half * 0.85)} ${f(bottom - 2)}Z" fill="${snowCap}" opacity="0.9"/>`;
  }
  return out;
}

function star5(cx: number, cy: number, r: number, fill: string, extra = ''): string {
  let d = '';
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? r * 0.45 : r;
    d += `${i ? 'L' : 'M'}${f(cx + rr * Math.cos(a))} ${f(cy + rr * Math.sin(a))}`;
  }
  return `<path d="${d}Z" fill="${fill}" ${extra}/>`;
}

function sparkle(cx: number, cy: number, r: number, fill: string, animated: boolean, dur: number, delay: number): string {
  const d = `M${cx} ${cy - r} Q${cx} ${cy} ${cx + r} ${cy} Q${cx} ${cy} ${cx} ${cy + r} Q${cx} ${cy} ${cx - r} ${cy} Q${cx} ${cy} ${cx} ${cy - r}Z`;
  const anim = animated
    ? `<animate attributeName="opacity" values="0.15;1;0.15" dur="${dur}s" begin="-${delay}s" repeatCount="indefinite"/>`
    : '';
  return `<path d="${d}" fill="${fill}" opacity="0.8">${anim}</path>`;
}

/** Pine branch with needles along a gentle curve from (x0,y0) to (x1,y1). */
function branch(seed: number, x0: number, y0: number, x1: number, y1: number, sag: number): string {
  const r = rng(seed);
  const mx = (x0 + x1) / 2;
  const my = (y0 + y1) / 2 + sag;
  let out = `<path d="M${x0} ${y0} Q${mx} ${my} ${x1} ${y1}" stroke="#5a3d2b" stroke-width="7" fill="none" stroke-linecap="round"/>`;
  const greens = ['#24452f', '#2e5b3c', '#3f7350', '#1d3a27'];
  for (let i = 0; i <= 60; i++) {
    const t = i / 60;
    const x = (1 - t) * (1 - t) * x0 + 2 * (1 - t) * t * mx + t * t * x1;
    const y = (1 - t) * (1 - t) * y0 + 2 * (1 - t) * t * my + t * t * y1;
    for (let k = 0; k < 3; k++) {
      const a = (r() - 0.5) * Math.PI * 1.3 + (k % 2 ? Math.PI : 0) + Math.PI / 2;
      const len = 26 + r() * 22;
      out += `<line x1="${f(x)}" y1="${f(y)}" x2="${f(x + Math.cos(a) * len)}" y2="${f(y + Math.sin(a) * len * 0.8)}" stroke="${greens[Math.floor(r() * 4)]}" stroke-width="4" stroke-linecap="round"/>`;
    }
  }
  return out;
}

/** Point on the same quadratic curve that `branch` / `bunting` use. */
function onCurve(x0: number, y0: number, x1: number, y1: number, sag: number, t: number): [number, number] {
  const mx = (x0 + x1) / 2;
  const my = (y0 + y1) / 2 + sag;
  return [(1 - t) * (1 - t) * x0 + 2 * (1 - t) * t * mx + t * t * x1, (1 - t) * (1 - t) * y0 + 2 * (1 - t) * t * my + t * t * y1];
}

function bunting(y: number, sag: number, colors: string[], count = 11): string {
  let out = `<path d="M-20 ${y} Q${W / 2} ${y + sag * 2} ${W + 20} ${y}" stroke="#6b5a48" stroke-width="3" fill="none"/>`;
  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count;
    const [x, cy] = onCurve(-20, y, W + 20, y, sag, t);
    const [xa, ya] = onCurve(-20, y, W + 20, y, sag, t - 0.035);
    const [xb, yb] = onCurve(-20, y, W + 20, y, sag, t + 0.035);
    out += `<path d="M${f(xa)} ${f(ya)} L${f(xb)} ${f(yb)} L${f(x)} ${f(cy + 95)}Z" fill="${colors[i % colors.length]}"/>`;
  }
  return out;
}

function confetti(seed: number, count: number, colors: string[], animated: boolean, top = 0, bottom = H, avoid?: [number, number, number, number]): string {
  const r = rng(seed);
  let out = '';
  for (let i = 0; i < count; i++) {
    const x = r() * W;
    const y = top + r() * (bottom - top);
    const c = colors[Math.floor(r() * colors.length)];
    const rot = r() * 360;
    const kind = r();
    const keep = r();
    // Keep the writing area calm: only a few pieces land there.
    if (avoid && x > avoid[0] && x < avoid[2] && y > avoid[1] && y < avoid[3] && keep > 0.12) continue;
    const shape =
      kind < 0.45
        ? `<rect x="-9" y="-4" width="18" height="8" rx="2" fill="${c}"/>`
        : kind < 0.8
          ? `<circle r="5.5" fill="${c}"/>`
          : `<path d="M-14 0 q 7 -10 14 0 t 14 0" stroke="${c}" stroke-width="4" fill="none" stroke-linecap="round"/>`;
    const spin = animated && i % 3 === 0
      ? `<animateTransform attributeName="transform" type="rotate" additive="sum" values="${f(rot)};${f(rot + 360)}" dur="${f(5 + r() * 6)}s" repeatCount="indefinite"/>`
      : '';
    out += `<g transform="translate(${f(x)} ${f(y)}) rotate(${f(rot)})">${shape}${spin}</g>`;
  }
  return out;
}

// ---------------------------------------------------------------- designs

const PRESETS: Preset[] = [
  {
    id: 'night',
    group: 'winter',
    ink: '#fdf6e3',
    dark: true,
    cropY: 640,
    svg: (animated) => {
      const r = rng(7);
      let stars = '';
      for (let i = 0; i < 110; i++) {
        const x = r() * W;
        const y = r() * H * 0.68;
        const rad = 0.8 + r() * 2.4;
        const twinkle = animated && i % 3 === 0;
        stars += `<circle cx="${f(x)}" cy="${f(y)}" r="${f(rad)}" fill="#fdf6e3" opacity="${(0.35 + r() * 0.55).toFixed(2)}">${
          twinkle ? `<animate attributeName="opacity" values="0.2;1;0.2" dur="${f(2 + r() * 3)}s" begin="-${f(r() * 3)}s" repeatCount="indefinite"/>` : ''
        }</circle>`;
      }
      const house = `<g transform="translate(640 1112)">
          <rect x="0" y="40" width="120" height="78" fill="#0f1a33"/>
          <path d="M-14 44 L60 -8 L134 44Z" fill="#0f1a33"/><path d="M-14 44 L60 -8 L134 44 L124 50 L60 6 L-4 50Z" fill="#eef2f8"/>
          <rect x="88" y="0" width="16" height="30" fill="#0f1a33"/>
          <rect x="24" y="62" width="26" height="24" fill="#f3c86b"><animate attributeName="opacity" values="0.85;1;0.9;1;0.85" dur="3s" repeatCount="${animated ? 'indefinite' : '0'}"/></rect>
          <rect x="70" y="62" width="26" height="24" fill="#f3c86b" opacity="0.9"/>
          <circle cx="37" cy="74" r="40" fill="#f3c86b" opacity="0.12"/>
        </g>`;
      return wrap(
        `<rect width="${W}" height="${H}" fill="url(#night-sky)"/>
        <ellipse cx="300" cy="470" rx="600" ry="120" fill="#4f7fa8" opacity="0.10" transform="rotate(-12 300 470)"/>
        ${stars}
        <circle cx="790" cy="230" r="150" fill="#f6ecc9" opacity="0.05"/>
        <circle cx="790" cy="230" r="72" fill="#f6ecc9" mask="url(#night-moon)"/>
        <path d="M0 1120 C 200 1060 420 1100 600 1140 S 880 1090 1000 1110 L1000 ${H} L0 ${H}Z" fill="#8fa3c4"/>
        ${fir(90, 1160, 210, '#0d1830')}${fir(185, 1175, 150, '#13213f')}${fir(905, 1150, 230, '#0d1830')}
        <path d="M0 1180 C 180 1150 380 1165 560 1200 S 840 1170 1000 1185 L1000 ${H} L0 ${H}Z" fill="#c9d4e6"/>
        ${house}
        <path d="M0 1250 C 220 1225 420 1240 600 1265 S 860 1245 1000 1255 L1000 ${H} L0 ${H}Z" fill="#eef2f8"/>
        ${fir(300, 1290, 120, '#13213f', '#eef2f8')}${fir(380, 1298, 90, '#13213f', '#eef2f8')}
        ${snow(11, 55, '#ffffff', animated, 3.5)}`,
        `<linearGradient id="night-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#091226"/><stop offset="0.6" stop-color="#1b2a4a"/><stop offset="1" stop-color="#34507d"/></linearGradient>
        <mask id="night-moon"><circle cx="790" cy="230" r="72" fill="#fff"/><circle cx="822" cy="208" r="62" fill="#000"/></mask>`,
      );
    },
  },
  {
    id: 'pines',
    group: 'winter',
    ink: '#1b2a4a',
    dark: false,
    cropY: 650,
    svg: (animated) =>
      wrap(
        `<rect width="${W}" height="${H}" fill="url(#pines-sky)"/>
        ${snow(3, 60, '#9fb0c8', animated, 4)}
        <g opacity="0.45">${fir(120, 1080, 260, '#9fb5a8')}${fir(260, 1070, 200, '#9fb5a8')}${fir(760, 1075, 240, '#9fb5a8')}${fir(900, 1085, 190, '#9fb5a8')}</g>
        <path d="M0 1080 C 250 1040 450 1070 620 1090 S 880 1060 1000 1070 L1000 ${H} L0 ${H}Z" fill="#f2f4f7"/>
        ${fir(150, 1230, 330, '#2e5b3c', '#ffffff')}${fir(330, 1250, 240, '#3f7350', '#ffffff')}
        ${fir(680, 1250, 260, '#3f7350', '#ffffff')}${fir(860, 1235, 350, '#24452f', '#ffffff')}
        <path d="M0 1230 C 200 1205 420 1225 600 1240 S 860 1215 1000 1225 L1000 ${H} L0 ${H}Z" fill="#ffffff"/>
        <g fill="#a3312b"><circle cx="455" cy="1238" r="9"/><circle cx="472" cy="1246" r="8"/><circle cx="462" cy="1255" r="8"/></g>
        <path d="M440 1232 q -20 -14 -34 -4 q 16 2 18 14z M490 1236 q 22 -12 34 0 q -16 0 -20 12z" fill="#2e5b3c"/>
        ${sparkle(500, 380, 16, '#c9a24a', animated, 2.8, 0)}${sparkle(420, 300, 9, '#c9a24a', animated, 3.4, 1.4)}${sparkle(590, 330, 11, '#c9a24a', animated, 2.5, 0.7)}`,
        `<linearGradient id="pines-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fcfaf4"/><stop offset="1" stop-color="#e3eaf2"/></linearGradient>`,
      ),
  },
  {
    id: 'baubles',
    group: 'winter',
    ink: '#1b2a4a',
    dark: false,
    cropY: 0,
    svg: (animated) => {
      const bauble = (t: number, len: number, r: number, color: string, stripe: string, dur: number) => {
        const [x, y0] = onCurve(-40, 70, W + 40, 50, 60, t);
        const cy = y0 + len + r;
        const swing = animated
          ? `<animateTransform attributeName="transform" type="rotate" values="-3 ${f(x)} ${f(y0)}; 3 ${f(x)} ${f(y0)}; -3 ${f(x)} ${f(y0)}" dur="${dur}s" repeatCount="indefinite"/>`
          : '';
        return `<g>${swing}
          <path d="M${f(x)} ${f(y0)} C ${f(x - 12)} ${f(y0 + len * 0.4)}, ${f(x + 12)} ${f(y0 + len * 0.7)}, ${f(x)} ${f(y0 + len - 4)}" stroke="#a8873a" stroke-width="2.5" fill="none"/>
          <rect x="${f(x - r * 0.2)}" y="${f(y0 + len - 12)}" width="${f(r * 0.4)}" height="${f(r * 0.26)}" rx="4" fill="#c9b37a"/>
          <circle cx="${f(x)}" cy="${f(cy)}" r="${r}" fill="${color}"/>
          <path d="M${f(x - r)} ${f(cy - r * 0.15)} Q${f(x)} ${f(cy + r * 0.2)} ${f(x + r)} ${f(cy - r * 0.15)} L${f(x + r * 0.96)} ${f(cy + r * 0.12)} Q${f(x)} ${f(cy + r * 0.46)} ${f(x - r * 0.96)} ${f(cy + r * 0.12)}Z" fill="${stripe}" opacity="0.85"/>
          <circle cx="${f(x)}" cy="${f(cy)}" r="${r}" fill="url(#bb-shine)"/>
        </g>`;
      };
      return wrap(
        `<rect width="${W}" height="${H}" fill="#fcfaf4"/>
        ${bauble(0.2, 120, 66, '#a3312b', '#e7c873', 4.2)}${bauble(0.42, 250, 88, '#1b2a4a', '#c9a24a', 5.1)}
        ${bauble(0.63, 150, 72, '#c9a24a', '#fdf6e3', 3.7)}${bauble(0.83, 60, 56, '#2e5b3c', '#e7c873', 4.6)}
        ${branch(5, -40, 70, W + 40, 50, 60)}
        <g fill="#a3312b">${[0.08, 0.31, 0.54, 0.74, 0.93].map((t) => { const [x, y] = onCurve(-40, 70, W + 40, 50, 60, t); return `<circle cx="${f(x)}" cy="${f(y + 6)}" r="9"/><circle cx="${f(x + 14)}" cy="${f(y + 12)}" r="8"/>`; }).join('')}</g>
        ${sparkle(170, 560, 12, '#c9a24a', animated, 2.4, 0)}${sparkle(830, 470, 14, '#c9a24a', animated, 3, 1)}${sparkle(520, 700, 9, '#c9a24a', animated, 2.7, 2)}
        <path d="M0 ${H - 26} H${W}" stroke="#a3312b" stroke-width="6" stroke-dasharray="2 22" stroke-linecap="round" opacity="0.5"/>`,
        `<radialGradient id="bb-shine" cx="0.32" cy="0.3" r="0.75"><stop offset="0" stop-color="#fff" stop-opacity="0.55"/><stop offset="0.35" stop-color="#fff" stop-opacity="0.08"/><stop offset="1" stop-color="#000" stop-opacity="0.22"/></radialGradient>`,
      );
    },
  },
  {
    id: 'redGold',
    group: 'winter',
    ink: '#e7c873',
    dark: true,
    svg: (animated, H) => {
      const corner = (x: number, y: number, sx: number, sy: number) =>
        `<g transform="translate(${x} ${y}) scale(${sx} ${sy})" fill="none" stroke="#c9a24a" stroke-width="3">
          <path d="M0 110 Q0 0 110 0"/><path d="M20 110 Q20 20 110 20"/><path d="M38 38 q 30 -6 44 18 q -24 -2 -44 -18z" fill="#c9a24a" stroke="none"/><circle cx="34" cy="34" r="6" fill="#c9a24a"/>
        </g>`;
      const wide = H < W;
      const holly = `<g transform="translate(500 ${wide ? 150 : 250})">
          <path d="M-8 0 C -60 -40 -110 -10 -130 -40 C -118 -10 -140 10 -120 30 C -90 14 -60 30 -8 0Z" fill="#2e5b3c"/>
          <path d="M8 0 C 60 -40 110 -10 130 -40 C 118 -10 140 10 120 30 C 90 14 60 30 8 0Z" fill="#24452f"/>
          <circle cx="0" cy="-6" r="15" fill="#d84a3f"/><circle cx="-20" cy="10" r="13" fill="#c23a32"/><circle cx="18" cy="12" r="13" fill="#d84a3f"/>
          <circle cx="-4" cy="-11" r="4" fill="#fff" opacity="0.5"/>
        </g>`;
      return wrap(
        `<rect width="${W}" height="${H}" fill="url(#rg-bg)"/>
        <rect width="${W}" height="${H}" fill="url(#rg-dots)"/>
        <rect x="40" y="40" width="${W - 80}" height="${H - 80}" fill="none" stroke="#c9a24a" stroke-width="3"/>
        <rect x="56" y="56" width="${W - 112}" height="${H - 112}" fill="none" stroke="#c9a24a" stroke-opacity="0.5" stroke-width="1.5"/>
        ${corner(70, 70, 1, 1)}${corner(W - 70, 70, -1, 1)}${corner(70, H - 70, 1, -1)}${corner(W - 70, H - 70, -1, -1)}
        ${holly}
        ${sparkle(250, wide ? 230 : 380, 16, '#e7c873', animated, 2.6, 0)}${sparkle(760, wide ? 210 : 360, 12, '#e7c873', animated, 3.1, 1.2)}
        ${sparkle(200, H - 284, 12, '#e7c873', animated, 2.9, 0.6)}${sparkle(800, H - 254, 16, '#e7c873', animated, 2.3, 1.8)}
        ${star5(500, H - (wide ? 130 : 234), 26, '#e7c873')}`,
        `<radialGradient id="rg-bg" cx="0.5" cy="0.42" r="0.8"><stop offset="0" stop-color="#9e2c2f"/><stop offset="1" stop-color="#561316"/></radialGradient>
        <pattern id="rg-dots" width="44" height="44" patternUnits="userSpaceOnUse"><circle cx="22" cy="22" r="2" fill="#e7c873" opacity="0.09"/></pattern>`,
        H,
      );
    },
  },
  {
    id: 'balloons',
    group: 'birthday',
    ink: '#1b2a4a',
    dark: false,
    cropY: 70,
    svg: (animated) => {
      const balloon = (x: number, y: number, r: number, color: string, dur: number, delay: number, tx: number) => {
        const float = animated
          ? `<animateTransform attributeName="transform" type="translate" values="0 0; 0 -14; 0 0" dur="${dur}s" begin="-${delay}s" repeatCount="indefinite"/>`
          : '';
        return `<g>${float}
          <path d="M${x} ${y + r * 1.18} C ${x - 30} ${y + r * 1.9}, ${tx + 40} ${H - 360}, ${tx} ${H - 160}" stroke="#8a7a6a" stroke-width="2" fill="none"/>
          <path d="M${x - 9} ${y + r * 1.22} L${x + 9} ${y + r * 1.22} L${x} ${y + r * 1.1}Z" fill="${color}"/>
          <ellipse cx="${x}" cy="${y}" rx="${r}" ry="${r * 1.17}" fill="${color}"/>
          <ellipse cx="${x}" cy="${y}" rx="${r}" ry="${r * 1.17}" fill="url(#bl-shine)"/>
        </g>`;
      };
      return wrap(
        `<rect width="${W}" height="${H}" fill="url(#bl-bg)"/>
        ${confetti(21, 70, ['#f28c7a', '#3fa7a0', '#e8b84a', '#7b8fd6', '#f2a6c2'], animated, 600, H - 60, [150, 560, 850, 980])}
        ${balloon(210, 300, 92, '#f28c7a', 5.2, 0, 480)}${balloon(390, 210, 80, '#3fa7a0', 4.4, 1.1, 490)}
        ${balloon(600, 260, 98, '#e8b84a', 6.1, 0.5, 500)}${balloon(800, 330, 84, '#7b8fd6', 4.9, 2, 510)}
        ${balloon(520, 470, 70, '#f2a6c2', 5.6, 1.6, 500)}
        <path d="M470 ${H - 160} q 30 -20 60 0 q -30 22 -60 0z" fill="#a3312b"/><circle cx="500" cy="${H - 160}" r="9" fill="#a3312b"/>`,
        `<linearGradient id="bl-bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fdf4ea"/><stop offset="1" stop-color="#fbe7dc"/></linearGradient>
        <radialGradient id="bl-shine" cx="0.33" cy="0.28" r="0.8"><stop offset="0" stop-color="#fff" stop-opacity="0.6"/><stop offset="0.3" stop-color="#fff" stop-opacity="0.08"/><stop offset="1" stop-color="#000" stop-opacity="0.18"/></radialGradient>`,
      );
    },
  },
  {
    id: 'confetti',
    group: 'birthday',
    ink: '#1b2a4a',
    dark: false,
    cropY: 0,
    svg: (animated) =>
      wrap(
        `<rect width="${W}" height="${H}" fill="#fffdf8"/>
        ${bunting(70, 40, ['#f28c7a', '#e8b84a', '#3fa7a0', '#7b8fd6', '#f2a6c2'])}
        ${confetti(9, 220, ['#f28c7a', '#3fa7a0', '#e8b84a', '#7b8fd6', '#f2a6c2', '#1b2a4a'], animated, 200, H - 20, [130, 480, 870, 1000])}
        <path d="M80 ${H - 120} c 40 -60 90 20 130 -30 s 80 -40 110 10" stroke="#f28c7a" stroke-width="6" fill="none" stroke-linecap="round"/>
        <path d="M680 ${H - 90} c 40 -50 80 10 120 -30 s 70 -30 110 0" stroke="#3fa7a0" stroke-width="6" fill="none" stroke-linecap="round"/>`,
      ),
  },
  {
    id: 'cake',
    group: 'birthday',
    ink: '#1b2a4a',
    dark: false,
    cropY: 690,
    svg: (animated) => {
      const candle = (x: number, color: string, delay: number) => {
        const flick = animated
          ? `<animateTransform attributeName="transform" type="scale" additive="sum" values="1 1; 0.85 1.12; 1.05 0.94; 1 1" dur="0.9s" begin="-${delay}s" repeatCount="indefinite"/>`
          : '';
        return `<rect x="${x - 9}" y="880" width="18" height="80" rx="4" fill="${color}"/>
          <path d="M${x - 9} 900 l18 -10 M${x - 9} 925 l18 -10 M${x - 9} 950 l18 -10" stroke="#fff" stroke-width="4" opacity="0.6"/>
          <line x1="${x}" y1="880" x2="${x}" y2="868" stroke="#3d2b20" stroke-width="3"/>
          <circle cx="${x}" cy="852" r="30" fill="#f3c86b" opacity="0.18"/>
          <g transform="translate(${x} 866)"><g>${flick}<path d="M0 -34 C 12 -18 12 -4 0 2 C -12 -4 -12 -18 0 -34Z" fill="#f3a63b"/><path d="M0 -22 C 6 -13 6 -5 0 -2 C -6 -5 -6 -13 0 -22Z" fill="#fde7a6"/></g></g>`;
      };
      const r = rng(31);
      let sprinkles = '';
      for (let i = 0; i < 46; i++) {
        const x = 300 + r() * 400;
        const y = 1000 + r() * 210;
        sprinkles += `<rect x="${f(x)}" y="${f(y)}" width="14" height="5" rx="2.5" fill="${['#f28c7a', '#3fa7a0', '#e8b84a', '#7b8fd6', '#fff'][i % 5]}" transform="rotate(${f(r() * 180)} ${f(x)} ${f(y)})"/>`;
      }
      return wrap(
        `<rect width="${W}" height="${H}" fill="url(#ck-bg)"/>
        ${bunting(60, 36, ['#7b8fd6', '#f2a6c2', '#e8b84a', '#3fa7a0'])}
        <ellipse cx="500" cy="1300" rx="330" ry="34" fill="#1b2a4a" opacity="0.08"/>
        <rect x="250" y="1120" width="500" height="170" rx="18" fill="#f6d6c8"/>
        <rect x="300" y="960" width="400" height="170" rx="18" fill="#fbe9e0"/>
        <path d="M300 990 q 0 -30 30 -30 h340 q 30 0 30 30 v18 q -20 26 -40 0 q -20 30 -46 0 q -22 26 -46 0 q -22 32 -48 0 q -22 26 -46 0 q -22 30 -48 0 q -20 26 -44 0 q -18 24 -42 0z" fill="#fffaf5"/>
        <path d="M250 1150 q 0 -30 30 -30 h440 q 30 0 30 30 v16 q -22 28 -44 0 q -24 32 -50 0 q -24 28 -50 0 q -24 32 -50 0 q -24 28 -50 0 q -24 32 -52 0 q -22 28 -48 0 q -24 30 -48 0 q -20 26 -44 0z" fill="#f28c7a"/>
        ${sprinkles}
        ${candle(390, '#7b8fd6', 0)}${candle(470, '#3fa7a0', 0.3)}${candle(550, '#f2a6c2', 0.55)}${candle(630, '#e8b84a', 0.15)}
        ${sparkle(170, 820, 14, '#e8b84a', animated, 2.5, 0)}${sparkle(840, 760, 16, '#e8b84a', animated, 3.1, 1.1)}`,
        `<linearGradient id="ck-bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f3f7f6"/><stop offset="1" stop-color="#e3efec"/></linearGradient>`,
      );
    },
  },
  {
    id: 'postcard',
    group: 'simple',
    ink: '#1b2a4a',
    dark: false,
    svg: (_animated, H) => {
      const sx = 730;
      const sy = 90;
      const sw = 180;
      const sh = 220;
      let bites = '';
      for (let x = sx; x <= sx + sw; x += 18) bites += `<circle cx="${x}" cy="${sy}" r="7" fill="#fbf6ea"/><circle cx="${x}" cy="${sy + sh}" r="7" fill="#fbf6ea"/>`;
      for (let y = sy; y <= sy + sh; y += 18) bites += `<circle cx="${sx}" cy="${y}" r="7" fill="#fbf6ea"/><circle cx="${sx + sw}" cy="${y}" r="7" fill="#fbf6ea"/>`;
      return wrap(
        `<rect width="${W}" height="${H}" fill="#fbf6ea"/>
        <rect x="14" y="14" width="${W - 28}" height="${H - 28}" fill="none" stroke="url(#pc-air)" stroke-width="22"/>
        <g filter="drop-shadow(0 2px 3px rgba(0,0,0,0.12))"><rect x="${sx}" y="${sy}" width="${sw}" height="${sh}" fill="#ffffff"/></g>${bites}
        <rect x="${sx + 18}" y="${sy + 18}" width="${sw - 36}" height="${sh - 36}" fill="#1b2a4a"/>
        <circle cx="${sx + sw / 2}" cy="${sy + 90}" r="34" fill="#e7c873"/>
        <path d="M${sx + 18} ${sy + sh - 18} L${sx + 70} ${sy + 120} L${sx + 105} ${sy + 160} L${sx + 135} ${sy + 130} L${sx + sw - 18} ${sy + sh - 40} V${sy + sh - 18}Z" fill="#3f7350"/>
        <g fill="none" stroke="#1b2a4a" stroke-opacity="0.45" stroke-width="3">
          <circle cx="650" cy="250" r="80"/><circle cx="650" cy="250" r="66"/>
          <path d="M360 215 q 40 -18 80 0 t 80 0 t 80 0 t 80 0"/><path d="M360 250 q 40 -18 80 0 t 80 0 t 80 0 t 80 0"/><path d="M360 285 q 40 -18 80 0 t 80 0 t 80 0 t 80 0"/>
        </g>
        <path d="M110 ${H - 154} H540 M110 ${H - 104} H540" stroke="#1b2a4a" stroke-opacity="0.18" stroke-width="2"/>`,
        `<pattern id="pc-air" width="70" height="70" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="70" height="70" fill="#fbf6ea"/><rect width="22" height="70" fill="#a3312b"/><rect x="35" width="22" height="70" fill="#2f5fa8"/></pattern>`,
        H,
      );
    },
  },
];

/** A picture as a design. Not animated means it's for the list of designs, so the small file is enough. */
const artMarkup = (id: string, format: CardFormat, small: boolean) => {
  // Chosen for the other format: show the middle of that picture.
  const other = format === 'portrait' ? 'landscape' : 'portrait';
  return `<img src="${artUrl(id, format, small) ?? artUrl(id, other, small)}" alt="" decoding="async" />`;
};
const artById = (id: string | null | undefined) => ART.find((a) => a.id === id);

export function presetById(id: string | null | undefined): Design | undefined {
  return artById(id) ?? PRESETS.find((p) => p.id === id);
}

/**
 * SVG markup with ids made unique, so several copies on one page (thumbnails, card)
 * don't point at each other's gradients and masks.
 */
export function presetMarkup(id: string | null | undefined, animated = true, format: CardFormat = 'portrait'): string {
  if (artById(id)) return artMarkup(id!, format, !animated);
  const p = PRESETS.find((x) => x.id === id);
  if (!p) return '';
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const u = Math.random().toString(36).slice(2, 8);
  const wide = format === 'landscape';
  const cropped = wide && p.cropY !== undefined;
  return p
    .svg(animated && !reduce, wide && !cropped ? H / 2 : H)
    .replace(`viewBox="0 0 ${W} ${H}"`, `viewBox="0 ${cropped ? p.cropY : 0} ${W} ${cropped ? H / 2 : H}"`)
    .replace(/id="([^"]+)"/g, `id="$1-${u}"`)
    .replace(/url\(#([^)]+)\)/g, `url(#$1-${u})`);
}

const GROUPS: PresetGroup[] = ['love', 'birthday', 'wedding', 'thinking', 'winter', 'simple'];

/** Designs that are offered for a format. */
export function presetsFor(format: CardFormat): Design[] {
  const all: Design[] = [...ART.filter((a) => artUrl(a.id, format)), ...PRESETS];
  return GROUPS.flatMap((g) => all.filter((d) => d.group === g));
}

/** Resolves once the design can be shown without popping in. */
export async function preloadPreset(id: string | null | undefined, format: CardFormat = 'portrait'): Promise<void> {
  const src = artById(id) && artMarkup(id!, format, false).match(/src="([^"]+)"/)?.[1];
  if (!src) return;
  const im = new Image();
  im.src = src;
  await im.decode().catch(() => {});
}

/** Puts a surface's background (a design or a full-card photo) behind it. */
export function mountBackground(el: HTMLElement, s: Pick<Surface, 'preset' | 'background' | 'layers' | 'flair'>, animated = true, format: CardFormat = 'portrait'): void {
  if (s.background && s.layers?.length && formatOf({ format }) === 'landscape') {
    // Animated photo fronts are drawn for portrait: show their middle instead of stretching them.
    const box = document.createElement('div');
    box.style.cssText = `position:absolute;left:0;width:100%;aspect-ratio:${W}/${H};top:50%;transform:translateY(-50%)`;
    el.replaceChildren(box);
    return mountBackground(box, s, animated);
  }
  if (s.background && s.layers?.length && s.flair === 'molten') mountMolten(el, s.background, s.layers);
  else if (s.background && s.layers?.length && s.flair === 'flow') mountFlow(el, s.background, s.layers);
  else if (s.background && s.layers?.length && s.flair === 'shore') mountShore(el, s.background, s.layers);
  else if (s.background && s.layers?.length && s.flair === 'dance') mountDance(el, s.background, s.layers);
  else if (s.background && s.layers?.length) mountCollage(el, s.background, s.layers, s.flair ?? 'snow');
  else if (s.background) {
    el.innerHTML = '';
    const img = document.createElement('img');
    img.alt = '';
    img.decoding = 'async';
    img.src = s.background;
    el.append(img);
  } else el.innerHTML = presetMarkup(s.preset, animated, format);
}

/** Whether light ink reads better on this surface. */
export function isDarkBackground(s: Pick<Surface, 'preset' | 'background'>): boolean {
  return !s.background && !!presetById(s.preset)?.dark;
}
