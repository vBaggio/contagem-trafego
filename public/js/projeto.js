// Página do projeto: visão (linha do tempo, matrizes), contagens, cadastro de origens
// e destinos, vídeos e configurações.
import {
  $,
  $$,
  esc,
  params,
  api,
  garantirPessoa,
  montarTopo,
  aviso,
  quando,
  pct,
  largura,
  plural,
  iniciais,
  corPessoa,
  repetir,
  editando,
  STATUS_SESSAO,
  ic,
  htmlFeed,
  prepararCampoPasta,
} from './comum.js';
import { fmtHMS, fmtHM, fmtData, fmtDur, periodoContagem } from '/domain/faixas.js';
import { TIPOS } from '/domain/categorias.js';

const eu = await garantirPessoa();
const ID = Number(params.get('id'));
if (!ID) location.href = '/';

let base = null; // projeto, vídeos, origens, movimentos
let painel = null; // relatório + sessões + quem está contando
let nEventos = 6; // atividade carrega aos poucos ("Ver mais")

function avatar(nome, pequeno = true) {
  return `<span class="avatar${pequeno ? ' p' : ''}" style="--cor:${corPessoa(nome)}" title="${esc(nome)}">${esc(iniciais(nome))}</span>`;
}
async function tentar(fn, ok) {
  try {
    const r = await fn();
    if (ok) aviso(ok, 'ok');
    return r;
  } catch (e) {
    aviso(e.message, 'erro');
    throw e;
  }
}

// ---------------------------------------------------------------- abas
function mostrarAba() {
  const aba = (location.hash || '#visao').slice(1);
  for (const a of $$('#abas a')) a.classList.toggle('ativa', a.dataset.aba === aba);
  for (const s of $$('[data-painel]')) s.hidden = s.dataset.painel !== aba;
}
window.addEventListener('hashchange', mostrarAba);

// ---------------------------------------------------------------- carregar
async function carregarBase() {
  base = await api('GET', '/api/projetos/' + ID);
  renderCabecalho();
  renderPassos();
  renderOrigens();
  renderVideos();
  renderConfig();
}
async function carregarPainel() {
  painel = await api('GET', `/api/projetos/${ID}/painel?eventos=${nEventos}`);
  renderVisao();
  renderSessoes();
  renderPassos();
}

// Primeiros passos de um projeto novo: some quando tudo estiver pronto
function renderPassos() {
  const caixa = $('#passos');
  if (!base) return;
  const contou = painel ? painel.sessoes.length > 0 : null;
  const passos = [
    {
      feito: base.videos.length > 0,
      aba: 'videos',
      tit: 'Vídeos',
      txt: base.videos.length
        ? plural(base.videos.length, 'vídeo lido', 'vídeos lidos')
        : 'Escolha a pasta dos vídeos',
    },
    {
      feito: base.movimentos.length > 0,
      aba: 'movimentos',
      tit: 'Origens e destinos',
      txt: base.movimentos.length
        ? plural(base.movimentos.length, 'movimento', 'movimentos')
        : 'Cadastre de onde vêm e para onde vão',
    },
    { feito: null, aba: 'config', tit: 'Período', txt: 'Confira o horário da contagem (opcional)' },
    {
      feito: !!contou,
      href: '/contar?projeto=' + ID,
      tit: 'Contar',
      txt: contou ? 'Contagem começada' : 'Comece a primeira contagem',
    },
  ];
  const pronto = passos.every(p => p.feito !== false);
  caixa.hidden = pronto || contou === null || base.projeto.encerrado;
  if (caixa.hidden) return;
  const proximo = passos.find(p => p.feito === false);
  caixa.innerHTML = `<div class="cab"><h2>${ic('lista')}Primeiros passos</h2><span class="muted pequeno">Some quando o projeto estiver pronto para contar</span></div>
    <ol class="passos">${passos
      .map(
        (p, k) => `<li class="${p.feito ? 'feito' : p === proximo ? 'proximo' : ''}">
      <a href="${p.href || '#' + p.aba}"><span class="passo-n">${p.feito ? ic('check', 14) : k + 1}</span><span><b>${p.tit}</b><small>${esc(p.txt)}</small></span></a></li>`,
      )
      .join('')}</ol>`;
}

function renderCabecalho() {
  const p = base.projeto;
  document.title = p.nome + ' · Contagem de Tráfego';
  $('#nomeProjeto').textContent = p.nome;
  $('#subProjeto').innerHTML = [
    p.local && esc(p.local),
    p.encerrado
      ? '<span class="selo encerrado">Encerrado</span>'
      : '<span class="selo ativo">Em contagem</span>',
  ]
    .filter(Boolean)
    .join(' · ');
  $('#btnContar').href = '/contar?projeto=' + ID;
  $('#btnContar').hidden = !!p.encerrado;
  $('#btnExportar').href = `/api/projetos/${ID}/exportar`;
  $('#btnEncerrar').innerHTML = p.encerrado
    ? ic('aberto') + 'Reabrir para contagem'
    : ic('cadeado') + 'Encerrar contagem';
  $('#avisoEncerrado').hidden = !p.encerrado;
  $('#contMov').textContent = base.movimentos.length;
  $('#contVid').textContent = base.videos.length;
}

