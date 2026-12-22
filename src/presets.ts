/**
 * Front-side card designs. Each is an SVG in the card's logical coordinates
 * (1000 × 1414) drawn behind the handwriting. `ink` is the colour that reads best on it.
 * Animations are SMIL inside the SVG; `animated: false` strips them (thumbnails, reduced motion).
 */

export interface Preset {
  id: string;
  ink: string;
  dark: boolean;
  svg: (animated: boolean) => string;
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
const wrap = (body: string, defs = '') =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice">${defs ? `<defs>${defs}</defs>` : ''}${body}</svg>`;

function snow(seed: number, count: number, color: string, animated: boolean, maxR = 5): string {
  const r = rng(seed);
  let out = '';
  for (let i = 0; i < count; i++) {
    const x = r() * W;
    const y = r() * H;
    const rad = 1.5 + r() * maxR;
    const dur = 14 + r() * 14;
    const drift = (r() - 0.5) * 80;
    const op = 0.35 + r() * 0.5;
    out += animated
      ? `<circle r="${rad.toFixed(1)}" fill="${color}" opacity="${op.toFixed(2)}"><animateTransform attributeName="transform" type="translate" values="${x.toFixed(0)} -20; ${(x + drift).toFixed(0)} ${H + 20}" dur="${dur.toFixed(1)}s" begin="-${(r() * dur).toFixed(1)}s" repeatCount="indefinite"/></circle>`
      : `<circle cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" r="${rad.toFixed(1)}" fill="${color}" opacity="${op.toFixed(2)}"/>`;
  }
  return out;
}

function pine(x: number, base: number, h: number, color: string, snowCap?: string): string {
  const w = h * 0.55;
  const tiers = [0, 0.3, 0.55];
  let out = `<rect x="${x - h * 0.035}" y="${base - h * 0.08}" width="${h * 0.07}" height="${h * 0.1}" fill="#4a3426"/>`;
  for (const t of tiers) {
    const top = base - h + t * h;
    const tw = w * (0.55 + t * 0.8);
    const bottom = top + h * 0.48;
    out += `<path d="M${x} ${top} L${x + tw / 2} ${bottom} L${x - tw / 2} ${bottom}Z" fill="${color}"/>`;
    if (snowCap)
      out += `<path d="M${x} ${top} L${x + tw * 0.16} ${top + h * 0.13} Q${x} ${top + h * 0.1} ${x - tw * 0.16} ${top + h * 0.13}Z" fill="${snowCap}"/>`;
  }
  return out;
}

function star5(cx: number, cy: number, r: number, fill: string): string {
  let d = '';
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? r * 0.45 : r;
    d += `${i ? 'L' : 'M'}${(cx + rr * Math.cos(a)).toFixed(1)} ${(cy + rr * Math.sin(a)).toFixed(1)}`;
  }
  return `<path d="${d}Z" fill="${fill}"/>`;
}

function sparkle(cx: number, cy: number, r: number, fill: string, animated: boolean, dur: number, delay: number): string {
  const d = `M${cx} ${cy - r} Q${cx} ${cy} ${cx + r} ${cy} Q${cx} ${cy} ${cx} ${cy + r} Q${cx} ${cy} ${cx - r} ${cy} Q${cx} ${cy} ${cx} ${cy - r}Z`;
  const anim = animated
    ? `<animate attributeName="opacity" values="0.15;1;0.15" dur="${dur}s" begin="-${delay}s" repeatCount="indefinite"/>`
    : '';
  return `<path d="${d}" fill="${fill}" opacity="0.8">${anim}</path>`;
}

