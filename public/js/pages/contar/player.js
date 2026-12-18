// O vídeo: eventos do player, o que foi assistido, play/pausa, saltos e velocidade.
import { $, $$, alvo } from '../../lib/dom.js';
import { aviso } from '../../components/toast.js';
import { juntar } from '/domain/faixas.js';
import { prender, trechoAssistido } from './calculos.js';
import {
  estado,
  video,
  sessao,
  podeContar,
  estadoNoTempo,
  minhaCoberturaAgora,
  janelaAgora,
} from './state.js';
import { render, renderTopo, atualizarRelogio } from './render.js';

// ---------- velocidade ----------
// Botões, e a última escolhida fica guardada neste navegador para as próximas contagens
const VELOCIDADES = [0.25, 0.5, 1, 1.5, 2, 3, 4, 8, 16];
const CHAVE_VELOCIDADE = 'contagem.velocidade';

const velocidadeGuardada = () => {
  try {
    const velocidade = Number(localStorage.getItem(CHAVE_VELOCIDADE));
    return VELOCIDADES.includes(velocidade) ? velocidade : 1;
  } catch (e) {
    return 1;
  }
};
const rotuloVelocidade = velocidade => String(velocidade).replace('.', ',') + '×';

function marcarVelocidade() {
  $$('#velGrupo [data-vel]').forEach(botao =>
    botao.classList.toggle('sel', Number(botao.dataset.vel) === video.playbackRate),
  );
}

function definirVelocidade(velocidade) {
  video.playbackRate = velocidade;
  try {
    localStorage.setItem(CHAVE_VELOCIDADE, String(velocidade));
  } catch (_e) {
    // ignorado de propósito
  }
  marcarVelocidade();
}

// Sobe (+1) ou desce (-1) um degrau de velocidade
export function mudarVelocidade(direcao) {
  let indice = VELOCIDADES.indexOf(video.playbackRate);
  if (indice < 0) indice = VELOCIDADES.indexOf(1);
  definirVelocidade(VELOCIDADES[Math.max(0, Math.min(VELOCIDADES.length - 1, indice + direcao))]);
  aviso('Velocidade ' + rotuloVelocidade(video.playbackRate));
}

// ---------- controles ----------
export function playPausa() {
  if (video.paused) video.play().catch(() => {});
  else video.pause();
}

export function pular(segundos) {
  if (isFinite(video.duration))
    video.currentTime = prender(janelaAgora(), video.currentTime + segundos);
}

// ---------- o que foi assistido ----------
function registrarAssistido() {
  if (video.seeking) {
    estado.ultimoTempo = null;
    return;
  }
  const atual = video.currentTime;
  if (estado.ultimoTempo != null && podeContar()) {
    const novo = trechoAssistido(estado.dados, estado.ultimoTempo, atual, video.playbackRate);
    if (novo.length) estado.coberturaPendente = juntar([...estado.coberturaPendente, ...novo], 0.6);
  }
  estado.ultimoTempo = video.paused ? null : atual;
}

function chegouAoFim() {
  if (estado.mostrarFim) return;
  estado.mostrarFim = true;
  renderTopo();
}

export function iniciarPlayer() {
  // sempre sem som
  video.muted = true;
  video.addEventListener('volumechange', () => {
    if (!video.muted) video.muted = true;
  });
  video.src = `/api/videos/${estado.dados.video.id}/arquivo`;
  video.addEventListener('loadedmetadata', () => {
    // Retoma de onde parou (fim do que já foi assistido), senão do começo do trecho
    const cobertura = minhaCoberturaAgora();
    const ondeParou = cobertura.length
      ? Math.max(...cobertura.map(([, fim]) => fim))
      : sessao().ini;
    video.currentTime = Math.min(Math.max(sessao().ini, ondeParou), sessao().fim);
    definirVelocidade(velocidadeGuardada());
    if (video.videoWidth === 0)
      aviso(
        'O navegador não conseguiu mostrar a imagem deste vídeo (talvez H.265). Tente o Edge ou converta o vídeo.',
        'erro',
      );
    render();
    atualizarRelogio();
  });
  video.addEventListener('error', () =>
    aviso('Não consegui carregar o vídeo do servidor.', 'erro'),
  );

  video.addEventListener('timeupdate', () => {
    registrarAssistido();
    const t = video.currentTime;
    if (!video.paused) {
      const situacao = estadoNoTempo(t);
      if (situacao.tipo === 'bloq' && /** @type {HTMLInputElement} */ ($('#chkPular')).checked) {
        if (situacao.b < sessao().fim) {
          video.currentTime = situacao.b + 0.05;
          aviso(
            'Pulando o que já foi contado na contagem #' +
              situacao.sid +
              ' (' +
              situacao.pessoa +
              ')',
          );
        } else {
          video.pause();
          chegouAoFim();
        }
      }
      if (t >= sessao().fim - 0.05) {
        video.pause();
        chegouAoFim();
      }
    }
    atualizarRelogio();
    render();
  });
  video.addEventListener('ended', chegouAoFim);
  video.addEventListener('seeking', () => {
    estado.ultimoTempo = null;
    // não sai do trecho (nem pela barra nativa do player)
    const t = video.currentTime,
      [inicioJanela, fimJanela] = janelaAgora();
    if (t < inicioJanela - 0.3 || t > fimJanela + 0.3) {
      video.currentTime = prender(janelaAgora(), t);
      return;
    }
    if (estado.mostrarFim && video.currentTime < sessao().fim - 0.5) {
      estado.mostrarFim = false;
      renderTopo();
    }
    atualizarRelogio();
  });
  video.addEventListener('seeked', () => {
    estado.ultimoTempo = video.paused ? null : video.currentTime;
  });
  video.addEventListener('play', () => {
    estado.ultimoTempo = video.currentTime;
    $('#btnPlay').textContent = '❚❚ Pausa';
  });
  video.addEventListener('pause', () => {
    registrarAssistido();
    estado.ultimoTempo = null;
    $('#btnPlay').textContent = '▶ Play';
  });
  video.addEventListener('ratechange', marcarVelocidade);

  $('#velGrupo').innerHTML = VELOCIDADES.map(
    velocidade =>
      `<button type="button" data-vel="${velocidade}">${rotuloVelocidade(velocidade)}</button>`,
  ).join('');
  $('#velGrupo').addEventListener('click', e => {
    const botao = alvo(e, '[data-vel]');
    if (botao) definirVelocidade(Number(botao.dataset.vel));
  });
  $('#btnPlay').addEventListener('click', playPausa);
  $('#btnVoltar').addEventListener('click', () => pular(-5));
  $('#btnAvancar').addEventListener('click', () => pular(5));
  // clique no vídeo = play/pausa (mas não quando foi um arraste da lupa)
  video.addEventListener('click', () => {
    if (estado.arrastouLupa) {
      estado.arrastouLupa = false;
      return;
    }
    playPausa();
  });
}
