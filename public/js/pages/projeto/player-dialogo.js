// Assistir um vídeo numa janela (sem som, com os controles do navegador e a hora do relógio).
import { $ } from '../../lib/dom.js';
import { ic } from '../../lib/icons.js';
import { fmtHMS, fmtDur } from '/domain/faixas.js';
import { estado } from './state.js';

let inicioDoVideo = null;

export function iniciarPlayerDialogo() {
  const dialogo = /** @type {HTMLDialogElement} */ ($('#dlgPlayer'));
  const video = /** @type {HTMLVideoElement} */ ($('#dpVideo'));
  $('#dpFechar').innerHTML = ic('x');
  video.addEventListener('volumechange', () => {
    if (!video.muted) video.muted = true;
  });
  video.addEventListener('timeupdate', () => {
    if (inicioDoVideo != null)
      $('#dpRelogio').textContent = fmtHMS(inicioDoVideo + video.currentTime * 1000);
  });
  $('#dpFechar').addEventListener('click', () => dialogo.close());
  dialogo.addEventListener('click', e => {
    if (e.target === dialogo) dialogo.close();
  }); // clique fora fecha
  dialogo.addEventListener('close', () => {
    video.pause();
    video.removeAttribute('src');
    video.load();
  });
}

export function assistir(id) {
  const dialogo = /** @type {HTMLDialogElement} */ ($('#dlgPlayer'));
  const video = /** @type {HTMLVideoElement} */ ($('#dpVideo'));
  const alvo = estado.base.videos.find(x => x.id === Number(id));
  if (!alvo) return;
  inicioDoVideo = alvo.inicio;
  $('#dpNome').textContent = alvo.nome;
  $('#dpHoras').textContent =
    alvo.inicio != null
      ? fmtHMS(alvo.inicio) + ' – ' + fmtHMS(alvo.fim) + ' · ' + fmtDur(alvo.duracao)
      : '';
  $('#dpRelogio').textContent = alvo.inicio != null ? fmtHMS(alvo.inicio) : '--:--:--';
  video.muted = true;
  video.src = `/api/videos/${alvo.id}/arquivo`;
  dialogo.showModal();
  video.play().catch(() => {});
}
