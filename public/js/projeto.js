// Página do projeto: visão (linha do tempo, matrizes), contagens, cadastro de origens
// e destinos, vídeos e configurações.
import { $, $$, esc, params, api, garantirPessoa, montarTopo, aviso, quando, pct, largura, plural, iniciais, corPessoa, repetir, editando, STATUS_SESSAO } from './comum.js';
import { fmtHMS, fmtHM, fmtData, fmtDur } from './faixas.js';
import { TIPOS } from './categorias.js';

const eu = await garantirPessoa();
const ID = Number(params.get('id'));
if (!ID) location.href = '/';

let base = null;    // projeto, vídeos, origens, movimentos
let painel = null;  // relatório + sessões + quem está contando

function avatar(nome, pequeno = true) {
  return `<span class="avatar${pequeno ? ' p' : ''}" style="--cor:${corPessoa(nome)}" title="${esc(nome)}">${esc(iniciais(nome))}</span>`;
}
async function tentar(fn, ok) {
  try { const r = await fn(); if (ok) aviso(ok, 'ok'); return r; } catch (e) { aviso(e.message, 'erro'); throw e; }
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
  renderOrigens();
  renderVideos();
  renderConfig();
}
async function carregarPainel() {
  painel = await api('GET', `/api/projetos/${ID}/painel`);
  renderVisao();
  renderSessoes();
}