// ---------------------------------------------------------------- visão
function renderVisao() {
  const r = painel;
  const andamento = r.sessoes.filter(s => s.status === 'andamento').length;
  const per = r.periodo;
  const buracos = per.length - 1;
  $('#kpis').innerHTML = [
    [
      'Progresso',
      pct(r.progresso),
      r.movimentos.length
        ? 'média dos ' +
          plural(r.movimentos.length, 'movimento', 'movimentos') +
          ' · ' +
          plural(r.movimentos.filter(m => m.segundos > 0).length, 'já começado', 'já começados')
        : 'cadastre origens e destinos',
      r.progresso,
    ],
    [
      'Itens contados',
      r.contagensTotal.toLocaleString('pt-BR'),
      r.pessoas.length
        ? 'feitas por ' + plural(r.pessoas.length, 'pessoa', 'pessoas')
        : 'nenhuma contagem salva ainda',
    ],
    [
      'Período da contagem',
      r.periodoContagem ? fmtDur((r.periodoContagem.f - r.periodoContagem.i) / 1000) : '—',
      r.periodoContagem
        ? fmtHMS(r.periodoContagem.i) +
          ' – ' +
          fmtHMS(r.periodoContagem.f) +
          (buracos ? ' · ' + plural(buracos, 'intervalo', 'intervalos') + ' sem vídeo' : '')
        : 'leia a pasta de vídeos',
    ],
    [
      'Em andamento',
      andamento,
      r.contando.length
        ? plural(r.contando.length, 'aberta agora', 'abertas agora')
        : 'ninguém contando agora',
    ],
  ]
    .map(
      ([t, v, s, barra], k) =>
        `<div class="cartao kpi${k === 3 && r.contando.length ? ' vivo' : ''}"><div class="kpi-topo"><span class="kpi-ic">${ic(['grafico', 'check', 'video', 'play'][k], 18)}</span><span class="rot">${t}</span></div><div class="val">${v}</div>${barra !== undefined ? `<div class="barra-prog"><div style="width:${largura(barra)}"></div></div>` : ''}<div class="sub">${s}</div></div>`,
    )
    .join('');

  renderLinhaTempo();

  // Origem × destino
  const od = r.od;
  $('#tabelaOd').innerHTML = od.linhas.length
    ? `<table><thead><tr><th>Origem ↓ · Destino →</th>${od.destinos.map(d => `<th class="n" title="${esc(od.nomesDestino[d] || '')}">${esc(d)}</th>`).join('')}<th class="n">Total</th></tr></thead><tbody>
    ${od.linhas.map(o => `<tr><td><b>${esc(o.codigo)}</b> <span class="muted">${esc(o.nome || '')}</span></td>${od.destinos.map(d => `<td class="n">${d in o.valores ? o.valores[d] : '<span class="muted">·</span>'}</td>`).join('')}<td class="n"><b>${o.total}</b></td></tr>`).join('')}
    <tr class="soma"><td>Total</td>${od.destinos.map(d => `<td class="n">${od.linhas.reduce((s, o) => s + (o.valores[d] || 0), 0)}</td>`).join('')}<td class="n">${od.linhas.reduce((s, o) => s + o.total, 0)}</td></tr>
    </tbody></table>`
    : '<div class="vazio">Cadastre origens e destinos na aba <a href="#movimentos">Origens e destinos</a>.</div>';

  // Totais por faixa
  $('#tabelaMatriz').innerHTML = r.matriz.length
    ? `<table><thead><tr><th>Faixa</th>${r.movimentos.map(m => `<th class="n" title="${esc(m.descricao)}">${esc(m.codigo)}</th>`).join('')}</tr></thead><tbody>
    ${r.matriz.map(f => `<tr><td class="num">${fmtHMS(f.i)} – ${fmtHMS(f.f)}</td>${r.movimentos.map(m => `<td class="n">${f.valores[m.id] ?? '<span class="muted">·</span>'}</td>`).join('')}</tr>`).join('')}
    <tr class="soma"><td>Total</td>${r.movimentos.map(m => `<td class="n">${m.somas.geral}</td>`).join('')}</tr></tbody></table>`
    : '<div class="vazio">As faixas aparecem quando houver contagens salvas.</div>';

  $('#agora').innerHTML = r.contando.length
    ? r.contando
        .map(
          c => `
    <a class="item" href="/contar?projeto=${ID}&sessao=${c.sessao_id}">
      ${avatar(c.pessoa, false)}
      <div class="det"><b>${esc(c.codigo)}</b> <span class="muted">${esc(c.descricao)}</span>
        <small>${esc(c.video)} · trecho ${c.relogio_ini ? fmtHMS(c.relogio_ini) + '–' + fmtHMS(c.relogio_fim) : '?'}${c.hora ? ' · agora em ' + fmtHMS(c.hora) : ''}</small></div>
      <span class="selo vivo">ao vivo</span></a>`,
        )
        .join('')
    : '<div class="vazio-mini">Ninguém contando neste momento.</div>';

  $('#feed').innerHTML = htmlFeed(r.eventos.slice(0, nEventos));
  $('#maisFeed').hidden = !(r.mais_eventos || r.eventos.length > nEventos);
}

