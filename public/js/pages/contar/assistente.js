// Assistente "Nova contagem": escolher movimento, vídeo e trecho.
import { $, $$, $campo, esc, alvo } from '../../lib/dom.js';
import { api } from '../../lib/api.js';
import { plural, pct } from '../../lib/format.js';
import { params } from '../../lib/url.js';
import { TIPOS } from '/domain/categorias.js';
import { descricaoMov } from '/domain/rotulos.js';
import { fmtHMS, fmtDur } from '/domain/faixas.js';
import { projetoId } from './state.js';
import { somaTrechos, lerHora } from './trechos.js';
import {
  estadoDoMovimento,
  resumirVideo,
  analisarVideo,
  limitarTrecho,
  resumirTrecho,
} from './calculos-assistente.js';

// O que a pessoa já escolheu e o que foi calculado para o vídeo escolhido
const escolha = {
  base: null,
  painel: null,
  movimento: null,
  ocupacao: null, // o que já foi contado/está sendo contado neste movimento
  video: null,
  ini: 0,
  fim: 0,
  limites: [0, 0], // parte do vídeo dentro do período
  salvos: [],
  rascunhos: [],
  faltam: [], // buracos: pedaços do vídeo que ninguém contou nem está contando
  recontar: [], // pedaços contados só em vídeos com problema, que este vídeo também cobre
};

// Etapas: só a atual fica aberta; as anteriores viram um resumo com "Trocar"
function irPara(numero, rolar = true) {
  for (const k of [1, 2, 3]) {
    const etapa = $('#etapa' + k);
    etapa.classList.toggle('ativa', k === numero);
    etapa.classList.toggle('feita', k < numero);
    etapa.classList.toggle('futura', k > numero);
  }
  if (rolar && numero > 1)
    requestAnimationFrame(() =>
      $('#etapa' + numero).scrollIntoView({ behavior: 'smooth', block: 'start' }),
    );
}

// ---- 1. movimento: uma linha por origem, um botão por destino
function htmlMovimentos() {
  const { base, painel } = escolha;
  return base.origens
    .map(origem => {
      const movimentos = base.movimentos.filter(m => m.origem_id === origem.id);
      if (!movimentos.length) return '';
      return `<div class="linha-origem">
      <div class="rot-origem"><b>Origem ${esc(origem.codigo)}</b>${origem.nome ? `<span class="muted">${esc(origem.nome)}</span>` : ''}<span class="selo">${TIPOS[origem.tipo].nome}</span></div>
      <div class="mov-chips">${movimentos
        .map(movimento => {
          const situacao = estadoDoMovimento(painel, movimento);
          const dica = `${movimento.codigo}: origem ${origem.codigo} → destino ${movimento.destino}${movimento.nome ? ' · ' + movimento.nome : ''} — ${pct(situacao.c)} contado${situacao.quem.length ? ' · ' + situacao.quem.join(', ') + ' contando agora' : ''}`;
          return `<button type="button" class="mov-chip ${situacao.classe}${situacao.quem.length ? ' vivo' : ''}" data-mov="${movimento.id}" title="${esc(dica)}">
          <span class="mc-cod">${esc(movimento.codigo)}</span>
          <span class="mc-desc">${esc(movimento.nome || '')}</span>
          <span class="mc-pct">${situacao.classe === 'feito' ? '✓' : pct(situacao.c)}</span>
          <span class="mc-barra"><i style="width:${Math.round(situacao.c * 100)}%"></i></span>
        </button>`;
        })
        .join('')}</div>
    </div>`;
    })
    .join('');
}

async function escolherMovimento(id) {
  const { base, painel } = escolha;
  escolha.movimento = base.movimentos.find(m => m.id === id);
  if (!escolha.movimento) return;
  const movimento = escolha.movimento;
  $$('#listaMov .mov-chip').forEach(botao =>
    botao.classList.toggle('sel', Number(botao.dataset.mov) === id),
  );
  const situacao = estadoDoMovimento(painel, movimento);
  $('#resumo1').innerHTML =
    `<b class="cod-grande">${esc(movimento.codigo)}</b>${descricaoMov(movimento) ? ' ' + esc(descricaoMov(movimento)) : ''} <span class="muted">· ${pct(situacao.c)} contado</span>`;
  escolha.ocupacao = await api('GET', `/api/movimentos/${movimento.id}/ocupacao`);
  escolha.video = null;
  mostrarVideos();
  irPara(2);
}