function renderCabecalho() {
  const p = base.projeto;
  document.title = p.nome + ' · Contagem de Tráfego';
  $('#nomeProjeto').textContent = p.nome;
  $('#subProjeto').innerHTML = [p.local && esc(p.local), p.encerrado ? '<span class="selo encerrado">Encerrado</span>' : '<span class="selo ativo">Em contagem</span>'].filter(Boolean).join(' · ');
  $('#btnContar').href = '/contar?projeto=' + ID;
  $('#btnContar').hidden = !!p.encerrado;
  $('#btnExportar').href = `/api/projetos/${ID}/exportar`;
  $('#btnEncerrar').textContent = p.encerrado ? 'Reabrir para contagem' : 'Encerrar contagem';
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
    ['Progresso', pct(r.progresso), r.movimentos.length
      ? 'média dos ' + plural(r.movimentos.length, 'movimento', 'movimentos') + ' · ' + plural(r.movimentos.filter(m => m.segundos > 0).length, 'já começado', 'já começados')
      : 'cadastre origens e destinos', r.progresso],
    ['Contagens salvas', r.contagensTotal.toLocaleString('pt-BR'), r.pessoas.length ? 'feitas por ' + plural(r.pessoas.length, 'pessoa', 'pessoas') : 'nenhuma contagem salva ainda'],
    ['Período com vídeo', fmtDur(r.periodoSeg), per.length ? fmtHMS(per[0].i) + ' – ' + fmtHMS(per[per.length - 1].f) + (buracos ? ' · ' + plural(buracos, 'intervalo', 'intervalos') + ' sem vídeo' : '') : 'leia a pasta de vídeos'],
    ['Em andamento', andamento, r.contando.length ? plural(r.contando.length, 'aberta agora', 'abertas agora') : 'ninguém contando agora'],
  ].map(([t, v, s, barra]) => `<div class="cartao kpi"><div class="rot">${t}</div><div class="val">${v}</div>${barra !== undefined ? `<div class="barra-prog"><div style="width:${largura(barra)}"></div></div>` : ''}<div class="sub">${s}</div></div>`).join('');

  renderLinhaTempo();

  // Origem × destino
  const od = r.od;
  $('#tabelaOd').innerHTML = od.linhas.length ? `<table><thead><tr><th>Origem ↓ · Destino →</th>${od.destinos.map(d => `<th class="n" title="${esc(od.nomesDestino[d] || '')}">${esc(d)}</th>`).join('')}<th class="n">Total</th></tr></thead><tbody>
    ${od.linhas.map(o => `<tr><td><b>${esc(o.codigo)}</b> <span class="muted">${esc(o.nome || '')}</span></td>${od.destinos.map(d => `<td class="n">${d in o.valores ? o.valores[d] : '<span class="muted">·</span>'}</td>`).join('')}<td class="n"><b>${o.total}</b></td></tr>`).join('')}
    <tr class="soma"><td>Total</td>${od.destinos.map(d => `<td class="n">${od.linhas.reduce((s, o) => s + (o.valores[d] || 0), 0)}</td>`).join('')}<td class="n">${od.linhas.reduce((s, o) => s + o.total, 0)}</td></tr>
    </tbody></table>` : '<div class="vazio">Cadastre origens e destinos na aba <a href="#movimentos">Origens e destinos</a>.</div>';

  // Totais por faixa
  $('#tabelaMatriz').innerHTML = r.matriz.length ? `<table><thead><tr><th>Faixa</th>${r.movimentos.map(m => `<th class="n" title="${esc(m.descricao)}">${esc(m.codigo)}</th>`).join('')}</tr></thead><tbody>
    ${r.matriz.map(f => `<tr><td class="num">${fmtHMS(f.i)} – ${fmtHMS(f.f)}</td>${r.movimentos.map(m => `<td class="n">${f.valores[m.id] ?? '<span class="muted">·</span>'}</td>`).join('')}</tr>`).join('')}
    <tr class="soma"><td>Total</td>${r.movimentos.map(m => `<td class="n">${m.somas.geral}</td>`).join('')}</tr></tbody></table>`
    : '<div class="vazio">As faixas aparecem quando houver contagens salvas.</div>';

  $('#agora').innerHTML = r.contando.length ? r.contando.map(c => `
    <a class="item" href="/contar?projeto=${ID}&sessao=${c.sessao_id}">
      ${avatar(c.pessoa, false)}
      <div class="det"><b>${esc(c.codigo)}</b> <span class="muted">${esc(c.descricao)}</span>
        <small>${esc(c.video)} · trecho ${c.relogio_ini ? fmtHMS(c.relogio_ini) + '–' + fmtHMS(c.relogio_fim) : '?'}${c.hora ? ' · agora em ' + fmtHMS(c.hora) : ''}</small></div>
      <span class="selo vivo">ao vivo</span></a>`).join('') : '<div class="muted pequeno">Ninguém contando neste momento.</div>';

  $('#feed').innerHTML = r.eventos.length ? r.eventos.map(e => `<li><span><b>${esc(e.pessoa || '—')}</b> ${esc(e.texto)}</span><span class="q">${quando(e.criado_em)}</span></li>`).join('') : '<li class="muted">Nada por aqui ainda.</li>';
}

