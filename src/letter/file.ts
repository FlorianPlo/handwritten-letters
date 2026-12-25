/** The program inside a letter saved as a file (see write/letter-file.ts). It can't load anything: everything is in the file. */
import { cryptoAvailable, unseal, type Sealed } from '../crypto';
import { cleanPassword } from '../codes';
import { normalizeSurface } from '../migrate';
import { S } from '../strings';
import type { Letter } from '../types';
import { landing, preload } from './view';

const app = document.getElementById('app')!;
const data = JSON.parse(document.getElementById('letter')!.textContent!) as Letter | Sealed;

async function show(l: Letter): Promise<void> {
  const letter = { ...l, front: normalizeSurface(l.front), back: normalizeSurface(l.back) };
  await preload(letter);
  landing(letter);
}

function ask(sealed: Sealed): void {
  const T = S.letterFile;
  if (!cryptoAvailable()) {
    app.innerHTML = `<main class="center"><div class="ask"><h1>${T.locked}</h1><p class="muted pin-text">${T.cannotUnlock}</p></div></main>`;
    return;
  }
  app.innerHTML = `
    <main class="center"><div class="ask">
      <h1>${T.locked}</h1>
      <p class="muted pin-text">${T.lead}</p>
      <form class="row"><input class="password-input" type="text" autocapitalize="off" autocomplete="off" autocorrect="off" spellcheck="false" aria-label="${T.password}" aria-describedby="pin-status" required /><button class="primary">${S.letter.open}</button></form>
      <p id="pin-status" class="pin-text" role="alert"></p>
    </div></main>`;
  const input = app.querySelector('input')!;
  const button = app.querySelector('button')!;
  app.querySelector('form')!.addEventListener('submit', async (e) => {
    e.preventDefault();
    button.disabled = true;
    try {
      await show(await unseal<Letter>(sealed, cleanPassword(input.value)));
    } catch {
      app.querySelector('#pin-status')!.textContent = T.wrong;
      button.disabled = false;
      input.select();
    }
  });
  input.focus();
}

if ('salt' in data) ask(data);
else void show(data);
