// Aba Resultados do projeto: volume por faixa, hora pico, FHP, por movimento, composição, origem ×
// destino e conferência. Os dados vêm de GET /api/projetos/:id/resultados (uma chamada ao abrir a aba
// e a cada filtro mudado, sem polling). Os filtros ficam no hash
// (#resultados?tipo=veic&mov=o:3&cat=pes&de=...&ate=...&pessoa=2&video=5&estimados=0&motos=1)
// e as contas em /domain/resultados.js (o servidor as faz).
import { api } from '../../lib/api.js';
import { avisarErro } from '../../components/toast.js';
import { $, $$, $campo, alvo, esc } from '../../lib/dom.js';
import { ic } from '../../lib/icons.js';
import { graficoColunas } from '../../lib/grafico-colunas.js';
import { fmtHM } from '/domain/faixas.js';
import { TIPOS } from '/domain/categorias.js';
import { temFiltros } from '/domain/resultados.js';
import { rotuloMov, rotuloOrigem } from '/domain/rotulos.js';
import { projetoId, abaDoHash } from './state.js';

const PADRAO = {
  tipo: 'veic',
  mov: '',
  cat: '',
  de: null,
  ate: null,
  pessoa: null,
  video: null,
  estimados: true,
  motos: false,
};
let pedido = 0; // número da última chamada ao servidor: só a resposta dela vale
let filtros = { ...PADRAO };
let hashEscrito = ''; // último hash que esta aba escreveu (para saber se a pessoa o mudou)
let ultimo = null; // último resumo calculado (para redesenhar o gráfico ao mudar a largura)

const fmt = n => Math.round(n).toLocaleString('pt-BR');
const fmtDec = n =>
  n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtPct = fracao =>
  (fracao * 100).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) +
  ' %';
const faixaHM = x => `${fmtHM(x.i)} – ${fmtHM(x.f)}`;

// ---------- filtros no hash ----------
function lerHash() {
  const p = new URLSearchParams(location.hash.split('?')[1] || '');
  return {
    tipo: p.get('tipo') || 'veic',
    mov: p.get('mov') || '',
    cat: p.get('cat') || '',
    de: p.get('de') ? Number(p.get('de')) : null,
    ate: p.get('ate') ? Number(p.get('ate')) : null,
    pessoa: p.get('pessoa') ? Number(p.get('pessoa')) : null,
    video: p.get('video') ? Number(p.get('video')) : null,
    estimados: p.get('estimados') !== '0',
    motos: p.get('motos') === '1',
  };
}

// Os filtros como parâmetros do endereço (hash e rotas): só o que foge do padrão
function parametros() {
  const p = new URLSearchParams({ tipo: filtros.tipo });
  if (filtros.mov) p.set('mov', filtros.mov);
  if (filtros.cat) p.set('cat', filtros.cat);
  if (filtros.de != null) p.set('de', String(filtros.de));
  if (filtros.ate != null) p.set('ate', String(filtros.ate));
  if (filtros.pessoa != null) p.set('pessoa', String(filtros.pessoa));
  if (filtros.video != null) p.set('video', String(filtros.video));
  if (!filtros.estimados) p.set('estimados', '0');
  if (filtros.motos) p.set('motos', '1');
  return p;
}

// Atualiza o hash sem empilhar histórico
function escreverHash() {
  const hash = '#resultados?' + parametros().toString().replaceAll('%3A', ':');
  if (location.hash !== hash) history.replaceState(null, '', hash);
  hashEscrito = location.hash;
}

// A pessoa abriu um link com filtros ou mexeu no endereço: vale o que está lá.
// "#resultados" puro (clique na aba) mantém os filtros de agora.
function sincronizarHash() {
  if (location.hash.includes('?') && location.hash !== hashEscrito) filtros = lerHash();
}

// ---------- desenho sem perder o que a pessoa está fazendo ----------
// Só troca o HTML se mudou: não pisca, não perde a seleção de texto a cada atualização do painel.
function pintar(elemento, html) {
  if (elemento.dataset.html === html) return;
  elemento.innerHTML = html;
  elemento.dataset.html = html;
}

