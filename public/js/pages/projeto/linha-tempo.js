// Linha do tempo por movimento: trechos clicáveis (cada um é uma contagem).
import { $, $$, esc, alvo } from '../../lib/dom.js';
import { pct, plural } from '../../lib/format.js';
import { ic } from '../../lib/icons.js';
import { corPessoa } from '../../lib/person.js';
import { STATUS_SESSAO } from '../../lib/status.js';
import { avatar } from '../../components/avatar.js';
import { fmtHMS, fmtHM, fmtDur } from '/domain/faixas.js';
import { estado, projetoId } from './state.js';
import { passoDoEixo } from './escala.js';

let sessaoSelecionada = null; // contagem selecionada (id da sessão)
let pessoaDestacada = null; // pessoa destacada na legenda
let escalaDoEixo = null; // { t0, t1 } do eixo, para o cursor de hora

// Posição (esquerda) e largura, em %, de um instante ou trecho no eixo de t0 a t1
function escalaPercentual(t0, t1) {
  return {
    esquerda: t => (((Math.max(t0, Math.min(t1, t)) - t0) / (t1 - t0)) * 100).toFixed(3) + '%',
    largura: (a, b) =>
      ((Math.max(0, Math.min(t1, b) - Math.max(t0, a)) / (t1 - t0)) * 100).toFixed(3) + '%',
  };
}

// Horas do eixo e linhas verticais da grade
function htmlEixoEGrade(t0, t1, esquerda) {
  const passo = passoDoEixo(t1 - t0, 10);
  let eixo = '',
    grade = '';
  for (let t = Math.ceil(t0 / passo) * passo; t <= t1; t += passo) {
    eixo += `<span style="left:${esquerda(t)}">${fmtHM(t)}</span>`;
    grade += `<i class="lt-grade" style="left:${esquerda(t)}"></i>`;
  }

  return { eixo, grade };
}

// Faixas de fundo: onde há vídeo dentro do eixo
function htmlFundoDosVideos(videos, { t0, t1, esquerda, largura }) {
  return videos
    .map(v => [Math.max(t0, v.inicio), Math.min(t1, v.fim)])
    .filter(([a, b]) => b > a)
    .map(
      ([a, b]) => `<div class="lt-video" style="left:${esquerda(a)};width:${largura(a, b)}"></div>`,
    )
    .join('');
}

// Linha de um movimento: trechos salvos e contagens em andamento. `contar` registra a pessoa de
// cada trecho para a legenda.
function htmlLinhaDoMovimento(movimento, relatorio, fundo, escala, contar) {
  const { t0, t1, esquerda, largura } = escala;
  const salvos = movimento.linha
    .map(s => {
      contar(s.pessoa);
      return `<button type="button" class="lt-seg${s.substitui ? ' recont' : ''}" data-sid="${s.sessao_id}" data-mov="${movimento.id}" data-i="${s.i}" data-f="${s.f}" data-pessoa="${esc(s.pessoa)}" data-itens="${s.itens}" data-video="${esc(s.video)}" style="left:${esquerda(s.i)};width:${largura(s.i, s.f)};--cor:${corPessoa(s.pessoa)}" aria-label="Contagem #${s.sessao_id} de ${esc(s.pessoa)}"></button>`;
    })
    .join('');
  const rascunhos = relatorio.sessoes
    .filter(
      s =>
        s.movimento_id === movimento.id &&
        s.status === 'andamento' &&
        s.relogio_ini != null &&
        s.relogio_fim > t0 &&
        s.relogio_ini < t1,
    )
    .map(s => {
      contar(s.pessoa);
      return `<button type="button" class="lt-seg rasc" data-sid="${s.id}" data-mov="${movimento.id}" data-i="${s.relogio_ini}" data-f="${s.relogio_fim}" data-pessoa="${esc(s.pessoa)}" data-itens="${s.contagens}" data-video="${esc(s.video)}" data-and="1" style="left:${esquerda(s.relogio_ini)};width:${largura(s.relogio_ini, s.relogio_fim)};--cor:${corPessoa(s.pessoa)}" aria-label="Contagem em andamento #${s.id} de ${esc(s.pessoa)}"></button>`;
    })
    .join('');
  const cobertura = movimento.cobertura;

  return `<div class="lt-linha" data-mov="${movimento.id}">
      <div class="lt-rot" title="${esc(movimento.rotulo)}"><b>${esc(movimento.codigo)}</b>${movimento.nome ? `<span>${esc(movimento.nome)}</span>` : ''}</div>
      <div class="lt-trilho">${fundo}${salvos}${rascunhos}</div>
      <div class="lt-pct${cobertura >= 0.995 ? ' feito' : ''}" title="${pct(cobertura)} do período contado"><span>${cobertura >= 0.995 ? '✓ ' : ''}${pct(cobertura)}</span></div>
    </div>`;
}

