// Resultados sintetizados de um projeto (aba Resultados): volume por faixa, hora pico, FHP, por
// movimento, composição e origem × destino, a partir do relatório que montarRelatorio devolve.
// Arquivo usado pelo navegador e pelo servidor (mesmas regras nos dois lados).
//
// Regras (docs: proposta de Resultados, seção 4.3):
//  - veículos e pedestres nunca se somam: o tipo é obrigatório;
//  - total de veículos = leves + pesados, sem motos, a menos que se peça (ver categorias.js);
//  - hora pico = maior soma em 60 min seguidos de faixas COMPLETAS e coladas (sem buraco);
//  - FHP = volume da hora ÷ (4 × maior volume em 15 min), só com faixas de 5 ou 15 min.
import { TIPOS, zeros, somar, gruposDe, totalDe, nomeCategoria } from './categorias.js';
import { HORA, fmtHM } from './faixas.js';
import { rotuloMov } from './rotulos.js';
import {
  COBERTURA_COMPLETA,
  AVISO_FAIXA_RAZAO,
  AVISO_FAIXA_MIN_VIZINHAS,
  AVISO_ESTIMADOS_PCT,
  AVISO_ESTIMADOS_MIN_ITENS,
} from './regras.js';

const MIN = 60000;

/**
 * @typedef {{ tipo?: string, mov?: string|number|null, cat?: string|null, de?: number|string|null, ate?: number|string|null, motos?: boolean }} FiltrosBrutos
 * @typedef {{ tipo: 'veic'|'ped', mov: string, cat: string, de: number|null, ate: number|null, motos: boolean }} Filtros
 */

/**
 * Faixas (da união do relatório) em que algum movimento do tipo foi contado.
 * @param {any} rel
 * @param {string} tipo
 * @returns {any[]}
 */

export function faixasDoTipo(rel, tipo) {
  const movs = rel.movimentos.filter(m => m.tipo === tipo);
  return rel.matriz.filter(x => movs.some(m => x.cont?.[m.id] != null));
}

/**
 * Deixa os filtros válidos para este relatório: valores desconhecidos viram "tudo".
 * @param {any} rel
 * @param {FiltrosBrutos} [bruto]
 * @returns {Filtros}
 */
export function normalizarFiltros(rel, bruto = {}) {
  const tipo = bruto.tipo === 'ped' ? 'ped' : 'veic';
  const movs = rel.movimentos.filter(m => m.tipo === tipo);
  const mov = String(bruto.mov ?? '');
  const cat = String(bruto.cat ?? '');

  const faixas = faixasDoTipo(rel, tipo);
  const de = faixas.find(x => x.i === Number(bruto.de))?.i ?? null;
  let ate = faixas.find(x => x.f === Number(bruto.ate))?.f ?? null;
  if (de != null && ate != null && ate <= de) ate = null;

  return {
    tipo,
    mov: movs.some(m => movimentoCasa(m, mov)) ? mov : '',
    cat: TIPOS[tipo].categorias.some(c => c.id === cat || c.grupo === cat) ? cat : '',
    de,
    ate,
    motos: tipo === 'veic' && !!bruto.motos,
  };
}

// O movimento é o escolhido ("o:<id>" escolhe todos os de uma origem)?
function movimentoCasa(m, mov) {
  return mov.startsWith('o:') ? String(m.origem_id) === mov.slice(2) : String(m.id) === mov;
}

/**
 * Movimentos do tipo e do movimento/origem escolhidos.
 * @param {any} rel
 * @param {{ tipo: string, mov: string }} filtros já normalizados
 * @returns {any[]}
 */
export function movimentosDoFiltro(rel, { tipo, mov }) {
  return rel.movimentos.filter(m => m.tipo === tipo && (!mov || movimentoCasa(m, mov)));
}

// ---------- Filtros que valem na entrada (pessoa, vídeo, estimados) ----------

/**
 * Quem tem contagem ou trecho assistido nos dados (id e nome, em ordem alfabética).
 * @param {{ contagens: any[], coberturas: any[] }} dados
 * @returns {{ id: number, nome: string }[]}
 */
export function pessoasDaEntrada({ contagens, coberturas }) {
  const mapa = new Map();
  for (const x of [...contagens, ...coberturas]) mapa.set(x.pessoa_id, x.pessoa);

  return [...mapa]
    .map(([id, nome]) => ({ id, nome }))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}

