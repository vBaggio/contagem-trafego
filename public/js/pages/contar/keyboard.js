// Teclado da tela de contagem (fase de captura: antes do player nativo).
import { alvo } from '../../lib/dom.js';
import { estado, video } from './state.js';
import { playPausa, pular, mudarVelocidade } from './player.js';
import { zoomNoCentro, zerarZoom } from './zoom.js';
import { contar, desfazer } from './edicao.js';

export function iniciarTeclado() {
  document.addEventListener(
    'keydown',
    e => {
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      const alvoDoEvento = /** @type {HTMLElement} */ (e.target);
      if (alvoDoEvento.classList && alvoDoEvento.classList.contains('nf-edit')) return; // digitando o valor da faixa
      const dialogo = document.querySelector('dialog[open]');
      if (dialogo && dialogo.id !== 'dlgApagar') return;
      const apagando = !!dialogo; // com "Apagar trecho" aberto, só as teclas do player funcionam
      const campo = alvoDoEvento.closest && alvoDoEvento.closest('input, select, textarea');
      if (campo) {
        if (!estado.categoriaPorTecla[e.code]) return;
        /** @type {HTMLElement} */ (campo).blur();
      }
      switch (e.code) {
        case 'KeyK':
        case 'Enter':
        case 'NumpadEnter':
          e.preventDefault();
          if (!e.repeat) playPausa();
          return;
        case 'ArrowLeft':
          e.preventDefault();
          pular(e.shiftKey ? -1 : -5);
          return;
        case 'ArrowRight':
          e.preventDefault();
          pular(e.shiftKey ? 1 : 5);
          return;
        case 'ArrowUp':
          e.preventDefault();
          if (!e.repeat) mudarVelocidade(1);
          return;
        case 'ArrowDown':
          e.preventDefault();
          if (!e.repeat) mudarVelocidade(-1);
          return;
        case 'Comma':
          e.preventDefault();
          video.pause();
          pular(-1 / 30);
          return;
        case 'Period':
          e.preventDefault();
          video.pause();
          pular(1 / 30);
          return;
        case 'Backspace':
          e.preventDefault();
          if (!e.repeat && !apagando) desfazer();
          return;
        case 'Equal':
        case 'NumpadAdd':
          e.preventDefault();
          zoomNoCentro(1.25);
          return;
        case 'Minus':
        case 'NumpadSubtract':
          e.preventDefault();
          zoomNoCentro(1 / 1.25);
          return;
        case 'Digit0':
        case 'Numpad0':
          e.preventDefault();
          zerarZoom();
          return;
      }
      const categoria = estado.categoriaPorTecla[e.code];
      if (!categoria || apagando) return;
      e.preventDefault();
      if (!e.repeat) contar(categoria);
    },
    true,
  );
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