// ---- 2. vídeo: cartões com o que já foi contado neste movimento
function htmlCartaoVideo(video) {
  const resumo = resumirVideo(video, escolha.ocupacao);
  if (resumo.situacao === 'sem-horario') {
    return `<div class="vid-card desab"><b>${esc(video.nome)}</b><small>sem horário de início — ajuste na aba Vídeos do projeto</small></div>`;
  }
  if (resumo.situacao === 'fora-do-periodo') {
    return `<div class="vid-card desab" title="O período da contagem é definido nas Configurações do projeto"><span class="vc-nome">${esc(video.nome)}</span>
          <span class="vc-hora num">${fmtHMS(video.inicio)} – ${fmtHMS(video.fim)}</span><span class="mini-trilho"><span class="fp" style="left:0;width:100%"></span></span>
          <span class="vc-situ">fora do período da contagem</span></div>`;
  }
  const duracao = video.duracao;
  const posicao = x => ((x / duracao) * 100).toFixed(2) + '%';
  const { limites, util, salvos, rascunhos, livre, corte } = resumo;
  const [de, ate] = limites;
  const situacao =
    livre < 5
      ? '<span class="vc-ok">✓ todo contado</span>'
      : livre >= util - 5
        ? `falta tudo · ${fmtDur(util)}`
        : `falta <b>${fmtDur(livre)}</b> de ${fmtDur(util)}`;
  return `<button type="button" class="vid-card${livre < 5 ? ' contado' : ''}${video.problema ? ' problema' : ''}" data-video="${video.id}">
        <span class="vc-nome">${esc(video.nome)}</span>
        <span class="vc-hora num">${fmtHMS(video.inicio)} – ${fmtHMS(video.fim)}</span>
        <span class="mini-trilho">${de > 0 ? `<span class="fp" style="left:0;width:${posicao(de)}"></span>` : ''}${ate < duracao ? `<span class="fp" style="left:${posicao(ate)};width:${posicao(duracao - ate)}"></span>` : ''}${salvos.map(([a, b]) => `<span class="s" style="left:${posicao(a)};width:${posicao(b - a)}"></span>`).join('')}${rascunhos.map(([a, b]) => `<span class="r" style="left:${posicao(a)};width:${posicao(b - a)}"></span>`).join('')}</span>
        <span class="vc-situ">${situacao}${corte ? ` <span class="vc-corte" title="Só esta parte está no período da contagem">· conta ${fmtHMS(video.inicio + de * 1000)}–${fmtHMS(video.inicio + ate * 1000)}</span>` : ''}</span>
        ${video.problema ? `<span class="vc-prob">⚠ ${esc(video.problema)}</span>` : ''}
      </button>`;
}

function mostrarVideos() {
  $('#listaVid').innerHTML =
    escolha.ocupacao.videos.map(htmlCartaoVideo).join('') ||
    '<div class="vazio">Nenhum vídeo no projeto. Leia a pasta na aba Vídeos do projeto.</div>';
}

// ---- 3. trecho
function prepararTrecho() {
  const analise = analisarVideo(escolha.video, escolha.ocupacao);
  escolha.limites = analise.limites;
  escolha.salvos = analise.salvos;
  escolha.rascunhos = analise.rascunhos;
  escolha.faltam = analise.faltam;
  escolha.recontar = analise.recontar;
  [escolha.ini, escolha.fim] = analise.sugestao;
  $('#planoIni').textContent = fmtHMS(escolha.video.inicio);
  $('#planoFim').textContent = fmtHMS(escolha.video.fim);
  /** @type {HTMLInputElement} */ ($('input[name="modo"][value="livre"]')).checked = true;
  atualizarTrecho();
}

function htmlBarraPlano() {
  const { video, ini, fim, limites, salvos, rascunhos } = escolha;
  const duracao = video.duracao;
  const posicao = x => ((x / duracao) * 100).toFixed(2) + '%';
  return (
    `<div class="z fora" style="left:0;width:${posicao(ini)}"></div><div class="z fora" style="left:${posicao(fim)};width:${posicao(duracao - fim)}"></div>` +
    (limites[0] > 0
      ? `<div class="z fora-periodo" style="left:0;width:${posicao(limites[0])}" title="Antes do início da contagem"></div>`
      : '') +
    (limites[1] < duracao
      ? `<div class="z fora-periodo" style="left:${posicao(limites[1])};width:${posicao(duracao - limites[1])}" title="Depois do fim da contagem"></div>`
      : '') +
    salvos
      .map(
        ([a, b]) =>
          `<div class="z meu" style="left:${posicao(a)};width:${posicao(b - a)};height:100%;opacity:.55"></div>`,
      )
      .join('') +
    rascunhos
      .map(
        ([a, b]) => `<div class="z bloq" style="left:${posicao(a)};width:${posicao(b - a)}"></div>`,
      )
      .join('') +
    `<div class="cabeca" style="left:${posicao(ini)};background:var(--brand);width:3px"></div><div class="cabeca" style="left:${posicao(fim)};background:var(--brand);width:3px"></div>`
  );
}