// Linha do tempo por movimento: trechos clicáveis (cada um é uma contagem)
let ltSel = null; // contagem selecionada (id da sessão)
let ltPessoa = null; // pessoa destacada na legenda
let ltEscala = null; // { t0, t1 } do eixo, para o cursor de hora
function renderLinhaTempo() {
  const r = painel;
  const caixa = $('#linhaTempo');
  const vids = r.videos.filter(v => v.inicio != null && v.fim != null);
  if (!vids.length || !r.movimentos.length) {
    caixa.innerHTML =
      '<div class="vazio">A linha do tempo aparece quando houver vídeos com horário e movimentos cadastrados.</div>';
    $('#legenda').innerHTML = '';
    $('#ltDetalhe').hidden = true;
    return;
  }
  const pc = r.periodoContagem;
  const t0 = pc ? pc.i : Math.min(...vids.map(v => v.inicio)),
    t1 = pc ? pc.f : Math.max(...vids.map(v => v.fim));
  ltEscala = { t0, t1 };
  const L = t => (((Math.max(t0, Math.min(t1, t)) - t0) / (t1 - t0)) * 100).toFixed(3) + '%';
  const W = (a, b) =>
    ((Math.max(0, Math.min(t1, b) - Math.max(t0, a)) / (t1 - t0)) * 100).toFixed(3) + '%';
  const dur = t1 - t0;
  const passo =
    [60000, 300000, 600000, 900000, 1800000, 3600000].find(p => dur / p <= 10) || 3600000;
  let eixo = '',
    grade = '';
  for (let t = Math.ceil(t0 / passo) * passo; t <= t1; t += passo) {
    eixo += `<span style="left:${L(t)}">${fmtHM(t)}</span>`;
    grade += `<i class="lt-grade" style="left:${L(t)}"></i>`;
  }
  const corte = (a, b) => [Math.max(t0, a), Math.min(t1, b)];
  const fundo = vids
    .map(v => corte(v.inicio, v.fim))
    .filter(([a, b]) => b > a)
    .map(([a, b]) => `<div class="lt-video" style="left:${L(a)};width:${W(a, b)}"></div>`)
    .join('');
  const pessoas = new Map();
  const conta = nome => pessoas.set(nome, (pessoas.get(nome) || 0) + 1);
  let origemAnt = null,
    linhas = '';
  for (const m of r.movimentos) {
    if (m.origem_id !== origemAnt) {
      origemAnt = m.origem_id;
      linhas += `<div class="lt-origem">Origem ${esc(m.origem_codigo)}${m.origem_nome ? ` <span>· ${esc(m.origem_nome)}</span>` : ''}</div>`;
    }
    const segs = m.linha
      .map(s => {
        conta(s.pessoa);
        return `<button type="button" class="lt-seg${s.substitui ? ' recont' : ''}" data-sid="${s.sessao_id}" data-mov="${m.id}" data-i="${s.i}" data-f="${s.f}" data-pessoa="${esc(s.pessoa)}" data-itens="${s.itens}" data-video="${esc(s.video)}" style="left:${L(s.i)};width:${W(s.i, s.f)};--cor:${corPessoa(s.pessoa)}" aria-label="Contagem #${s.sessao_id} de ${esc(s.pessoa)}"></button>`;
      })
      .join('');
    const rasc = r.sessoes
      .filter(
        s =>
          s.movimento_id === m.id &&
          s.status === 'andamento' &&
          s.relogio_ini != null &&
          s.relogio_fim > t0 &&
          s.relogio_ini < t1,
      )
      .map(s => {
        conta(s.pessoa);
        return `<button type="button" class="lt-seg rasc" data-sid="${s.id}" data-mov="${m.id}" data-i="${s.relogio_ini}" data-f="${s.relogio_fim}" data-pessoa="${esc(s.pessoa)}" data-itens="${s.contagens}" data-video="${esc(s.video)}" data-and="1" style="left:${L(s.relogio_ini)};width:${W(s.relogio_ini, s.relogio_fim)};--cor:${corPessoa(s.pessoa)}" aria-label="Contagem em andamento #${s.id} de ${esc(s.pessoa)}"></button>`;
      })
      .join('');
    const c = m.cobertura;
    linhas += `<div class="lt-linha" data-mov="${m.id}">
      <div class="lt-rot" title="${esc(m.rotulo)}"><b>${esc(m.codigo)}</b>${m.nome ? `<span>${esc(m.nome)}</span>` : ''}</div>
      <div class="lt-trilho">${fundo}${segs}${rasc}</div>
      <div class="lt-pct${c >= 0.995 ? ' feito' : ''}" title="${pct(c)} do período contado"><span>${c >= 0.995 ? '✓ ' : ''}${pct(c)}</span></div>
    </div>`;
  }
  caixa.innerHTML = `<div class="lt${ltPessoa ? ' filtrando' : ''}">
    <div class="lt-eixo">${eixo}</div>
    <div class="lt-corpo"><div class="lt-grades">${grade}</div>${linhas}<div class="lt-cursor" hidden><span></span></div></div></div>`;
  $('#legenda').innerHTML =
    [...pessoas.keys()]
      .sort()
      .map(
        n =>
          `<button type="button" class="chip-leg${ltPessoa === n ? ' sel' : ''}" data-pessoa-leg="${esc(n)}" title="Destacar só os trechos de ${esc(n)}"><i style="--cor:${corPessoa(n)}"></i>${esc(n)}</button>`,
      )
      .join('') +
    (ltPessoa
      ? '<button type="button" class="chip-leg limpar" data-pessoa-leg="">mostrar todos</button>'
      : '');
  if (ltPessoa)
    $$('#linhaTempo .lt-seg').forEach(b =>
      b.classList.toggle('apagado', b.dataset.pessoa !== ltPessoa),
    );
  marcarSelecao();
}
function marcarSelecao() {
  $$('#linhaTempo .lt-seg').forEach(b =>
    b.classList.toggle('sel', ltSel != null && Number(b.dataset.sid) === ltSel),
  );
  $$('#linhaTempo .lt-linha').forEach(l =>
    l.classList.toggle('sel', ltSel != null && !!l.querySelector('.lt-seg.sel')),
  );
  const box = $('#ltDetalhe');
  const s = ltSel != null && painel.sessoes.find(x => x.id === ltSel);
  if (!s) {
    box.hidden = true;
    return;
  }
  const st = STATUS_SESSAO[s.status];
  const minha = s.pessoa_id === eu.id && s.status === 'andamento';
  box.hidden = false;
  box.innerHTML = `<span class="lt-d-cod">${esc(s.codigo)}</span>
    <div class="lt-d-info"><b>Contagem #${s.id}</b> · ${avatar(s.pessoa)} ${esc(s.pessoa)} <span class="selo ${st.classe}">${st.rotulo}</span>
      <small>${esc(s.descricao || '')}${s.descricao ? ' · ' : ''}${esc(s.video)} · ${s.relogio_ini != null ? fmtHMS(s.relogio_ini) + '–' + fmtHMS(s.relogio_fim) : ''} · ${plural(s.contagens, 'item', 'itens')} · ${fmtDur(s.segundos)} assistidos</small></div>
    <a class="botao primario" href="/contar?projeto=${ID}&sessao=${s.id}">${ic(minha ? 'play' : 'olho')}${minha ? 'Continuar contagem' : 'Abrir revisão'}</a>
    <button class="btn-ic" data-lt="fechar" title="Tirar a seleção (Esc)">${ic('x')}</button>`;
}
const abrirSessao = id => {
  location.href = `/contar?projeto=${ID}&sessao=${id}`;
};
$('#linhaTempo').addEventListener('click', e => {
  const b = e.target.closest('.lt-seg');
  if (!b) return;
  const id = Number(b.dataset.sid);
  ltSel = ltSel === id ? null : id;
  marcarSelecao();
});
$('#linhaTempo').addEventListener('dblclick', e => {
  const b = e.target.closest('.lt-seg');
  if (b) abrirSessao(b.dataset.sid);
});
$('#linhaTempo').addEventListener('keydown', e => {
  const b = e.target.closest('.lt-seg');
  if (b && e.key === 'Enter' && ltSel === Number(b.dataset.sid)) {
    e.preventDefault();
    abrirSessao(b.dataset.sid);
  }
});
$('#ltDetalhe').addEventListener('click', e => {
  if (e.target.closest('[data-lt="fechar"]')) {
    ltSel = null;
    marcarSelecao();
  }
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && ltSel != null) {
    ltSel = null;
    marcarSelecao();
  }
});
$('#legenda').addEventListener('click', e => {
  const b = e.target.closest('[data-pessoa-leg]');
  if (!b) return;
  ltPessoa = b.dataset.pessoaLeg && ltPessoa !== b.dataset.pessoaLeg ? b.dataset.pessoaLeg : null;
  renderLinhaTempo();
});
// cartão ao passar o mouse e linha vertical com a hora
const ltTip = $('#ltTip');
$('#linhaTempo').addEventListener('mousemove', e => {
  const corpo = $('#linhaTempo .lt-corpo'),
    trilho = $('#linhaTempo .lt-trilho');
  if (!corpo || !trilho || !ltEscala) return;
  const tr = trilho.getBoundingClientRect(),
    cr = corpo.getBoundingClientRect();
  const cur = $('#linhaTempo .lt-cursor');
  if (e.clientX >= tr.left && e.clientX <= tr.right) {
    const t = ltEscala.t0 + ((e.clientX - tr.left) / tr.width) * (ltEscala.t1 - ltEscala.t0);
    cur.hidden = false;
    cur.style.left = e.clientX - cr.left + 'px';
    cur.firstChild.textContent = fmtHMS(t);
  } else cur.hidden = true;
  const b = e.target.closest('.lt-seg');
  if (!b) {
    ltTip.hidden = true;
    return;
  }
  const m = painel.movimentos.find(x => x.id === Number(b.dataset.mov));
  const i = Number(b.dataset.i),
    f = Number(b.dataset.f);
  ltTip.innerHTML = `<div class="tt-cab"><b>${esc(m ? m.codigo : '')}</b> ${esc(m && m.nome ? m.nome : '')}${b.dataset.and ? ' <span class="selo andamento">em andamento</span>' : ''}</div>
    <div>${avatar(b.dataset.pessoa)} ${esc(b.dataset.pessoa)} · contagem #${b.dataset.sid}</div>
    <div class="tt-l">${ic('relogio', 13)}${fmtHMS(i)} – ${fmtHMS(f)} <span>(${fmtDur((f - i) / 1000)})</span></div>
    <div class="tt-l">${ic('video', 13)}${esc(b.dataset.video)} · ${plural(Number(b.dataset.itens), 'item', 'itens')}</div>
    <div class="tt-dica">clique para selecionar · duplo clique abre</div>`;
  ltTip.hidden = false;
  const w = ltTip.offsetWidth,
    hgt = ltTip.offsetHeight;
  ltTip.style.left = Math.min(window.innerWidth - w - 10, e.clientX + 14) + 'px';
  ltTip.style.top =
    (e.clientY + 18 + hgt > window.innerHeight ? e.clientY - hgt - 12 : e.clientY + 18) + 'px';
});
window.addEventListener(
  'scroll',
  () => {
    ltTip.hidden = true;
  },
  { passive: true },
);
$('#linhaTempo').addEventListener('mouseleave', () => {
  ltTip.hidden = true;
  const c = $('#linhaTempo .lt-cursor');
  if (c) c.hidden = true;
});

