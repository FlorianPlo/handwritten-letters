import './base.css';
import './privacy.css';
import { linksOn } from './share';
import { CODE_URL, H, OWNER } from './strings.home';

const P = H.privacy;
const links = linksOn();
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** What only the owner can fill in. A missing value has to be impossible to overlook. */
const own = (key: keyof typeof OWNER) => (OWNER[key] ? esc(OWNER[key]) : `<mark class="blank">[${P.blanks[key]}]</mark>`);
const email = OWNER.email ? `<a href="mailto:${esc(OWNER.email)}">${esc(OWNER.email)}</a>` : own('email');

document.getElementById('app')!.innerHTML = `
  <main class="page legal">
    <a class="home-link" href="../">${H.title}</a>
    <h1>${P.title}</h1>
    <p class="lead">${P.lead(links)}</p>
    ${P.sections(links, email).map((s) => `<section><h2>${s.title}</h2>${s.html}</section>`).join('')}
    <section id="imprint">
      <h2>${P.imprint}</h2>
      <p>${P.imprintLead}</p>
      <address>${own('name')}<br />${own('address')}<br />${email}</address>
      <p>${P.imprintNote(links)}</p>
    </section>
    <p class="changed">${P.changed(own('date'))}</p>
    <footer>
      <a href="../">${H.footer.home}</a>
      <a href="${CODE_URL}">${H.footer.code}</a>
    </footer>
  </main>`;

// The page is built after the browser looked for the #imprint of the link.
if (location.hash === '#imprint') document.getElementById('imprint')!.scrollIntoView();
