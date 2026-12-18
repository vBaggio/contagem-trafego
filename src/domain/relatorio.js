// Monta o resumo completo de um projeto a partir das contagens SALVAS: vídeos com horário,
// faixas e totais por movimento, matriz por faixa, matriz origem × destino e quem contou.
// Usado no painel do projeto, na visão geral e no Excel.
import { TIPOS, zeros, somar } from './categorias.js';
import {
  inicioVideo,
  origemInicio,
  metaEmUtc,
  montarFaixas,
  trechosRelogio,
  faixaMaisPerto,
  juntar,
  periodoContagem,
  origemDasFaixas,
  horaDoPonto,
  paraRelogio,
  paraSegundos,
  trechoParaRelogio,
} from './faixas.js';
import { JUNTAR_TRECHOS_MS, PERIODO_FOLGA_MS } from './regras.js';
import { descricaoMov, ordenarOrigens, ordenarMovimentos } from './rotulos.js';

/**
 * @param {any[]} videos
 * @param {any} p
 * @returns {any[]}
 */
export function videosComHorario(videos, p) {
  return videos
    .map(v => {
      const inicio = v.inicio !== undefined ? v.inicio : inicioVideo(v, p);
      const fim = inicio != null && v.duracao ? paraRelogio(inicio, v.duracao) : null;
      return { ...v, inicio, fim, origem: origemInicio(v, p), meta_em_utc: metaEmUtc(v, p) };
    })
    .sort((a, b) => {
      if (a.inicio == null && b.inicio == null) return a.nome.localeCompare(b.nome);
      if (a.inicio == null) return 1;
      if (b.inicio == null) return -1;
      return a.inicio - b.inicio || a.nome.localeCompare(b.nome);
    });
}

// Recebe os dados já lidos do banco (ver relatorio.service.js): o projeto (linha de projetos), seus vídeos,
// origens, movimentos (com os dados da origem) e as contagens e coberturas das sessões SALVAS.
// `janela` ({ i, f } em ms de relógio; qualquer ponta pode ser null) é opcional: recorta o que já foi
// recortado pelo período da contagem (itens, trechos e período com vídeo). As faixas continuam alinhadas
// pelo período da contagem, então as de dentro da janela são as mesmas do relatório sem janela.
/**
 * @param {any} dados
 * @returns {any}
 */
export function montarRelatorio({
  projeto: p,
  videos: videosBrutos,
  origens: origensBrutas,
  movimentos,
  contagens: contagensTodas,
  coberturas: coberturasTodas,
  janela = null,
}) {
  const videos = videosComHorario(videosBrutos, p);
  const vidPorId = new Map(videos.map(v => [v.id, v]));
  const origens = ordenarOrigens(origensBrutas);
  ordenarMovimentos(movimentos);

  // Horário de relógio (ms) de uma contagem; null se o vídeo não tem horário de início
  const horaDe = c => {
    const v = vidPorId.get(c.video_id);
    return v ? horaDoPonto(v.inicio, c.t) : null;
  };

  // Período da contagem (configurado no projeto; sem configuração, o dos vídeos). Só ele vale:
  // o que foi contado fora fica guardado, mas não entra nos totais, nas faixas nem no Excel.
  const per = periodoContagem(p, videos);
  p.origem_faixas = origemDasFaixas(p, per);

  const { contagens, coberturas, limiteI, limiteF } = recortarPeloPeriodo(
    { contagens: contagensTodas, coberturas: coberturasTodas, per, janela },
    vidPorId,
    horaDe,
  );
  const periodo = periodoComVideo(videos, limiteI, limiteF);
  const periodoSeg = periodo.reduce((s, t) => s + (t.f - t.i) / 1000, 0);

  const pessoasGeral = new Map();
  const ctx = { p, vidPorId, horaDe, contagens, coberturas, periodoSeg, pessoasGeral };
  const movs = movimentos.map(m => resumirMovimento(m, ctx));
  const progresso =
    movs.length && periodoSeg
      ? movs.reduce((s, m) => s + m.segundos, 0) / (movs.length * periodoSeg)
      : 0;

  return {
    projeto: p,
    videos,
    periodo,
    periodoSeg,
    periodoContagem: per,
    origemFaixas: p.origem_faixas,
    origens: origens.map(o => ({
      ...o,
      movimentos: movs.filter(m => m.origem_id === o.id).map(m => m.id),
    })),
    movimentos: movs,
    od: montarOd(origens, movs),
    matriz: montarMatriz(movs, ctx),
    progresso: Math.min(1, progresso),
    contagensTotal: contagens.length,
    pessoas: [...pessoasGeral.values()].map(g => ({ ...g, movimentos: [...g.movimentos] })),
    tipos: Object.fromEntries(Object.entries(TIPOS).map(([k, T]) => [k, T.nome])),
  };
}