// ---------------------------------------------------------------- sessões
// Filtros (situação, movimento, pessoa, vídeo) e paginação da lista de contagens
const POR_PAGINA = 25;
let paginaSessoes = 1;
function opcoes(sel, todas, itens) {
  // só redesenha se as opções mudaram, mantendo o que estava escolhido
  const html =
    `<option value="">${todas}</option>` +
    itens.map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join('');
  if (sel.dataset.html === html) return;
  const atual = sel.value;
  sel.innerHTML = html;
  sel.dataset.html = html;
  sel.value = itens.some(([v]) => String(v) === atual) ? atual : '';
}
function montarFiltros() {
  const ss = painel.sessoes;
  const movs = base.movimentos.filter(m => ss.some(s => s.movimento_id === m.id));
  opcoes(
    $('#filtroMov'),
    'Todos os movimentos',
    movs.map(m => [m.id, m.codigo + (m.nome ? ' · ' + m.nome : '')]),
  );
  const pessoas = [...new Map(ss.map(s => [s.pessoa_id, s.pessoa])).entries()].sort((a, b) =>
    a[1].localeCompare(b[1]),
  );
  opcoes($('#filtroPessoa'), 'Todas as pessoas', pessoas);
  const vids = [...new Map(ss.map(s => [s.video_id, s.video])).entries()].sort((a, b) =>
    a[1].localeCompare(b[1], 'pt-BR', { numeric: true }),
  );
  opcoes($('#filtroVideo'), 'Todos os vídeos', vids);
}
function renderSessoes() {
  montarFiltros();
  const filtro = $('#filtroStatus').value;
  const fMov = Number($('#filtroMov').value),
    fPes = Number($('#filtroPessoa').value),
    fVid = Number($('#filtroVideo').value);
  let lista = painel.sessoes.filter(
    s =>
      (filtro === 'todas' ||
        (filtro === 'ativas' ? s.status !== 'descartada' : s.status === filtro)) &&
      (!fMov || s.movimento_id === fMov) &&
      (!fPes || s.pessoa_id === fPes) &&
      (!fVid || s.video_id === fVid),
  );
  // num movimento só, a ordem do horário ajuda a ver o que falta
  if (fMov) lista = [...lista].sort((a, b) => (a.relogio_ini ?? 0) - (b.relogio_ini ?? 0));
  $('#contSessoes').textContent = painel.sessoes.filter(s => s.status !== 'descartada').length;
  $('#limparFiltros').hidden = !(fMov || fPes || fVid || filtro !== 'ativas');
  const paginas = Math.max(1, Math.ceil(lista.length / POR_PAGINA));
  paginaSessoes = Math.min(Math.max(1, paginaSessoes), paginas);
  const de = (paginaSessoes - 1) * POR_PAGINA;
  const total = lista.length;
  $('#resumoFiltro').textContent = total
    ? `${plural(total, 'contagem', 'contagens')} · ${plural(
        lista.reduce((n, s) => n + s.contagens, 0),
        'item',
        'itens',
      )}`
    : '';
  lista = lista.slice(de, de + POR_PAGINA);
  const caixa = $('#tabelaSessoes');
  if (editando(caixa)) return;
  $('#paginacao').innerHTML =
    paginas > 1
      ? `<button class="mini" data-pag="${paginaSessoes - 1}" ${paginaSessoes === 1 ? 'disabled' : ''}>‹ Anterior</button>
    <span class="muted pequeno">${de + 1}–${de + lista.length} de ${total}</span>
    ${Array.from({ length: paginas }, (_, k) => k + 1)
      .filter(n => n === 1 || n === paginas || Math.abs(n - paginaSessoes) <= 2)
      .map(
        (n, k, arr) =>
          (k && n - arr[k - 1] > 1 ? '<span class="muted">…</span>' : '') +
          `<button class="mini${n === paginaSessoes ? ' primario' : ''}" data-pag="${n}">${n}</button>`,
      )
      .join('')}
    <button class="mini" data-pag="${paginaSessoes + 1}" ${paginaSessoes === paginas ? 'disabled' : ''}>Próxima ›</button>`
      : '';
  caixa.innerHTML = lista.length
    ? `<table><thead><tr><th>#</th><th>Movimento</th><th>Vídeo</th><th>Trecho</th><th>Pessoa</th><th>Situação</th><th class="n">Contagens</th><th class="n">Assistido</th><th>Atualizada</th><th></th></tr></thead><tbody>
    ${lista
      .map(s => {
        const st = STATUS_SESSAO[s.status];
        const minha = s.pessoa_id === eu.id;
        return `<tr data-id="${s.id}">
        <td class="muted">${s.id}</td>
        <td><b>${esc(s.codigo)}</b> <span class="muted">${esc(s.descricao)}</span></td>
        <td>${esc(s.video)}</td>
        <td class="num">${s.relogio_ini != null ? fmtHMS(s.relogio_ini) + '–' + fmtHMS(s.relogio_fim) : '—'}${s.substitui ? ' <span class="selo andamento" title="Ao salvar, substitui o que já estava salvo neste horário">recontagem</span>' : ''}</td>
        <td>${avatar(s.pessoa)} ${esc(s.pessoa)}</td>
        <td><span class="selo ${st.classe}">${st.rotulo}</span>${s.aberta_agora ? ' <span class="selo vivo">aberta</span>' : ''}</td>
        <td class="n">${s.contagens}</td>
        <td class="n">${fmtDur(s.segundos)}</td>
        <td class="muted">${quando(s.atualizado_em)}</td>
        <td><div class="acoes-linha">
          ${
            s.status !== 'descartada'
              ? base.projeto.encerrado || !(minha && s.status === 'andamento')
                ? `<a class="botao mini" href="/contar?projeto=${ID}&sessao=${s.id}" title="Abrir para ver ou corrigir">${ic('olho', 14)}${base.projeto.encerrado ? 'Ver' : 'Revisar'}</a>`
                : `<a class="botao mini primario" href="/contar?projeto=${ID}&sessao=${s.id}" title="Continuar contando">${ic('play', 14)}Continuar</a>`
              : ''
          }
          ${s.status === 'andamento' && !base.projeto.encerrado ? `<button class="mini btn-ic ok" data-acao="salvar" title="Salvar contagem">${ic('check')}</button>` : ''}
          ${s.status !== 'descartada' && !base.projeto.encerrado ? `<button class="mini btn-ic perigo" data-acao="descartar" title="Descartar contagem">${ic('lixeira')}</button>` : ''}
        </div></td></tr>`;
      })
      .join('')}</tbody></table>`
    : '<div class="vazio">Nenhuma contagem neste filtro. Clique em <b>▶ Nova contagem</b> para começar.</div>';
}
for (const id of ['#filtroStatus', '#filtroMov', '#filtroPessoa', '#filtroVideo']) {
  $(id).addEventListener('change', e => {
    paginaSessoes = 1;
    e.target.blur();
    renderSessoes();
  });
}
$('#maisFeed').addEventListener('click', async () => {
  nEventos += 10;
  await carregarPainel();
});
$('#limparFiltros').addEventListener('click', () => {
  $('#filtroStatus').value = 'ativas';
  for (const id of ['#filtroMov', '#filtroPessoa', '#filtroVideo']) $(id).value = '';
  paginaSessoes = 1;
  renderSessoes();
});
$('#paginacao').addEventListener('click', e => {
  const b = e.target.closest('[data-pag]');
  if (!b || b.disabled) return;
  paginaSessoes = Number(b.dataset.pag);
  renderSessoes();
  $('#tabelaSessoes').scrollIntoView({ behavior: 'smooth', block: 'start' });
});
$('#tabelaSessoes').addEventListener('click', async e => {
  const b = e.target.closest('button[data-acao]');
  if (!b) return;
  const id = Number(b.closest('tr').dataset.id);
  const s = painel.sessoes.find(x => x.id === id);
  if (b.dataset.acao === 'salvar') {
    await tentar(() => api('POST', `/api/sessoes/${id}/salvar`), 'Contagem #' + id + ' salva');
  } else if (b.dataset.acao === 'descartar') {
    const de = s.pessoa_id !== eu.id ? '\n\nATENÇÃO: esta contagem é de ' + s.pessoa + '.' : '';
    if (
      !confirm(
        'Descartar a contagem #' +
          id +
          ' (' +
          s.codigo +
          ', ' +
          s.video +
          ', ' +
          s.contagens +
          ' itens)?' +
          de +
          '\n\nEla deixa de valer nos totais (fica guardada para conferência).',
      )
    )
      return;
    await tentar(
      () =>
        api('POST', `/api/sessoes/${id}/descartar`, {
          confirmar_de_outra_pessoa: s.pessoa_id !== eu.id,
        }),
      'Contagem #' + id + ' descartada',
    );
  }
  carregarPainel();
});