// Um <select> aberto não pode ser refeito: mantém as opções e o valor de quem está com o foco
function preencherSelect(id, html, valor, desativar = false) {
  const sel = $campo(id);
  const ativo = document.activeElement === sel;
  if (sel.dataset.html !== html && !ativo) {
    sel.innerHTML = html;
    sel.dataset.html = html;
  }
  if (!ativo) sel.value = String(valor);
  sel.disabled = desativar;
}

const opcao = (valor, texto) => `<option value="${esc(valor)}">${esc(texto)}</option>`;

function htmlOpcoesMovimento(movs) {
  const origens = [...new Map(movs.map(m => [m.origem_id, m])).values()];
  return (
    opcao('', 'Todos os movimentos') +
    origens
      .map(
        o =>
          `<optgroup label="${esc('Origem ' + rotuloOrigem({ codigo: o.origem_codigo, nome: o.origem_nome }))}">` +
          opcao('o:' + o.origem_id, 'Toda a origem ' + o.origem_codigo) +
          movs
            .filter(m => m.origem_id === o.origem_id)
            .map(m => opcao(m.id, rotuloMov(m)))
            .join('') +
          '</optgroup>',
      )
      .join('')
  );
}

function htmlOpcoesCategoria(tipo) {
  const T = TIPOS[tipo];
  let html = opcao('', 'Todas as categorias');
  for (const g of T.grupos) {
    const cats = T.categorias.filter(c => c.grupo === g.id);
    if (cats.length === 1 && cats[0].id === g.id) {
      html += opcao(g.id, g.nome);
    } else {
      html +=
        `<optgroup label="${esc(g.nome)}">` +
        opcao(g.id, 'Todos: ' + g.nome.toLowerCase()) +
        cats.map(c => opcao(c.id, c.nome)).join('') +
        '</optgroup>';
    }
  }
  return html;
}

// Seletores de horário (de/até): as faixas do tipo; sem faixas ficam desligados
function preencherHorario(faixas, f) {
  const semFaixas = !faixas.length;
  preencherSelect(
    '#resDe',
    faixas.map(x => opcao(x.i, fmtHM(x.i))).join(''),
    f.de ?? faixas[0]?.i ?? '',
    semFaixas,
  );
  preencherSelect(
    '#resAte',
    faixas.map(x => opcao(x.f, fmtHM(x.f))).join(''),
    f.ate ?? faixas[faixas.length - 1]?.f ?? '',
    semFaixas,
  );
}

function atualizarControles(r) {
  const f = r.filtros;
  for (const b of $$('#resTipo button'))
    b.setAttribute('aria-pressed', String(b.dataset.tipo === f.tipo));

  const movs = r.listas.movimentos.filter(m => m.tipo === f.tipo);
  preencherSelect('#resMov', htmlOpcoesMovimento(movs), f.mov);
  preencherSelect('#resCat', htmlOpcoesCategoria(f.tipo), f.cat);

  preencherSelect(
    '#resPessoa',
    opcao('', 'Todas as pessoas') + r.listas.pessoas.map(p => opcao(p.id, p.nome)).join(''),
    f.pessoa ?? '',
  );
  preencherSelect(
    '#resVideo',
    opcao('', 'Todos os vídeos') + r.listas.videos.map(v => opcao(v.id, v.nome)).join(''),
    f.video ?? '',
  );
  preencherSelect(
    '#resEstimados',
    opcao('1', 'Incluir os estimados') + opcao('0', 'Tirar os estimados'),
    f.estimados ? '1' : '0',
  );

  preencherHorario(r.listas.faixas[f.tipo], f);

  $('#resBoxMotos').hidden = f.tipo !== 'veic';
  $campo('#resMotos').checked = f.motos;
  $campo('#resMotos').disabled = !!f.cat;
  $('#resBoxMotos').title = f.cat
    ? 'Com uma categoria escolhida, o total é só ela'
    : 'Por padrão o total é leves + pesados';

  $('#resLimpar').hidden = !temFiltros(f);
}

