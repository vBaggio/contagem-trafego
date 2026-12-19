// Página inicial: visão geral de todos os projetos.
import { $, $form, alvo, esc } from '../lib/dom.js';
import { api, TIMEOUT_LEITURA_PASTA_MS } from '../lib/api.js';
import { garantirPessoa } from '../lib/login.js';
import { quando, pct, largura, plural, dataBr } from '../lib/format.js';
import { armazenamentoDaAba } from '../lib/storage.js';
import { repetir } from '../lib/polling.js';
import { ic } from '../lib/icons.js';
import { montarTopo, marcarConexao } from '../components/topbar.js';
import { avatar } from '../components/avatar.js';
import { htmlContandoAgora } from '../components/contando-agora.js';
import { htmlFeed } from '../components/feed.js';
import { iniciarPagina } from '../components/falha-carregamento.js';
import { prepararCampoPasta } from '../components/folder-field.js';
import { fmtHMS, fmtHM, fmtDur } from '/domain/faixas.js';
import {
  montarPeriodoCampos,
  ajustarPeriodoCampos,
  lerPeriodo,
  periodoPadrao,
  erroDoPeriodo,
  htmlPreviaPeriodo,
} from '../components/periodo-campos.js';

const PERIODO_PADRAO = { data: null, hora_ini: null, hora_fim: null, duracao_min: null };
const BLOCO_PADRAO_MIN = 15; // padrão da tabela projetos, para a linha de prévia do período

// Salva o período escolhido no projeto recém-criado; devolve a mensagem de erro, ou null
async function gravarPeriodo(id, periodo) {
  try {
    await api('PUT', '/api/projetos/' + id, periodo);

    return null;
  } catch (err) {
    return err.message;
  }
}

// Lê a pasta no projeto novo e guarda o resultado (e o período, se não for o padrão) para a página do projeto
async function lerPastaDoProjeto(id, pasta, periodo) {
  let leitura;
  try {
    leitura = await api(
      'POST',
      `/api/projetos/${id}/videos/ler-pasta`,
      { pasta },
      { timeoutMs: TIMEOUT_LEITURA_PASTA_MS },
    );
  } catch (err) {
    armazenamentoDaAba.guardar('leitura-pasta-' + id, { erro: err.message });
    return;
  }

  const erroPeriodo = periodoPadrao(periodo) ? null : await gravarPeriodo(id, periodo);
  if (erroPeriodo) leitura.avisos.push('Não consegui salvar o período: ' + erroPeriodo);
  armazenamentoDaAba.guardar('leitura-pasta-' + id, leitura);
}

let nEventos = 6; // a atividade carrega aos poucos ("Ver mais")

const kpi = (icone, rot, val, sub, cls = '') => `<div class="cartao kpi ${cls}">
  <div class="kpi-topo"><span class="kpi-ic">${ic(icone, 18)}</span><span class="rot">${rot}</span></div>
  <div class="val">${val}</div><div class="sub">${sub}</div></div>`;

function cartaoProjeto(p) {
  const per = p.periodo || [];
  const dia = per.length ? dataBr(per[0].i) : null;
  const nada = Math.max(0, p.movimentos - p.mov_feitos - p.mov_parciais);
  const seg = (n, cls) => (n ? `<span class="${cls}" style="flex:${n}" title=""></span>` : '');
  return `<article class="cartao proj">
    <a class="proj-link" href="/projeto?id=${p.id}" aria-label="Abrir ${esc(p.nome)}"></a>
    <div class="linha1">
      <div class="proj-tit"><h2>${esc(p.nome)}</h2>
        <div class="proj-meta">
          ${p.local ? `<span>${ic('local', 14)}${esc(p.local)}</span>` : ''}
          ${dia ? `<span>${ic('calendario', 14)}${dia}</span>` : ''}
          ${per.length ? `<span>${ic('relogio', 14)}${fmtHM(per[0].i)}–${fmtHM(per[per.length - 1].f)}</span>` : ''}
        </div>
      </div>
      <span class="selo ${p.encerrado ? 'encerrado' : 'ativo'}">${p.encerrado ? 'Encerrado' : 'Em contagem'}</span>
    </div>
    <div class="proj-prog">
      <div class="proj-pct">${pct(p.progresso)}<small>do período contado</small></div>
      <div class="proj-barras">
        <div class="barra-prog"><div style="width:${largura(p.progresso)}"></div></div>
        ${
          p.movimentos
            ? `<div class="barra-mov" title="Movimentos: ${p.mov_feitos} completos, ${p.mov_parciais} em parte, ${nada} sem contagem">${seg(p.mov_feitos, 'feito')}${seg(p.mov_parciais, 'parcial')}${seg(nada, 'nada')}</div>
        <div class="leg-mov"><span><i class="feito"></i>${p.mov_feitos} completos</span><span><i class="parcial"></i>${p.mov_parciais} em parte</span><span><i class="nada"></i>${nada} sem contagem</span></div>`
            : '<div class="muted pequeno">Nenhum movimento cadastrado ainda.</div>'
        }
      </div>
    </div>
    <div class="numeros">
      <div><b>${p.contagens.toLocaleString('pt-BR')}</b><span>itens contados</span></div>
      <div><b>${p.movimentos}</b><span>movimentos</span></div>
      <div><b>${p.videos}</b><span>vídeos</span></div>
      <div><b>${p.sessoes_andamento}</b><span>em andamento</span></div>
    </div>
    <div class="proj-rodape">
      <div class="pessoas">${p.pessoas.map(n => avatar(n)).join('')}</div>
      <span class="muted pequeno">${p.ultima_contagem ? 'última contagem ' + quando(p.ultima_contagem) : 'sem contagens ainda'}</span>
      <span class="proj-acoes">
        ${!p.encerrado ? `<a class="botao mini primario" href="/contar?projeto=${p.id}">${ic('play', 14)}Contar</a>` : ''}
        <a class="botao mini" href="/projeto?id=${p.id}">Abrir ${ic('seta', 14)}</a>
      </span>
    </div>
  </article>`;
}

