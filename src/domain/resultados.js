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
import { HORA } from './faixas.js';
import { COBERTURA_COMPLETA } from './regras.js';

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

  let mov = String(bruto.mov ?? '');
  const existe = mov.startsWith('o:')
    ? movs.some(m => String(m.origem_id) === mov.slice(2))
    : movs.some(m => String(m.id) === mov);
  if (!existe) mov = '';

  let cat = String(bruto.cat ?? '');
  if (!TIPOS[tipo].categorias.some(c => c.id === cat || c.grupo === cat)) cat = '';

  const faixas = faixasDoTipo(rel, tipo);
  const de = faixas.find(x => x.i === Number(bruto.de))?.i ?? null;
  let ate = faixas.find(x => x.f === Number(bruto.ate))?.f ?? null;
  if (de != null && ate != null && ate <= de) ate = null;

  return { tipo, mov, cat, de, ate, motos: tipo === 'veic' && !!bruto.motos };
}

// Soma de listas de mesmo tamanho
const somarListas = listas => listas[0].map((_, k) => listas.reduce((s, l) => s + l[k], 0));

// Volumes de 15 min dentro da hora: as próprias faixas (15 min) ou de 3 em 3 (5 min); senão, null
function subperiodos(vals, bloco) {
  if (bloco === 15) return vals;
  if (bloco === 5) return [0, 3, 6, 9].map(k => vals[k] + vals[k + 1] + vals[k + 2]);
  return null;
}

/**
 * @param {any} rel retorno de montarRelatorio
 * @param {FiltrosBrutos} filtrosBrutos
 * @returns {any}
 */
