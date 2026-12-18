// Faixa do topo: marca, trilha de navegação e a pessoa que está usando.
import { esc } from '../lib/dom.js';
import { pessoa, corPessoa, iniciais } from '../lib/person.js';
import { trocarPessoa } from '../lib/login.js';
import { aplicarIcones } from '../lib/icons.js';
import { montarConviteRede } from './network-invite.js';
import { montarBotaoTema } from './theme-toggle.js';

export function montarTopo(trilha = []) {
  const quem = pessoa();
  const topo = document.createElement('header');
  topo.className = 'topo-app';
  topo.innerHTML = `
    <a class="marca" href="/"><img class="logo" src="/img/icone.svg" alt="" aria-hidden="true">Contagem de Tráfego</a>
    <nav class="trilha">${trilha.map(item => (item.href ? `<a href="${item.href}">${esc(item.texto)}</a>` : `<span>${esc(item.texto)}</span>`)).join('<span class="sep">/</span>')}</nav>
    <div class="eu">${quem ? `<span class="avatar" style="--cor:${corPessoa(quem.nome)}">${esc(iniciais(quem.nome))}</span><span>${esc(quem.nome)}</span>` : ''}
      <button class="mini fantasma" id="btnTrocarPessoa">trocar</button></div>`;
  document.body.prepend(topo);
  topo.querySelector('#btnTrocarPessoa').addEventListener('click', trocarPessoa);

  montarBotaoTema(topo.querySelector('.eu'));
  montarConviteRede(topo.querySelector('.eu'));
  aplicarIcones();
}
