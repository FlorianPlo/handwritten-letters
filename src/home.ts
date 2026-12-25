import './base.css';
import './home.css';
// The example is public anyway, so it's loaded as a plain file: no key to derive, and it works in any folder and on plain http.
import demoUrl from '../examples/demo.json?url';
import { example } from '../examples/demo.json';
import { BACK_REPLAY, CANVAS_W, CARD_MAX_W, CARD_MAX_W_LANDSCAPE } from './config';
import { formatOf, pageH } from './format';
import { normalizeSurface } from './migrate';
import { Player } from './player';
import { preloadImages, SurfaceCanvas } from './render';
import { linksOn } from './share';
import { CODE_URL, H, OWNER } from './strings.home';
import type { Letter } from './types';

const links = linksOn();
const format = formatOf(example);

document.getElementById('app')!.innerHTML = `
  <main class="home" data-format="${format}" style="--h:${example.backH};--page:${pageH(format)};--max:${format === 'landscape' ? CARD_MAX_W_LANDSCAPE : CARD_MAX_W}px">
    <section class="hero">
      <div class="intro">
        <h1>${H.title}</h1>
        <p>${H.lead(links)}</p>
        <div class="row">
          <a class="button primary" href="./write/">${H.write}</a>
          <a class="button" href="./letter/#demo">${H.example}</a>
        </div>
      </div>
      <div class="show">
        <div class="sheet"><canvas role="img" aria-label="${H.sheet}"></canvas></div>
        <button class="ghost again">${H.replay}</button>
      </div>
    </section>
    <section class="about">
      ${H.about(links).map((a) => `<div><h2>${a.title}</h2><p>${a.text}</p></div>`).join('')}
    </section>
    <footer class="foot">
      <a href="./privacy/">${H.footer.privacy}</a>
      ${Object.values(OWNER).some(Boolean) ? `<a href="./privacy/#imprint">${H.footer.imprint}</a>` : ''}
      <a href="${CODE_URL}/blob/main/CREDITS.md">${H.footer.cards}</a>
      <a href="${CODE_URL}">${H.footer.code}</a>
    </footer>
  </main>`;

const home = document.querySelector<HTMLElement>('.home')!;
const sheet = home.querySelector<HTMLElement>('.sheet')!;
const again = home.querySelector<HTMLElement>('.again')!;

async function writeExample(): Promise<void> {
  const res = await fetch(demoUrl);
  if (!res.ok) throw new Error(`${res.status}`);
  const back = normalizeSurface(((await res.json()) as Letter).back);
  await preloadImages(back.items);

  const sc = new SurfaceCanvas(sheet.querySelector('canvas')!);
  const player = new Player(sc, back.items, BACK_REPLAY);
  player.onEnd = () => again.classList.add('on');
  again.addEventListener('click', () => player.play());

  // Same letter, new size. The first call also gives the canvas its size.
  new ResizeObserver(() => {
    if (!sheet.clientWidth || sheet.clientWidth === sc.cssW) return;
    sc.resize(sheet.clientWidth, back.h);
    player.refresh();
  }).observe(sheet);
  sc.resize(sheet.clientWidth, back.h);

  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return player.skip();

  // The pen starts when someone can see it: tab in front, and enough of the sheet on screen for the first lines.
  let seen = false;
  const begin = () => {
    if (!seen || document.hidden) return;
    io.disconnect();
    document.removeEventListener('visibilitychange', begin);
    // A moment to look at the empty sheet first.
    setTimeout(() => player.play(), 400);
  };
  const io = new IntersectionObserver(
    ([e]) => {
      seen = e.isIntersecting;
      begin();
    },
    { rootMargin: `0px 0px -${Math.round((sheet.clientWidth * 220) / CANVAS_W)}px` },
  );
  io.observe(sheet);
  document.addEventListener('visibilitychange', begin);
}

// Without the example the page still says and does everything else.
writeExample().catch(() => home.classList.add('no-sheet'));