/**
 * Filtros da aba completos: os de normalizarFiltros mais pessoa e vídeo (id; null = todos, também
 * quando o id não existe) e estimados (false = tirar os itens estimados).
 * @param {any} rel
 * @param {{ id: number }[]} pessoas
 * @param {any} bruto
 */
export function normalizarFiltrosCompletos(rel, pessoas, bruto = {}) {
  const pessoa = pessoas.some(p => p.id === Number(bruto.pessoa)) ? Number(bruto.pessoa) : null;
  const video = rel.videos.some(v => v.id === Number(bruto.video)) ? Number(bruto.video) : null;

  return { ...normalizarFiltros(rel, bruto), pessoa, video, estimados: bruto.estimados !== false };
}

/**
 * Algum filtro além do tipo foi escolhido?
 * @param {any} f retorno de normalizarFiltrosCompletos
 */
export const temFiltros = f =>
  !!(f.mov || f.cat || f.de != null || f.ate != null || f.pessoa != null || f.video != null) ||
  !f.estimados ||
  f.motos;

/**
 * Filtra os dados de entrada de montarRelatorio ANTES de montá-lo: assim faixas, cobertura, matriz
 * e origem × destino saem coerentes. Pessoa e vídeo valem para itens e trechos assistidos; tirar os
 * estimados remove só os itens (o trecho assistido continua valendo).
 * @template {{ contagens: any[], coberturas: any[] }} D
 * @param {D} dados
 * @param {{ pessoa?: number|null, video?: number|null, estimados?: boolean }} [filtros]
 * @returns {D}
 */
export function filtrarEntrada(dados, { pessoa = null, video = null, estimados = true } = {}) {
  const doFiltro = x =>
    (pessoa == null || x.pessoa_id === pessoa) && (video == null || x.video_id === video);

  return {
    ...dados,
    contagens: dados.contagens.filter(c => doFiltro(c) && (estimados || !c.estimado)),
    coberturas: dados.coberturas.filter(doFiltro),
  };
}

// Soma de listas de mesmo tamanho
const somarListas = listas => listas[0].map((_, k) => listas.reduce((s, l) => s + l[k], 0));

// Volumes de 15 min dentro da hora: as próprias faixas (15 min) ou de 3 em 3 (5 min); senão, null
function subperiodos(vals, bloco) {
  if (bloco === 15) return vals;
  if (bloco === 5) return [0, 3, 6, 9].map(k => vals[k] + vals[k + 1] + vals[k + 2]);
  return null;
}

const somaDe = lista => lista.reduce((s, n) => s + n, 0);

// Volume, maior volume de 15 min e FHP de uma sequência de totais de faixas (a hora pico)
function volumeEFhp(vals, bloco) {
  const sub = subperiodos(vals, bloco);
  const volume = somaDe(vals);
  const maior15 = sub ? Math.max(...sub) : null;

  return { sub, volume, maior15, fhp: sub && maior15 ? volume / (4 * maior15) : null };
}

// Nome (grupo ou categoria) de uma categoria escolhida no filtro
function nomeDaCategoriaEscolhida(tipo, cat) {
  const T = TIPOS[tipo];
  const grupo = T.grupos.find(g => g.id === cat);

  return (
    grupo?.nome ??
    nomeCategoria(
      tipo,
      T.categorias.find(c => c.id === cat),
    )
  );
}

/**
 * Tudo o que as etapas do resumo compartilham: o filtro normalizado, os movimentos dele e as
 * funções que reduzem uma contagem por categoria à categoria escolhida e aos grupos do tipo.
 */
function contextoDoResumo(rel, filtrosBrutos) {
  const filtros = normalizarFiltros(rel, filtrosBrutos);
  const { tipo, cat } = filtros;
  const T = TIPOS[tipo];
  // Com uma categoria escolhida, o "total" é ela (inclusive motos)
  const comMotos = filtros.motos || !!cat;
  const entra = c => !cat || c.id === cat || c.grupo === cat;
  const soCategoria = cont =>
    cat ? Object.fromEntries(T.categorias.filter(entra).map(c => [c.id, cont[c.id] || 0])) : cont;

  return {
    filtros,
    tipo,
    cat,
    T,
    comMotos,
    bloco: Number(rel.projeto?.bloco_min) || 0,
    movs: movimentosDoFiltro(rel, filtros),
    entra,
    soCategoria,
    gruposDoCont: cont => gruposDe(tipo, soCategoria(cont), { comMotos }),
    totalDoCont: cont => totalDe(tipo, soCategoria(cont), { comMotos }),
  };
}

