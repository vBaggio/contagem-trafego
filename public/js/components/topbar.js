// Faixa do topo: marca, trilha de navegação, endereço da rede e o menu da pessoa que está usando.
import { esc } from '../lib/dom.js';
import { pessoa } from '../lib/person.js';
import { aplicarIcones } from '../lib/icons.js';
import { montarConviteRede } from './network-invite.js';
import { montarMenuPessoa } from './user-menu.js';

const FALHAS_PARA_AVISAR = 2;

// Mostra ou tira o selo "sem conexão" do topo. Serve de aoFalhar para repetir().
export function marcarConexao(falhasSeguidas) {
  const eu = document.querySelector('.topo-app .eu');
  if (!eu) return;

  let selo = /** @type {HTMLElement | null} */ (eu.querySelector('.selo-sem-conexao'));
  if (falhasSeguidas < FALHAS_PARA_AVISAR) {
    if (selo) selo.remove();
    return;
  }
  if (selo) return;

  selo = document.createElement('span');
  selo.className = 'selo-sem-conexao';
  selo.setAttribute('role', 'status');
  selo.title = 'A tela não consegue falar com o servidor. Vai tentar de novo sozinha.';
  selo.textContent = 'sem conexão';
  eu.prepend(selo);
}

export function montarTopo(trilha = []) {
  const topo = document.createElement('header');
  topo.className = 'topo-app';
  topo.innerHTML = `
    <a class="marca" href="/"><img class="logo" src="/img/icone.svg" alt="" aria-hidden="true">Contagem de Tráfego</a>
    <nav class="trilha">${trilha.map(item => (item.href ? `<a href="${item.href}">${esc(item.texto)}</a>` : `<span>${esc(item.texto)}</span>`)).join('<span class="sep">/</span>')}</nav>
    <div class="eu"></div>`;
  document.body.prepend(topo);
  const eu = /** @type {HTMLElement} */ (topo.querySelector('.eu'));
  montarConviteRede(eu);
  montarMenuPessoa(eu, pessoa());
  aplicarIcones();
}
