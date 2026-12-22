import './base.css';
import './home.css';
import { S } from './strings';

document.getElementById('app')!.innerHTML = `
  <main class="page home">
    <h1>${S.home.title}</h1>
    <p>${S.home.lead}</p>
    <div class="row">
      <a class="button primary" href="./write/">${S.home.write}</a>
      <a class="button" href="./letter/#demo">${S.home.example}</a>
    </div>
  </main>`;