// Faixas do horário escolhido em que algum movimento do filtro foi contado
function faixasDoHorario(rel, { tipo, filtros: { de, ate }, movs }) {
  return faixasDoTipo(rel, tipo).filter(
    x =>
      (de == null || x.i >= de) &&
      (ate == null || x.f <= ate) &&
      movs.some(m => x.cont[m.id] != null),
  );
}

// Soma de contagens brutas (por categoria)
function somaBrutos(tipo, lista) {
  const c = zeros(tipo);
  for (const b of lista) for (const id of Object.keys(c)) c[id] += b[id];
  return c;
}

// Contagem bruta (por categoria) de cada movimento em cada faixa
function brutosPorMovimento({ tipo, movs }, faixas) {
  return new Map(
    movs.map(m => [
      m.id,
      faixas.map(x => {
        const c = zeros(tipo);
        for (const id of Object.keys(c)) c[id] = x.cont[m.id]?.[id] || 0;
        return c;
      }),
    ]),
  );
}

// Grupos e total de cada faixa
function totaisPorFaixa(ctx, faixas, brutoFaixa) {
  return faixas.map((x, k) => {
    const grupos = ctx.gruposDoCont(brutoFaixa[k]);
    return { i: x.i, f: x.f, grupos, total: somaDe(Object.values(grupos)) };
  });
}

// Volume de cada grupo do tipo no horário; grupos sem nada ficam de fora
function totaisPorGrupo(T, porFaixa) {
  return T.grupos
    .map(g => ({
      id: g.id,
      nome: g.nome,
      cor: g.cor,
      n: porFaixa.reduce((s, x) => s + (x.grupos[g.id] || 0), 0),
    }))
    .filter(g => g.n > 0);
}

// Faixa cheia (tamanho do bloco) e colada à anterior: peça de uma janela de 1 h sem buraco
const janelaCompleta = (janela, bloco) =>
  janela.every((x, k) => x.f - x.i === bloco * MIN && (k === 0 || x.i === janela[k - 1].f));

// Primeira janela de 1 h completa de maior volume (a = -1 se não houver nenhuma)
function melhorJanela(porFaixa, faixasPorHora, bloco) {
  let melhor = -1;
  let melhorVolume = -1;
  for (let a = 0; a + faixasPorHora <= porFaixa.length; a++) {
    const janela = porFaixa.slice(a, a + faixasPorHora);
    if (!janelaCompleta(janela, bloco)) continue;

    const volume = somaDe(janela.map(x => x.total));
    if (volume > melhorVolume) {
      melhor = a;
      melhorVolume = volume;
    }
  }

  return { melhor, melhorVolume };
}

// Monta a hora pico a partir da melhor janela
function descreverPico(ctx, porFaixa, faixas, { melhor, melhorVolume }, faixasPorHora) {
  const { bloco, movs } = ctx;
  const b = melhor + faixasPorHora - 1;
  const janela = porFaixa.slice(melhor, b + 1);
  const { sub, maior15, fhp } = volumeEFhp(
    janela.map(x => x.total),
    bloco,
  );

  let motivo = '';
  if (!sub) {
    motivo = `O FHP usa faixas de 15 min e o projeto usa faixas de ${bloco} min (mude em Configurações).`;
  } else if (!maior15) motivo = 'Nenhum item contado na hora pico.';

  const incompletos = movs
    .filter(
      m =>
        m.cobertura < COBERTURA_COMPLETA ||
        faixas.slice(melhor, b + 1).some(x => x.cont[m.id] == null),
    )
    .map(m => m.codigo);

  return {
    i: janela[0].i,
    f: janela[janela.length - 1].f,
    a: melhor,
    b,
    volume: melhorVolume,
    maior15,
    // início do maior volume de 15 min da hora
    maior15I: sub ? janela[0].i + sub.indexOf(maior15) * 15 * MIN : null,
    fhp,
    completo: !incompletos.length,
    incompletos,
    motivo,
    faixas: janela.map(x => ({ i: x.i, f: x.f, total: x.total })),
    // volume de cada 15 min da hora (null se o tamanho da faixa não permite)
    sub15: sub,
  };
}

