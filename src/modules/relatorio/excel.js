// Gera a planilha Excel (.xlsx) de um projeto: resumo, hora pico, matriz, vídeos,
// produção por pessoa e uma aba para cada movimento.
import ExcelJS from 'exceljs';
import { TIPOS, nomeCategoria } from '../../domain/categorias.js';
import { fmtHM, fmtHMS, fmtData, minutos } from '../../domain/faixas.js';
import { rotuloOrigem, rotuloDestino } from '../../domain/rotulos.js';

const NEGRITO = { bold: true };
const CABECALHO_FUNDO = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE8EEF9' } };

function nomeAba(texto, usados) {
  let n =
    String(texto)
      .replace(/[[\]:*?/\\]/g, '-')
      .replace(/^'+|'+$/g, '')
      .trim()
      .slice(0, 31) || 'Aba';
  const base = n;
  let k = 2;
  while (usados.has(n.toLowerCase())) {
    const suf = ` (${k++})`;
    n = base.slice(0, 31 - suf.length) + suf;
  }
  usados.add(n.toLowerCase());
  return n;
}

function cabecalho(aba, linha) {
  const r = aba.getRow(linha);
  r.font = NEGRITO;
  r.eachCell(c => {
    c.fill = CABECALHO_FUNDO;
    c.alignment = { vertical: 'bottom', wrapText: true };
  });
}

function larguras(aba, lista) {
  lista.forEach((w, i) => {
    aba.getColumn(i + 1).width = w;
  });
}

const fmtFhp = n => (n == null ? '—' : n);

const nota = (aba, texto) => (aba.addRow([texto]).font = { italic: true });
const titulo = (aba, texto, tam = 13) => (aba.addRow([texto]).font = { bold: true, size: tam });

// Cabeçalho (linha em destaque) seguido das linhas de dados
function tabela(aba, colunas, linhas) {
  aba.addRow(colunas);
  cabecalho(aba, aba.rowCount);
  for (const l of linhas) aba.addRow(l);
}

// Adiciona a linha e aplica o formato numérico às colunas indicadas (número da coluna → formato)
function linhaComFormato(aba, valores, formatos) {
  const linha = aba.addRow(valores);
  for (const [coluna, formato] of Object.entries(formatos))
    linha.getCell(Number(coluna)).numFmt = formato;

  return linha;
}

// Aba "Hora pico": um bloco por resumo (veículos e pedestres nunca se somam)
function abaHoraPico(wb, resultados) {
  const aba = wb.addWorksheet('Hora pico');
  if (!resultados.length) nota(aba, 'Nenhum movimento cadastrado.');

  for (const r of resultados) {
    if (aba.rowCount) aba.addRow([]);
    titulo(aba, `${TIPOS[r.tipo].nome} — total = ${r.rotuloTotal}`);
    aba.addRow(['Volume no período', r.total, r.unidade]);
    if (r.motosFora) aba.addRow(['Motos fora do total', r.motosFora]);
    if (r.estimados) aba.addRow(['Itens estimados no total', r.estimados]);

    if (r.pico) {
      blocoHoraPico(aba, r);
    } else {
      aba.addRow(['Hora pico', 'não calculada']);
      nota(aba, r.picoMotivo);
    }
  }
  aba.addRow([]);
  nota(
    aba,
    'Hora pico = maior soma em 60 min seguidos de faixas completas. Veículos: total = leves + pesados, sem motos (a menos que indicado).',
  );
  larguras(aba, [30, 26, 18, 18, 18]);
}

// Hora pico, volumes, FHP e as notas sobre ele
function indicadoresDaHoraPico(aba, r) {
  const p = r.pico;
  aba.addRow(['Hora pico', `${fmtHM(p.i)}–${fmtHM(p.f)}`]);
  aba.addRow(['Volume na hora pico', p.volume, r.unidade]);
  aba.addRow([
    'Maior volume de 15 min',
    p.maior15 ?? '—',
    p.maior15I != null ? `às ${fmtHM(p.maior15I)}` : '',
  ]);
  linhaComFormato(aba, ['FHP', fmtFhp(p.fhp), 'volume da hora ÷ (4 × maior volume de 15 min)'], {
    2: '0.00',
  });
  if (p.fhp == null && p.motivo) nota(aba, p.motivo);
  if (!p.completo) {
    nota(aba, `Hora pico calculada com movimentos incompletos: ${p.incompletos.join(', ')}.`);
  }
}

