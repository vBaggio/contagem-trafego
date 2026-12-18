// Aba Visão geral do projeto: indicadores, linha do tempo, matrizes e atividade.
import { $, esc } from '../../lib/dom.js';
import { pct, largura, plural } from '../../lib/format.js';
import { ic } from '../../lib/icons.js';
import { avatar } from '../../components/avatar.js';
import { htmlFeed } from '../../components/feed.js';
import { fmtHMS, fmtDur } from '/domain/faixas.js';
import { estado, projetoId } from './state.js';
import { renderLinhaTempo } from './linha-tempo.js';

const ICONES_KPI = ['grafico', 'check', 'video', 'play'];

function htmlIndicadores(relatorio) {
  const r = relatorio;
  const andamento = r.sessoes.filter(s => s.status === 'andamento').length;
  const periodo = r.periodo;
  const buracos = periodo.length - 1;
  return [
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
      ([titulo, valor, subtitulo, barra], k) =>
        `<div class="cartao kpi${k === 3 && r.contando.length ? ' vivo' : ''}"><div class="kpi-topo"><span class="kpi-ic">${ic(ICONES_KPI[k], 18)}</span><span class="rot">${titulo}</span></div><div class="val">${valor}</div>${barra !== undefined ? `<div class="barra-prog"><div style="width:${largura(barra)}"></div></div>` : ''}<div class="sub">${subtitulo}</div></div>`,
    )
    .join('');
}

// Origem × destino
function htmlOrigemDestino(od) {
  return od.linhas.length
    ? `<table><thead><tr><th>Origem ↓ · Destino →</th>${od.destinos.map(d => `<th class="n" title="${esc(od.nomesDestino[d] || '')}">${esc(d)}</th>`).join('')}<th class="n">Total</th></tr></thead><tbody>
    ${od.linhas.map(o => `<tr><td><b>${esc(o.codigo)}</b> <span class="muted">${esc(o.nome || '')}</span></td>${od.destinos.map(d => `<td class="n">${d in o.valores ? o.valores[d] : '<span class="muted">·</span>'}</td>`).join('')}<td class="n"><b>${o.total}</b></td></tr>`).join('')}
    <tr class="soma"><td>Total</td>${od.destinos.map(d => `<td class="n">${od.linhas.reduce((soma, o) => soma + (o.valores[d] || 0), 0)}</td>`).join('')}<td class="n">${od.linhas.reduce((soma, o) => soma + o.total, 0)}</td></tr>
    </tbody></table>`
    : '<div class="vazio">Cadastre origens e destinos na aba <a href="#movimentos">Origens e destinos</a>.</div>';
}

// Totais por faixa
function htmlMatriz(r) {
  return r.matriz.length
    ? `<table><thead><tr><th>Faixa</th>${r.movimentos.map(m => `<th class="n" title="${esc(m.descricao)}">${esc(m.codigo)}</th>`).join('')}</tr></thead><tbody>
    ${r.matriz.map(f => `<tr><td class="num">${fmtHMS(f.i)} – ${fmtHMS(f.f)}</td>${r.movimentos.map(m => `<td class="n">${f.valores[m.id] ?? '<span class="muted">·</span>'}</td>`).join('')}</tr>`).join('')}
    <tr class="soma"><td>Total</td>${r.movimentos.map(m => `<td class="n">${m.somas.geral}</td>`).join('')}</tr></tbody></table>`
    : '<div class="vazio">As faixas aparecem quando houver contagens salvas.</div>';
}

function htmlContandoAgora(contando) {
  return contando.length
    ? contando
        .map(
          c => `
    <a class="item" href="/contar?projeto=${projetoId}&sessao=${c.sessao_id}">
      ${avatar(c.pessoa, false)}
      <div class="det"><b>${esc(c.codigo)}</b> <span class="muted">${esc(c.descricao)}</span>
        <small>${esc(c.video)} · trecho ${c.relogio_ini ? fmtHMS(c.relogio_ini) + '–' + fmtHMS(c.relogio_fim) : '?'}${c.hora ? ' · agora em ' + fmtHMS(c.hora) : ''}</small></div>
      <span class="selo vivo">ao vivo</span></a>`,
        )
        .join('')
    : '<div class="vazio-mini">Ninguém contando neste momento.</div>';
}

export function renderVisao() {
  const relatorio = estado.painel;
  $('#kpis').innerHTML = htmlIndicadores(relatorio);

  renderLinhaTempo();

  $('#tabelaOd').innerHTML = htmlOrigemDestino(relatorio.od);
  $('#tabelaMatriz').innerHTML = htmlMatriz(relatorio);
  $('#agora').innerHTML = htmlContandoAgora(relatorio.contando);

  $('#feed').innerHTML = htmlFeed(relatorio.eventos.slice(0, estado.eventosVisiveis));
  $('#maisFeed').hidden = !(
    relatorio.mais_eventos || relatorio.eventos.length > estado.eventosVisiveis
  );
}

export function iniciarVisao({ recarregarPainel }) {
  $('#maisFeed').addEventListener('click', async () => {
    estado.eventosVisiveis += 10;
    await recarregarPainel();
  });
}