function renderLinhaTempo() {
  const r = painel;
  const caixa = $('#linhaTempo');
  const vids = r.videos.filter(v => v.inicio != null && v.fim != null);
  if (!vids.length || !r.movimentos.length) {
    caixa.innerHTML = '<div class="vazio">A linha do tempo aparece quando houver vídeos com horário e movimentos cadastrados.</div>';
    $('#legenda').innerHTML = '';
    return;
  }
  const t0 = Math.min(...vids.map(v => v.inicio)), t1 = Math.max(...vids.map(v => v.fim));
  const L = t => ((t - t0) / (t1 - t0) * 100).toFixed(3) + '%';
  const W = (a, b) => (Math.max(0, b - a) / (t1 - t0) * 100).toFixed(3) + '%';
  // Marcas do eixo a cada 5/10/15 min, conforme o tamanho
  const dur = t1 - t0;
  const passo = [60000, 300000, 600000, 900000, 1800000, 3600000].find(p => dur / p <= 10) || 3600000;
  let eixo = '';
  for (let t = Math.ceil(t0 / passo) * passo; t <= t1; t += passo) eixo += `<span style="left:${L(t)}">${fmtHM(t)}</span>`;
  const fundo = vids.map(v => `<div class="lt-video" style="left:${L(v.inicio)};width:${W(v.inicio, v.fim)}" title="${esc(v.nome)}"></div>`).join('');
  const pessoasVistas = new Set();
  const linhas = r.movimentos.map(m => {
    const segs = m.linha.map(s => { pessoasVistas.add(s.pessoa); return `<div class="lt-seg" style="left:${L(s.i)};width:${W(s.i, s.f)};--cor:${corPessoa(s.pessoa)}" title="${esc(s.pessoa)} · ${fmtHMS(s.i)}–${fmtHMS(s.f)}"></div>`; }).join('');
    const rasc = r.sessoes.filter(s => s.movimento_id === m.id && s.status === 'andamento' && s.relogio_ini != null)
      .map(s => { pessoasVistas.add(s.pessoa); return `<div class="lt-seg rasc" style="left:${L(s.relogio_ini)};width:${W(s.relogio_ini, s.relogio_fim)};--cor:${corPessoa(s.pessoa)}" title="Em andamento: ${esc(s.pessoa)} · ${fmtHMS(s.relogio_ini)}–${fmtHMS(s.relogio_fim)}"></div>`; }).join('');
    return `<div class="lt-linha"><div class="lt-rot" title="${esc(m.rotulo)}"><b>${esc(m.codigo)}</b> <span class="muted">${esc(m.descricao)}</span></div><div class="lt-trilho">${fundo}${segs}${rasc}</div><span class="muted pequeno num" style="width:42px;text-align:right">${pct(m.cobertura)}</span></div>`;
  }).join('');
  caixa.innerHTML = `<div class="lt-eixo">${eixo}</div>${linhas}`;
  $('#legenda').innerHTML = [...pessoasVistas].map(n => `<span><i style="--cor:${corPessoa(n)}"></i>${esc(n)}</span>`).join('');
}