// Hora pico (ou o motivo de não haver): maior soma em 60 min seguidos de faixas completas
function calcularHoraPico(ctx, porFaixa, faixas) {
  const { bloco } = ctx;
  const faixasPorHora = bloco && HORA % (bloco * MIN) === 0 ? HORA / (bloco * MIN) : 0;
  if (!porFaixa.length) return { pico: null, picoMotivo: 'Nada contado com esses filtros.' };
  if (!faixasPorHora) {
    return {
      pico: null,
      picoMotivo:
        'A hora pico precisa de faixas de tamanho fixo: escolha o tamanho da faixa em Configurações.',
    };
  }

  const achada = melhorJanela(porFaixa, faixasPorHora, bloco);
  if (achada.melhor < 0) {
    return {
      pico: null,
      picoMotivo: 'A hora pico precisa de 1 h seguida de faixas completas no horário escolhido.',
    };
  }

  return { pico: descreverPico(ctx, porFaixa, faixas, achada, faixasPorHora), picoMotivo: '' };
}

// Resumo de um movimento: grupos, total, percentuais e volume na hora pico
function resumirMovimento(ctx, m, brutos, valoresPorFaixa, pico) {
  const { tipo, cat } = ctx;
  const bruto = somaBrutos(tipo, brutos);
  const s = somar(tipo, bruto);
  const g = ctx.gruposDoCont(bruto);
  const baseGrupos = tipo === 'veic' ? s.leves + s.pesados : s.geral; // pesados e ciclistas: % sobre isto

  return {
    id: m.id,
    codigo: m.codigo,
    destino: m.destino,
    rotulo: m.rotulo,
    origemId: m.origem_id,
    origemCodigo: m.origem_codigo,
    origemNome: m.origem_nome || '',
    grupos: g,
    total: somaDe(Object.values(g)),
    pctPesados: tipo === 'veic' && !cat && baseGrupos ? s.pesados / baseGrupos : null,
    pctCiclistas: tipo === 'ped' && !cat && baseGrupos ? s.cic / baseGrupos : null,
    naHoraPico: pico ? somaDe(valoresPorFaixa.slice(pico.a, pico.b + 1)) : null,
  };
}

// Subtotal por origem, na ordem do relatório
function agruparPorOrigem(T, porMovimento, pico) {
  const porOrigem = [];
  for (const x of porMovimento) {
    let o = porOrigem.find(y => y.id === x.origemId);
    if (!o) {
      o = {
        id: x.origemId,
        codigo: x.origemCodigo,
        nome: x.origemNome,
        grupos: Object.fromEntries(T.grupos.map(g => [g.id, 0])),
        total: 0,
        naHoraPico: pico ? 0 : null,
        movimentos: [],
      };
      porOrigem.push(o);
    }
    for (const id of Object.keys(o.grupos)) o.grupos[id] += x.grupos[id] || 0;
    o.total += x.total;
    if (pico) o.naHoraPico += x.naHoraPico;
    o.movimentos.push(x);
  }

  return porOrigem;
}

// FHP por origem, por aproximação: soma dos totais por faixa dos movimentos dela na hora pico
function origensNoPico(porOrigem, totalFaixaMov, pico, bloco) {
  if (!pico) return [];

  return porOrigem.map(o => {
    const vals = somarListas(o.movimentos.map(x => totalFaixaMov.get(x.id))).slice(
      pico.a,
      pico.b + 1,
    );
    const { volume, maior15, fhp } = volumeEFhp(vals, bloco);

    return { origemId: o.id, codigo: o.codigo, nome: o.nome, volume, maior15, fhp };
  });
}