// Título de cada grupo de movimentos da mesma origem
const htmlTituloDaOrigem = movimento =>
  `<div class="lt-origem">Origem ${esc(movimento.origem_codigo)}${movimento.origem_nome ? ` <span>· ${esc(movimento.origem_nome)}</span>` : ''}</div>`;

// Um botão por pessoa (destaca os trechos dela) e, com destaque ativo, o de mostrar todos
function htmlLegenda(nomes) {
  return (
    [...nomes]
      .sort()
      .map(
        nome =>
          `<button type="button" class="chip-leg${pessoaDestacada === nome ? ' sel' : ''}" data-pessoa-leg="${esc(nome)}" title="Destacar só os trechos de ${esc(nome)}"><i style="--cor:${corPessoa(nome)}"></i>${esc(nome)}</button>`,
      )
      .join('') +
    (pessoaDestacada
      ? '<button type="button" class="chip-leg limpar" data-pessoa-leg="">mostrar todos</button>'
      : '')
  );
}

export function renderLinhaTempo() {
  const relatorio = estado.painel;
  const caixa = $('#linhaTempo');
  const videos = relatorio.videos.filter(v => v.inicio != null && v.fim != null);
  if (!videos.length || !relatorio.movimentos.length) {
    caixa.innerHTML =
      '<div class="vazio">A linha do tempo aparece quando houver vídeos com horário e movimentos cadastrados.</div>';
    $('#legenda').innerHTML = '';
    $('#ltDetalhe').hidden = true;
    return;
  }
  const periodo = relatorio.periodoContagem;
  const t0 = periodo ? periodo.i : Math.min(...videos.map(v => v.inicio)),
    t1 = periodo ? periodo.f : Math.max(...videos.map(v => v.fim));
  escalaDoEixo = { t0, t1 };
  const escala = { t0, t1, ...escalaPercentual(t0, t1) };
  const { eixo, grade } = htmlEixoEGrade(t0, t1, escala.esquerda);
  const fundo = htmlFundoDosVideos(videos, escala);
  const pessoas = new Map();
  const contar = nome => pessoas.set(nome, (pessoas.get(nome) || 0) + 1);
  let origemAnterior = null,
    linhas = '';
  for (const movimento of relatorio.movimentos) {
    if (movimento.origem_id !== origemAnterior) {
      origemAnterior = movimento.origem_id;
      linhas += htmlTituloDaOrigem(movimento);
    }
    linhas += htmlLinhaDoMovimento(movimento, relatorio, fundo, escala, contar);
  }
  caixa.innerHTML = `<div class="lt${pessoaDestacada ? ' filtrando' : ''}">
    <div class="lt-eixo">${eixo}</div>
    <div class="lt-corpo"><div class="lt-grades">${grade}</div>${linhas}<div class="lt-cursor" hidden><span></span></div></div></div>`;
  $('#legenda').innerHTML = htmlLegenda(pessoas.keys());
  if (pessoaDestacada)
    $$('#linhaTempo .lt-seg').forEach(botao =>
      botao.classList.toggle('apagado', botao.dataset.pessoa !== pessoaDestacada),
    );
  marcarSelecao();
}

function marcarSelecao() {
  $$('#linhaTempo .lt-seg').forEach(botao =>
    botao.classList.toggle(
      'sel',
      sessaoSelecionada != null && Number(botao.dataset.sid) === sessaoSelecionada,
    ),
  );
  $$('#linhaTempo .lt-linha').forEach(linha =>
    linha.classList.toggle(
      'sel',
      sessaoSelecionada != null && !!linha.querySelector('.lt-seg.sel'),
    ),
  );
  const caixa = $('#ltDetalhe');
  const sessao =
    sessaoSelecionada != null && estado.painel.sessoes.find(x => x.id === sessaoSelecionada);
  if (!sessao) {
    caixa.hidden = true;
    return;
  }
  const status = STATUS_SESSAO[sessao.status];
  const minha = sessao.pessoa_id === estado.eu.id && sessao.status === 'andamento';
  caixa.hidden = false;
  caixa.innerHTML = `<span class="lt-d-cod">${esc(sessao.codigo)}</span>
    <div class="lt-d-info"><b>Contagem #${sessao.id}</b> · ${avatar(sessao.pessoa)} ${esc(sessao.pessoa)} <span class="selo ${status.classe}">${status.rotulo}</span>
      <small>${esc(sessao.descricao || '')}${sessao.descricao ? ' · ' : ''}${esc(sessao.video)} · ${sessao.relogio_ini != null ? fmtHMS(sessao.relogio_ini) + '–' + fmtHMS(sessao.relogio_fim) : ''} · ${plural(sessao.contagens, 'item', 'itens')} · ${fmtDur(sessao.segundos)} assistidos</small></div>
    <a class="botao primario" href="/contar?projeto=${projetoId}&sessao=${sessao.id}">${ic(minha ? 'play' : 'olho')}${minha ? 'Continuar contagem' : 'Abrir revisão'}</a>
    <button class="btn-ic" data-lt="fechar" title="Tirar a seleção (Esc)" aria-label="Tirar a seleção (Esc)">${ic('x')}</button>`;
}

