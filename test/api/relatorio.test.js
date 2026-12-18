// Painel do projeto, visão geral e planilha Excel, a partir de um cenário com contagens salvas.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import {
  criarAmbiente,
  montarCenario,
  iniciarSessao,
  contar,
  cobrir,
  salvar,
  H,
  seg,
} from '../helpers/ambiente.js';

// Cenário (nome do projeto: "Relatório de Teste"; drone 16:37:26–16:46:32, celular 16:38:31–16:48:31):
//  1A (veículos)   Ana  drone   0–300 s : leves 10/20/30 s, caminhão 40 s, moto 50 s  (+ um leves em 60 s, desfeito) → salva
//                  Beto celular 300–500 s: leves 310 s, ônibus 320 s                                                   → salva
//  1B (veículos)   Ana  drone   0–100 s : descartada (itens não contam)
//                  Beto drone   0–100 s : rascunho (itens não contam)
//  2A (pedestres)  Ana  drone   0–200 s : adulto 5 s e 6 s, ciclista montado 7 s                                      → salva
let amb, c;
const T0 = H(16, 37, 26);
before(async () => {
  amb = await criarAmbiente();
  c = await montarCenario(amb, { nomeProjeto: 'Relatório de Teste' });

  const a1 = await iniciarSessao(amb, c, { mov: 'm1A', video: 'drone', ini: 0, fim: 300 });
  for (const [id, t, cat] of [
    ['a1', 10, 'leves'],
    ['a2', 20, 'leves'],
    ['a3', 30, 'leves'],
    ['a4', 40, 'cam'],
    ['a5', 50, 'moto'],
    ['a6', 60, 'leves'],
  ]) {
    amb.relogio.avancar(1000);
    await contar(amb, a1, t, cat, { id });
  }
  await amb.del('/api/contagens/a6', c.ana);
  await cobrir(amb, a1, [[0, 300]]);
  await salvar(amb, a1);

  const b1 = await iniciarSessao(amb, c, {
    pessoa: c.beto,
    mov: 'm1A',
    video: 'celular',
    ini: 300,
    fim: 500,
  });
  amb.relogio.avancar(1000);
  await contar(amb, b1, 310, 'leves', { id: 'b1' });
  amb.relogio.avancar(1000);
  await contar(amb, b1, 320, 'oni', { id: 'b2' });
  await cobrir(amb, b1, [[300, 500]]);
  await salvar(amb, b1);

  const d = await iniciarSessao(amb, c, { mov: 'm1B', video: 'drone', ini: 0, fim: 100 });
  amb.relogio.avancar(1000);
  await contar(amb, d, 10, 'leves', { id: 'd1' });
  await amb.post(`/api/sessoes/${d.id}/descartar`, c.ana, {});
  const r = await iniciarSessao(amb, c, {
    pessoa: c.beto,
    mov: 'm1B',
    video: 'drone',
    ini: 0,
    fim: 100,
  });
  amb.relogio.avancar(1000);
  await contar(amb, r, 10, 'leves', { id: 'r1' });
  await cobrir(amb, r, [[0, 100]]);

  const p2 = await iniciarSessao(amb, c, { mov: 'm2A', video: 'drone', ini: 0, fim: 200 });
  for (const [id, t, cat] of [
    ['p1', 5, 'pedAdulto'],
    ['p2', 6, 'pedAdulto'],
    ['p3', 7, 'cicMontado'],
  ]) {
    amb.relogio.avancar(1000);
    await contar(amb, p2, t, cat, { id });
  }
  await cobrir(amb, p2, [[0, 200]]);
  await salvar(amb, p2);

  // todas as janelas vencem (ninguém "contando agora")
  amb.relogio.avancar(60_000);
});
after(async () => {
  await amb.fechar();
});

const painel = async () =>
  (await amb.get(`/api/projetos/${c.projetoId}/painel?eventos=100`, c.ana)).corpo;
const mov = (p, cod) => p.movimentos.find(m => m.codigo === cod);
const cont = (leves = 0, cam = 0, oni = 0, car = 0, moto = 0) => ({ leves, cam, oni, car, moto });
const ped = (
  pedAdulto = 0,
  pedPne = 0,
  pedIdoso = 0,
  pedCrianca = 0,
  cicMontado = 0,
  cicEmpurr = 0,
  cicEsporte = 0,
  cicTrab = 0,
) => ({ pedAdulto, pedPne, pedIdoso, pedCrianca, cicMontado, cicEmpurr, cicEsporte, cicTrab });

