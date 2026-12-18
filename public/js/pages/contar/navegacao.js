// Barra do trecho (clique vai para o ponto) e atalhos para abrir a contagem dona de um trecho.
import { $, alvo } from '../../lib/dom.js';
import { video, projetoId, sessaoId, janelaAgora } from './state.js';
import { prender } from './calculos.js';
import { salvarTudo } from './sync-queue.js';

// Ir até a contagem dona de um trecho bloqueado (botão no aviso ou duplo clique na barra)
async function irParaSessao(id) {
  if (!id || Number(id) === sessaoId) return;
  video.pause();
  try {
    await salvarTudo();
  } catch (e) {
    /* o que faltar é reenviado depois */
  }
  location.href = `/contar?projeto=${projetoId}&sessao=${id}`;
}

export function iniciarNavegacao() {
  document.addEventListener('click', e => {
    const botao = alvo(e, '[data-ir-sessao]');
    if (botao) irParaSessao(botao.dataset.irSessao);
  });
  $('#barra').addEventListener('dblclick', e => {
    const zona = alvo(e, '.z.bloq');
    if (zona) irParaSessao(zona.dataset.sid);
  });
  $('#barra').addEventListener('click', e => {
    const caixa = $('#barra').getBoundingClientRect();
    const [inicioJanela, fimJanela] = janelaAgora();
    video.currentTime = prender(
      janelaAgora(),
      inicioJanela + ((e.clientX - caixa.left) / caixa.width) * (fimJanela - inicioJanela),
    );
  });
}