// ---------------------------------------------------------------- sessões
// Filtros (situação, movimento, pessoa, vídeo) e paginação da lista de contagens
const POR_PAGINA = 25;
let paginaSessoes = 1;
function opcoes(sel, todas, itens) {
  // só redesenha se as opções mudaram, mantendo o que estava escolhido
  const html = `<option value="">${todas}</option>` + itens.map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join('');
  if (sel.dataset.html === html) return;
  const atual = sel.value;
  sel.innerHTML = html; sel.dataset.html = html;
  sel.value = itens.some(([v]) => String(v) === atual) ? atual : '';
}
function montarFiltros() {
  const ss = painel.sessoes;
  const movs = base.movimentos.filter(m => ss.some(s => s.movimento_id === m.id));
  opcoes($('#filtroMov'), 'Todos os movimentos', movs.map(m => [m.id, m.codigo + (m.nome ? ' · ' + m.nome : '')]));
  const pessoas = [...new Map(ss.map(s => [s.pessoa_id, s.pessoa])).entries()].sort((a, b) => a[1].localeCompare(b[1]));
  opcoes($('#filtroPessoa'), 'Todas as pessoas', pessoas);
  const vids = [...new Map(ss.map(s => [s.video_id, s.video])).entries()].sort((a, b) => a[1].localeCompare(b[1], 'pt-BR', { numeric: true }));
  opcoes($('#filtroVideo'), 'Todos os vídeos', vids);
}
function renderSessoes() {
  montarFiltros();
  const filtro = $('#filtroStatus').value;
  const fMov = Number($('#filtroMov').value), fPes = Number($('#filtroPessoa').value), fVid = Number($('#filtroVideo').value);
  let lista = painel.sessoes.filter(s => (filtro === 'todas' || (filtro === 'ativas' ? s.status !== 'descartada' : s.status === filtro))
    && (!fMov || s.movimento_id === fMov) && (!fPes || s.pessoa_id === fPes) && (!fVid || s.video_id === fVid));
  // num movimento só, a ordem do horário ajuda a ver o que falta
  if (fMov) lista = [...lista].sort((a, b) => (a.relogio_ini ?? 0) - (b.relogio_ini ?? 0));
  $('#contSessoes').textContent = painel.sessoes.filter(s => s.status !== 'descartada').length;
  $('#limparFiltros').hidden = !(fMov || fPes || fVid || filtro !== 'ativas');
  const paginas = Math.max(1, Math.ceil(lista.length / POR_PAGINA));
  paginaSessoes = Math.min(Math.max(1, paginaSessoes), paginas);
  const de = (paginaSessoes - 1) * POR_PAGINA;
  const total = lista.length;
  $('#resumoFiltro').textContent = total ? `${plural(total, 'contagem', 'contagens')} · ${plural(lista.reduce((n, s) => n + s.contagens, 0), 'item', 'itens')}` : '';
  lista = lista.slice(de, de + POR_PAGINA);
  const caixa = $('#tabelaSessoes');
  if (editando(caixa)) return;
  $('#paginacao').innerHTML = paginas > 1 ? `<button class="mini" data-pag="${paginaSessoes - 1}" ${paginaSessoes === 1 ? 'disabled' : ''}>‹ Anterior</button>
    <span class="muted pequeno">${de + 1}–${de + lista.length} de ${total}</span>
    ${Array.from({ length: paginas }, (_, k) => k + 1).filter(n => n === 1 || n === paginas || Math.abs(n - paginaSessoes) <= 2)
      .map((n, k, arr) => (k && n - arr[k - 1] > 1 ? '<span class="muted">…</span>' : '') + `<button class="mini${n === paginaSessoes ? ' primario' : ''}" data-pag="${n}">${n}</button>`).join('')}
    <button class="mini" data-pag="${paginaSessoes + 1}" ${paginaSessoes === paginas ? 'disabled' : ''}>Próxima ›</button>` : '';
  caixa.innerHTML = lista.length ? `<table><thead><tr><th>#</th><th>Movimento</th><th>Vídeo</th><th>Trecho</th><th>Pessoa</th><th>Situação</th><th class="n">Contagens</th><th class="n">Assistido</th><th>Atualizada</th><th></th></tr></thead><tbody>
    ${lista.map(s => {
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
          ${s.status !== 'descartada' ? `<a class="botao mini" href="/contar?projeto=${ID}&sessao=${s.id}">${base.projeto.encerrado ? 'Ver' : (minha && s.status === 'andamento' ? 'Continuar' : 'Revisar')}</a>` : ''}
          ${s.status === 'andamento' && !base.projeto.encerrado ? '<button class="mini sucesso" data-acao="salvar">Salvar</button>' : ''}
          ${s.status !== 'descartada' && !base.projeto.encerrado ? '<button class="mini perigo" data-acao="descartar">Descartar</button>' : ''}
        </div></td></tr>`;
    }).join('')}</tbody></table>` : '<div class="vazio">Nenhuma contagem neste filtro. Clique em <b>▶ Nova contagem</b> para começar.</div>';
}
for (const id of ['#filtroStatus', '#filtroMov', '#filtroPessoa', '#filtroVideo']) {
  $(id).addEventListener('change', e => { paginaSessoes = 1; e.target.blur(); renderSessoes(); });
}
$('#limparFiltros').addEventListener('click', () => {
  $('#filtroStatus').value = 'ativas';
  for (const id of ['#filtroMov', '#filtroPessoa', '#filtroVideo']) $(id).value = '';
  paginaSessoes = 1; renderSessoes();
});
$('#paginacao').addEventListener('click', e => {
  const b = e.target.closest('[data-pag]');
  if (!b || b.disabled) return;
  paginaSessoes = Number(b.dataset.pag); renderSessoes();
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
    if (!confirm('Descartar a contagem #' + id + ' (' + s.codigo + ', ' + s.video + ', ' + s.contagens + ' itens)?' + de + '\n\nEla deixa de valer nos totais (fica guardada para conferência).')) return;
    await tentar(() => api('POST', `/api/sessoes/${id}/descartar`, { confirmar_de_outra_pessoa: s.pessoa_id !== eu.id }), 'Contagem #' + id + ' descartada');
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
  for (let i = 0; i < 26; i++) { const c = String.fromCharCode(65 + i); if (!usadas.has(c)) return c; }
  return '';
}

function renderOrigens() {
  const caixa = $('#origens');
  if (editando(caixa)) return;
  const f = $('#formOrigem');
  if (!editando(f)) f.codigo.value = proximoNumero();
  if (!base.origens.length) {
    caixa.innerHTML = '<div class="cartao vazio">Nenhuma origem ainda. Comece pela origem 1 e depois adicione as letras dos destinos.</div>';
    return;
  }
  caixa.innerHTML = base.origens.map(o => {
    const movs = base.movimentos.filter(m => m.origem_id === o.id);
    const travado = movs.some(m => m.sessoes);
    return `<div class="origem" data-origem="${o.id}">
      <div class="cab">
        <label class="cod-origem" title="Número da origem"><span>Origem</span>
          <input class="editavel" data-campo="codigo" value="${esc(o.codigo)}" maxlength="12"></label>
        <input class="editavel desc-ed" data-campo="nome" value="${esc(o.nome || '')}" maxlength="120" placeholder="Descrição da origem (opcional)">
        <select data-campo="tipo" title="${travado ? 'Já tem contagens: o tipo não muda' : 'Tipo de contagem'}" ${travado ? 'disabled' : ''}>
          ${Object.values(TIPOS).map(T => `<option value="${T.id}" ${T.id === o.tipo ? 'selected' : ''}>${T.nome}</option>`).join('')}
        </select>
        <span class="muted pequeno">${plural(movs.length, 'destino', 'destinos')}</span>
        <button class="mini fantasma perigo-texto" data-acao="excluir-origem" title="Excluir a origem e seus destinos">Excluir origem</button>
      </div>
      <table class="tab-destinos">
        ${movs.length ? '<thead><tr><th style="width:90px">Destino</th><th style="width:110px">Movimento</th><th>Descrição (opcional)</th><th class="n" style="width:120px">Contagens</th><th style="width:40px"></th></tr></thead>' : ''}
        <tbody>
        ${movs.map(m => `<tr class="linha-destino" data-mov="${m.id}">
          <td><input class="editavel letra" data-campo="destino" value="${esc(m.destino)}" maxlength="6" title="Letra do destino"></td>
          <td><span class="cod-mov">${esc(m.codigo)}</span></td>
          <td><input class="editavel desc-ed" data-campo="nome" value="${esc(m.nome || '')}" maxlength="120" placeholder="—"></td>
          <td class="n muted">${m.sessoes ? plural(m.sessoes, 'contagem', 'contagens') : '—'}</td>
          <td><button class="mini fantasma" data-acao="excluir-mov" title="Excluir o movimento ${esc(m.codigo)}">✕</button></td>
        </tr>`).join('')}
        </tbody>
      </table>
      <form class="form-linha novo-destino" data-acao="novo-destino">
        <span class="muted pequeno">Novo destino</span>
        <input name="destinos" class="curto letra" required maxlength="40" value="${proximaLetra(o.id)}" title="Letra do destino. Para vários de uma vez: A, B, C">
        <input name="nome" class="largo" maxlength="120" placeholder="Descrição (opcional)">
        <button>Adicionar</button>
        <span class="muted pequeno">dica: "A, B, C" cadastra vários de uma vez</span>
      </form>
    </div>`;
  }).join('');
}

$('#formOrigem').addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target;
  const r = await tentar(() => api('POST', `/api/projetos/${ID}/origens`, { codigo: f.codigo.value, nome: f.nome.value, tipo: f.tipo.value }));
  aviso('Origem ' + r.codigo + ' cadastrada', 'ok');
  f.nome.value = '';
  document.activeElement.blur();
  await carregarBase();
  const campo = $(`#origens [data-origem="${r.id}"] form [name="destinos"]`);
  if (campo) { campo.focus(); campo.select(); }
});