// Composição por categoria (percentuais sobre tudo o que está no filtro, motos inclusive)
function comporPorCategoria({ T, tipo, cat, comMotos, entra }, brutoTodo) {
  const catsFiltro = T.categorias.filter(entra).filter(c => brutoTodo[c.id] > 0);
  const contados = catsFiltro.reduce((s, c) => s + brutoTodo[c.id], 0);

  return catsFiltro.map(c => ({
    categoria: c.id,
    nome: c.nome,
    nomeCompleto: nomeCategoria(tipo, c),
    grupo: c.grupo,
    grupoNome: T.grupos.find(g => g.id === c.grupo)?.nome ?? '',
    cor: c.cor || T.grupos.find(g => g.id === c.grupo)?.cor || 'var(--muted)',
    n: brutoTodo[c.id],
    pct: contados ? brutoTodo[c.id] / contados : 0,
    noTotal: !cat ? c.grupo !== 'moto' || comMotos : true,
  }));
}

// Pesados (veículos) ou ciclistas (pedestres), sobre o que entra no total; só sem categoria escolhida
function percentualDoTipo({ tipo, cat }, brutoTodo) {
  if (cat) return null;

  const s = somar(tipo, brutoTodo);
  if (tipo === 'veic') {
    const base = s.leves + s.pesados;
    return { rotulo: 'pesados', n: s.pesados, base, pct: base ? s.pesados / base : null };
  }

  return {
    rotulo: 'ciclistas',
    n: s.cic,
    base: s.geral,
    pct: s.geral ? s.cic / s.geral : null,
  };
}

// Origem × destino só com o que está no filtro
function montarOd(rel, porMovimento, porOrigem) {
  const destinosPresentes = new Set(porMovimento.map(x => x.destino));

  return {
    destinos: (rel.od?.destinos || []).filter(d => destinosPresentes.has(d)),
    nomesDestino: rel.od?.nomesDestino || {},
    linhas: porOrigem.map(o => {
      const valores = {};
      for (const x of o.movimentos) valores[x.destino] = (valores[x.destino] || 0) + x.total;
      return { id: o.id, codigo: o.codigo, nome: o.nome, valores, total: o.total };
    }),
    max: Math.max(0, ...porMovimento.map(x => x.total)),
  };
}

// Rótulo do total nas telas: o da categoria escolhida ou o do tipo
function rotuloDoTotal({ tipo, cat, T, comMotos }) {
  if (cat) return nomeDaCategoriaEscolhida(tipo, cat).toLowerCase();
  if (tipo === 'ped') return T.rotuloGeral;

  return comMotos ? 'leves + pesados + motos' : T.rotuloGeral;
}

/**
 * @param {any} rel retorno de montarRelatorio
 * @param {FiltrosBrutos} filtrosBrutos
 * @returns {any}
 */
export function resumirResultados(rel, filtrosBrutos) {
  const ctx = contextoDoResumo(rel, filtrosBrutos);
  const { filtros, tipo, T, comMotos, bloco, movs } = ctx;

  const faixas = faixasDoHorario(rel, ctx);
  const brutoMov = brutosPorMovimento(ctx, faixas);
  const brutoFaixa = faixas.map((_, k) =>
    somaBrutos(
      tipo,
      movs.map(m => brutoMov.get(m.id)[k]),
    ),
  );
  const brutoTodo = somaBrutos(tipo, brutoFaixa);

  const porFaixa = totaisPorFaixa(ctx, faixas, brutoFaixa);
  const total = somaDe(porFaixa.map(x => x.total));
  // Itens estimados que entram no total (de todo o relatório do filtro, sem recorte de horário)
  const estimados = ctx.totalDoCont(
    somaBrutos(
      tipo,
      movs.map(m => m.estimados || zeros(tipo)),
    ),
  );
  const motosFora = tipo === 'veic' && !comMotos ? somar(tipo, brutoTodo).motos : 0;
  const horas = faixas.reduce((s, x) => s + (x.f - x.i), 0) / HORA;

  const { pico, picoMotivo } = calcularHoraPico(ctx, porFaixa, faixas);

  // Total de cada movimento em cada faixa; volume e FHP dentro da hora pico
  const totalFaixaMov = new Map(movs.map(m => [m.id, brutoMov.get(m.id).map(ctx.totalDoCont)]));
  const porMovimento = movs.map(m =>
    resumirMovimento(ctx, m, brutoMov.get(m.id), totalFaixaMov.get(m.id), pico),
  );
  const porOrigem = agruparPorOrigem(T, porMovimento, pico);

  return {
    filtros,
    tipo,
    unidade: tipo === 'veic' ? 'veículos' : 'pessoas',
    rotuloTotal: rotuloDoTotal(ctx),
    comMotos,
    movimentos: movs.length,
    porFaixa,
    grupos: totaisPorGrupo(T, porFaixa),
    total,
    motosFora,
    estimados,
    horas,
    mediaHora: horas ? total / horas : 0,
    pico,
    picoMotivo,
    porMovimento,
    porOrigem,
    porOrigemNoPico: origensNoPico(porOrigem, totalFaixaMov, pico, bloco),
    composicao: comporPorCategoria(ctx, brutoTodo),
    percentual: percentualDoTipo(ctx, brutoTodo),
    od: montarOd(rel, porMovimento, porOrigem),
  };
}