// ---------------------------------------------------------------- origens e destinos
function proximoNumero() {
  const nums = base.origens.map(o => parseInt(o.codigo, 10)).filter(n => isFinite(n));
  return String(nums.length ? Math.max(...nums) + 1 : 1);
}
function proximaLetra(origemId) {
  const usadas = new Set(base.movimentos.filter(m => m.origem_id === origemId).map(m => m.destino));
  for (let i = 0; i < 26; i++) {
    const c = String.fromCharCode(65 + i);
    if (!usadas.has(c)) return c;
  }
  return '';
}

function renderOrigens() {
  const caixa = $('#origens');
  if (editando(caixa)) return;
  const f = $('#formOrigem');
  if (!editando(f)) f.codigo.value = proximoNumero();
  if (!base.origens.length) {
    caixa.innerHTML = `<div class="cartao vazio">${ic('rota', 28)}<p>Nenhuma origem ainda. Comece pela origem 1 (acima) e depois adicione as letras dos destinos.</p></div>`;
    return;
  }
  caixa.innerHTML = base.origens
    .map(o => {
      const movs = base.movimentos.filter(m => m.origem_id === o.id);
      const travado = movs.some(m => m.sessoes);
      const nCont = movs.reduce((n, m) => n + (m.sessoes || 0), 0);
      return `<div class="origem" data-origem="${o.id}">
      <div class="origem-cab">
        <label class="cod-origem" title="Número da origem (clique para mudar)"><input class="editavel" data-campo="codigo" value="${esc(o.codigo)}" maxlength="12"></label>
        <div class="origem-tit">
          <input class="editavel desc-ed forte" data-campo="nome" value="${esc(o.nome || '')}" maxlength="120" placeholder="Origem ${esc(o.codigo)} — descrição (opcional)">
          <div class="origem-meta">
            <select class="mini sel-tipo" data-campo="tipo" title="${travado ? 'Já tem contagens: o tipo não muda' : 'Tipo de contagem'}" ${travado ? 'disabled' : ''}>
              ${Object.values(TIPOS)
                .map(
                  T =>
                    `<option value="${T.id}" ${T.id === o.tipo ? 'selected' : ''}>${T.nome}</option>`,
                )
                .join('')}
            </select>
            <span>${plural(movs.length, 'destino', 'destinos')}</span>${nCont ? `<span>${plural(nCont, 'contagem', 'contagens')}</span>` : ''}
          </div>
        </div>
        <button class="btn-ic perigo-suave" data-acao="excluir-origem" title="Excluir a origem ${esc(o.codigo)} e seus destinos" aria-label="Excluir origem">${ic('lixeira')}</button>
      </div>
      <div class="destinos">
        ${
          movs.length
            ? movs
                .map(
                  m => `<div class="linha-destino" data-mov="${m.id}">
          <input class="editavel letra" data-campo="destino" value="${esc(m.destino)}" maxlength="6" title="Letra do destino (movimento ${esc(m.codigo)})">
          <input class="editavel desc-ed" data-campo="nome" value="${esc(m.nome || '')}" maxlength="120" placeholder="sem descrição">
          <span class="cont-mov${m.sessoes ? '' : ' zero'}" title="Contagens deste movimento">${m.sessoes ? plural(m.sessoes, 'contagem', 'contagens') : 'nenhuma'}</span>
          <button class="btn-ic perigo-suave" data-acao="excluir-mov" title="Excluir o movimento ${esc(m.codigo)}" aria-label="Excluir destino">${ic('lixeira', 15)}</button>
        </div>`,
                )
                .join('')
            : '<div class="vazio-mini">Nenhum destino ainda. Adicione abaixo.</div>'
        }
      </div>
      <form class="novo-destino" data-acao="novo-destino">
        <input name="destinos" class="letra" required maxlength="40" value="${proximaLetra(o.id)}" title="Letra do destino. Para vários de uma vez: A, B, C">
        <input name="nome" maxlength="120" placeholder="Descrição do destino (opcional) — ou &quot;A, B, C&quot; ao lado para vários">
        <button class="btn-ic primario" title="Adicionar destino" aria-label="Adicionar destino">${ic('mais')}</button>
      </form>
    </div>`;
    })
    .join('');
}

$('#formOrigem').addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target;
  const r = await tentar(() =>
    api('POST', `/api/projetos/${ID}/origens`, {
      codigo: f.codigo.value,
      nome: f.nome.value,
      tipo: f.tipo.value,
    }),
  );
  aviso('Origem ' + r.codigo + ' cadastrada', 'ok');
  f.nome.value = '';
  document.activeElement.blur();
  await carregarBase();
  const campo = $(`#origens [data-origem="${r.id}"] form [name="destinos"]`);
  if (campo) {
    campo.focus();
    campo.select();
  }
});

$('#origens').addEventListener('submit', async e => {
  const f = e.target.closest('form[data-acao="novo-destino"]');
  if (!f) return;
  e.preventDefault();
  const origemId = Number(f.closest('[data-origem]').dataset.origem);
  const letras = f.destinos.value
    .split(/[\s,;]+/)
    .map(x => x.trim())
    .filter(Boolean);
  const nome = letras.length === 1 ? f.nome.value : '';
  const feitos = [];
  for (const letra of letras) {
    try {
      feitos.push(
        (await api('POST', `/api/origens/${origemId}/movimentos`, { destino: letra, nome })).codigo,
      );
    } catch (err) {
      aviso(err.message, 'erro');
    }
  }
  if (feitos.length)
    aviso(
      plural(feitos.length, 'movimento cadastrado', 'movimentos cadastrados') +
        ': ' +
        feitos.join(', '),
      'ok',
    );
  document.activeElement.blur();
  await carregarBase();
  const campo = $(`#origens [data-origem="${origemId}"] form [name="destinos"]`);
  if (campo) {
    campo.focus();
    campo.select();
  }
});

$('#origens').addEventListener('change', async e => {
  const campo = e.target.dataset.campo;
  if (!campo) return;
  const mov = e.target.closest('[data-mov]');
  const ori = e.target.closest('[data-origem]');
  try {
    if (mov) await api('PUT', '/api/movimentos/' + mov.dataset.mov, { [campo]: e.target.value });
    else await api('PUT', '/api/origens/' + ori.dataset.origem, { [campo]: e.target.value });
    aviso('Salvo', 'ok');
  } catch (err) {
    aviso(err.message, 'erro');
  }
  e.target.blur();
  await carregarBase();
});
$('#origens').addEventListener('keydown', e => {
  if (e.key === 'Enter' && e.target.matches('.editavel')) {
    e.preventDefault();
    e.target.blur();
  }
});
$('#origens').addEventListener('focusout', e => {
  if (e.target.matches('.editavel'))
    setTimeout(() => {
      if (!editando($('#origens'))) renderOrigens();
    }, 50);
});