function render(d) {
  const ativos = d.projetos.filter(p => !p.encerrado);
  const totalCont = d.projetos.reduce((s, p) => s + p.contagens, 0);
  const andamento = d.projetos.reduce((s, p) => s + p.sessoes_andamento, 0);
  $('#kpis').innerHTML = [
    kpi(
      'camadas',
      'Projetos em contagem',
      ativos.length,
      d.projetos.length - ativos.length
        ? plural(d.projetos.length - ativos.length, 'encerrado', 'encerrados')
        : 'nenhum encerrado',
    ),
    kpi(
      'grafico',
      'Itens contados',
      totalCont.toLocaleString('pt-BR'),
      'salvos, em todos os projetos',
    ),
    kpi(
      'play',
      'Contando agora',
      d.contando.length,
      andamento
        ? plural(andamento, 'contagem em andamento', 'contagens em andamento')
        : 'nenhuma em andamento',
      d.contando.length ? 'vivo' : '',
    ),
    kpi('rede', 'Pessoas na rede', d.online.length, 'com o sistema aberto agora'),
  ].join('');

  $('#projetos').innerHTML = d.projetos.length
    ? d.projetos.map(cartaoProjeto).join('')
    : `<div class="cartao vazio">${ic('camadas', 28)}<p>Nenhum projeto ainda.</p><button class="primario" data-novo-projeto>${ic('mais')}Criar o primeiro projeto</button></div>`;

  $('#agora').innerHTML = htmlContandoAgora(d.contando, c => ({
    href: `/contar?projeto=${c.projeto_id}&sessao=${c.sessao_id}`,
    titulo: `<b>${esc(c.pessoa)}</b> · <b class="cod">${esc(c.codigo)}</b>`,
    detalhe: `${esc(c.projeto)} · ${esc(c.video)}${c.hora ? ' · ' + fmtHMS(c.hora) : ''}`,
  }));

  $('#online').innerHTML = d.online.length
    ? d.online.map(p => `<span class="chip-pessoa">${avatar(p.nome)}${esc(p.nome)}</span>`).join('')
    : '<span class="vazio-mini">Ninguém conectado.</span>';

  $('#feed').innerHTML = htmlFeed(d.eventos.slice(0, nEventos), true);
  $('#maisFeed').hidden = !(d.mais_eventos || d.eventos.length > nEventos);
}

async function carregar() {
  render(await api('GET', '/api/visao-geral?eventos=' + nEventos));
}

const carregou = await iniciarPagina(async () => {
  await garantirPessoa();
  montarTopo([{ texto: 'Visão geral' }]);
  await carregar();
});

if (carregou) iniciarPaginaInicial();