// Itens e trechos assistidos dentro do período da contagem e da janela (com folga nas pontas dos
// itens); trechos sem vídeo com horário passam como estão
function recortarPeloPeriodo(
  { contagens: contagensTodas, coberturas: coberturasTodas, per, janela },
  vidPorId,
  horaDe,
) {
  const limiteI = Math.max(per ? per.i : -Infinity, janela?.i ?? -Infinity);
  const limiteF = Math.min(per ? per.f : Infinity, janela?.f ?? Infinity);
  const recorta = !!per || !!janela;

  const contagens = recorta
    ? contagensTodas.filter(c => {
        const t = horaDe(c);
        return t == null || (t >= limiteI - PERIODO_FOLGA_MS && t <= limiteF + PERIODO_FOLGA_MS);
      })
    : contagensTodas;

  const coberturas = [];
  for (const c of coberturasTodas) {
    const v = vidPorId.get(c.video_id);
    if (!recorta || !v || v.inicio == null) {
      coberturas.push(c);
      continue;
    }

    const ini = Math.max(c.ini, paraSegundos(limiteI, v.inicio));
    const fim = Math.min(c.fim, paraSegundos(limiteF, v.inicio));
    if (fim >= ini) coberturas.push({ ...c, ini, fim });
  }

  return { contagens, coberturas, limiteI, limiteF };
}

// Período com vídeo dentro do período da contagem (em horário de relógio): base do progresso
function periodoComVideo(videos, limiteI, limiteF) {
  return juntar(
    videos
      .filter(v => v.inicio != null && v.fim != null)
      .map(v => [Math.max(limiteI, v.inicio), Math.min(limiteF, v.fim)])
      .filter(([i, f]) => f > i),
    JUNTAR_TRECHOS_MS,
  ).map(([i, f]) => ({ i, f }));
}

// Contagem por categoria em cada faixa; item sem horário ou fora de toda faixa não entra
function contarPorFaixa(faixas, conts, tipo, horaDe) {
  const porFaixa = faixas.map(() => zeros(tipo));
  for (const c of conts) {
    const t = horaDe(c);
    if (t == null) continue;

    const k = faixaMaisPerto(faixas, t);
    if (k >= 0) porFaixa[k][c.categoria] = (porFaixa[k][c.categoria] || 0) + 1;
  }

  return porFaixa;
}

// Total por categoria, os estimados por categoria e os itens por vídeo (id)
function totaisDosItens(conts, tipo) {
  const total = zeros(tipo);
  const estimados = zeros(tipo);
  const porVideo = {};
  for (const c of conts) {
    total[c.categoria] = (total[c.categoria] || 0) + 1;
    if (c.estimado) estimados[c.categoria] = (estimados[c.categoria] || 0) + 1;
    porVideo[c.video_id] = (porVideo[c.video_id] || 0) + 1;
  }

  return { total, estimados, porVideo };
}

// Itens e tempo assistido de cada pessoa neste movimento; também alimenta o total geral por pessoa
function pessoasDoMovimento(m, conts, cobs, pessoasGeral) {
  const porPessoa = new Map();
  const doMovimento = nome => {
    if (!porPessoa.has(nome)) porPessoa.set(nome, { nome, contagens: 0, segundos: 0 });
    return porPessoa.get(nome);
  };
  const geral = nome => {
    if (!pessoasGeral.has(nome)) {
      pessoasGeral.set(nome, { nome, contagens: 0, segundos: 0, movimentos: new Set() });
    }
    return pessoasGeral.get(nome);
  };

  for (const c of conts) {
    doMovimento(c.pessoa).contagens++;
    const g = geral(c.pessoa);
    g.contagens++;
    g.movimentos.add(m.codigo);
  }
  for (const c of cobs) {
    doMovimento(c.pessoa).segundos += c.fim - c.ini;
    const g = geral(c.pessoa);
    g.segundos += c.fim - c.ini;
    g.movimentos.add(m.codigo);
  }

  return [...porPessoa.values()];
}