$('#origens').addEventListener('click', async e => {
  const b = e.target.closest('button[data-acao]');
  if (!b) return;
  if (b.dataset.acao === 'excluir-mov') {
    const id = b.closest('[data-mov]').dataset.mov;
    const m = base.movimentos.find(x => x.id === Number(id));
    if (!confirm('Excluir o movimento ' + m.codigo + '?')) return;
    try {
      await api('DELETE', '/api/movimentos/' + id);
    } catch (err) {
      if (
        err.status !== 409 ||
        !confirm(err.message + '.\n\nExcluir mesmo assim, com todas as contagens?')
      ) {
        if (err.status !== 409) aviso(err.message, 'erro');
        return;
      }
      await tentar(() => api('DELETE', '/api/movimentos/' + id + '?forcar=1'));
    }
  } else if (b.dataset.acao === 'excluir-origem') {
    const id = b.closest('[data-origem]').dataset.origem;
    const o = base.origens.find(x => x.id === Number(id));
    if (!confirm('Excluir a origem ' + o.codigo + ' e todos os seus destinos?')) return;
    try {
      await api('DELETE', '/api/origens/' + id);
    } catch (err) {
      if (
        err.status !== 409 ||
        !confirm(err.message + '.\n\nExcluir mesmo assim, com todas as contagens?')
      ) {
        if (err.status !== 409) aviso(err.message, 'erro');
        return;
      }
      await tentar(() => api('DELETE', '/api/origens/' + id + '?forcar=1'));
    }
  }
  aviso('Excluído', 'ok');
  await carregarBase();
});

// ---------------------------------------------------------------- vídeos
// Tipo de câmera pelo nome: DJI = drone; nome com data e hora = celular
const camera = v => (/^DJI/i.test(v.nome) ? 'drone' : v.inicio_nome != null ? 'celular' : 'camera');
const CAMERAS = {
  drone: { nome: 'Drone', ic: 'drone' },
  celular: { nome: 'Celular', ic: 'celular' },
  camera: { nome: 'Câmera', ic: 'video' },
};

function renderVideos() {
  const p = base.projeto;
  const fp = $('#formPasta');
  if (!editando(fp)) fp.pasta.value = p.pasta_videos || '';
  renderLinhaVideos();
  const caixa = $('#tabelaVideos');
  if (editando(caixa)) return;
  if (!base.videos.length) {
    caixa.innerHTML = `<div class="vazio">${ic('pasta', 28)}<p>Nenhum vídeo ainda. Informe a pasta acima e clique em <b>Ler vídeos da pasta</b>.</p></div>`;
    return;
  }
  let h =
    '<table class="tab-videos"><thead><tr><th>Vídeo</th><th>Início</th><th>Fim</th><th class="n">Duração</th><th>Horário veio de</th><th>Imagem</th><th class="n">Ações</th></tr></thead><tbody>';
  for (const v of base.videos) {
    const hevc = /hevc|h265/i.test(v.codec || '');
    const cam = CAMERAS[camera(v)];
    h += `<tr data-video="${v.id}"${v.problema ? ' class="video-problema"' : ''}>
      <td><div class="vid-nome"><span class="cam-ic cam-${camera(v)}" title="${cam.nome}">${ic(cam.ic, 15)}</span><div><button type="button" class="link-video" data-acao="assistir" title="Assistir">${esc(v.nome)}</button>${v.problema ? `<div class="selo-prob">${ic('alerta', 12)} ${esc(v.problema)}</div>` : ''}</div></div></td>
      <td><input type="time" step="1" data-campo="inicio" value="${v.inicio != null ? fmtHMS(v.inicio) : ''}" title="${v.inicio != null ? fmtData(v.inicio) : 'sem horário'}"></td>
      <td class="num">${v.fim != null ? fmtHMS(v.fim) : '—'}</td>
      <td class="n">${v.duracao ? fmtDur(v.duracao) : '—'}</td>
      <td><div class="origem-hora"><span>${esc(v.origem)}</span>
        ${v.inicio_manual != null ? `<button class="btn-ic" data-acao="voltar" title="Voltar ao horário automático">${ic('recarregar', 14)}</button>` : ''}
        ${
          v.inicio_meta != null && v.inicio_nome == null
            ? `<select class="mini" data-campo="meta_utc" title="O horário gravado no arquivo está em…">
          <option value="" ${v.meta_utc == null ? 'selected' : ''}>padrão (${p.meta_utc ? 'UTC' : 'hora local'})</option>
          <option value="1" ${v.meta_utc === 1 ? 'selected' : ''}>UTC</option>
          <option value="0" ${v.meta_utc === 0 ? 'selected' : ''}>hora local</option></select>`
            : ''
        }</div></td>
      <td class="muted">${v.codec ? esc(v.codec) + (v.largura ? ' · ' + v.largura + '×' + v.altura : '') : '—'}${hevc ? ' <span class="selo andamento" title="H.265 pode não tocar em todos os navegadores">H.265</span>' : ''}</td>
      <td><div class="acoes-linha">
        <button class="btn-ic" data-acao="assistir" title="Assistir o vídeo">${ic('play')}</button>
        <button class="btn-ic${v.problema ? ' ativo-prob' : ''}" data-acao="problema" title="${v.problema ? 'Marcado com problema — clique para tirar a marca' : 'Marcar como vídeo com problema (não dá para assistir direito)'}" aria-pressed="${v.problema ? 'true' : 'false'}">${ic('bandeira')}</button>
        <button class="btn-ic perigo-suave" data-acao="remover" title="Tirar da lista (o arquivo não é apagado)">${ic('lixeira')}</button>
      </div></td></tr>`;
  }
  caixa.innerHTML = h + '</tbody></table>';
}