test('painel: só sessões salvas e itens não apagados; totais por movimento', async () => {
  const p = await painel();
  assert.equal(p.contagensTotal, 10); // 7 (1A) + 3 (2A); descartada, rascunho e item desfeito ficam de fora
  assert.deepEqual(mov(p, '1A').total, cont(4, 1, 1, 0, 1));
  assert.deepEqual(mov(p, '1A').somas, { leves: 4, pesados: 2, motos: 1, geral: 6 });
  assert.equal(mov(p, '1A').contagens, 7);
  assert.deepEqual(mov(p, '1B').total, cont());
  assert.equal(mov(p, '1B').contagens, 0);
  assert.equal(mov(p, '1B').segundos, 0);
  assert.deepEqual(mov(p, '2A').total, ped(2, 0, 0, 0, 1));
  assert.deepEqual(mov(p, '2A').somas, { ped: 2, cic: 1, geral: 3 });
});

test('painel: faixas por movimento (início do período, blocos de 15 min) com vídeos, pessoas e totais', async () => {
  const p = await painel();
  assert.equal(p.projeto.bloco_min, 15);
  assert.equal(p.origemFaixas, T0);
  // os dois trechos de 1A caem no mesmo bloco de 15 min, mas são trechos separados (há um buraco entre eles)
  assert.deepEqual(mov(p, '1A').faixas, [
    {
      i: H(16, 37, 26),
      f: H(16, 42, 26),
      videos: ['DJI_0001.MOV'],
      pessoas: ['Ana'],
      cont: cont(3, 1, 0, 0, 1),
      somas: { leves: 3, pesados: 1, motos: 1, geral: 4 },
    },
    {
      i: H(16, 43, 31),
      f: H(16, 46, 51),
      videos: ['20261016_163831.mp4'],
      pessoas: ['Beto'],
      cont: cont(1, 0, 1),
      somas: { leves: 1, pesados: 1, motos: 0, geral: 2 },
    },
  ]);
  assert.deepEqual(
    mov(p, '2A').faixas.map(f => [f.i, f.f, f.cont.pedAdulto, f.cont.cicMontado, f.somas.geral]),
    [[H(16, 37, 26), H(16, 40, 46), 2, 1, 3]],
  );
  assert.deepEqual(mov(p, '1B').faixas, []);
});

test('painel: tempo contado, cobertura do período e progresso', async () => {
  const p = await painel();
  // período = 16:37:26 a 16:48:31 = 665 s com vídeo
  assert.equal(p.periodoSeg, 665);
  assert.deepEqual(p.periodo, [{ i: H(16, 37, 26), f: H(16, 48, 31) }]);
  assert.deepEqual(p.periodoContagem, { i: H(16, 37, 26), f: H(16, 48, 31) });
  assert.equal(mov(p, '1A').segundos, 500);
  assert.equal(mov(p, '1A').cobertura, 500 / 665);
  assert.equal(mov(p, '2A').segundos, 200);
  assert.equal(p.progresso, 700 / (3 * 665));
});

test('painel: linha do tempo, relógio e pessoas por movimento', async () => {
  const p = await painel();
  const m = mov(p, '1A');
  assert.deepEqual(m.relogio, [
    { i: H(16, 37, 26), f: H(16, 42, 26) },
    { i: H(16, 43, 31), f: H(16, 46, 51) },
  ]);
  assert.deepEqual(
    m.linha.map(l => [l.i, l.f, l.pessoa, l.video, l.itens, l.substitui]),
    [
      [H(16, 37, 26), H(16, 42, 26), 'Ana', 'DJI_0001.MOV', 5, false],
      [H(16, 43, 31), H(16, 46, 51), 'Beto', '20261016_163831.mp4', 2, false],
    ],
  );
  const porNome = Object.fromEntries(m.pessoas.map(x => [x.nome, x]));
  assert.deepEqual(porNome, {
    Ana: { nome: 'Ana', contagens: 5, segundos: 300 },
    Beto: { nome: 'Beto', contagens: 2, segundos: 200 },
  });
});