// ---------- blocos ----------
function resumoDosFiltros(r) {
  const f = r.filtros;
  const partes = [`<b>${esc(TIPOS[f.tipo].nome)}</b>`];

  if (!f.mov) partes.push('todos os movimentos');
  else if (f.mov.startsWith('o:')) {
    const m = r.listas.movimentos.find(x => String(x.origem_id) === f.mov.slice(2));
    partes.push(`<b>toda a origem ${esc(m?.origem_codigo)}</b>`);
  } else {
    const m = r.listas.movimentos.find(x => String(x.id) === f.mov);
    partes.push(`<b>movimento ${esc(m?.codigo)}</b>`);
  }

  partes.push(f.cat ? `<b>${esc(r.rotuloTotal)}</b>` : 'todas as categorias');
  const fx = r.porFaixa;
  partes.push(fx.length ? `<b>${fmtHM(fx[0].i)}–${fmtHM(fx[fx.length - 1].f)}</b>` : 'sem faixas');
  if (f.tipo === 'veic' && !f.cat) {
    partes.push(f.motos ? 'motos no total' : 'total sem as motos (leves + pesados)');
  }
  const pessoa = r.listas.pessoas.find(p => p.id === f.pessoa);
  if (pessoa) partes.push(`contado por <b>${esc(pessoa.nome)}</b>`);
  const video = r.listas.videos.find(v => v.id === f.video);
  if (video) partes.push(`vídeo <b>${esc(video.nome)}</b>`);
  if (!f.estimados) partes.push('<b>sem os itens estimados</b>');
  else if (r.estimados) partes.push(`inclui <b>${fmt(r.estimados)}</b> itens estimados`);
  return `Mostrando: ${partes.join(' · ')}. Só entram contagens salvas.`;
}

function kpi(icone, titulo, valor, sub) {
  return `<div class="cartao kpi"><div class="kpi-topo"><span class="kpi-ic">${ic(icone, 18)}</span><span class="rot">${titulo}</span></div><div class="val">${valor}</div><div class="sub">${sub}</div></div>`;
}

function kpiVolume(r) {
  const fx = r.porFaixa;
  const periodo = fx.length ? `${fmtHM(fx[0].i)}–${fmtHM(fx[fx.length - 1].f)}` : 'sem faixas';
  const porHora = r.tipo === 'veic' ? 'veíc./h' : 'pessoas/h';

  return kpi(
    'grafico',
    'Volume no período',
    fmt(r.total),
    `${esc(r.rotuloTotal)} · ${periodo}` +
      (r.motosFora ? ` · <b>${fmt(r.motosFora)}</b> motos fora do total` : '') +
      (!r.filtros.estimados ? ' · sem os estimados' : '') +
      (r.filtros.estimados && r.estimados
        ? ` · <b>${fmt(r.estimados)}</b> estimados incluídos`
        : '') +
      ` · média ${fmt(r.mediaHora)} ${porHora}`,
  );
}

function kpiHoraPico(r) {
  const p = r.pico;
  if (!p) return kpi('relogio', 'Hora pico', '—', esc(r.picoMotivo));

  return kpi(
    'relogio',
    'Hora pico',
    `${fmtHM(p.i)}–${fmtHM(p.f)}`,
    `<b>${fmt(p.volume)}</b> ${r.unidade} na hora · ${fmtPct(r.total ? p.volume / r.total : 0)} do período`,
  );
}

function kpiFhp(r) {
  const p = r.pico;
  if (p && p.fhp != null) {
    return kpi(
      'atividade',
      'Fator de hora pico',
      fmtDec(p.fhp),
      `FHP = ${fmt(p.volume)} ÷ (4 × ${fmt(p.maior15)}) · maior 15 min às ${fmtHM(p.maior15I)}`,
    );
  }

  return kpi(
    'atividade',
    'Fator de hora pico',
    '—',
    esc(p ? p.motivo : r.picoMotivo || 'calculado sobre a hora pico'),
  );
}