// ---------- Conferência ----------

// Faixa de tamanho cheio (o do bloco do projeto)
const faixaCheia = (x, bloco) => x.f - x.i === bloco * MIN;

/**
 * Faixas de um movimento com bem menos itens que as vizinhas. Só vale com bloco fixo e só para
 * faixas cheias com as duas vizinhas cheias e coladas nela: faixa parcial (pontas, depois de buraco)
 * tem menos itens só por ser menor. Vizinhas com média abaixo de AVISO_FAIXA_MIN_VIZINHAS não geram
 * aviso (volume baixo demais para dizer que algo faltou).
 */
function avisosDeFaixas(movs, bloco) {
  if (!bloco) return [];
  const avisos = [];
  for (const m of movs) {
    for (let k = 1; k < m.faixas.length - 1; k++) {
      const [a, x, b] = [m.faixas[k - 1], m.faixas[k], m.faixas[k + 1]];
      if (![a, x, b].every(y => faixaCheia(y, bloco)) || a.f !== x.i || x.f !== b.i) continue;

      const media = (a.somas.geral + b.somas.geral) / 2;
      const total = x.somas.geral;
      if (media < AVISO_FAIXA_MIN_VIZINHAS || total >= AVISO_FAIXA_RAZAO * media) continue;

      const quem = x.pessoas.join(', ');
      avisos.push({
        tipo: 'faixa',
        movimentoId: m.id,
        codigo: m.codigo,
        i: x.i,
        f: x.f,
        total,
        media,
        pessoas: x.pessoas,
        videos: x.videos,
        texto: `Movimento ${m.codigo}, ${fmtHM(x.i)}–${fmtHM(x.f)}: ${total} contra média de ${Math.round(media)} nas faixas vizinhas${quem ? `. Contado por ${quem}` : ''}. Vale revisar esse trecho.`,
      });
    }
  }

  return avisos;
}

// Movimento com mais de AVISO_ESTIMADOS_PCT dos itens marcados como estimados
function avisosDeEstimados(movs) {
  const avisos = [];
  for (const m of movs) {
    const n = Object.values(m.estimados || {}).reduce((s, v) => s + v, 0);
    if (m.contagens < AVISO_ESTIMADOS_MIN_ITENS || n / m.contagens <= AVISO_ESTIMADOS_PCT) continue;

    const pct = Math.round((n / m.contagens) * 1000) / 10;
    avisos.push({
      tipo: 'estimados',
      movimentoId: m.id,
      codigo: m.codigo,
      n,
      total: m.contagens,
      pct: n / m.contagens,
      texto: `Movimento ${m.codigo}: ${n} de ${m.contagens} itens estimados (${pct.toLocaleString('pt-BR')} %). Vale rever a contagem desses trechos.`,
    });
  }

  return avisos;
}

// Vídeos marcados com problema e o que já foi recontado deles (contagens em modo substituir)
function avisosDeVideos(rel) {
  const avisos = [];
  for (const v of rel.videos.filter(x => x.problema)) {
    const sessoes = new Map();
    for (const m of rel.movimentos) {
      for (const l of m.linha) {
        if (l.video !== v.nome || !l.substitui) continue;
        const s = sessoes.get(l.sessao_id) || { itens: l.itens, segundos: 0, pessoa: l.pessoa };
        s.segundos += (l.f - l.i) / 1000;
        sessoes.set(l.sessao_id, s);
      }
    }
    const recontado = {
      sessoes: sessoes.size,
      itens: [...sessoes.values()].reduce((s, x) => s + x.itens, 0),
      segundos: [...sessoes.values()].reduce((s, x) => s + x.segundos, 0),
      pessoas: [...new Set([...sessoes.values()].map(x => x.pessoa))],
    };
    const depois = recontado.sessoes
      ? `Já recontado: ${recontado.itens} itens em ${Math.round(recontado.segundos / 60)} min (${recontado.pessoas.join(', ')}).`
      : 'Nada foi recontado ainda.';
    avisos.push({
      tipo: 'video',
      videoId: v.id,
      video: v.nome,
      problema: v.problema,
      recontado,
      texto: `Vídeo ${v.nome} marcado com problema (${v.problema}). ${depois}`,
    });
  }

  return avisos;
}