const abrirSessao = id => {
  location.href = `/contar?projeto=${projetoId}&sessao=${id}`;
};

export function iniciarLinhaTempo() {
  $('#linhaTempo').addEventListener('click', e => {
    const botao = alvo(e, '.lt-seg');
    if (!botao) return;
    const id = Number(botao.dataset.sid);
    sessaoSelecionada = sessaoSelecionada === id ? null : id;
    marcarSelecao();
  });
  $('#linhaTempo').addEventListener('dblclick', e => {
    const botao = alvo(e, '.lt-seg');
    if (botao) abrirSessao(botao.dataset.sid);
  });
  $('#linhaTempo').addEventListener('keydown', e => {
    const botao = alvo(e, '.lt-seg');
    if (botao && e.key === 'Enter' && sessaoSelecionada === Number(botao.dataset.sid)) {
      e.preventDefault();
      abrirSessao(botao.dataset.sid);
    }
  });
  $('#ltDetalhe').addEventListener('click', e => {
    if (alvo(e, '[data-lt="fechar"]')) {
      sessaoSelecionada = null;
      marcarSelecao();
    }
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && sessaoSelecionada != null) {
      sessaoSelecionada = null;
      marcarSelecao();
    }
  });
  $('#legenda').addEventListener('click', e => {
    const botao = alvo(e, '[data-pessoa-leg]');
    if (!botao) return;
    pessoaDestacada =
      botao.dataset.pessoaLeg && pessoaDestacada !== botao.dataset.pessoaLeg
        ? botao.dataset.pessoaLeg
        : null;
    renderLinhaTempo();
  });
  iniciarCartaoDeHora();
}

// cartão ao passar o mouse e linha vertical com a hora
function iniciarCartaoDeHora() {
  const cartao = $('#ltTip');
  $('#linhaTempo').addEventListener('mousemove', e => {
    const corpo = $('#linhaTempo .lt-corpo'),
      trilho = $('#linhaTempo .lt-trilho');
    if (!corpo || !trilho || !escalaDoEixo) return;
    const caixaTrilho = trilho.getBoundingClientRect(),
      caixaCorpo = corpo.getBoundingClientRect();
    const cursor = $('#linhaTempo .lt-cursor');
    if (e.clientX >= caixaTrilho.left && e.clientX <= caixaTrilho.right) {
      const t =
        escalaDoEixo.t0 +
        ((e.clientX - caixaTrilho.left) / caixaTrilho.width) * (escalaDoEixo.t1 - escalaDoEixo.t0);
      cursor.hidden = false;
      cursor.style.left = e.clientX - caixaCorpo.left + 'px';
      cursor.firstChild.textContent = fmtHMS(t);
    } else cursor.hidden = true;
    const botao = alvo(e, '.lt-seg');
    if (!botao) {
      cartao.hidden = true;
      return;
    }
    const movimento = estado.painel.movimentos.find(x => x.id === Number(botao.dataset.mov));
    const i = Number(botao.dataset.i),
      f = Number(botao.dataset.f);
    cartao.innerHTML = `<div class="tt-cab"><b>${esc(movimento ? movimento.codigo : '')}</b> ${esc(movimento && movimento.nome ? movimento.nome : '')}${botao.dataset.and ? ' <span class="selo andamento">em andamento</span>' : ''}</div>
    <div>${avatar(botao.dataset.pessoa)} ${esc(botao.dataset.pessoa)} · contagem #${botao.dataset.sid}</div>
    <div class="tt-l">${ic('relogio', 13)}${fmtHMS(i)} – ${fmtHMS(f)} <span>(${fmtDur((f - i) / 1000)})</span></div>
    <div class="tt-l">${ic('video', 13)}${esc(botao.dataset.video)} · ${plural(Number(botao.dataset.itens), 'item', 'itens')}</div>
    <div class="tt-dica">clique para selecionar · duplo clique abre</div>`;
    cartao.hidden = false;
    const largura = cartao.offsetWidth,
      altura = cartao.offsetHeight;
    cartao.style.left = Math.min(window.innerWidth - largura - 10, e.clientX + 14) + 'px';
    cartao.style.top =
      (e.clientY + 18 + altura > window.innerHeight ? e.clientY - altura - 12 : e.clientY + 18) +
      'px';
  });
  window.addEventListener(
    'scroll',
    () => {
      cartao.hidden = true;
    },
    { passive: true },
  );
  $('#linhaTempo').addEventListener('mouseleave', () => {
    cartao.hidden = true;
    const cursor = $('#linhaTempo .lt-cursor');
    if (cursor) cursor.hidden = true;
  });
}