function atualizarTrecho() {
  const { video, movimento, ocupacao, ini, fim, limites, salvos } = escolha;
  const duracao = video.duracao;
  $('#barraPlano').innerHTML = htmlBarraPlano();
  $campo('#inIni').value = fmtHMS(video.inicio + ini * 1000);
  $campo('#inFim').value = fmtHMS(video.inicio + fim * 1000);
  renderFaltam();
  const { relogioIni, relogioFim, salvoNoTrecho, rascunhosNoTrecho, itensNoTrecho, quemContou } =
    resumirTrecho({ video, ocupacao, salvos, ini, fim });
  const periodo = ocupacao.projeto.periodo;
  const cortado = periodo && (limites[0] > 0.5 || limites[1] < duracao - 0.5);
  let html = cortado
    ? `<div class="aviso-caixa amarelo" style="margin-bottom:8px">O período da contagem vai de <b>${fmtHMS(periodo.i)}</b> a <b>${fmtHMS(periodo.f)}</b>: deste vídeo só vale de ${fmtHMS(video.inicio + limites[0] * 1000)} a ${fmtHMS(video.inicio + limites[1] * 1000)}.</div>`
    : '';
  html += `<div class="aviso-caixa azul">Trecho de <b>${fmtHMS(relogioIni)}</b> a <b>${fmtHMS(relogioFim)}</b> (${fmtDur(fim - ini)}).`;
  html += salvoNoTrecho.length
    ? ` Destes, <b>${fmtDur(somaTrechos(salvoNoTrecho))}</b> já foram contados e salvos por ${esc(quemContou.join(', '))} — ${plural(itensNoTrecho, 'item', 'itens')}.</div>`
    : ' Nada contado ainda neste horário.</div>';
  if (rascunhosNoTrecho.length) {
    html += `<div class="aviso-caixa vermelho">${esc(rascunhosNoTrecho.map(r => r.pessoa + ' está contando ' + fmtHMS(r.i) + '–' + fmtHMS(r.f) + ' (' + r.video + ')').join('; '))}. Escolha um trecho fora desse horário.</div>`;
  }
  $('#resumoTrecho').innerHTML = html;
  // a escolha de modo só aparece quando há algo já contado no trecho
  $('#modo').hidden = !salvoNoTrecho.length;
  if (!salvoNoTrecho.length)
    /** @type {HTMLInputElement} */ ($('input[name="modo"][value="livre"]')).checked = true;
  $('#comecarResumo').innerHTML =
    `<b>${esc(movimento.codigo)}</b> · ${esc(video.nome)} · <span class="num">${fmtHMS(relogioIni)}–${fmtHMS(relogioFim)}</span> <span class="muted">(${fmtDur(fim - ini)})</span>`;
  /** @type {HTMLButtonElement} */ ($('#btnComecar')).disabled =
    !!rascunhosNoTrecho.length || fim - ini < 1;
  $('#erroTrecho').hidden = true;
}

// Buracos deste vídeo: cada um vira uma contagem própria
const perto = (x, y) => Math.abs(x - y) < 0.5;

function renderFaltam() {
  const { video, ini, fim, salvos, rascunhos, faltam, recontar } = escolha;
  const caixa = $('#faltam');
  const avisoProblema = video.problema
    ? `<div class="aviso-caixa amarelo" style="margin:10px 0 0">⚠ Este vídeo está marcado com problema: ${esc(video.problema)}.</div>`
    : '';
  if (!salvos.length && !rascunhos.length) {
    caixa.innerHTML = avisoProblema;
    return;
  }
  const hora = x => fmtHMS(video.inicio + x * 1000);
  const chip = (tipo, [a, b], indice, extra = '') =>
    `<button type="button" class="chip${tipo === 'recontar' ? ' ruim' : ''}${perto(a, ini) && perto(b, fim) ? ' sel' : ''}" data-${tipo}="${indice}">${extra}${hora(a)} – ${hora(b)} <small>${fmtDur(b - a)}</small></button>`;
  let html = avisoProblema;
  html += faltam.length
    ? `<div class="rot-faltam">${faltam.length > 1 ? 'Faltam ' + faltam.length + ' trechos' : 'Falta 1 trecho'} neste vídeo (${fmtDur(somaTrechos(faltam))}). Escolha um: cada trecho é uma contagem.</div>
        <div class="chips">${faltam.map((trecho, k) => chip('falta', trecho, k)).join('')}</div>`
    : '<div class="aviso-caixa verde" style="margin:10px 0 0">Este vídeo já foi todo contado neste movimento.</div>';
  if (recontar.length) {
    html += `<div class="rot-faltam">Contados num vídeo com problema — dá para recontar com este vídeo (substitui ao salvar):</div>
        <div class="chips">${recontar.map((trecho, k) => chip('recontar', trecho, k, '⚠ ')).join('')}</div>`;
  }
  caixa.innerHTML = html;
}