// Hora pico de um resumo: indicadores, faixas da hora, 15 min, por origem e por movimento
function blocoHoraPico(aba, r) {
  const p = r.pico;
  const colunasVolume = ['Início', 'Fim', `Volume (${r.unidade})`];

  indicadoresDaHoraPico(aba, r);

  aba.addRow([]);
  titulo(aba, 'Faixas da hora pico', 11);
  tabela(
    aba,
    colunasVolume,
    p.faixas.map(x => [fmtHM(x.i), fmtHM(x.f), x.total]),
  );
  // Com faixas de 15 min a tabela de 15 em 15 repetiria a de cima
  if (p.sub15 && p.faixas.length !== p.sub15.length) {
    aba.addRow([]);
    titulo(aba, 'A cada 15 min', 11);
    tabela(
      aba,
      colunasVolume,
      p.sub15.map((total, k) => [
        fmtHM(p.i + k * 15 * 60000),
        fmtHM(p.i + (k + 1) * 15 * 60000),
        total,
      ]),
    );
  }

  aba.addRow([]);
  titulo(aba, 'Por aproximação (origem), na hora pico do cruzamento', 11);
  tabela(aba, ['Origem', 'Volume', 'Maior 15 min', 'FHP'], []);
  for (const o of r.porOrigemNoPico) {
    linhaComFormato(
      aba,
      [rotuloOrigem({ codigo: o.codigo, nome: o.nome }), o.volume, o.maior15 ?? '—', fmtFhp(o.fhp)],
      { 4: '0.00' },
    );
  }

  aba.addRow([]);
  titulo(aba, 'Por movimento', 11);
  tabela(
    aba,
    ['Movimento', 'Origem', 'Destino', 'Volume na hora pico', 'Total no período'],
    r.porMovimento.map(m => [
      m.codigo,
      rotuloOrigem({ codigo: m.origemCodigo, nome: m.origemNome }),
      m.destino,
      m.naHoraPico,
      m.total,
    ]),
  );
}

// Valores de uma linha da tabela de movimentos do Resumo
function valoresDoResumo(m, abaDoMov) {
  const fx = m.faixas;

  return [
    m.codigo,
    rotuloOrigem({ codigo: m.origem_codigo, nome: m.origem_nome }),
    rotuloDestino(m.destino, m.nome),
    TIPOS[m.tipo].nome,
    minutos(m.segundos),
    m.cobertura,
    fx.length,
    fx.length ? fmtHMS(fx[0].i) : '',
    fx.length ? fmtHMS(fx[fx.length - 1].f) : '',
    m.contagens,
    m.somas.geral,
    m.pessoas.map(x => x.nome).join(', '),
    abaDoMov.get(m.id),
  ];
}

// Aba "Resumo": dados do projeto, filtros aplicados e uma linha por movimento
function abaResumo(wb, rel, filtros, abaDoMov) {
  const p = rel.projeto;
  const res = wb.addWorksheet('Resumo');
  titulo(res, p.nome, 14);
  res.addRow(['Local', p.local || '']);
  res.addRow(['Situação', p.encerrado ? 'Encerrado' : 'Em contagem']);
  res.addRow(['Exportado em', new Date().toLocaleString('pt-BR')]);
  res.addRow(['Fuso dos horários', `UTC ${p.fuso >= 0 ? '+' : ''}${p.fuso}`]);
  res.addRow(['Blocos', p.bloco_min ? p.bloco_min + ' min' : 'sem divisão']);
  if (filtros) {
    res.addRow([]);
    res.addRow(['Filtros aplicados']).font = NEGRITO;
    for (const linha of filtros) res.addRow(linha);
    nota(
      res,
      'Pessoa, vídeo, estimados e horário valem em todas as abas; tipo, movimento, categoria e motos valem na aba Hora pico.',
    );
  }
  res.addRow([]);
  const linhaCab = res.rowCount + 1;
  tabela(
    res,
    [
      'Movimento',
      'Origem',
      'Destino',
      'Tipo',
      'Tempo contado (min)',
      'Cobertura do período',
      'Nº de faixas',
      'Primeira faixa',
      'Última faixa',
      'Contagens',
      'Total*',
      'Contado por',
      'Aba',
    ],
    [],
  );
  for (const m of rel.movimentos) {
    linhaComFormato(res, valoresDoResumo(m, abaDoMov), { 5: '0.00', 6: '0%' });
  }
  res.addRow([]);
  nota(res, '* Total = leves + pesados (veículos; motos ficam de fora) ou pedestres + ciclistas.');
  nota(res, 'Só entram contagens salvas. Contagens em andamento ou descartadas ficam de fora.');
  larguras(res, [10, 32, 32, 20, 12, 11, 9, 12, 12, 11, 10, 24, 28]);
  res.views = [{ state: 'frozen', ySplit: linhaCab }];
}

