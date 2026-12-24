import './collage.css';
import { CANVAS_W, PAGE_H } from './config';
import type { CardLayer, Flair, Motion } from './types';

const MOTIONS: readonly Motion[] = ['sway', 'bob', 'box', 'headbang', 'drive', 'beat', 'peek', 'star', 'swell', 'spin', 'fuse', 'walk', 'selfie', 'hang', 'groove'];
const SPARKS = 64;

/**
 * A photo front with moving cut-outs, and light, gold dust and snow (or bubbles) drifting over the whole card.
 * Only transforms and opacity are animated, so phones can do it on the GPU. With reduced motion it's a still picture.
 */
export function mountCollage(el: HTMLElement, background: string, layers: CardLayer[], cold: Flair = 'snow'): void {
  const root = document.createElement('div');
  root.className = 'collage';
  const pic = (src: string) => {
    const img = document.createElement('img');
    img.alt = '';
    img.decoding = 'async';
    img.src = src;
    return img;
  };
  root.append(pic(background));
  layers.forEach((l, i) => {
    const img = pic(l.src);
    img.className = `layer ${MOTIONS.includes(l.motion) ? l.motion : ''}`;
    img.style.cssText = `left:${(l.x / CANVAS_W) * 100}%;top:${(l.y / PAGE_H) * 100}%;width:${(l.w / CANVAS_W) * 100}%;height:${(l.h / PAGE_H) * 100}%;--d:${-i * 0.7}s`;
    root.append(img);
  });

  const flair = document.createElement('div');
  flair.className = 'flair';
  // Dancers have the stage to themselves: only the light sweeps over them.
  const party = cold === 'dance';
  flair.innerHTML = `${party ? '' : '<i class="glow"></i>'}<i class="beam"></i><i class="beam late"></i>`;
  for (let i = 0; i < (party ? 0 : SPARKS); i++) {
    // Evenly scattered (golden ratio), gold in the warm half, snow or bubbles in the cold half.
    const x = (i * 61.803) % 100;
    const y = (i / SPARKS) * 100;
    const size = 1 + ((i * 37) % 10) / 6;
    const s = document.createElement('i');
    s.className = y < 52 ? 'spark gold' : `spark ${cold === 'bubbles' ? 'bubbles' : 'snow'}`;
    s.style.cssText = `left:${x}%;top:${y}%;width:${size * (y < 52 ? 1.9 : 0.9)}%;--t:${5 + ((i * 13) % 7)}s;--d:${-((i * 29) % 12)}s`;
    flair.append(s);
  }
  root.append(flair);
  el.replaceChildren(root);
}
