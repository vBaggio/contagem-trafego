// Gera a planilha Excel (.xlsx) de um projeto: resumo, matriz, vídeos,
// produção por pessoa e uma aba para cada movimento.
import ExcelJS from 'exceljs';
import { TIPOS, nomeCategoria } from '../../domain/categorias.js';
import { fmtHMS, fmtData, minutos } from '../../domain/faixas.js';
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

/**
 * @param {any} rel
 * @returns {Promise<ArrayBuffer>}
 */
export async function gerarExcel(rel) {
  const p = rel.projeto;
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Contagem de Tráfego';
  wb.created = new Date();
  // nomes das abas de movimento: únicos e diferentes das abas fixas
  const usados = new Set(['resumo', 'origem x destino', 'matriz', 'vídeos', 'por pessoa']);
  const abaDoMov = new Map(
    rel.movimentos.map(m => [
      m.id,
      nomeAba(m.codigo + (m.descricao ? ' ' + m.descricao : ''), usados),
    ]),
  );

  // ---------- Resumo ----------
  const res = wb.addWorksheet('Resumo');
  res.addRow([p.nome]).font = { bold: true, size: 14 };
  res.addRow(['Local', p.local || '']);
  res.addRow(['Situação', p.encerrado ? 'Encerrado' : 'Em contagem']);
  res.addRow(['Exportado em', new Date().toLocaleString('pt-BR')]);
  res.addRow(['Fuso dos horários', `UTC ${p.fuso >= 0 ? '+' : ''}${p.fuso}`]);
  res.addRow(['Blocos', p.bloco_min ? p.bloco_min + ' min' : 'sem divisão']);
  res.addRow([]);
  const linhaCab = res.rowCount + 1;
  res.addRow([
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
  ]);
  cabecalho(res, linhaCab);
  for (const m of rel.movimentos) {
    const fx = m.faixas;
    const r = res.addRow([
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
    ]);
    r.getCell(5).numFmt = '0.00';
    r.getCell(6).numFmt = '0%';
  }
  res.addRow([]);
  res.addRow([
    '* Total = leves + pesados (veículos; motos ficam de fora) ou pedestres + ciclistas.',
  ]).font = {
    italic: true,
  };
  res.addRow([
    'Só entram contagens salvas. Contagens em andamento ou descartadas ficam de fora.',
  ]).font = {
    italic: true,
  };
  larguras(res, [10, 32, 32, 20, 12, 11, 9, 12, 12, 11, 10, 24, 28]);
  res.views = [{ state: 'frozen', ySplit: linhaCab }];

  // ---------- Origem × destino ----------
  const od = wb.addWorksheet('Origem x destino');
  od.addRow([
    'Origem ↓  Destino →',
    ...rel.od.destinos.map(d => rotuloDestino(d, rel.od.nomesDestino[d])),
    'Total da origem',
  ]);
  cabecalho(od, 1);
  for (const o of rel.od.linhas) {
    od
      .addRow([
        rotuloOrigem(o),
        ...rel.od.destinos.map(d => (d in o.valores ? o.valores[d] : null)),
        o.total,
      ])
      .getCell(rel.od.destinos.length + 2).font = NEGRITO;
  }
  const totOd = od.addRow([
    'Total do destino',
    ...rel.od.destinos.map(d => rel.od.linhas.reduce((s, o) => s + (o.valores[d] || 0), 0)),
    rel.od.linhas.reduce((s, o) => s + o.total, 0),
  ]);
  totOd.font = NEGRITO;
  od.addRow([]);
  od.addRow([
    `Total do período contado (${TIPOS.veic.rotuloGeral} / ${TIPOS.ped.rotuloGeral}). Célula vazia = não existe esse movimento.`,
  ]).font = { italic: true };
  larguras(od, [36, ...rel.od.destinos.map(() => 16), 14]);
  od.views = [{ state: 'frozen', xSplit: 1, ySplit: 1 }];

  // ---------- Matriz ----------
  const mat = wb.addWorksheet('Matriz');
  mat.addRow(['Data', 'Início', 'Fim', 'Duração (min)', ...rel.movimentos.map(m => m.codigo)]);
  mat.addRow(['', '', '', '', ...rel.movimentos.map(m => m.descricao || '')]);
  cabecalho(mat, 1);
  cabecalho(mat, 2);
  for (const f of rel.matriz) {
    const r = mat.addRow([
      fmtData(f.i),
      fmtHMS(f.i),
      fmtHMS(f.f),
      minutos((f.f - f.i) / 1000),
      ...rel.movimentos.map(m => f.valores[m.id] ?? null),
    ]);
    r.getCell(4).numFmt = '0.00';
  }
  const totMat = mat.addRow([
    'TOTAL',
    '',
    '',
    minutos(rel.matriz.reduce((s, f) => s + (f.f - f.i) / 1000, 0)),
    ...rel.movimentos.map(m => m.somas.geral),
  ]);
  totMat.font = NEGRITO;
  totMat.getCell(4).numFmt = '0.00';
  mat.addRow([]);
  mat.addRow([
    `Valores = total de cada movimento na faixa (${TIPOS.veic.rotuloGeral} / ${TIPOS.ped.rotuloGeral}). Célula vazia = trecho não contado naquele movimento.`,
  ]).font = { italic: true };
  larguras(mat, [11, 10, 10, 10, ...rel.movimentos.map(() => 14)]);
  mat.views = [{ state: 'frozen', xSplit: 3, ySplit: 2 }];

  // ---------- Vídeos ----------
  const vid = wb.addWorksheet('Vídeos');
  vid.addRow([
    'Vídeo',
    'Data',
    'Início',
    'Fim',
    'Duração (min)',
    'Horário veio de',
    'Codec',
    'Resolução',
  ]);
  cabecalho(vid, 1);
  for (const v of rel.videos) {
    const r = vid.addRow([
      v.nome,
      v.inicio != null ? fmtData(v.inicio) : '',
      v.inicio != null ? fmtHMS(v.inicio) : '',
      v.fim != null ? fmtHMS(v.fim) : '',
      v.duracao ? minutos(v.duracao) : null,
      v.origem,
      v.codec || '',
      v.largura ? `${v.largura}×${v.altura}` : '',
    ]);
    r.getCell(5).numFmt = '0.00';
  }
  larguras(vid, [28, 11, 10, 10, 12, 20, 9, 12]);
  vid.views = [{ state: 'frozen', ySplit: 1 }];

  // ---------- Por pessoa ----------
  const pes = wb.addWorksheet('Por pessoa');
  pes.addRow(['Pessoa', 'Movimento', 'Contagens', 'Tempo contado (min)']);
  cabecalho(pes, 1);
  for (const m of rel.movimentos) {
    for (const x of m.pessoas) {
      const r = pes.addRow([x.nome, m.codigo, x.contagens, minutos(x.segundos)]);
      r.getCell(4).numFmt = '0.00';
    }
  }
  larguras(pes, [20, 40, 11, 14]);
  pes.views = [{ state: 'frozen', ySplit: 1 }];

  // ---------- Uma aba por movimento ----------
  for (const m of rel.movimentos) {
    const T = TIPOS[m.tipo];
    const aba = wb.addWorksheet(abaDoMov.get(m.id));
    aba.addRow([
      `Movimento ${m.codigo} — origem ${rotuloOrigem({ codigo: m.origem_codigo, nome: m.origem_nome })} → destino ${rotuloDestino(m.destino, m.nome)} (${T.nome})`,
    ]).font = { bold: true, size: 13 };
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
      const r = aba.addRow([
        fmtData(f.i),
        fmtHMS(f.i),
        fmtHMS(f.f),
        minutos((f.f - f.i) / 1000),
        f.videos.join(' + '),
        f.pessoas.join(', '),
        ...valores(f.cont, f.somas),
      ]);
      r.getCell(4).numFmt = '0.00';
    }
    const tot = aba.addRow([
      'TOTAL',
      '',
      '',
      minutos(m.segundos),
      '',
      '',
      ...valores(m.total, m.somas),
    ]);
    tot.font = NEGRITO;
    tot.getCell(4).numFmt = '0.00';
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

  return wb.xlsx.writeBuffer();
}