// Pesados (veículos) ou ciclistas (pedestres)
function kpiPercentual(r) {
  const pc = r.percentual;
  if (pc && pc.pct != null && r.tipo === 'veic') {
    return kpi(
      'camadas',
      'Pesados',
      fmtPct(pc.pct),
      `<b>${fmt(pc.n)}</b> caminhões, ônibus e carretas sobre leves + pesados`,
    );
  }
  if (pc && pc.pct != null) {
    return kpi(
      'pessoas',
      'Ciclistas',
      fmtPct(pc.pct),
      `<b>${fmt(pc.n)}</b> ciclistas e <b>${fmt(pc.base - pc.n)}</b> pedestres`,
    );
  }

  return kpi(
    r.tipo === 'veic' ? 'camadas' : 'pessoas',
    r.tipo === 'veic' ? 'Pesados' : 'Ciclistas',
    '—',
    pc ? 'nada contado' : 'não se aplica a uma categoria só',
  );
}

function htmlIndicadores(r) {
  return kpiVolume(r) + kpiHoraPico(r) + kpiFhp(r) + kpiPercentual(r);
}

function htmlAviso(r) {
  const p = r.pico;
  if (!p || p.completo) return '';
  return `<div class="aviso-caixa amarelo">A hora pico foi calculada com movimentos que ainda não foram todos contados (${esc(p.incompletos.join(', '))}). O valor pode mudar quando a contagem terminar.</div>`;
}

function pintarGrafico(r) {
  const caixa = $('#resGrafico');
  if (!r.porFaixa.length) {
    pintar(caixa, '<div class="vazio">Nada contado com esses filtros.</div>');
    return;
  }
  const p = r.pico;
  pintar(
    caixa,
    graficoColunas({
      faixas: r.porFaixa.map(x => ({
        rotulo: fmtHM(x.i),
        titulo: faixaHM(x),
        grupos: x.grupos,
        total: x.total,
      })),
      grupos: r.grupos,
      pico: p
        ? { a: p.a, b: p.b, rotulo: `Hora pico ${fmtHM(p.i)}–${fmtHM(p.f)} · ${fmt(p.volume)}` }
        : null,
      media: r.total / r.porFaixa.length,
      largura: caixa.clientWidth || 1000,
      descricao: `Volume por faixa de horário (${r.unidade}), ${r.rotuloTotal}`,
    }),
  );
}

function htmlLegenda(r) {
  if (!r.porFaixa.length) return '';
  return (
    r.grupos.map(g => `<span><i style="--cor: ${esc(g.cor)}"></i>${esc(g.nome)}</span>`).join('') +
    `<span><span class="linha-ref"></span>média por faixa (${fmt(r.total / r.porFaixa.length)})</span>`
  );
}

function htmlTabelaGrafico(r) {
  if (!r.porFaixa.length) return '';
  const soma = id => r.porFaixa.reduce((s, x) => s + (x.grupos[id] || 0), 0);
  return `<table><thead><tr><th>Faixa</th>${r.grupos.map(g => `<th class="n">${esc(g.nome)}</th>`).join('')}<th class="n">Total</th></tr></thead><tbody>
    ${r.porFaixa.map(x => `<tr><td class="num">${faixaHM(x)}</td>${r.grupos.map(g => `<td class="n">${fmt(x.grupos[g.id] || 0)}</td>`).join('')}<td class="n"><b>${fmt(x.total)}</b></td></tr>`).join('')}
    <tr class="soma"><td>Total</td>${r.grupos.map(g => `<td class="n">${fmt(soma(g.id))}</td>`).join('')}<td class="n">${fmt(r.total)}</td></tr></tbody></table>`;
}

function barraMini(valor, max, rotulo) {
  return `<div class="barra-mini"><span style="width: ${max ? Math.max(2, (valor / max) * 80) : 0}px"></span><em>${rotulo}</em></div>`;
}

const vazioRes = '<div class="vazio">Nada contado com esses filtros.</div>';