$('#origens').addEventListener('submit', async e => {
  const f = e.target.closest('form[data-acao="novo-destino"]');
  if (!f) return;
  e.preventDefault();
  const origemId = Number(f.closest('[data-origem]').dataset.origem);
  const letras = f.destinos.value.split(/[\s,;]+/).map(x => x.trim()).filter(Boolean);
  const nome = letras.length === 1 ? f.nome.value : '';
  const feitos = [];
  for (const letra of letras) {
    try { feitos.push((await api('POST', `/api/origens/${origemId}/movimentos`, { destino: letra, nome })).codigo); }
    catch (err) { aviso(err.message, 'erro'); }
  }
  if (feitos.length) aviso(plural(feitos.length, 'movimento cadastrado', 'movimentos cadastrados') + ': ' + feitos.join(', '), 'ok');
  document.activeElement.blur();
  await carregarBase();
  const campo = $(`#origens [data-origem="${origemId}"] form [name="destinos"]`);
  if (campo) { campo.focus(); campo.select(); }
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
  } catch (err) { aviso(err.message, 'erro'); }
  e.target.blur();
  await carregarBase();
});
$('#origens').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('.editavel')) { e.preventDefault(); e.target.blur(); } });
$('#origens').addEventListener('focusout', e => {
  if (e.target.matches('.editavel')) setTimeout(() => { if (!editando($('#origens'))) renderOrigens(); }, 50);
});