function ligarEtapaVideo() {
  $('#listaVid').addEventListener('click', e => {
    const botao = alvo(e, '[data-video]');
    if (!botao) return;
    $$('#listaVid .vid-card').forEach(cartao => cartao.classList.toggle('sel', cartao === botao));
    escolha.video = escolha.ocupacao.videos.find(v => v.id === Number(botao.dataset.video));
    const video = escolha.video;
    $('#resumo2').innerHTML =
      `<b>${esc(video.nome)}</b> <span class="muted num">${fmtHMS(video.inicio)} – ${fmtHMS(video.fim)} · ${fmtDur(video.duracao)}</span>`;
    prepararTrecho();
    irPara(3);
  });
}

function ligarEtapaTrecho() {
  $('#faltam').addEventListener('click', e => {
    const botao = alvo(e, '[data-falta], [data-recontar]');
    if (!botao) return;
    const substitui = botao.dataset.recontar != null;
    const escolhido = substitui
      ? escolha.recontar[Number(botao.dataset.recontar)]
      : escolha.faltam[Number(botao.dataset.falta)];
    if (!escolhido) return;
    [escolha.ini, escolha.fim] = escolhido;
    /** @type {HTMLInputElement} */ (
      $('input[name="modo"][value="' + (substitui ? 'substituir' : 'livre') + '"]')
    ).checked = true;
    atualizarTrecho();
  });
  const campoTrecho = () => {
    const { video, limites } = escolha;
    const a = (lerHora($campo('#inIni').value, video.inicio) - video.inicio) / 1000;
    const b = (lerHora($campo('#inFim').value, video.inicio) - video.inicio) / 1000;
    [escolha.ini, escolha.fim] = limitarTrecho(a, b, limites);
    atualizarTrecho();
  };
  $('#inIni').addEventListener('change', campoTrecho);
  $('#inFim').addEventListener('change', campoTrecho);
  $('#btnVideoTodo').addEventListener('click', () => {
    [escolha.ini, escolha.fim] = escolha.limites;
    atualizarTrecho();
  });
  $('#barraPlano').addEventListener('click', e => {
    const caixa = $('#barraPlano').getBoundingClientRect();
    const x = ((e.clientX - caixa.left) / caixa.width) * escolha.video.duracao;
    if (Math.abs(x - escolha.ini) < Math.abs(x - escolha.fim)) escolha.ini = x;
    else escolha.fim = x;
    atualizarTrecho();
  });
  $('#btnComecar').addEventListener('click', async () => {
    try {
      const resposta = await api('POST', '/api/sessoes', {
        movimento_id: escolha.movimento.id,
        video_id: escolha.video.id,
        ini: escolha.ini,
        fim: escolha.fim,
        substitui: $campo('input[name="modo"]:checked').value === 'substituir',
      });
      location.replace(`/contar?projeto=${projetoId}&sessao=${resposta.id}`);
    } catch (err) {
      const mensagem = $('#erroTrecho');
      mensagem.textContent = err.message;
      mensagem.hidden = false;
    }
  });
}

export async function assistente(base) {
  escolha.base = base;
  $('#assistente').hidden = false;
  $('#subAssist').textContent = base.projeto.nome;
  if (base.projeto.encerrado) {
    $('#listaMov').innerHTML =
      '<div class="aviso-caixa amarelo">Este projeto está encerrado. Reabra o projeto para contar.</div>';
    return;
  }
  escolha.painel = await api('GET', `/api/projetos/${projetoId}/painel`);

  $$('[data-trocar]').forEach(botao =>
    botao.addEventListener('click', () => irPara(Number(botao.dataset.trocar))),
  );
  irPara(1, false);

  if (!base.movimentos.length) {
    $('#listaMov').innerHTML =
      `<div class="vazio">Nenhum movimento cadastrado. <a href="/projeto?id=${projetoId}#movimentos">Cadastre origens e destinos</a>.</div>`;
    return;
  }
  $('#listaMov').innerHTML = htmlMovimentos();
  $('#listaMov').addEventListener('click', e => {
    const botao = alvo(e, '[data-mov]');
    if (botao) escolherMovimento(Number(botao.dataset.mov));
  });
  ligarEtapaVideo();
  ligarEtapaTrecho();

  // Atalho: ?movimento=ID já escolhe o movimento
  const movimentoPre = Number(params.get('movimento'));
  if (movimentoPre) escolherMovimento(movimentoPre);
}