function htmlMovimentos(r) {
  if (!r.porMovimento.length) return vazioRes;
  const veic = r.tipo === 'veic';
  // Leves, pesados e (só se entram no total) motos
  const colunas = TIPOS[r.tipo].grupos
    .filter(g => g.id !== 'moto' || r.comMotos)
    .sort((a, b) => Number(a.id === 'moto') - Number(b.id === 'moto'));
  const max = Math.max(0, ...r.porMovimento.map(m => m.total));
  const celulas = grupos =>
    colunas.map(g => `<td class="n">${fmt(grupos[g.id] || 0)}</td>`).join('');
  const hp = n => (n == null ? '—' : fmt(n));

  const corpo = r.porOrigem
    .map(o => {
      const linhas = o.movimentos
        .map(m => {
          const pc = veic ? m.pctPesados : m.pctCiclistas;
          return `<tr><td class="cod" title="${esc(m.rotulo)}">${esc(m.codigo)}</td><td class="dest">${esc(m.destino)}</td>${celulas(m.grupos)}<td class="n"><b>${fmt(m.total)}</b></td><td class="n muted">${pc == null ? '—' : fmtPct(pc)}</td><td class="n">${hp(m.naHoraPico)}</td><td>${barraMini(m.total, max, fmtPct(r.total ? m.total / r.total : 0))}</td></tr>`;
        })
        .join('');
      return `<tr class="sub-origem"><td colspan="2" class="dest">Origem ${esc(o.codigo)} ${o.nome ? `<span>· ${esc(o.nome)}</span>` : ''}</td>${celulas(o.grupos)}<td class="n">${fmt(o.total)}</td><td></td><td class="n">${hp(o.naHoraPico)}</td><td></td></tr>${linhas}`;
    })
    .join('');
  const somaGrupo = id => r.porOrigem.reduce((s, o) => s + (o.grupos[id] || 0), 0);

  return `<table><thead><tr><th>Mov.</th><th>Destino</th>${colunas.map(g => `<th class="n">${esc(g.nome)}</th>`).join('')}<th class="n">Total</th><th class="n">${veic ? '% pesados' : '% ciclistas'}</th><th class="n" title="Volume na hora pico do cruzamento">Na hora pico</th><th>Participação</th></tr></thead><tbody>${corpo}
    <tr class="soma"><td colspan="2">Total</td>${colunas.map(g => `<td class="n">${fmt(somaGrupo(g.id))}</td>`).join('')}<td class="n">${fmt(r.total)}</td><td></td><td class="n">${hp(r.pico?.volume)}</td><td></td></tr></tbody></table>`;
}

function htmlOrigemDestino(r) {
  const od = r.od;
  if (!od.linhas.length) return vazioRes;
  const celula = (o, d) => {
    if (!(d in o.valores)) return '<td class="n"><span class="muted">·</span></td>';
    const v = o.valores[d];
    if (!v) return `<td class="n muted">0</td>`;
    const a = Math.round(8 + (v / (od.max || 1)) * 62);
    return `<td class="n calor${a > 45 ? ' forte' : ''}" style="--a: ${a}%" title="${esc(o.codigo + d)}: ${fmt(v)}">${fmt(v)}</td>`;
  };
  const somaDestino = d => od.linhas.reduce((s, o) => s + (o.valores[d] || 0), 0);
  return `<table class="od"><thead><tr><th>Origem ↓ · Destino →</th>${od.destinos.map(d => `<th class="n" title="${esc(od.nomesDestino[d] || '')}">${esc(d)}</th>`).join('')}<th class="n">Total</th></tr></thead><tbody>
    ${od.linhas.map(o => `<tr><td><b>${esc(o.codigo)}</b> <span class="muted">${esc(o.nome || '')}</span></td>${od.destinos.map(d => celula(o, d)).join('')}<td class="n"><b>${fmt(o.total)}</b></td></tr>`).join('')}
    <tr class="soma"><td>Total</td>${od.destinos.map(d => `<td class="n">${fmt(somaDestino(d))}</td>`).join('')}<td class="n">${fmt(r.total)}</td></tr></tbody></table>
    <p class="ajuda">${od.destinos.map(d => `<b>${esc(d)}</b>${od.nomesDestino[d] ? ' ' + esc(od.nomesDestino[d]) : ''}`).join(' · ')}. Cor mais forte = mais ${r.unidade}.</p>`;
}