test('painel: produção geral por pessoa', async () => {
  const p = await painel();
  const porNome = Object.fromEntries(p.pessoas.map(x => [x.nome, x]));
  assert.deepEqual(porNome, {
    Ana: { nome: 'Ana', contagens: 8, segundos: 500, movimentos: ['1A', '2A'] },
    Beto: { nome: 'Beto', contagens: 2, segundos: 200, movimentos: ['1A'] },
  });
});

test('painel: matriz por faixa (união de todos os movimentos) e matriz origem × destino', async () => {
  const p = await painel();
  const id = { m1A: c.movs.m1A, m1B: c.movs.m1B, m2A: c.movs.m2A };
  assert.deepEqual(
    p.matriz.map(f => ({ i: f.i, f: f.f, videos: f.videos, valores: f.valores })),
    [
      {
        i: H(16, 37, 26),
        f: H(16, 42, 26),
        videos: ['DJI_0001.MOV'],
        valores: { [id.m1A]: 4, [id.m1B]: null, [id.m2A]: 3 },
      },
      {
        i: H(16, 43, 31),
        f: H(16, 46, 51),
        videos: ['20261016_163831.mp4'],
        valores: { [id.m1A]: 2, [id.m1B]: null, [id.m2A]: null },
      },
    ],
  );
  assert.deepEqual(p.od.destinos, ['A', 'B']);
  assert.deepEqual(p.od.nomesDestino, { A: 'Posto' });
  assert.deepEqual(
    p.od.linhas.map(l => [l.codigo, l.tipo, l.valores, l.total]),
    [
      ['1', 'veic', { A: 6, B: 0 }, 6],
      ['2', 'ped', { A: 3 }, 3],
    ],
  );
  assert.deepEqual(
    p.origens.map(o => [o.codigo, o.movimentos.length]),
    [
      ['1', 2],
      ['2', 1],
    ],
  );
  assert.deepEqual(p.tipos, { veic: 'Veículos', ped: 'Pedestres e ciclistas' });
});

test('painel: contagens em andamento e descartadas aparecem na lista de sessões (não nos totais)', async () => {
  const p = await painel();
  assert.deepEqual(
    p.sessoes.map(s => [s.codigo, s.status, s.pessoa, s.contagens]),
    [
      ['1B', 'andamento', 'Beto', 1],
      // salvas, da mais recentemente atualizada para a mais antiga
      ['2A', 'salva', 'Ana', 3],
      ['1A', 'salva', 'Beto', 2],
      ['1A', 'salva', 'Ana', 5],
      ['1B', 'descartada', 'Ana', 0],
    ],
  );
  assert.deepEqual(p.contando, []);
  assert.equal(p.mais_eventos, false);
  assert.equal(p.eventos.at(-1).texto, 'criou o projeto');
});

test('painel: recorte pelo período da contagem (itens e trechos fora dele não entram)', async () => {
  // 16:38:00 a 16:45:00. Itens da Ana em 10, 20 e 30 s (16:37:36–16:37:56) e os de pedestres ficam antes do início.
  const r = await amb.put('/api/projetos/' + c.projetoId, c.ana, {
    data: '2026-10-16',
    hora_ini: seg(16, 38),
    hora_fim: seg(16, 45),
  });
  assert.equal(r.status, 200);
  try {
    const p = await painel();
    assert.deepEqual(p.periodoContagem, { i: H(16, 38), f: H(16, 45) });
    assert.equal(p.periodoSeg, 420);
    assert.equal(p.origemFaixas, H(16, 38));
    assert.equal(p.contagensTotal, 4);
    assert.deepEqual(mov(p, '1A').total, cont(1, 1, 1, 0, 1));
    assert.deepEqual(mov(p, '1A').somas, { leves: 1, pesados: 2, motos: 1, geral: 3 });
    assert.deepEqual(mov(p, '2A').total, ped());
    // coberturas recortadas: Ana 16:38:00–16:42:26 (266 s) e Beto 16:43:31–16:45:00 (89 s)
    assert.equal(mov(p, '1A').segundos, 355);
    assert.equal(mov(p, '1A').cobertura, 355 / 420);
    assert.equal(mov(p, '2A').segundos, 166);
    assert.deepEqual(
      mov(p, '1A').faixas.map(f => [f.i, f.f]),
      [
        [H(16, 38), H(16, 42, 26)],
        [H(16, 43, 31), H(16, 45)],
      ],
    );
    assert.deepEqual(p.periodo, [{ i: H(16, 38), f: H(16, 45) }]);
  } finally {
    await amb.put('/api/projetos/' + c.projetoId, c.ana, {
      hora_ini: null,
      hora_fim: null,
      data: null,
    });
  }
  assert.equal((await painel()).contagensTotal, 10);
});