/**
 * Conferência do que está no filtro: pontos de atenção e tabelas por pessoa e por vídeo.
 * Os avisos de faixa e de estimados olham os movimentos do filtro (tipo e movimento); os de vídeo
 * olham o projeto todo. A categoria e o horário não entram aqui.
 * @param {any} rel relatório (já filtrado na entrada, se for o caso)
 * @param {FiltrosBrutos} filtrosBrutos
 */
export function conferir(rel, filtrosBrutos) {
  const filtros = normalizarFiltros(rel, filtrosBrutos);
  const movs = movimentosDoFiltro(rel, filtros);
  const bloco = Number(rel.projeto?.bloco_min) || 0;

  const pessoas = new Map();
  for (const m of movs) {
    for (const x of m.pessoas) {
      const p = pessoas.get(x.nome) || { nome: x.nome, itens: 0, segundos: 0, movimentos: [] };
      p.itens += x.contagens;
      p.segundos += x.segundos;
      p.movimentos.push(m.codigo);
      pessoas.set(x.nome, p);
    }
  }

  const porVideo = rel.videos.map(v => ({
    id: v.id,
    nome: v.nome,
    inicio: v.inicio,
    fim: v.fim,
    problema: v.problema || null,
    itens: movs.reduce((s, m) => s + (m.porVideo?.[v.id] || 0), 0),
  }));

  return {
    avisos: [...avisosDeFaixas(movs, bloco), ...avisosDeEstimados(movs), ...avisosDeVideos(rel)],
    porPessoa: [...pessoas.values()].sort((a, b) => b.itens - a.itens),
    porVideo,
  };
}

/**
 * Os filtros em linhas "rótulo, valor" (bloco "Filtros aplicados" do Excel).
 * @param {any} rel relatório sem filtro de entrada (tem todos os movimentos e vídeos)
 * @param {any} f retorno de normalizarFiltrosCompletos
 * @param {{ id: number, nome: string }[]} pessoas
 * @param {'veic'|'ped'|null} tipo null = os dois tipos
 * @returns {[string, string][]}
 */
export function descreverFiltros(rel, f, pessoas, tipo) {
  return [
    ['Tipo', tipo ? TIPOS[tipo].nome : 'Veículos e pedestres e ciclistas'],
    ['Movimento', descreverMovimento(rel, f.mov)],
    ['Categoria', f.cat ? nomeDaCategoriaEscolhida(f.tipo, f.cat) : 'Todas'],
    ['Horário', descreverHorario(f)],
    ['Quem contou', pessoas.find(p => p.id === f.pessoa)?.nome ?? 'Todas as pessoas'],
    ['Vídeo', rel.videos.find(v => v.id === f.video)?.nome ?? 'Todos os vídeos'],
    ['Itens estimados', f.estimados ? 'Incluídos' : 'Não incluídos'],
    ['Motos no total', f.motos ? 'Sim' : 'Não'],
  ];
}

function descreverMovimento(rel, mov) {
  if (mov.startsWith('o:')) {
    const m = rel.movimentos.find(x => String(x.origem_id) === mov.slice(2));

    return `Toda a origem ${m?.origem_codigo}`;
  }

  return mov ? rotuloMov(rel.movimentos.find(x => String(x.id) === mov)) : 'Todos';
}

function descreverHorario({ de, ate }) {
  if (de == null && ate == null) return 'Todo o período';

  return `${de != null ? 'das ' + fmtHM(de) : 'desde o início'} ${ate != null ? 'até ' + fmtHM(ate) : 'até o fim'}`;
}