function htmlComposicao(r) {
  const cs = r.composicao;
  if (!cs.length) return vazioRes;
  const barra = cs
    .map(
      c =>
        `<span style="--cor: ${esc(c.cor)}; flex: ${c.n}" title="${esc(c.nomeCompleto)}: ${fmt(c.n)}"></span>`,
    )
    .join('');
  const item = c =>
    `<li class="${c.noTotal ? '' : 'fora'}"><i style="--cor: ${esc(c.cor)}"></i>${esc(r.tipo === 'ped' ? c.nome : c.nomeCompleto)}${c.noTotal ? '' : ' <span class="pequeno">(fora do total)</span>'}<span class="q">${fmt(c.n)}</span><span class="p">${fmtPct(c.pct)}</span></li>`;
  let lista;
  if (r.tipo === 'ped') {
    const grupos = [...new Set(cs.map(c => c.grupo))];
    lista = grupos
      .map(g => {
        const doGrupo = cs.filter(c => c.grupo === g);
        const n = doGrupo.reduce((s, c) => s + c.n, 0);
        const pct = doGrupo.reduce((s, c) => s + c.pct, 0);
        return `<li class="grupo">${esc(doGrupo[0].grupoNome)}<span class="q">${fmt(n)}</span><span class="p">${fmtPct(pct)}</span></li>${doGrupo.map(item).join('')}`;
      })
      .join('');
  } else lista = cs.map(item).join('');
  const motos = cs.some(c => c.categoria === 'moto');
  return `<div class="comp-barra" role="img" aria-label="Composição por categoria">${barra}</div><ul class="comp-lista">${lista}</ul>
    <p class="ajuda">Percentuais sobre tudo o que foi contado no filtro${motos ? ', motos inclusive' : ''}.</p>`;
}

function htmlPico(r) {
  const p = r.pico;
  if (!p) return `<div class="vazio">${esc(r.picoMotivo)}</div>`;

  // A cada 15 min da hora (faixas de 15 ou de 5 min somadas de 3 em 3); com outros tamanhos, as próprias faixas
  const linhas = p.sub15
    ? p.sub15.map((total, k) => ({
        i: p.i + k * 15 * 60000,
        f: p.i + (k + 1) * 15 * 60000,
        total,
        maior: total === p.maior15 && p.sub15.indexOf(total) === k,
      }))
    : p.faixas.map(x => ({ ...x, maior: false }));
  const corpo = linhas
    .map(
      x =>
        `<tr class="${x.maior ? 'maior' : ''}"><td class="num">${faixaHM(x)}</td><td class="n">${fmt(x.total)}</td><td>${barraMini(x.total, p.volume, fmtPct(p.volume ? x.total / p.volume : 0))}</td></tr>`,
    )
    .join('');

  const formula =
    p.fhp != null
      ? `FHP = volume da hora ÷ (4 × maior volume de 15 min) = <span class="num">${fmt(p.volume)} ÷ (4 × ${fmt(p.maior15)}) = ${fmtDec(p.fhp)}</span><br><span class="muted pequeno">Perto de 1: fluxo uniforme na hora. Mais baixo: o pico se concentra em poucos minutos.</span>`
      : `FHP indisponível: ${esc(p.motivo)}`;

  const origens = r.porOrigemNoPico
    .map(
      o =>
        `<tr><td><b>${esc(o.codigo)}</b> <span class="muted">${esc(o.nome || '')}</span></td><td class="n">${fmt(o.volume)}</td><td class="n">${o.maior15 == null ? '—' : fmt(o.maior15)}</td><td class="n">${o.fhp == null ? '—' : fmtDec(o.fhp)}</td></tr>`,
    )
    .join('');

  return `<table><thead><tr><th>${p.sub15 ? 'Cada 15 min' : 'Faixa'}</th><th class="n">${esc(r.unidade)}</th><th>Da hora</th></tr></thead><tbody>${corpo}
    <tr class="soma"><td>Hora pico</td><td class="n">${fmt(p.volume)}</td><td></td></tr></tbody></table>
    <div class="pico-formula">${formula}</div>
    <h3 class="sub-cartao">Por aproximação, na mesma hora</h3>
    <table><thead><tr><th>Origem</th><th class="n">Na hora pico</th><th class="n">Maior 15 min</th><th class="n">FHP</th></tr></thead><tbody>${origens}</tbody></table>`;
}