export const PRESETS: Preset[] = [
  {
    id: 'night',
    ink: '#fdf6e3',
    dark: true,
    svg: (animated) => {
      const r = rng(7);
      let stars = '';
      for (let i = 0; i < 90; i++) {
        const x = r() * W;
        const y = r() * H * 0.72;
        const rad = 0.8 + r() * 2.6;
        const twinkle = animated && i % 3 === 0;
        stars += `<circle cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" r="${rad.toFixed(1)}" fill="#fdf6e3" opacity="${(0.4 + r() * 0.5).toFixed(2)}">${
          twinkle ? `<animate attributeName="opacity" values="0.2;1;0.2" dur="${(2 + r() * 3).toFixed(1)}s" begin="-${(r() * 3).toFixed(1)}s" repeatCount="indefinite"/>` : ''
        }</circle>`;
      }
      return wrap(
        `<rect width="${W}" height="${H}" fill="url(#night-sky)"/>${stars}
        <circle cx="790" cy="230" r="72" fill="#f6ecc9" mask="url(#night-moon)"/>
        <circle cx="790" cy="230" r="120" fill="#f6ecc9" opacity="0.06"/>
        <path d="M0 1170 C 220 1110 400 1150 560 1185 S 860 1140 1000 1160 L1000 ${H} L0 ${H}Z" fill="#c9d4e6"/>
        <path d="M0 1230 C 180 1200 360 1215 520 1250 S 820 1225 1000 1240 L1000 ${H} L0 ${H}Z" fill="#eef2f8"/>
        ${pine(120, 1215, 190, '#101c36')}${pine(215, 1235, 140, '#152341')}${pine(840, 1205, 210, '#101c36')}${pine(930, 1230, 130, '#152341')}
        ${snow(11, 45, '#ffffff', animated, 3.5)}`,
        `<linearGradient id="night-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0b1429"/><stop offset="0.65" stop-color="#1b2a4a"/><stop offset="1" stop-color="#2d4169"/></linearGradient>
        <mask id="night-moon"><circle cx="790" cy="230" r="72" fill="#fff"/><circle cx="822" cy="208" r="62" fill="#000"/></mask>`,
      );
    },
  },
  {
    id: 'pines',
    ink: '#1b2a4a',
    dark: false,
    svg: (animated) =>
      wrap(
        `<rect width="${W}" height="${H}" fill="#fcfaf4"/>
        ${snow(3, 40, '#b9c6d8', animated, 4)}
        <path d="M0 1200 C 250 1150 450 1190 620 1210 S 880 1170 1000 1185 L1000 ${H} L0 ${H}Z" fill="#eef1f5"/>
        ${pine(170, 1240, 260, '#2e5b3c', '#ffffff')}${pine(330, 1255, 190, '#3f7350', '#ffffff')}
        ${pine(500, 1250, 330, '#24452f', '#ffffff')}${pine(680, 1258, 210, '#3f7350', '#ffffff')}${pine(840, 1240, 280, '#2e5b3c', '#ffffff')}
        ${star5(500, 905, 30, '#c9a24a')}
        <circle cx="430" cy="1150" r="7" fill="#a3312b"/><circle cx="575" cy="1120" r="7" fill="#a3312b"/><circle cx="520" cy="1040" r="6" fill="#a3312b"/>`,
      ),
  },
  {
    id: 'baubles',
    ink: '#1b2a4a',
    dark: false,
    svg: (animated) => {
      const bauble = (x: number, len: number, r: number, color: string, dur: number) => {
        const cy = len + r;
        const swing = animated
          ? `<animateTransform attributeName="transform" type="rotate" values="-3 ${x} 0; 3 ${x} 0; -3 ${x} 0" dur="${dur}s" repeatCount="indefinite"/>`
          : '';
        return `<g>${swing}
          <line x1="${x}" y1="0" x2="${x}" y2="${len - 6}" stroke="#8a7a5a" stroke-width="2"/>
          <rect x="${x - r * 0.18}" y="${len - 10}" width="${r * 0.36}" height="${r * 0.22}" rx="3" fill="#c9b37a"/>
          <circle cx="${x}" cy="${cy}" r="${r}" fill="${color}"/>
          <path d="M${x - r} ${cy} Q${x} ${cy + r * 0.25} ${x + r} ${cy}" stroke="#fff" stroke-opacity="0.35" stroke-width="${r * 0.12}" fill="none"/>
          <ellipse cx="${x - r * 0.35}" cy="${cy - r * 0.4}" rx="${r * 0.22}" ry="${r * 0.13}" fill="#fff" opacity="0.45" transform="rotate(-35 ${x - r * 0.35} ${cy - r * 0.4})"/>
        </g>`;
      };
      return wrap(
        `<rect width="${W}" height="${H}" fill="#fcfaf4"/>
        <path d="M0 0 H${W}" stroke="#2e5b3c" stroke-width="18"/>
        ${bauble(230, 210, 70, '#a3312b', 4.2)}${bauble(500, 330, 95, '#c9a24a', 5)}${bauble(770, 170, 62, '#1b2a4a', 3.6)}
        ${sparkle(380, 520, 14, '#c9a24a', animated, 2.4, 0)}${sparkle(650, 470, 10, '#c9a24a', animated, 3, 1)}${sparkle(860, 380, 12, '#c9a24a', animated, 2.7, 2)}`,
      );
    },
  },
  {
    id: 'postcard',
    ink: '#1b2a4a',
    dark: false,
    svg: () => {
      // Scalloped stamp: white rect with paper-coloured bites along the edge.
      const sx = 740;
      const sy = 70;
      const sw = 190;
      const sh = 230;
      let bites = '';
      for (let x = sx; x <= sx + sw; x += 19) bites += `<circle cx="${x}" cy="${sy}" r="7" fill="#fcfaf4"/><circle cx="${x}" cy="${sy + sh}" r="7" fill="#fcfaf4"/>`;
      for (let y = sy; y <= sy + sh; y += 19) bites += `<circle cx="${sx}" cy="${y}" r="7" fill="#fcfaf4"/><circle cx="${sx + sw}" cy="${y}" r="7" fill="#fcfaf4"/>`;
      return wrap(
        `<rect width="${W}" height="${H}" fill="#fcfaf4"/>
        <rect x="36" y="36" width="${W - 72}" height="${H - 72}" fill="none" stroke="#1b2a4a" stroke-opacity="0.35" stroke-width="3"/>
        <rect x="50" y="50" width="${W - 100}" height="${H - 100}" fill="none" stroke="#a3312b" stroke-opacity="0.35" stroke-width="2"/>
        <g filter="drop-shadow(0 2px 3px rgba(0,0,0,0.12))"><rect x="${sx}" y="${sy}" width="${sw}" height="${sh}" fill="#ffffff"/></g>${bites}
        <rect x="${sx + 18}" y="${sy + 18}" width="${sw - 36}" height="${sh - 36}" fill="#a3312b"/>
        ${pine(sx + sw / 2, sy + sh - 40, 130, '#fcfaf4')}
        ${star5(sx + sw / 2, sy + 52, 12, '#e7c873')}
        <g fill="none" stroke="#1b2a4a" stroke-opacity="0.4" stroke-width="3">
          <circle cx="660" cy="250" r="78"/><circle cx="660" cy="250" r="64"/>
          <path d="M380 220 q 40 -18 80 0 t 80 0 t 80 0 t 70 0"/><path d="M380 250 q 40 -18 80 0 t 80 0 t 80 0 t 70 0"/><path d="M380 280 q 40 -18 80 0 t 80 0 t 80 0 t 70 0"/>
        </g>`,
      );
    },
  },
  {
    id: 'redGold',
    ink: '#e7c873',
    dark: true,
    svg: (animated) => {
      const corner = (x: number, y: number, sx: number, sy: number) =>
        `<g transform="translate(${x} ${y}) scale(${sx} ${sy})" fill="none" stroke="#c9a24a" stroke-width="3">
          <path d="M0 90 Q0 0 90 0"/><path d="M18 90 Q18 18 90 18"/><circle cx="40" cy="40" r="7" fill="#c9a24a"/>
        </g>`;
      return wrap(
        `<rect width="${W}" height="${H}" fill="url(#rg-bg)"/>
        <rect x="40" y="40" width="${W - 80}" height="${H - 80}" fill="none" stroke="#c9a24a" stroke-width="3"/>
        <rect x="56" y="56" width="${W - 112}" height="${H - 112}" fill="none" stroke="#c9a24a" stroke-opacity="0.5" stroke-width="1.5"/>
        ${corner(70, 70, 1, 1)}${corner(W - 70, 70, -1, 1)}${corner(70, H - 70, 1, -1)}${corner(W - 70, H - 70, -1, -1)}
        ${star5(500, 220, 46, '#e7c873')}
        ${sparkle(300, 330, 16, '#e7c873', animated, 2.6, 0)}${sparkle(720, 300, 12, '#e7c873', animated, 3.1, 1.2)}
        ${sparkle(200, 1150, 12, '#e7c873', animated, 2.9, 0.6)}${sparkle(800, 1180, 16, '#e7c873', animated, 2.3, 1.8)}`,
        `<radialGradient id="rg-bg" cx="0.5" cy="0.4" r="0.8"><stop offset="0" stop-color="#9a2a2d"/><stop offset="1" stop-color="#5e1518"/></radialGradient>`,
      );
    },
  },
];

export function presetById(id: string | null | undefined): Preset | undefined {
  return PRESETS.find((p) => p.id === id);
}

/**
 * SVG markup with ids made unique, so several copies on one page (thumbnails, card)
 * don't point at each other's gradients and masks.
 */
export function presetMarkup(id: string | null | undefined, animated = true): string {
  const p = presetById(id);
  if (!p) return '';
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const u = Math.random().toString(36).slice(2, 8);
  return p
    .svg(animated && !reduce)
    .replace(/id="([^"]+)"/g, `id="$1-${u}"`)
    .replace(/url\(#([^)]+)\)/g, `url(#$1-${u})`);
}

/** Puts a preset (or nothing) behind a card face. */
export function mountPreset(el: HTMLElement, id: string | null | undefined, animated = true): void {
  el.innerHTML = presetMarkup(id, animated);
}