// Trechos por contagem (sessão), em horário de relógio, para a linha do tempo clicável
function linhaDoTempo(cobs, conts, vidPorId) {
  const linha = [];
  for (const sid of new Set(cobs.map(c => c.sessao_id))) {
    const dela = cobs.filter(c => c.sessao_id === sid);
    const v = vidPorId.get(dela[0].video_id);
    if (!v || v.inicio == null) continue;

    const itens = conts.filter(c => c.sessao_id === sid).length;
    const trechos = dela.map(c => {
      const { i, f } = trechoParaRelogio(v.inicio, c.ini, c.fim);
      return [i, f];
    });
    for (const [i, f] of juntar(trechos, JUNTAR_TRECHOS_MS)) {
      linha.push({
        i,
        f,
        pessoa: dela[0].pessoa,
        sessao_id: sid,
        video: v.nome,
        itens,
        substitui: !!dela[0].substitui,
      });
    }
  }

  return linha.sort((a, b) => a.i - b.i);
}

// Faixas, totais, tempo assistido, cobertura, pessoas e linha do tempo de um movimento
function resumirMovimento(
  m,
  { p, vidPorId, horaDe, contagens, coberturas, periodoSeg, pessoasGeral },
) {
  const cobs = coberturas.filter(c => c.movimento_id === m.id);
  const conts = contagens.filter(c => c.movimento_id === m.id);
  const fx = montarFaixas(cobs, vidPorId, p);
  const porFaixa = contarPorFaixa(fx, conts, m.tipo, horaDe);
  const { total, estimados, porVideo } = totaisDosItens(conts, m.tipo);
  const pessoas = pessoasDoMovimento(m, conts, cobs, pessoasGeral);
  const relogio = trechosRelogio(cobs, vidPorId, p);
  const segundos = relogio.reduce((s, t) => s + (t.f - t.i) / 1000, 0);

  return {
    id: m.id,
    codigo: m.codigo,
    destino: m.destino,
    nome: m.nome,
    tipo: m.tipo,
    ordem: m.ordem,
    origem_id: m.origem_id,
    origem_codigo: m.origem_codigo,
    origem_nome: m.origem_nome,
    descricao: descricaoMov(m),
    rotulo: descricaoMov(m) || `origem ${m.origem_codigo} → destino ${m.destino}`,
    faixas: fx.map((f, k) => ({ ...f, cont: porFaixa[k], somas: somar(m.tipo, porFaixa[k]) })),
    total,
    somas: somar(m.tipo, total),
    estimados,
    porVideo,
    contagens: conts.length,
    segundos,
    cobertura: periodoSeg ? Math.min(1, segundos / periodoSeg) : 0,
    pessoas,
    relogio,
    linha: linhaDoTempo(cobs, conts, vidPorId),
  };
}

// Matriz: faixas de todos os movimentos juntos × total de cada movimento (valores) e contagem por
// categoria de cada movimento (cont); null = trecho não contado pelo movimento
function montarMatriz(movs, { p, vidPorId, horaDe, contagens, coberturas }) {
  const uniao = montarFaixas(coberturas, vidPorId, p);
  const matriz = uniao.map(u => ({ i: u.i, f: u.f, videos: u.videos, valores: {}, cont: {} }));
  for (const m of movs) {
    const conts = contagens.filter(c => c.movimento_id === m.id);
    const cont = contarPorFaixa(uniao, conts, m.tipo, horaDe);

    uniao.forEach((u, k) => {
      const cobre = m.relogio.some(t =>
        t.f > t.i ? t.i < u.f && t.f > u.i : t.i >= u.i && t.i <= u.f,
      );
      matriz[k].valores[m.id] = cobre ? somar(m.tipo, cont[k]).geral : null;
      matriz[k].cont[m.id] = cobre ? cont[k] : null; // por categoria (a aba Resultados soma como quiser)
    });
  }

  return matriz;
}

// Matriz origem × destino (total de cada movimento no período contado).
// As letras de destino são as mesmas para todas as origens (o "A" é a mesma saída).
function montarOd(origens, movs) {
  const destinos = [...new Set(movs.map(m => m.destino))].sort((a, b) =>
    a.localeCompare(b, 'pt-BR', { numeric: true }),
  );
  const nomesDestino = {};
  for (const m of movs) {
    if (m.nome && !nomesDestino[m.destino]) nomesDestino[m.destino] = m.nome;
  }

  const linhas = origens.map(o => {
    const valores = {};
    let total = 0;
    for (const m of movs) {
      if (m.origem_id !== o.id) continue;
      valores[m.destino] = (valores[m.destino] || 0) + m.somas.geral;
      total += m.somas.geral;
    }

    return { id: o.id, codigo: o.codigo, nome: o.nome, tipo: o.tipo, valores, total };
  });

  return { destinos, nomesDestino, linhas };
}