function htmlConferencia(r) {
  const c = r.conferencia;
  const avisos = c.avisos.length
    ? `<ul class="conf-avisos">${c.avisos
        .map(
          a =>
            `<li>${ic('alerta', 16)}<span>${esc(a.texto)} <a href="#contagens">Abrir Contagens</a></span></li>`,
        )
        .join('')}</ul>`
    : '<p class="muted">Nenhum ponto de atenção com estes filtros.</p>';

  const minutos = s => `${fmt(s / 60)} min`;
  const pessoas = c.porPessoa.length
    ? `<table><thead><tr><th>Pessoa</th><th class="n">Itens</th><th class="n">Tempo assistido</th><th>Movimentos</th></tr></thead><tbody>${c.porPessoa
        .map(
          p =>
            `<tr><td>${esc(p.nome)}</td><td class="n">${fmt(p.itens)}</td><td class="n">${minutos(p.segundos)}</td><td>${esc(p.movimentos.join(', '))}</td></tr>`,
        )
        .join('')}</tbody></table>`
    : vazioRes;
  const videos = c.porVideo.length
    ? `<table><thead><tr><th>Vídeo</th><th>Horário</th><th class="n">Itens</th></tr></thead><tbody>${c.porVideo
        .map(
          v =>
            `<tr><td>${esc(v.nome)}${v.problema ? ` <span class="selo encerrado" title="${esc(v.problema)}">problema</span>` : ''}</td><td class="num">${v.inicio != null && v.fim != null ? faixaHM({ i: v.inicio, f: v.fim }) : '—'}</td><td class="n">${fmt(v.itens)}</td></tr>`,
        )
        .join('')}</tbody></table>`
    : vazioRes;

  return `${avisos}<div class="conf-tabelas"><div><h3 class="sub-cartao">Por pessoa</h3><div class="tabela-box">${pessoas}</div></div><div><h3 class="sub-cartao">Por vídeo</h3><div class="tabela-box">${videos}</div></div></div>
    <p class="ajuda">Itens e tempo dentro do tipo e do movimento escolhidos; categoria e horário não entram aqui.</p>`;
}

function pintarBlocos(r) {
  pintar($('#resResumo'), resumoDosFiltros(r));
  pintar($('#resAviso'), htmlAviso(r));
  pintar($('#resKpis'), htmlIndicadores(r));
  pintarGrafico(r);
  pintar($('#resLegenda'), htmlLegenda(r));
  pintar($('#resTabelaGrafico'), htmlTabelaGrafico(r));
  pintar($('#resTabelaMov'), htmlMovimentos(r));
  $('#resSubMov').textContent = `Total = ${r.rotuloTotal}`;
  pintar($('#resTabelaOd'), htmlOrigemDestino(r));
  $('#resSubOd').textContent = r.porFaixa.length
    ? `${fmtHM(r.porFaixa[0].i)}–${fmtHM(r.porFaixa[r.porFaixa.length - 1].f)} · ${r.rotuloTotal}`
    : '';
  pintar($('#resComposicao'), htmlComposicao(r));
  pintar($('#resPico'), htmlPico(r));
  pintar($('#resConferencia'), htmlConferencia(r));
}

