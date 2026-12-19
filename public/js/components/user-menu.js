// Menu da pessoa no topo: o nome abre um painel com a troca de tema e a troca de pessoa.
import { esc } from '../lib/dom.js';
import { ic } from '../lib/icons.js';
import { corPessoa, iniciais } from '../lib/person.js';
import { trocarPessoa } from '../lib/login.js';
import { ligarPopover } from '../lib/popover.js';
import { temaAtual, alternarTema, acompanharTemaDoSistema } from '../lib/tema.js';

/** @param {{ nome: string } | null} quem */
function rotuloDoBotao(quem) {
  if (!quem) return `${ic('pessoas', 18)}<span>Entrar</span>`;

  return `<span class="avatar" style="--cor:${corPessoa(quem.nome)}">${esc(iniciais(quem.nome))}</span>
    <span class="nome-eu">${esc(quem.nome)}</span>`;
}

/** O item mostra para onde o clique leva: sol no escuro, lua no claro. */
function itemDoTema() {
  return temaAtual() === 'escuro'
    ? `${ic('sol')}Usar o tema claro`
    : `${ic('lua')}Usar o tema escuro`;
}

/**
 * @param {HTMLElement} lugar  onde o menu entra (dentro de .eu, no topo)
 * @param {{ nome: string } | null} quem
 */
export function montarMenuPessoa(lugar, quem) {
  const caixa = document.createElement('div');
  caixa.className = 'menu-pessoa';
  caixa.innerHTML = `
    <button type="button" class="btn-pessoa" aria-haspopup="menu" aria-expanded="false"
      title="Tema e troca de pessoa">${rotuloDoBotao(quem)}${ic('abaixo', 14)}</button>
    <div class="painel-topo painel-pessoa" role="menu" aria-label="Menu da pessoa" hidden>
      <button type="button" role="menuitem" data-acao="tema"></button>
      <button type="button" role="menuitem" data-acao="trocar">${ic('trocar')}Trocar de pessoa</button>
    </div>`;
  lugar.append(caixa);

  const botao = /** @type {HTMLButtonElement} */ (caixa.querySelector('.btn-pessoa'));
  const painel = /** @type {HTMLElement} */ (caixa.querySelector('.painel-pessoa'));
  const tema = /** @type {HTMLButtonElement} */ (painel.querySelector('[data-acao="tema"]'));
  const desenharTema = () => (tema.innerHTML = itemDoTema());

  const { fechar } = ligarPopover({ caixa, botao, painel, aoAbrir: desenharTema });

  // Trocar de tema deixa o menu aberto, para voltar atrás sem procurar o botão de novo
  tema.addEventListener('click', () => {
    alternarTema();
    desenharTema();
  });

  painel.querySelector('[data-acao="trocar"]').addEventListener('click', () => {
    fechar();
    trocarPessoa();
  });

  acompanharTemaDoSistema(desenharTema);
}