test('painel: faixas nas horas cheias (faixa_base = relogio) e blocos de 5 min', async () => {
  await amb.put('/api/projetos/' + c.projetoId, c.ana, { faixa_base: 'relogio', bloco_min: 5 });
  try {
    const p = await painel();
    assert.equal(p.origemFaixas, 0);
    // Ana: 16:37:26–16:42:26 em blocos de 5 min a partir da hora cheia: 16:35 | 16:40
    assert.deepEqual(
      mov(p, '1A')
        .faixas.slice(0, 2)
        .map(f => [f.i, f.f]),
      [
        [H(16, 37, 26), H(16, 40)],
        [H(16, 40), H(16, 42, 26)],
      ],
    );
    assert.equal(mov(p, '1A').total.leves, 4); // o total não depende das faixas
  } finally {
    await amb.put('/api/projetos/' + c.projetoId, c.ana, { faixa_base: 'periodo', bloco_min: 15 });
  }
});

test('visão geral: resumo por projeto, atividade e quem está online (relógio falso)', async () => {
  amb.relogio.avancar(46_000); // os testes anteriores identificaram a Ana há instantes
  const g = (await amb.get('/api/visao-geral?eventos=5')).corpo;
  assert.equal(g.projetos.length, 1);
  const p = g.projetos[0];
  assert.deepEqual(
    { ...p, ultima_contagem: undefined, criado_em: undefined, pessoas: [...p.pessoas].sort() },
    {
      id: c.projetoId,
      nome: 'Relatório de Teste',
      local: 'Av. Principal',
      encerrado: false,
      criado_em: undefined,
      origens: 2,
      movimentos: 3,
      videos: 2,
      periodo: [{ i: H(16, 37, 26), f: H(16, 48, 31) }],
      contagens: 10,
      progresso: 700 / (3 * 665),
      sessoes_andamento: 1,
      sessoes_salvas: 3,
      pessoas: ['Ana', 'Beto'],
      ultima_contagem: undefined,
      mov_feitos: 0,
      mov_parciais: 2,
    },
  );
  // última contagem registrada (inclui as desfeitas/descartadas: é o horário do último item lançado)
  assert.equal(p.ultima_contagem, amb.db.prepare('SELECT MAX(criado_em) m FROM contagens').get().m);
  assert.deepEqual(g.contando, []);
  assert.equal(g.eventos.length, 5);
  assert.equal(g.mais_eventos, true);
  assert.deepEqual(g.online, []); // passou mais de 45 s desde o último pedido de cada pessoa
  assert.equal(g.eventos[0].projeto, 'Relatório de Teste');
});

test('visão geral: projetos ordenados (abertos primeiro, mais novos antes) e movimentos "feitos" quando cobertos por inteiro', async () => {
  const e = await criarAmbiente();
  try {
    const cen = await montarCenario(e, { nomeProjeto: 'Velho' });
    e.relogio.avancar(60_000);
    const novo = await montarCenario(e, { nomeProjeto: 'Novo' });
    e.relogio.avancar(60_000);
    const enc = await montarCenario(e, { nomeProjeto: 'Encerrado' });
    await e.put('/api/projetos/' + enc.projetoId, enc.ana, { encerrado: true });
    // movimento 1A coberto do primeiro ao último instante do vídeo → "feito"
    const s = await iniciarSessao(e, novo, { mov: 'm1A', video: 'drone', ini: 0 });
    await cobrir(e, s, [[0, 546]]);
    await salvar(e, s);
    const s2 = await iniciarSessao(e, novo, { mov: 'm1A', video: 'celular', ini: 0 });
    await cobrir(e, s2, [[0, 600]]);
    await salvar(e, s2);
    const g = (await e.get('/api/visao-geral')).corpo;
    assert.deepEqual(
      g.projetos.map(p => p.nome),
      ['Novo', 'Velho', 'Encerrado'],
    );
    assert.equal(g.projetos[0].encerrado, false);
    assert.equal(g.projetos[2].encerrado, true);
    assert.equal(g.projetos[0].mov_feitos, 1);
    assert.equal(g.projetos[0].mov_parciais, 0);
    assert.equal(g.projetos[1].sessoes_salvas, 0);
    assert.ok(cen.projetoId);
  } finally {
    await e.fechar();
  }
});