$('#origens').addEventListener('click', async e => {
  const b = e.target.closest('button[data-acao]');
  if (!b) return;
  if (b.dataset.acao === 'excluir-mov') {
    const id = b.closest('[data-mov]').dataset.mov;
    const m = base.movimentos.find(x => x.id === Number(id));
    if (!confirm('Excluir o movimento ' + m.codigo + '?')) return;
    try { await api('DELETE', '/api/movimentos/' + id); }
    catch (err) {
      if (err.status !== 409 || !confirm(err.message + '.\n\nExcluir mesmo assim, com todas as contagens?')) { if (err.status !== 409) aviso(err.message, 'erro'); return; }
      await tentar(() => api('DELETE', '/api/movimentos/' + id + '?forcar=1'));
    }
  } else if (b.dataset.acao === 'excluir-origem') {
    const id = b.closest('[data-origem]').dataset.origem;
    const o = base.origens.find(x => x.id === Number(id));
    if (!confirm('Excluir a origem ' + o.codigo + ' e todos os seus destinos?')) return;
    try { await api('DELETE', '/api/origens/' + id); }
    catch (err) {
      if (err.status !== 409 || !confirm(err.message + '.\n\nExcluir mesmo assim, com todas as contagens?')) { if (err.status !== 409) aviso(err.message, 'erro'); return; }
      await tentar(() => api('DELETE', '/api/origens/' + id + '?forcar=1'));
    }
  }
  aviso('Excluído', 'ok');
  await carregarBase();
});

