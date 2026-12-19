// Tema claro ou escuro. A escolha fica guardada neste navegador; sem escolha, vale o tema do
// sistema. O CSS lê <html data-tema> (css/base.css) e lib/tema-inicial.js o aplica antes do
// primeiro desenho da página.
import { armazenamentoLocal } from './storage.js';

const CHAVE_TEMA = 'contagem.tema';

const temaDoSistema = window.matchMedia('(prefers-color-scheme: dark)');

/** @returns {'claro' | 'escuro'} */
export function temaAtual() {
  const escolhido = document.documentElement.dataset.tema;
  if (escolhido === 'claro' || escolhido === 'escuro') return escolhido;

  return temaDoSistema.matches ? 'escuro' : 'claro';
}

/** Passa para o outro tema e guarda a escolha. */
export function alternarTema() {
  const novo = temaAtual() === 'escuro' ? 'claro' : 'escuro';
  document.documentElement.dataset.tema = novo;
  armazenamentoLocal.guardar(CHAVE_TEMA, novo);
}

/** @param {() => void} aoMudar chamado quando o sistema troca de tema com a página aberta */
export function acompanharTemaDoSistema(aoMudar) {
  temaDoSistema.addEventListener('change', aoMudar);
}