// ---------------------------------------------------------------------------
// Excel
// ---------------------------------------------------------------------------
async function lerExcel(pessoa) {
  const r = await fetch(
    `${amb.base}/api/projetos/${c.projetoId}/exportar`,
    pessoa ? { headers: { 'X-Pessoa': String(pessoa.id) } } : {},
  );
  const buf = Buffer.from(await r.arrayBuffer());
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf);
  return { r, wb };
}
const linhaXlsx = (aba, n) => aba.getRow(n).values.slice(1);

test('exportar: devolve xlsx com nome de arquivo do projeto e registra o evento só se houver pessoa', async () => {
  const antes = (await painel()).eventos.length;
  const { r: anon } = await lerExcel(null);
  assert.equal(anon.status, 200);
  assert.equal((await painel()).eventos.length, antes);
  const { r } = await lerExcel(c.beto);
  assert.equal(
    r.headers.get('content-type'),
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  );
  assert.match(
    r.headers.get('content-disposition'),
    /^attachment; filename="Relatorio_de_Teste_contagem_2026-10-17\.xlsx"; filename\*=UTF-8''Relatorio_de_Teste_contagem_2026-10-17\.xlsx$/,
  );
  const p = await painel();
  assert.equal(p.eventos[0].texto, 'exportou a planilha Excel');
  assert.equal(p.eventos[0].pessoa, 'Beto');
  assert.equal(p.eventos.length, antes + 1);
  assert.equal((await amb.get('/api/projetos/99999/exportar')).status, 404);
});

test('exportar: abas (fixas + uma por movimento) e a aba Resumo', async () => {
  const { wb } = await lerExcel(null);
  assert.deepEqual(
    wb.worksheets.map(w => w.name),
    [
      'Resumo',
      'Hora pico',
      'Origem x destino',
      'Matriz',
      'Vídeos',
      'Por pessoa',
      '1A Av. Norte → Posto',
      '1B Av. Norte',
      '2A Calçada Leste',
    ],
  );
  const res = wb.getWorksheet('Resumo');
  assert.equal(res.getCell('A1').value, 'Relatório de Teste');
  assert.deepEqual(linhaXlsx(res, 2), ['Local', 'Av. Principal']);
  assert.deepEqual(linhaXlsx(res, 3), ['Situação', 'Em contagem']);
  assert.deepEqual(linhaXlsx(res, 5), ['Fuso dos horários', 'UTC -3']);
  assert.deepEqual(linhaXlsx(res, 6), ['Blocos', '15 min']);
  assert.deepEqual(linhaXlsx(res, 8).slice(0, 4), ['Movimento', 'Origem', 'Destino', 'Tipo']);
  const um = linhaXlsx(res, 9);
  assert.deepEqual([um[0], um[1], um[2], um[3]], ['1A', '1 – Av. Norte', 'A – Posto', 'Veículos']);
  assert.equal(um[4], 8.33); // 500 s em minutos
  assert.ok(Math.abs(um[5] - 500 / 665) < 1e-12); // cobertura do período
  assert.deepEqual([um[6], um[7], um[8], um[9], um[10]], [2, '16:37:26', '16:46:51', 7, 6]);
  assert.deepEqual(um[11].split(', ').sort(), ['Ana', 'Beto']);
  assert.equal(um[12], '1A Av. Norte → Posto');
  const dois = linhaXlsx(res, 10);
  assert.deepEqual([dois[0], dois[3], dois[9], dois[10]], ['1B', 'Veículos', 0, 0]);
  const tres = linhaXlsx(res, 11);
  assert.deepEqual(
    [tres[0], tres[1], tres[3], tres[9], tres[10]],
    ['2A', '2 – Calçada Leste', 'Pedestres e ciclistas', 3, 3],
  );
});