// ---------------------------------------------------------------- vídeos
function renderVideos() {
  const p = base.projeto;
  const fp = $('#formPasta');
  if (!editando(fp)) fp.pasta.value = p.pasta_videos || '';
  const caixa = $('#tabelaVideos');
  if (editando(caixa)) return;
  if (!base.videos.length) { caixa.innerHTML = '<div class="vazio">Nenhum vídeo ainda. Informe a pasta acima e clique em <b>Ler vídeos da pasta</b>.</div>'; return; }
  let h = '<table><thead><tr><th>Vídeo</th><th>Início</th><th>Fim</th><th class="n">Duração</th><th>Horário do arquivo</th><th>Início veio de</th><th>Imagem</th><th></th></tr></thead><tbody>';
  let fimAnt = null;
  for (const v of base.videos) {
    if (fimAnt != null && v.inicio != null) {
      const dif = v.inicio - fimAnt;
      if (dif > 5000) h += `<tr class="lacuna"><td colspan="8">sem vídeo por ${fmtDur(dif / 1000)}</td></tr>`;
      else if (dif < -2000) h += `<tr class="lacuna"><td colspan="8">sobrepõe o anterior em ${fmtDur(-dif / 1000)} (normal se for outra câmera)</td></tr>`;
    }
    const hevc = /hevc|h265/i.test(v.codec || '');
    h += `<tr data-video="${v.id}"${v.problema ? ' class="video-problema"' : ''}>
      <td><b>${esc(v.nome)}</b>${v.problema ? `<div class="pequeno" style="color:var(--warn)">⚠ ${esc(v.problema)}</div>` : ''}</td>
      <td><input type="time" step="1" data-campo="inicio" value="${v.inicio != null ? fmtHMS(v.inicio) : ''}" title="${v.inicio != null ? fmtData(v.inicio) : 'sem horário'}"></td>
      <td class="num">${v.fim != null ? fmtHMS(v.fim) : '—'}</td>
      <td class="n">${v.duracao ? fmtDur(v.duracao) : '—'}</td>
      <td>${v.inicio_meta != null ? `<select data-campo="meta_utc">
          <option value="" ${v.meta_utc == null ? 'selected' : ''}>padrão (${p.meta_utc ? 'UTC' : 'hora local'})</option>
          <option value="1" ${v.meta_utc === 1 ? 'selected' : ''}>UTC</option>
          <option value="0" ${v.meta_utc === 0 ? 'selected' : ''}>hora local</option></select>` : '<span class="muted">—</span>'}</td>
      <td>${esc(v.origem)}${v.inicio_manual != null ? ' <button class="mini fantasma" data-acao="voltar" title="Voltar ao horário do arquivo">↺</button>' : ''}</td>
      <td>${v.codec ? esc(v.codec) + (v.largura ? ' ' + v.largura + '×' + v.altura : '') : '—'}${hevc ? ' <span class="selo andamento" title="H.265 pode não tocar em todos os navegadores">H.265</span>' : ''}</td>
      <td style="white-space:nowrap">${v.problema
        ? '<button class="mini" data-acao="problema" title="O vídeo voltou a servir para contar">Sem problema</button>'
        : '<button class="mini fantasma" data-acao="problema" title="Não dá para assistir direito: não é oferecido para contar, e o que foi contado nele aparece para recontar">⚠ Com problema</button>'}
        <button class="mini fantasma" data-acao="remover" title="Tirar da lista">✕</button></td></tr>`;
    if (v.fim != null) fimAnt = fimAnt == null ? v.fim : Math.max(fimAnt, v.fim);
  }
  caixa.innerHTML = h + '</tbody></table>';
}

$('#formPasta').addEventListener('submit', async e => {
  e.preventDefault();
  const btn = e.target.querySelector('button');
  btn.disabled = true; btn.textContent = 'Lendo…';
  try {
    const r = await api('POST', `/api/projetos/${ID}/videos/ler-pasta`, { pasta: e.target.pasta.value });
    $('#resultadoPasta').innerHTML = `<div class="aviso-caixa verde" style="margin:12px 0 0">${plural(r.novos, 'vídeo novo', 'vídeos novos')}, ${plural(r.atualizados, 'atualizado', 'atualizados')}${r.movidos ? ` (${plural(r.movidos, 'encontrado na pasta nova', 'encontrados na pasta nova')}, as contagens continuam ligadas a ${r.movidos > 1 ? 'eles' : 'ele'})` : ''}.</div>` +
      [...r.avisos, ...r.erros].map(x => `<div class="aviso-caixa amarelo" style="margin:8px 0 0">${esc(x)}</div>`).join('');
    await carregarBase();
  } catch (err) {
    $('#resultadoPasta').innerHTML = `<div class="aviso-caixa vermelho" style="margin:12px 0 0">${esc(err.message)}</div>`;
  } finally { btn.disabled = false; btn.textContent = 'Ler vídeos da pasta'; }
});

