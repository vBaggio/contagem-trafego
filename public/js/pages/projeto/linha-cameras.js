// Linha do tempo das câmeras: uma faixa por câmera, sobreposição e horários sem vídeo.
import { $, esc } from '../../lib/dom.js';
import { plural } from '../../lib/format.js';
import { ic } from '../../lib/icons.js';
import { fmtHMS, fmtHM, fmtDur, periodoContagem } from '/domain/faixas.js';
import { estado } from './state.js';
import { passoDoEixo } from './escala.js';
import { camera, CAMERAS, resumirCameras, somaSegundos } from './cameras.js';

export function renderLinhaVideos() {
  const { base } = estado;
  const caixa = $('#linhaVideos');
  const videos = base.videos.filter(v => v.inicio != null && v.fim != null);
  if (!videos.length) {
    caixa.innerHTML =
      '<div class="vazio-mini">A linha do tempo aparece quando houver vídeos com horário.</div>';
    $('#resumoCameras').textContent = '';
    return;
  }
  const { t0, t1, tipos, sobreposicao, semVideo } = resumirCameras(videos);
  const duracao = t1 - t0 || 1;
  const esquerda = t => (((t - t0) / duracao) * 100).toFixed(3) + '%';
  const largura = (a, b) => ((Math.max(0, b - a) / duracao) * 100).toFixed(3) + '%';

  const passo = passoDoEixo(duracao, 12);
  let eixo = '';
  for (let t = Math.ceil(t0 / passo) * passo; t <= t1; t += passo)
    eixo += `<span style="left:${esquerda(t)}">${fmtHM(t)}</span><i class="grade-v" style="left:${esquerda(t)}"></i>`;
  const buracos = semVideo
    .map(
      ([a, b]) =>
        `<div class="lv-sem" style="left:${esquerda(a)};width:${largura(a, b)}" title="Sem vídeo: ${fmtHMS(a)}–${fmtHMS(b)} (${fmtDur((b - a) / 1000)})"></div>`,
    )
    .join('');
  const faixas = tipos
    .map(tipo => {
      const lista = videos.filter(v => camera(v) === tipo);
      return `<div class="lv-linha"><div class="lv-rot">${ic(CAMERAS[tipo].ic, 15)}<div>${CAMERAS[tipo].nome}<small>${plural(lista.length, 'vídeo', 'vídeos')}</small></div></div>
      <div class="lv-trilho">${buracos}${lista
        .map(
          v => `<button type="button" class="lv-video cam-${tipo}${v.problema ? ' prob' : ''}" data-ir="${v.id}" style="left:${esquerda(v.inicio)};width:${largura(v.inicio, v.fim)}"
        title="${esc(v.nome)}\n${fmtHMS(v.inicio)} – ${fmtHMS(v.fim)} (${fmtDur(v.duracao)})${v.problema ? '\n⚠ ' + esc(v.problema) : ''}\nclique para assistir"><span>${esc(v.nome.replace(/\.[^.]+$/, ''))}</span></button>`,
        )
        .join('')}</div></div>`;
    })
    .join('');
  const linhaSobreposicao =
    tipos.length > 1
      ? `<div class="lv-linha lv-sobre"><div class="lv-rot">${ic('camadas', 15)}<div>Sobreposição<small>${fmtDur(somaSegundos(sobreposicao))}</small></div></div>
    <div class="lv-trilho">${sobreposicao.map(([a, b]) => `<div class="lv-faixa-sobre" style="left:${esquerda(a)};width:${largura(a, b)}" title="Duas câmeras: ${fmtHMS(a)}–${fmtHMS(b)} (${fmtDur((b - a) / 1000)})"></div>`).join('')}</div></div>`
      : '';
  const periodo = periodoContagem(base.projeto, base.videos);
  const fracao = t => Math.max(0, Math.min(1, (t - t0) / duracao));
  const marcaPeriodo =
    periodo && (periodo.i > t0 + 1000 || periodo.f < t1 - 1000)
      ? `<div class="lv-periodo" style="left:calc(150px + (100% - 166px) * ${fracao(periodo.i)});width:calc((100% - 166px) * ${fracao(periodo.f) - fracao(periodo.i)})" title="Período da contagem: ${fmtHMS(periodo.i)} a ${fmtHMS(periodo.f)}"><span>contagem ${fmtHM(periodo.i)}–${fmtHM(periodo.f)}</span></div>`
      : '';
  caixa.innerHTML = `<div class="lv">${marcaPeriodo}<div class="lv-eixo">${eixo}</div>${faixas}${linhaSobreposicao}</div>
    <div class="legenda"><span><i class="cam-drone"></i>drone</span><span><i class="cam-celular"></i>celular</span>${tipos.length > 1 ? '<span><i class="sobre"></i>sobreposição (2 câmeras)</span>' : ''}<span><i class="hachura"></i>sem vídeo</span><span><i class="prob"></i>com problema</span></div>`;
  $('#resumoCameras').textContent =
    `${fmtHMS(t0)} – ${fmtHMS(t1)} · ${plural(tipos.length, 'câmera', 'câmeras')}${sobreposicao.length ? ' · ' + fmtDur(somaSegundos(sobreposicao)) + ' com duas câmeras' : ''}${semVideo.length ? ' · ' + fmtDur(somaSegundos(semVideo)) + ' sem vídeo' : ''}`;
}