function aplicar(r) {
  const temDados =
    r.listas.movimentos.length > 0 && (r.listas.faixas.veic.length || r.listas.faixas.ped.length);
  $('#resVazio').hidden = !!temDados;
  $('#resFiltros').hidden = !temDados;
  $('#resConteudo').hidden = !temDados;
  if (!temDados) return;

  filtros = { ...PADRAO, ...r.filtros };
  escreverHash();
  ultimo = r;
  atualizarControles(r);
  pintarBlocos(r);
}

// Busca os resultados no servidor com os filtros de agora. Chamada ao abrir a aba, ao mudar um
// filtro e no botão Atualizar; se outra chamada começou depois, a resposta desta é descartada.
export async function renderResultados() {
  if (abaDoHash() !== 'resultados') return;
  sincronizarHash();
  const meu = ++pedido;

  try {
    const r = await api('GET', `/api/projetos/${projetoId}/resultados?${parametros()}`);
    if (meu === pedido) aplicar(r);
  } catch (erro) {
    if (meu === pedido) avisarErro(erro);
  }
}

export function iniciarResultados() {
  const mudou = () => renderResultados();
  const faixas = () => ultimo?.listas.faixas[filtros.tipo] ?? [];

  $('#resFiltros').addEventListener('click', evento => {
    const tipo = alvo(evento, '[data-tipo]');
    if (tipo) {
      // trocar o tipo zera os outros filtros (as categorias e os movimentos mudam)
      filtros = { ...PADRAO, tipo: tipo.dataset.tipo };
    } else if (alvo(evento, '#resLimpar')) {
      filtros = { ...PADRAO, tipo: filtros.tipo };
    } else if (alvo(evento, '#resImprimir')) {
      window.print();
      return;
    } else if (alvo(evento, '#resExcel')) {
      location.href = `/api/projetos/${projetoId}/exportar?${parametros()}`; // baixa sem sair da página
      return;
    } else if (!alvo(evento, '#resAtualizar')) return;
    mudou();
  });

  $campo('#resMov').addEventListener('change', () => {
    filtros.mov = $campo('#resMov').value;
    mudou();
  });
  $campo('#resCat').addEventListener('change', () => {
    filtros.cat = $campo('#resCat').value;
    mudou();
  });
  $campo('#resPessoa').addEventListener('change', () => {
    filtros.pessoa = Number($campo('#resPessoa').value) || null;
    mudou();
  });
  $campo('#resVideo').addEventListener('change', () => {
    filtros.video = Number($campo('#resVideo').value) || null;
    mudou();
  });
  $campo('#resEstimados').addEventListener('change', () => {
    filtros.estimados = $campo('#resEstimados').value !== '0';
    mudou();
  });
  $campo('#resMotos').addEventListener('change', () => {
    filtros.motos = $campo('#resMotos').checked;
    mudou();
  });

  // Horário: da faixa que começa em "de" até a que termina em "até"; os extremos valem "sem filtro"
  $campo('#resDe').addEventListener('change', () => {
    const fx = faixas();
    const de = Number($campo('#resDe').value);
    filtros.de = de === fx[0]?.i ? null : de;
    const ate = filtros.ate ?? fx[fx.length - 1]?.f;
    // se o fim ficou antes do início, o fim passa a ser o da faixa escolhida
    if (ate <= de) filtros.ate = fx.find(x => x.i === de)?.f ?? null;
    mudou();
  });
  $campo('#resAte').addEventListener('change', () => {
    const fx = faixas();
    const ate = Number($campo('#resAte').value);
    filtros.ate = ate === fx[fx.length - 1]?.f ? null : ate;
    const de = filtros.de ?? fx[0]?.i;
    if (de >= ate) filtros.de = fx.find(x => x.f === ate)?.i ?? null;
    mudou();
  });

  // O gráfico acompanha a largura da janela
  let adiar;
  window.addEventListener('resize', () => {
    clearTimeout(adiar);
    adiar = setTimeout(() => {
      if (ultimo && abaDoHash() === 'resultados') pintarGrafico(ultimo);
    }, 150);
  });
}