function iniciarPaginaInicial() {
  repetir(carregar, 5000, marcarConexao);
  $('#maisFeed').addEventListener('click', async () => {
    nEventos += 10;
    await carregar();
  });

  // ---------- Novo projeto ----------
  // A pasta e o período já são escolhidos aqui: ao criar, os vídeos são lidos e o projeto abre na aba Vídeos.
  const dlg = /** @type {HTMLDialogElement} */ ($('#dlgNovo'));
  const form = $form('#formNovo');
  const campoPasta = form.pasta_videos;
  const caixaPrevia = $('#previaPasta');
  const blocoPeriodo = $('#novoPeriodo');
  let previa = null; // { pasta, videos } da última pasta conferida

  function mostrarErro(msg) {
    const m = $('.erro-form', dlg);
    m.textContent = msg || '';
    m.hidden = !msg;
  }

  function renderPrevia() {
    caixaPrevia.hidden = !previa;
    renderPeriodoNovo();
    if (!previa) return;
    const ok = previa.videos.filter(v => !v.erro);
    const total = ok.reduce((s, v) => s + (v.duracao || 0), 0);
    const lista = previa.videos
      .slice(0, 8)
      .map(
        v =>
          `<li class="${v.erro ? 'com-erro' : ''}"><span>${esc(v.nome)}</span><span class="num">${v.erro ? esc(v.erro) : v.duracao ? fmtDur(v.duracao) : '—'}</span></li>`,
      )
      .join('');
    const resto =
      previa.videos.length > 8 ? `<li class="muted">e mais ${previa.videos.length - 8}…</li>` : '';
    caixaPrevia.innerHTML = previa.videos.length
      ? `<div class="previa-tit">${ic('video', 15)}<b>${plural(previa.videos.length, 'vídeo encontrado', 'vídeos encontrados')}</b>${total ? ' · ' + fmtDur(total) + ' de gravação' : ''}</div><ul>${lista}${resto}</ul>`
      : `<div class="previa-tit aviso">${ic('alerta', 15)}Nenhum vídeo (.mov, .mp4) nesta pasta.</div>`;
  }

  // O período só aparece quando a pasta tem vídeos com horário
  const periodoVisivel = () => !!previa?.videos.some(v => !v.erro && v.inicio != null && v.duracao);

  function renderPeriodoNovo() {
    blocoPeriodo.hidden = !periodoVisivel();
    if (blocoPeriodo.hidden) return;

    ajustarPeriodoCampos(form);
    $('#novoPeriodoPrevia').innerHTML = htmlPreviaPeriodo(
      lerPeriodo(form),
      previa.videos,
      BLOCO_PADRAO_MIN,
      '',
    );
  }

  // Confere a pasta digitada ou escolhida e mostra os vídeos que serão lidos
  async function conferirPasta() {
    const pasta = campoPasta.value.trim();
    if (!pasta) {
      previa = null;
      renderPrevia();
      return true;
    }
    if (previa && previa.pasta === pasta) return true;
    caixaPrevia.hidden = false;
    caixaPrevia.innerHTML = '<div class="previa-tit muted">Lendo a pasta…</div>';
    try {
      previa = await api(
        'POST',
        '/api/pasta/previa',
        { pasta },
        { timeoutMs: TIMEOUT_LEITURA_PASTA_MS },
      );
      campoPasta.value = previa.pasta;
      renderPrevia();
      mostrarErro('');
      return true;
    } catch (err) {
      previa = null;
      renderPrevia();
      mostrarErro(err.message);
      return false;
    }
  }

  montarPeriodoCampos($('#novoPeriodoCampos'));
  form.addEventListener('input', renderPeriodoNovo);
  form.addEventListener('change', renderPeriodoNovo);
  prepararCampoPasta(campoPasta, conferirPasta);
  campoPasta.addEventListener('change', conferirPasta);

  $('#projetos').addEventListener('click', e => {
    if (alvo(e, '[data-novo-projeto]')) $('#btnNovo').click();
  });

  $('#btnNovo').addEventListener('click', () => {
    form.reset();
    previa = null;
    renderPrevia();
    mostrarErro('');
    dlg.showModal();
  });
  $('#btnCancelarNovo').addEventListener('click', () => dlg.close());

  form.addEventListener('submit', async e => {
    e.preventDefault();
    const botao = /** @type {HTMLButtonElement} */ (form.querySelector('button[type=submit]'));
    botao.disabled = true;
    try {
      if (!(await conferirPasta())) return;
      const periodo = periodoVisivel() ? lerPeriodo(form) : PERIODO_PADRAO;
      const erro = erroDoPeriodo(periodo);
      if (erro) {
        mostrarErro(erro);
        return;
      }

      const { nome, local, pasta_videos } = Object.fromEntries(new FormData(form));
      const r = await api('POST', '/api/projetos', { nome, local, pasta_videos });
      if (pasta_videos) {
        botao.textContent = 'Lendo os vídeos…';
        await lerPastaDoProjeto(r.id, pasta_videos, periodo);
      }
      location.href = '/projeto?id=' + r.id + '#videos';
    } catch (err) {
      mostrarErro(err.message);
    } finally {
      botao.disabled = false;
      botao.textContent = 'Criar projeto';
    }
  });
}