// Aba "Origem x destino": total de cada movimento no período, com totais por origem e destino
function abaOrigemDestino(wb, rel) {
  const { destinos, nomesDestino, linhas } = rel.od;
  const od = wb.addWorksheet('Origem x destino');
  tabela(
    od,
    [
      'Origem ↓  Destino →',
      ...destinos.map(d => rotuloDestino(d, nomesDestino[d])),
      'Total da origem',
    ],
    [],
  );
  for (const o of linhas) {
    od
      .addRow([
        rotuloOrigem(o),
        ...destinos.map(d => (d in o.valores ? o.valores[d] : null)),
        o.total,
      ])
      .getCell(destinos.length + 2).font = NEGRITO;
  }
  od.addRow([
    'Total do destino',
    ...destinos.map(d => linhas.reduce((s, o) => s + (o.valores[d] || 0), 0)),
    linhas.reduce((s, o) => s + o.total, 0),
  ]).font = NEGRITO;
  od.addRow([]);
  nota(
    od,
    `Total do período contado (${TIPOS.veic.rotuloGeral} / ${TIPOS.ped.rotuloGeral}). Célula vazia = não existe esse movimento.`,
  );
  larguras(od, [36, ...destinos.map(() => 16), 14]);
  od.views = [{ state: 'frozen', xSplit: 1, ySplit: 1 }];
}

// Aba "Matriz": uma linha por faixa, uma coluna por movimento
function abaMatriz(wb, rel) {
  const mat = wb.addWorksheet('Matriz');
  mat.addRow(['Data', 'Início', 'Fim', 'Duração (min)', ...rel.movimentos.map(m => m.codigo)]);
  mat.addRow(['', '', '', '', ...rel.movimentos.map(m => m.descricao || '')]);
  cabecalho(mat, 1);
  cabecalho(mat, 2);
  for (const f of rel.matriz) {
    linhaComFormato(
      mat,
      [
        fmtData(f.i),
        fmtHMS(f.i),
        fmtHMS(f.f),
        minutos((f.f - f.i) / 1000),
        ...rel.movimentos.map(m => f.valores[m.id] ?? null),
      ],
      { 4: '0.00' },
    );
  }
  const totMat = linhaComFormato(
    mat,
    [
      'TOTAL',
      '',
      '',
      minutos(rel.matriz.reduce((s, f) => s + (f.f - f.i) / 1000, 0)),
      ...rel.movimentos.map(m => m.somas.geral),
    ],
    { 4: '0.00' },
  );
  totMat.font = NEGRITO;
  mat.addRow([]);
  nota(
    mat,
    `Valores = total de cada movimento na faixa (${TIPOS.veic.rotuloGeral} / ${TIPOS.ped.rotuloGeral}). Célula vazia = trecho não contado naquele movimento.`,
  );
  larguras(mat, [11, 10, 10, 10, ...rel.movimentos.map(() => 14)]);
  mat.views = [{ state: 'frozen', xSplit: 3, ySplit: 2 }];
}

// Aba "Vídeos": horário, duração e metadados de cada vídeo
function abaVideos(wb, rel) {
  const vid = wb.addWorksheet('Vídeos');
  tabela(
    vid,
    ['Vídeo', 'Data', 'Início', 'Fim', 'Duração (min)', 'Horário veio de', 'Codec', 'Resolução'],
    [],
  );
  for (const v of rel.videos) {
    linhaComFormato(
      vid,
      [
        v.nome,
        v.inicio != null ? fmtData(v.inicio) : '',
        v.inicio != null ? fmtHMS(v.inicio) : '',
        v.fim != null ? fmtHMS(v.fim) : '',
        v.duracao ? minutos(v.duracao) : null,
        v.origem,
        v.codec || '',
        v.largura ? `${v.largura}×${v.altura}` : '',
      ],
      { 5: '0.00' },
    );
  }
  larguras(vid, [28, 11, 10, 10, 12, 20, 9, 12]);
  vid.views = [{ state: 'frozen', ySplit: 1 }];
}