$('#tabelaVideos').addEventListener('change', async e => {
  const tr = e.target.closest('tr[data-video]');
  if (!tr) return;
  const v = base.videos.find(x => x.id === Number(tr.dataset.video));
  try {
    if (e.target.dataset.campo === 'inicio' && e.target.value) {
      const [h, mi, s] = e.target.value.split(':').map(Number);
      const ref = new Date(v.inicio ?? Date.now());
      await api('PUT', '/api/videos/' + v.id, { inicio_manual: Date.UTC(ref.getUTCFullYear(), ref.getUTCMonth(), ref.getUTCDate(), h, mi, s || 0) });
      aviso('Início de ' + v.nome + ' ajustado', 'ok');
    } else if (e.target.dataset.campo === 'meta_utc') {
      await api('PUT', '/api/videos/' + v.id, { meta_utc: e.target.value === '' ? null : Number(e.target.value) });
      aviso('Horário de ' + v.nome + ' atualizado', 'ok');
    }
  } catch (err) { aviso(err.message, 'erro'); }
  e.target.blur();
  await carregarBase();
  carregarPainel();
});
$('#tabelaVideos').addEventListener('click', async e => {
  const b = e.target.closest('button[data-acao]');
  if (!b) return;
  const id = b.closest('tr').dataset.video;
  if (b.dataset.acao === 'voltar') await tentar(() => api('PUT', '/api/videos/' + id, { inicio_manual: null }), 'Voltou ao horário do arquivo');
  if (b.dataset.acao === 'problema') {
    const v = base.videos.find(x => x.id === Number(id));
    if (v.problema) await tentar(() => api('PUT', '/api/videos/' + id, { problema: null }), v.nome + ' sem problema');
    else {
      const txt = prompt(`O que há de errado com ${v.nome}?\n\nEle deixa de ser oferecido para contar, e o que já foi contado nele aparece em "O que falta contar" para recontar com outro vídeo.`, 'não dá para assistir direito');
      if (txt == null) return;
      await tentar(() => api('PUT', '/api/videos/' + id, { problema: txt }), v.nome + ' marcado com problema');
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
  f.nome.value = p.nome; f.local.value = p.local || ''; f.obs.value = p.obs || '';
  f.fuso.value = p.fuso; f.meta_utc.value = String(p.meta_utc); f.bloco_min.value = String(p.bloco_min);
}
$('#formConfig').addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target;
  await tentar(() => api('PUT', '/api/projetos/' + ID, {
    nome: f.nome.value, local: f.local.value, obs: f.obs.value,
    fuso: Number(f.fuso.value), meta_utc: f.meta_utc.value === '1', bloco_min: Number(f.bloco_min.value),
  }), 'Projeto atualizado');
  document.activeElement.blur();
  await carregarBase();
  carregarPainel();
});
$('#btnEncerrar').addEventListener('click', async () => {
  const encerrar = !base.projeto.encerrado;
  if (encerrar && !confirm('Encerrar a contagem deste projeto? Ninguém mais conseguirá contar até reabrir.')) return;
  try {
    await api('PUT', '/api/projetos/' + ID, { encerrado: encerrar });
  } catch (err) {
    if (err.status === 409 && err.dados.andamento && confirm(err.message + '\n\nEncerrar mesmo assim? (as contagens em andamento ficam como estão e não entram nos totais)')) {
      await tentar(() => api('PUT', '/api/projetos/' + ID, { encerrado: true, forcar: true }));
    } else { aviso(err.message, 'erro'); return; }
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