// Linha do tempo das câmeras: uma faixa por câmera, sobreposição e horários sem vídeo
function renderLinhaVideos() {
  const caixa = $('#linhaVideos');
  const vids = base.videos.filter(v => v.inicio != null && v.fim != null);
  if (!vids.length) {
    caixa.innerHTML =
      '<div class="vazio-mini">A linha do tempo aparece quando houver vídeos com horário.</div>';
    $('#resumoCameras').textContent = '';
    return;
  }
  const t0 = Math.min(...vids.map(v => v.inicio)),
    t1 = Math.max(...vids.map(v => v.fim)),
    dur = t1 - t0 || 1;
  const L = t => (((t - t0) / dur) * 100).toFixed(3) + '%';
  const W = (a, b) => ((Math.max(0, b - a) / dur) * 100).toFixed(3) + '%';
  const uniao = lista => {
    const o = lista.map(x => [x.inicio ?? x[0], x.fim ?? x[1]]).sort((a, b) => a[0] - b[0]),
      r = [];
    for (const [a, b] of o) {
      const u = r[r.length - 1];
      if (u && a <= u[1] + 1500) u[1] = Math.max(u[1], b);
      else r.push([a, b]);
    }
    return r;
  };
  const tipos = ['drone', 'celular', 'camera'].filter(t => vids.some(v => camera(v) === t));
  const porTipo = Object.fromEntries(tipos.map(t => [t, uniao(vids.filter(v => camera(v) === t))]));
  // sobreposição: horários cobertos por 2 ou mais câmeras
  const sobre = [];
  for (let a = 0; a < tipos.length; a++)
    for (let b = a + 1; b < tipos.length; b++)
      for (const [x1, y1] of porTipo[tipos[a]])
        for (const [x2, y2] of porTipo[tipos[b]]) {
          const x = Math.max(x1, x2),
            y = Math.min(y1, y2);
          if (y - x > 1000) sobre.push([x, y]);
        }
  const sobreU = uniao(sobre);
  const todas = uniao(vids);
  const semVideo = [];
  for (let k = 1; k < todas.length; k++)
    if (todas[k][0] - todas[k - 1][1] > 5000) semVideo.push([todas[k - 1][1], todas[k][0]]);
  const soma = l => l.reduce((s, [a, b]) => s + (b - a), 0) / 1000;

  const passo =
    [60000, 300000, 600000, 900000, 1800000, 3600000].find(p => dur / p <= 12) || 3600000;
  let eixo = '';
  for (let t = Math.ceil(t0 / passo) * passo; t <= t1; t += passo)
    eixo += `<span style="left:${L(t)}">${fmtHM(t)}</span><i class="grade-v" style="left:${L(t)}"></i>`;
  const buracos = semVideo
    .map(
      ([a, b]) =>
        `<div class="lv-sem" style="left:${L(a)};width:${W(a, b)}" title="Sem vídeo: ${fmtHMS(a)}–${fmtHMS(b)} (${fmtDur((b - a) / 1000)})"></div>`,
    )
    .join('');
  const faixas = tipos
    .map(t => {
      const lista = vids.filter(v => camera(v) === t);
      return `<div class="lv-linha"><div class="lv-rot">${ic(CAMERAS[t].ic, 15)}<div>${CAMERAS[t].nome}<small>${plural(lista.length, 'vídeo', 'vídeos')}</small></div></div>
      <div class="lv-trilho">${buracos}${lista
        .map(
          v => `<button type="button" class="lv-video cam-${t}${v.problema ? ' prob' : ''}" data-ir="${v.id}" style="left:${L(v.inicio)};width:${W(v.inicio, v.fim)}"
        title="${esc(v.nome)}\n${fmtHMS(v.inicio)} – ${fmtHMS(v.fim)} (${fmtDur(v.duracao)})${v.problema ? '\n⚠ ' + esc(v.problema) : ''}\nclique para assistir"><span>${esc(v.nome.replace(/\.[^.]+$/, ''))}</span></button>`,
        )
        .join('')}</div></div>`;
    })
    .join('');
  const linhaSobre =
    tipos.length > 1
      ? `<div class="lv-linha lv-sobre"><div class="lv-rot">${ic('camadas', 15)}<div>Sobreposição<small>${fmtDur(soma(sobreU))}</small></div></div>
    <div class="lv-trilho">${sobreU.map(([a, b]) => `<div class="lv-faixa-sobre" style="left:${L(a)};width:${W(a, b)}" title="Duas câmeras: ${fmtHMS(a)}–${fmtHMS(b)} (${fmtDur((b - a) / 1000)})"></div>`).join('')}</div></div>`
      : '';
  const pc = periodoContagem(base.projeto, base.videos);
  const fr = t => Math.max(0, Math.min(1, (t - t0) / dur));
  const marcaPer =
    pc && (pc.i > t0 + 1000 || pc.f < t1 - 1000)
      ? `<div class="lv-periodo" style="left:calc(150px + (100% - 166px) * ${fr(pc.i)});width:calc((100% - 166px) * ${fr(pc.f) - fr(pc.i)})" title="Período da contagem: ${fmtHMS(pc.i)} a ${fmtHMS(pc.f)}"><span>contagem ${fmtHM(pc.i)}–${fmtHM(pc.f)}</span></div>`
      : '';
  caixa.innerHTML = `<div class="lv">${marcaPer}<div class="lv-eixo">${eixo}</div>${faixas}${linhaSobre}</div>
    <div class="legenda"><span><i class="cam-drone"></i>drone</span><span><i class="cam-celular"></i>celular</span>${tipos.length > 1 ? '<span><i class="sobre"></i>sobreposição (2 câmeras)</span>' : ''}<span><i class="hachura"></i>sem vídeo</span><span><i class="prob"></i>com problema</span></div>`;
  $('#resumoCameras').textContent =
    `${fmtHMS(t0)} – ${fmtHMS(t1)} · ${plural(tipos.length, 'câmera', 'câmeras')}${sobreU.length ? ' · ' + fmtDur(soma(sobreU)) + ' com duas câmeras' : ''}${semVideo.length ? ' · ' + fmtDur(soma(semVideo)) + ' sem vídeo' : ''}`;
}
$('#linhaVideos').addEventListener('click', e => {
  const b = e.target.closest('[data-ir]');
  if (b) assistir(b.dataset.ir);
});

function mostrarLeitura(r) {
  const caixa = $('#resultadoPasta');
  if (r.erro) {
    caixa.innerHTML = `<div class="aviso-caixa vermelho" style="margin:12px 0 0">${esc(r.erro)}</div>`;
    return;
  }
  caixa.innerHTML =
    `<div class="aviso-caixa verde" style="margin:12px 0 0">${plural(r.novos, 'vídeo novo', 'vídeos novos')}, ${plural(r.atualizados, 'atualizado', 'atualizados')}${r.movidos ? ` (${plural(r.movidos, 'encontrado na pasta nova', 'encontrados na pasta nova')}, as contagens continuam ligadas a ${r.movidos > 1 ? 'eles' : 'ele'})` : ''}.</div>` +
    [...r.avisos, ...r.erros]
      .map(x => `<div class="aviso-caixa amarelo" style="margin:8px 0 0">${esc(x)}</div>`)
      .join('');
}

async function lerPasta(pasta) {
  const btn = $('#formPasta button[type=submit]');
  btn.disabled = true;
  btn.textContent = 'Lendo…';
  try {
    mostrarLeitura(await api('POST', `/api/projetos/${ID}/videos/ler-pasta`, { pasta }));
    await carregarBase();
  } catch (err) {
    mostrarLeitura({ erro: err.message });
  } finally {
    btn.disabled = false;
    btn.textContent = 'Ler vídeos da pasta';
  }
}

$('#formPasta').addEventListener('submit', e => {
  e.preventDefault();
  lerPasta(e.target.pasta.value);
});
prepararCampoPasta($('#formPasta').pasta, lerPasta);

// Leitura feita na criação do projeto (a página inicial guarda o resultado para mostrar aqui)
{
  const chave = 'leitura-pasta-' + ID;
  const guardada = sessionStorage.getItem(chave);
  if (guardada) {
    sessionStorage.removeItem(chave);
    mostrarLeitura(JSON.parse(guardada));
  }
}

$('#tabelaVideos').addEventListener('change', async e => {
  const tr = e.target.closest('tr[data-video]');
  if (!tr) return;
  const v = base.videos.find(x => x.id === Number(tr.dataset.video));
  try {
    if (e.target.dataset.campo === 'inicio' && e.target.value) {
      const [h, mi, s] = e.target.value.split(':').map(Number);
      const ref = new Date(v.inicio ?? Date.now());
      await api('PUT', '/api/videos/' + v.id, {
        inicio_manual: Date.UTC(
          ref.getUTCFullYear(),
          ref.getUTCMonth(),
          ref.getUTCDate(),
          h,
          mi,
          s || 0,
        ),
      });
      aviso('Início de ' + v.nome + ' ajustado', 'ok');
    } else if (e.target.dataset.campo === 'meta_utc') {
      await api('PUT', '/api/videos/' + v.id, {
        meta_utc: e.target.value === '' ? null : Number(e.target.value),
      });
      aviso('Horário de ' + v.nome + ' atualizado', 'ok');
    }
  } catch (err) {
    aviso(err.message, 'erro');
  }
  e.target.blur();
  await carregarBase();
  carregarPainel();
});
// Assistir um vídeo numa janela (sem som, com os controles do navegador e a hora do relógio)
const dlgPlayer = $('#dlgPlayer'),
  dpVideo = $('#dpVideo');