test('exportar: aba de movimento com faixas, categorias e total', async () => {
  const { wb } = await lerExcel(null);
  const aba = wb.getWorksheet('1A Av. Norte → Posto');
  assert.equal(
    aba.getCell('A1').value,
    'Movimento 1A — origem 1 – Av. Norte → destino A – Posto (Veículos)',
  );
  assert.deepEqual(linhaXlsx(aba, 3), [
    'Data',
    'Início',
    'Fim',
    'Duração (min)',
    'Vídeo',
    'Contado por',
    'Leves',
    'Caminhão',
    'Ônibus',
    'Carreta',
    'Motos',
    'Pesados',
    'Total (leves + pesados)',
  ]);
  assert.deepEqual(linhaXlsx(aba, 4), [
    '16/10/2026',
    '16:37:26',
    '16:42:26',
    5,
    'DJI_0001.MOV',
    'Ana',
    3,
    1,
    0,
    0,
    1,
    1,
    4,
  ]);
  assert.deepEqual(linhaXlsx(aba, 5), [
    '16/10/2026',
    '16:43:31',
    '16:46:51',
    3.33,
    '20261016_163831.mp4',
    'Beto',
    1,
    0,
    1,
    0,
    0,
    1,
    2,
  ]);
  assert.deepEqual(linhaXlsx(aba, 6), ['TOTAL', '', '', 8.33, '', '', 4, 1, 1, 0, 1, 2, 6]);
  const ped2 = wb.getWorksheet('2A Calçada Leste');
  assert.deepEqual(linhaXlsx(ped2, 3).slice(6), [
    'Pedestre Adulto',
    'Pedestre PNE',
    'Pedestre Idoso',
    'Pedestre Criança',
    'Ciclista Montado',
    'Ciclista Empurrando',
    'Ciclista Esporte',
    'Ciclista Trabalhador',
    'Pedestres',
    'Ciclistas',
    'Total',
  ]);
  assert.deepEqual(linhaXlsx(ped2, 5), [
    'TOTAL',
    '',
    '',
    3.33,
    '',
    '',
    2,
    0,
    0,
    0,
    1,
    0,
    0,
    0,
    2,
    1,
    3,
  ]);
});

test('exportar: Origem x destino, Matriz, Vídeos e Por pessoa', async () => {
  const { wb } = await lerExcel(null);
  const od = wb.getWorksheet('Origem x destino');
  assert.deepEqual(linhaXlsx(od, 1), ['Origem ↓  Destino →', 'A – Posto', 'B', 'Total da origem']);
  assert.deepEqual(linhaXlsx(od, 2), ['1 – Av. Norte', 6, 0, 6]);
  assert.deepEqual(
    linhaXlsx(od, 3).filter(x => x !== null && x !== undefined),
    ['2 – Calçada Leste', 3, 3],
  );
  assert.deepEqual(linhaXlsx(od, 4), ['Total do destino', 9, 0, 9]);
  const mat = wb.getWorksheet('Matriz');
  assert.deepEqual(linhaXlsx(mat, 1), ['Data', 'Início', 'Fim', 'Duração (min)', '1A', '1B', '2A']);
  assert.deepEqual(linhaXlsx(mat, 3).slice(0, 5), ['16/10/2026', '16:37:26', '16:42:26', 5, 4]);
  assert.deepEqual(linhaXlsx(mat, 5), ['TOTAL', '', '', 8.33, 6, 0, 3]);
  const vid = wb.getWorksheet('Vídeos');
  assert.deepEqual(linhaXlsx(vid, 2), [
    'DJI_0001.MOV',
    '16/10/2026',
    '16:37:26',
    '16:46:32',
    9.1,
    'arquivo, já em hora local',
    'hevc',
    '3840×2160',
  ]);
  assert.deepEqual(linhaXlsx(vid, 3), [
    '20261016_163831.mp4',
    '16/10/2026',
    '16:38:31',
    '16:48:31',
    10,
    'nome do arquivo',
    'h264',
    '1280×720',
  ]);
  const pes = wb.getWorksheet('Por pessoa');
  assert.deepEqual(linhaXlsx(pes, 1), ['Pessoa', 'Movimento', 'Contagens', 'Tempo contado (min)']);
  const dados = [2, 3, 4].map(n => linhaXlsx(pes, n).join('|')).sort();
  assert.deepEqual(dados, ['Ana|1A|5|5', 'Ana|2A|3|3.33', 'Beto|1A|2|3.33']);
});