export function resumirResultados(rel, filtrosBrutos) {
  const filtros = normalizarFiltros(rel, filtrosBrutos);
  const { tipo, mov, cat, de, ate } = filtros;
  const T = TIPOS[tipo];
  // Com uma categoria escolhida, o "total" é ela (inclusive motos)
  const comMotos = filtros.motos || !!cat;
  const bloco = Number(rel.projeto?.bloco_min) || 0;

  const doFiltro = m => {
    if (m.tipo !== tipo) return false;
    if (!mov) return true;
    return mov.startsWith('o:') ? String(m.origem_id) === mov.slice(2) : String(m.id) === mov;
  };
  const movs = rel.movimentos.filter(doFiltro);
  const entra = c => !cat || c.id === cat || c.grupo === cat;
  const soCategoria = cont =>
    cat ? Object.fromEntries(T.categorias.filter(entra).map(c => [c.id, cont[c.id] || 0])) : cont;
  const gruposDoCont = cont => gruposDe(tipo, soCategoria(cont), { comMotos });

  // Faixas do horário escolhido em que algum movimento do filtro foi contado
  const faixas = faixasDoTipo(rel, tipo).filter(
    x =>
      (de == null || x.i >= de) &&
      (ate == null || x.f <= ate) &&
      movs.some(m => x.cont[m.id] != null),
  );

  // Contagem bruta (por categoria) de cada movimento em cada faixa
  const brutoMov = new Map(
    movs.map(m => [
      m.id,
      faixas.map(x => {
        const c = zeros(tipo);
        for (const id of Object.keys(c)) c[id] = x.cont[m.id]?.[id] || 0;
        return c;
      }),
    ]),
  );
  const somaBrutos = lista => {
    const c = zeros(tipo);
    for (const b of lista) for (const id of Object.keys(c)) c[id] += b[id];
    return c;
  };
  const brutoFaixa = faixas.map((_, k) => somaBrutos(movs.map(m => brutoMov.get(m.id)[k])));

  const porFaixa = faixas.map((x, k) => {
    const grupos = gruposDoCont(brutoFaixa[k]);
    return { i: x.i, f: x.f, grupos, total: Object.values(grupos).reduce((s, n) => s + n, 0) };
  });
  const total = porFaixa.reduce((s, x) => s + x.total, 0);
  const brutoTodo = somaBrutos(brutoFaixa);
  const motosFora = tipo === 'veic' && !comMotos ? somar(tipo, brutoTodo).motos : 0;
  const horas = faixas.reduce((s, x) => s + (x.f - x.i), 0) / HORA;

  const grupos = T.grupos
    .map(g => ({
      id: g.id,
      nome: g.nome,
      cor: g.cor,
      n: porFaixa.reduce((s, x) => s + (x.grupos[g.id] || 0), 0),
    }))
    .filter(g => g.n > 0);

  // ---- Hora pico ----
  let pico = null;
  let picoMotivo = '';
  const faixasPorHora = bloco && HORA % (bloco * MIN) === 0 ? HORA / (bloco * MIN) : 0;
  if (!porFaixa.length) picoMotivo = 'Nada contado com esses filtros.';
  else if (!faixasPorHora) {
    picoMotivo =
      'A hora pico precisa de faixas de tamanho fixo: escolha o tamanho da faixa em Configurações.';
  } else {
    let melhor = -1;
    let melhorVolume = -1;
    for (let a = 0; a + faixasPorHora <= porFaixa.length; a++) {
      const janela = porFaixa.slice(a, a + faixasPorHora);
      const completa = janela.every(
        (x, k) => x.f - x.i === bloco * MIN && (k === 0 || x.i === janela[k - 1].f),
      );
      if (!completa) continue;
      const volume = janela.reduce((s, x) => s + x.total, 0);
      if (volume > melhorVolume) {
        melhor = a;
        melhorVolume = volume;
      }
    }
    if (melhor < 0) {
      picoMotivo = 'A hora pico precisa de 1 h seguida de faixas completas no horário escolhido.';
    } else {
      const b = melhor + faixasPorHora - 1;
      const janela = porFaixa.slice(melhor, b + 1);
      const sub = subperiodos(
        janela.map(x => x.total),
        bloco,
      );
      const maior15 = sub ? Math.max(...sub) : null;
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
      const volume = melhorVolume;
      pico = {
        i: janela[0].i,
        f: janela[janela.length - 1].f,
        a: melhor,
        b,
        volume,
        maior15,
        // início do maior volume de 15 min da hora
        maior15I: sub ? janela[0].i + sub.indexOf(maior15) * 15 * MIN : null,
        fhp: sub && maior15 ? volume / (4 * maior15) : null,
        completo: !incompletos.length,
        incompletos,
        motivo,
        faixas: janela.map(x => ({ i: x.i, f: x.f, total: x.total })),
        // volume de cada 15 min da hora (null se o tamanho da faixa não permite)
        sub15: sub,
      };
    }
  }

  // Total de cada movimento em cada faixa; volume e FHP dentro da hora pico
  const totalFaixaMov = new Map(
    movs.map(m => [m.id, brutoMov.get(m.id).map(c => totalDe(tipo, soCategoria(c), { comMotos }))]),
  );
  const naHoraPico = vals =>
    pico ? vals.slice(pico.a, pico.b + 1).reduce((s, n) => s + n, 0) : null;
  const noPico = vals => {
    if (!pico) return null;
    const janela = vals.slice(pico.a, pico.b + 1);
    const sub = subperiodos(janela, bloco);
    const volume = janela.reduce((s, n) => s + n, 0);
    const maior15 = sub ? Math.max(...sub) : null;
    return { volume, maior15, fhp: sub && maior15 ? volume / (4 * maior15) : null };
  };

  const porMovimento = movs.map(m => {
    const bruto = somaBrutos(brutoMov.get(m.id));
    const s = somar(tipo, bruto);
    const g = gruposDoCont(bruto);
    const valores = totalFaixaMov.get(m.id);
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
      total: Object.values(g).reduce((n, v) => n + v, 0),
      pctPesados: tipo === 'veic' && !cat && baseGrupos ? s.pesados / baseGrupos : null,
      pctCiclistas: tipo === 'ped' && !cat && baseGrupos ? s.cic / baseGrupos : null,
      naHoraPico: naHoraPico(valores),
    };
  });

  // Subtotal por origem (na ordem do relatório) e FHP por aproximação na hora pico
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
  const porOrigemNoPico = pico
    ? porOrigem.map(o => {
        const vals = somarListas(o.movimentos.map(x => totalFaixaMov.get(x.id)));
        return { origemId: o.id, codigo: o.codigo, nome: o.nome, ...noPico(vals) };
      })
    : [];

  // Composição por categoria (percentuais sobre tudo o que está no filtro, motos inclusive)
  const catsFiltro = T.categorias.filter(entra).filter(c => brutoTodo[c.id] > 0);
  const contados = catsFiltro.reduce((s, c) => s + brutoTodo[c.id], 0);
  const composicao = catsFiltro.map(c => ({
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

  // Pesados (veículos) ou ciclistas (pedestres), sobre o que entra no total; só sem categoria escolhida
  let percentual = null;
  if (!cat) {
    const s = somar(tipo, brutoTodo);
    if (tipo === 'veic') {
      const base = s.leves + s.pesados;
      percentual = { rotulo: 'pesados', n: s.pesados, base, pct: base ? s.pesados / base : null };
    } else {
      percentual = {
        rotulo: 'ciclistas',
        n: s.cic,
        base: s.geral,
        pct: s.geral ? s.cic / s.geral : null,
      };
    }
  }

  // Origem × destino só com o que está no filtro
  const destinosPresentes = new Set(porMovimento.map(x => x.destino));
  const od = {
    destinos: (rel.od?.destinos || []).filter(d => destinosPresentes.has(d)),
    nomesDestino: rel.od?.nomesDestino || {},
    linhas: porOrigem.map(o => {
      const valores = {};
      for (const x of o.movimentos) valores[x.destino] = (valores[x.destino] || 0) + x.total;
      return { id: o.id, codigo: o.codigo, nome: o.nome, valores, total: o.total };
    }),
    max: Math.max(0, ...porMovimento.map(x => x.total)),
  };

  let rotuloTotal;
  if (cat) {
    const grupo = T.grupos.find(g => g.id === cat);
    rotuloTotal = (
      grupo
        ? grupo.nome
        : nomeCategoria(
            tipo,
            T.categorias.find(c => c.id === cat),
          )
    ).toLowerCase();
  } else if (tipo === 'ped') rotuloTotal = T.rotuloGeral;
  else rotuloTotal = comMotos ? 'leves + pesados + motos' : T.rotuloGeral;

  return {
    filtros,
    tipo,
    unidade: tipo === 'veic' ? 'veículos' : 'pessoas',
    rotuloTotal,
    comMotos,
    movimentos: movs.length,
    porFaixa,
    grupos,
    total,
    motosFora,
    horas,
    mediaHora: horas ? total / horas : 0,
    pico,
    picoMotivo,
    porMovimento,
    porOrigem,
    porOrigemNoPico,
    composicao,
    percentual,
    od,
  };
}
