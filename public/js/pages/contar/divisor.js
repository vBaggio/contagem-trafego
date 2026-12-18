// Barra entre o vídeo e a coluna lateral: arraste para mudar a largura (fica lembrado).
import { $ } from '../../lib/dom.js';

const CHAVE = 'contagem.larguraLateral',
  PADRAO = 290,
  MINIMO = 210;

export function divisorArrastavel() {
  const area = $('#areaContar'),
    divisor = $('#divisor');
  const maximo = () => Math.max(MINIMO, Math.round(area.clientWidth * 0.6));
  const aplicar = px => {
    area.style.setProperty(
      '--lateral',
      Math.round(Math.min(maximo(), Math.max(MINIMO, px))) + 'px',
    );
  };
  let salvo = null;
  try {
    salvo = Number(localStorage.getItem(CHAVE));
  } catch (e) {
    /* ignora */
  }
  aplicar(salvo || PADRAO);
  divisor.addEventListener('pointerdown', e => {
    e.preventDefault();
    divisor.setPointerCapture(e.pointerId);
    divisor.classList.add('arrastando');
    document.body.classList.add('arrastando-divisor');
  });
  divisor.addEventListener('pointermove', e => {
    if (!divisor.hasPointerCapture(e.pointerId)) return;
    const caixa = area.getBoundingClientRect();
    aplicar(caixa.right - e.clientX - 5);
  });
  const soltar = e => {
    if (!divisor.hasPointerCapture(e.pointerId)) return;
    divisor.releasePointerCapture(e.pointerId);
    divisor.classList.remove('arrastando');
    document.body.classList.remove('arrastando-divisor');
    try {
      localStorage.setItem(CHAVE, String(parseInt(area.style.getPropertyValue('--lateral'), 10)));
    } catch (err) {
      /* ignora */
    }
  };
  divisor.addEventListener('pointerup', soltar);
  divisor.addEventListener('pointercancel', soltar);
  divisor.addEventListener('dblclick', () => {
    aplicar(PADRAO);
    try {
      localStorage.removeItem(CHAVE);
    } catch (e) {
      /* ignora */
    }
  });
  window.addEventListener('resize', () =>
    aplicar(parseInt(area.style.getPropertyValue('--lateral'), 10) || PADRAO),
  );
}
