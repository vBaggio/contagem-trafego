// Teclado da tela de contagem (fase de captura: antes do player nativo).
import { alvo } from '../../lib/dom.js';
import { estado, video } from './state.js';
import { playPausa, pular, mudarVelocidade } from './player.js';
import { zoomNoCentro, zerarZoom } from './zoom.js';
import { contar, desfazer } from './edicao.js';

const semRepetir = acao => e => {
  if (!e.repeat) acao();
};
const pausarEPular = segundos => () => {
  video.pause();
  pular(segundos);
};

// Teclas do player e do zoom: tecla (e.code) → ação. Todas cancelam o comportamento padrão.
// Com "Apagar trecho" aberto (`apagando`), só desfazer fica de fora.
/** @type {Record<string, (e: KeyboardEvent, apagando: boolean) => void>} */
const ATALHOS = {
  KeyK: semRepetir(playPausa),
  Enter: semRepetir(playPausa),
  NumpadEnter: semRepetir(playPausa),
  ArrowLeft: e => pular(e.shiftKey ? -1 : -5),
  ArrowRight: e => pular(e.shiftKey ? 1 : 5),
  ArrowUp: semRepetir(() => mudarVelocidade(1)),
  ArrowDown: semRepetir(() => mudarVelocidade(-1)),
  Comma: pausarEPular(-1 / 30),
  Period: pausarEPular(1 / 30),
  Backspace: (e, apagando) => {
    if (!e.repeat && !apagando) desfazer();
  },
  Equal: () => zoomNoCentro(1.25),
  NumpadAdd: () => zoomNoCentro(1.25),
  Minus: () => zoomNoCentro(1 / 1.25),
  NumpadSubtract: () => zoomNoCentro(1 / 1.25),
  Digit0: () => zerarZoom(),
  Numpad0: () => zerarZoom(),
};

/**
 * O atalho vale agora? Devolve `{ apagando }` ou null quando a tecla deve ser ignorada (digitando
 * em campo, outro diálogo aberto). Se o campo em foco é de uma tecla de categoria, tira o foco dele.
 * @param {KeyboardEvent} e
 */
function situacaoDoTeclado(e) {
  if (e.ctrlKey || e.altKey || e.metaKey) return null;

  const alvoDoEvento = /** @type {HTMLElement} */ (e.target);
  if (alvoDoEvento.classList && alvoDoEvento.classList.contains('nf-edit')) return null; // digitando o valor da faixa

  const dialogo = document.querySelector('dialog[open]');
  if (dialogo && dialogo.id !== 'dlgApagar') return null;

  const campo = alvoDoEvento.closest && alvoDoEvento.closest('input, select, textarea');
  if (campo) {
    if (!estado.categoriaPorTecla[e.code]) return null;
    /** @type {HTMLElement} */ (campo).blur();
  }

  return { apagando: !!dialogo }; // com "Apagar trecho" aberto, só as teclas do player funcionam
}

/** @param {KeyboardEvent} e */
function tratarTecla(e) {
  const situacao = situacaoDoTeclado(e);
  if (!situacao) return;

  const atalho = ATALHOS[e.code];
  if (atalho) {
    e.preventDefault();
    atalho(e, situacao.apagando);
    return;
  }

  const categoria = estado.categoriaPorTecla[e.code];
  if (!categoria || situacao.apagando) return;

  e.preventDefault();
  if (!e.repeat) contar(categoria);
}

export function iniciarTeclado() {
  document.addEventListener('keydown', tratarTecla, true);
  document.addEventListener(
    'keyup',
    e => {
      const alvoDoEvento = /** @type {HTMLElement} */ (e.target);
      if (e.code === 'Space' && !(alvoDoEvento.closest && alvoDoEvento.closest('input, textarea')))
        e.preventDefault();
    },
    true,
  );
  document.addEventListener('click', e => {
    if (alvo(e, 'input, select, textarea')) return;
    if (document.activeElement && /** @type {HTMLElement} */ (document.activeElement).blur)
      /** @type {HTMLElement} */ (document.activeElement).blur();
  });
}