let dpInicio = null;
$('#dpFechar').innerHTML = ic('x');
function assistir(id) {
  const v = base.videos.find(x => x.id === Number(id));
  if (!v) return;
  dpInicio = v.inicio;
  $('#dpNome').textContent = v.nome;
  $('#dpHoras').textContent =
    v.inicio != null ? fmtHMS(v.inicio) + ' – ' + fmtHMS(v.fim) + ' · ' + fmtDur(v.duracao) : '';
  $('#dpRelogio').textContent = v.inicio != null ? fmtHMS(v.inicio) : '--:--:--';
  dpVideo.muted = true;
  dpVideo.src = `/api/videos/${v.id}/arquivo`;
  dlgPlayer.showModal();
  dpVideo.play().catch(() => {});
}
dpVideo.addEventListener('volumechange', () => {
  if (!dpVideo.muted) dpVideo.muted = true;
});
dpVideo.addEventListener('timeupdate', () => {
  if (dpInicio != null) $('#dpRelogio').textContent = fmtHMS(dpInicio + dpVideo.currentTime * 1000);
});
$('#dpFechar').addEventListener('click', () => dlgPlayer.close());
dlgPlayer.addEventListener('click', e => {
  if (e.target === dlgPlayer) dlgPlayer.close();
}); // clique fora fecha
dlgPlayer.addEventListener('close', () => {
  dpVideo.pause();
  dpVideo.removeAttribute('src');
  dpVideo.load();
});

$('#tabelaVideos').addEventListener('click', async e => {
  const b = e.target.closest('button[data-acao]');
  if (!b) return;
  const id = b.closest('tr').dataset.video;
  if (b.dataset.acao === 'assistir') {
    assistir(id);
    return;
  }
  if (b.dataset.acao === 'voltar')
    await tentar(
      () => api('PUT', '/api/videos/' + id, { inicio_manual: null }),
      'Voltou ao horário do arquivo',
    );
  if (b.dataset.acao === 'problema') {
    const v = base.videos.find(x => x.id === Number(id));
    if (v.problema)
      await tentar(
        () => api('PUT', '/api/videos/' + id, { problema: null }),
        v.nome + ' sem problema',
      );
    else {
      const txt = prompt(
        `O que há de errado com ${v.nome}?\n\nEle deixa de ser oferecido para contar, e o que já foi contado nele aparece em "O que falta contar" para recontar com outro vídeo.`,
        'não dá para assistir direito',
      );
      if (txt == null) return;
      await tentar(
        () => api('PUT', '/api/videos/' + id, { problema: txt }),
        v.nome + ' marcado com problema',
      );
    }
  }
  if (b.dataset.acao === 'remover') {
    if (!confirm('Tirar este vídeo da lista? (o arquivo não é apagado)')) return;
    await tentar(() => api('DELETE', '/api/videos/' + id), 'Vídeo tirado da lista');
  }
  await carregarBase();
});

// ---------------------------------------------------------------- configurações
function renderConfig() {
  const f = $('#formConfig');
  if (editando(f)) return;
  const p = base.projeto;
  f.nome.value = p.nome;
  f.local.value = p.local || '';
  f.obs.value = p.obs || '';
  f.fuso.value = p.fuso;
  f.meta_utc.value = String(p.meta_utc);
  f.bloco_min.value = String(p.bloco_min);
  const hms = s =>
    s == null
      ? ''
      : [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60]
          .map(n => String(n).padStart(2, '0'))
          .join(':');
  f.data.value = p.data || '';
  f.ini_modo.value = p.hora_ini != null ? 'hora' : 'video';
  f.hora_ini.value = hms(p.hora_ini);
  f.fim_modo.value = p.duracao_min ? 'duracao' : p.hora_fim != null ? 'hora' : 'video';
  f.duracao_min.value = p.duracao_min || 60;
  f.hora_fim.value = hms(p.hora_fim);
  f.faixa_base.value = p.faixa_base || 'periodo';
  previaPeriodo();
}
// Lê o período do formulário (no formato do projeto)
function periodoDoForm() {
  const f = $('#formConfig');
  const seg = v => {
    if (!v) return null;
    const [h, m, s] = v.split(':').map(Number);
    return h * 3600 + m * 60 + (s || 0);
  };
  return {
    data: f.data.value || null,
    hora_ini: f.ini_modo.value === 'hora' ? seg(f.hora_ini.value) : null,
    hora_fim: f.fim_modo.value === 'hora' ? seg(f.hora_fim.value) : null,
    duracao_min: f.fim_modo.value === 'duracao' ? Number(f.duracao_min.value) || null : null,
  };
}
function previaPeriodo() {
  const f = $('#formConfig');
  f.hora_ini.hidden = f.ini_modo.value !== 'hora';
  f.hora_fim.hidden = f.fim_modo.value !== 'hora';
  $('.duracao-campo', f).hidden = f.fim_modo.value !== 'duracao';
  const vids = base.videos.filter(v => v.inicio != null);
  $('#dataAuto').textContent =
    !f.data.value && vids.length
      ? 'do vídeo: ' + fmtData(Math.min(...vids.map(v => v.inicio))).slice(0, 10)
      : '';
  const per = periodoContagem({ ...base.projeto, ...periodoDoForm() }, base.videos);
  const B = Number(f.bloco_min.value);
  $('#periodoPrevia').innerHTML = per
    ? `${ic('relogio', 15)}Contagem de <b>${fmtHMS(per.i)}</b> a <b>${fmtHMS(per.f)}</b> · ${fmtDur((per.f - per.i) / 1000)}${B ? ` · ${plural(Math.ceil((per.f - per.i) / (B * 60000) - 1e-9), 'faixa', 'faixas')} de ${B} min` : ''}`
    : 'Leia os vídeos para ver o período.';
}
$('#formConfig').addEventListener('input', previaPeriodo);
$('#formConfig').addEventListener('change', previaPeriodo);
$('#formConfig').addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target;
  await tentar(
    () =>
      api('PUT', '/api/projetos/' + ID, {
        nome: f.nome.value,
        local: f.local.value,
        obs: f.obs.value,
        fuso: Number(f.fuso.value),
        meta_utc: f.meta_utc.value === '1',
        bloco_min: Number(f.bloco_min.value),
        faixa_base: f.faixa_base.value,
        ...periodoDoForm(),
      }),
    'Projeto atualizado',
  );
  document.activeElement.blur();
  await carregarBase();
  carregarPainel();
});
$('#btnEncerrar').addEventListener('click', async () => {
  const encerrar = !base.projeto.encerrado;
  if (
    encerrar &&
    !confirm('Encerrar a contagem deste projeto? Ninguém mais conseguirá contar até reabrir.')
  )
    return;
  try {
    await api('PUT', '/api/projetos/' + ID, { encerrado: encerrar });
  } catch (err) {
    if (
      err.status === 409 &&
      err.dados.andamento &&
      confirm(
        err.message +
          '\n\nEncerrar mesmo assim? (as contagens em andamento ficam como estão e não entram nos totais)',
      )
    ) {
      await tentar(() => api('PUT', '/api/projetos/' + ID, { encerrado: true, forcar: true }));
    } else {
      aviso(err.message, 'erro');
      return;
    }
  }
  aviso(encerrar ? 'Projeto encerrado' : 'Projeto reaberto', 'ok');
  await carregarBase();
  carregarPainel();
});
$('#btnExcluir').addEventListener('click', async () => {
  const nome = prompt('Para excluir, digite o nome do projeto:\n' + base.projeto.nome);
  if (nome == null) return;
  await tentar(() => api('DELETE', '/api/projetos/' + ID, { confirmar: nome }));
  location.href = '/';
});

// ---------------------------------------------------------------- início
montarTopo([{ texto: 'Visão geral', href: '/' }, { texto: '…' }]);
mostrarAba();
await carregarBase();
$('.topo-app .trilha span:last-child').textContent = base.projeto.nome;
await carregarPainel();
repetir(carregarPainel, 5000);
repetir(carregarBase, 15000);