// Aba "Por pessoa": itens e tempo de cada pessoa em cada movimento
function abaPorPessoa(wb, rel) {
  const pes = wb.addWorksheet('Por pessoa');
  tabela(pes, ['Pessoa', 'Movimento', 'Contagens', 'Tempo contado (min)'], []);
  for (const m of rel.movimentos) {
    for (const x of m.pessoas) {
      linhaComFormato(pes, [x.nome, m.codigo, x.contagens, minutos(x.segundos)], { 4: '0.00' });
    }
  }
  larguras(pes, [20, 40, 11, 14]);
  pes.views = [{ state: 'frozen', ySplit: 1 }];
}

// Aba de um movimento: uma linha por faixa, contagem por categoria e as colunas de resumo do tipo
function abaMovimento(wb, m, nome) {
  const T = TIPOS[m.tipo];
  const aba = wb.addWorksheet(nome);
  titulo(
    aba,
    `Movimento ${m.codigo} — origem ${rotuloOrigem({ codigo: m.origem_codigo, nome: m.origem_nome })} → destino ${rotuloDestino(m.destino, m.nome)} (${T.nome})`,
  );
  aba.addRow([]);
  aba.addRow([
    'Data',
    'Início',
    'Fim',
    'Duração (min)',
    'Vídeo',
    'Contado por',
    ...T.categorias.map(c => nomeCategoria(m.tipo, c)),
    ...T.colunasResumo.map(([, rot]) => rot),
  ]);
  cabecalho(aba, 3);
  const valores = (cont, s) => [
    ...T.categorias.map(c => cont[c.id] || 0),
    ...T.colunasResumo.map(([k]) => s[k]),
  ];
  for (const f of m.faixas) {
    linhaComFormato(
      aba,
      [
        fmtData(f.i),
        fmtHMS(f.i),
        fmtHMS(f.f),
        minutos((f.f - f.i) / 1000),
        f.videos.join(' + '),
        f.pessoas.join(', '),
        ...valores(f.cont, f.somas),
      ],
      { 4: '0.00' },
    );
  }
  const tot = linhaComFormato(
    aba,
    ['TOTAL', '', '', minutos(m.segundos), '', '', ...valores(m.total, m.somas)],
    { 4: '0.00' },
  );
  tot.font = NEGRITO;
  larguras(aba, [
    11,
    10,
    10,
    10,
    26,
    18,
    ...T.categorias.map(() => 11),
    ...T.colunasResumo.map(() => 12),
  ]);
  aba.views = [{ state: 'frozen', ySplit: 3 }];
}

/**
 * @param {any} rel
 * @param {{ resultados?: any[], filtros?: [string, string][]|null }} [extras]
 *   resultados: resumos (resumirResultados) da aba Hora pico; filtros: linhas "rótulo, valor" do
 *   bloco "Filtros aplicados" (null = planilha sem filtros)
 * @returns {Promise<ArrayBuffer>}
 */
export async function gerarExcel(rel, { resultados = [], filtros = null } = {}) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Contagem de Tráfego';
  wb.created = new Date();
  // nomes das abas de movimento: únicos e diferentes das abas fixas
  const usados = new Set([
    'resumo',
    'hora pico',
    'origem x destino',
    'matriz',
    'vídeos',
    'por pessoa',
  ]);
  const abaDoMov = new Map(
    rel.movimentos.map(m => [
      m.id,
      nomeAba(m.codigo + (m.descricao ? ' ' + m.descricao : ''), usados),
    ]),
  );

  abaResumo(wb, rel, filtros, abaDoMov);
  abaHoraPico(wb, resultados);
  abaOrigemDestino(wb, rel);
  abaMatriz(wb, rel);
  abaVideos(wb, rel);
  abaPorPessoa(wb, rel);
  for (const m of rel.movimentos) abaMovimento(wb, m, abaDoMov.get(m.id));

  return wb.xlsx.writeBuffer();
}
