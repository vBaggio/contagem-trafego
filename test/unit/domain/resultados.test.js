import { test } from 'node:test';
import assert from 'node:assert/strict';
import { montarRelatorio } from '../../../src/domain/relatorio.js';
import {
  resumirResultados,
  normalizarFiltros,
  faixasDoTipo,
  filtrarEntrada,
  conferir,
  descreverFiltros,
  normalizarFiltrosCompletos,
  pessoasDaEntrada,
  temFiltros,
} from '../../../src/domain/resultados.js';

const H = (h, m = 0) => Date.UTC(2026, 9, 16, h, m, 0);
const MIN = 60000;

// Montagem de um relatório de verdade (montarRelatorio) a partir de um cenário pequeno.
//  videos:  [{ ini: H(7), seg: 7200 }]  (um por vídeo, ids 1, 2…)
//  movs:    [{ id, codigo, origem, destino, tipo?, cobre?: [[video, ini, fim]] }]
//  itens:   [[movId, video, tSeg, categoria, quantidade?, extra?]]  (extra: estimado, pessoa_id, pessoa, sessao_id)
//  movs com sessao/substitui/pessoa/pessoa_id: coberturas de outra sessão (recontagem)
function cenario({ bloco = 15, videos, movs, itens, janela = null }) {
  const projeto = { fuso: -3, meta_utc: 0, bloco_min: bloco, faixa_base: 'relogio' };
  const vids = videos.map((v, k) => ({
    id: k + 1,
    nome: `v${k + 1}.mp4`,
    duracao: v.seg,
    inicio_manual: v.ini,
    problema: v.problema || null,
  }));
  const origens = [...new Set(movs.map(m => m.origem))].map(o => ({
    id: Number(o),
    codigo: String(o),
    nome: `Origem ${o}`,
  }));
  const movimentos = movs.map(m => ({
    id: m.id,
    codigo: m.codigo,
    destino: m.destino,
    nome: null,
    tipo: m.tipo || 'veic',
    ordem: 0,
    origem_id: Number(m.origem),
    origem_codigo: String(m.origem),
    origem_nome: `Origem ${m.origem}`,
  }));
  const coberturas = [];
  for (const m of movs) {
    const trechos = m.cobre || vids.map(v => [v.id, 0, v.duracao]);
    for (const [video_id, ini, fim] of trechos) {
      coberturas.push({
        movimento_id: m.id,
        video_id,
        sessao_id: m.sessao ?? 1,
        substitui: m.substitui ? 1 : 0,
        pessoa: m.pessoa || 'Ana',
        pessoa_id: m.pessoa_id ?? 1,
        ini,
        fim,
      });
    }
  }
  const contagens = [];
  for (const [movimento_id, video_id, t, categoria, n = 1, extra = {}] of itens) {
    for (let k = 0; k < n; k++) {
      contagens.push({
        movimento_id,
        video_id,
        t,
        categoria,
        pessoa: 'Ana',
        pessoa_id: 1,
        sessao_id: 1,
        estimado: 0,
        ...extra,
      });
    }
  }
  return montarRelatorio({
    projeto,
    videos: vids,
    origens,
    movimentos,
    contagens,
    coberturas,
    janela,
  });
}

// Um item "leves" no meio de cada faixa de 15 min, com as quantidades dadas (vídeo 1 começa em 07:00)
const porFaixa15 = (mov, qtds, cat = 'leves', video = 1, deslocSeg = 0) =>
  qtds.map((n, k) => [mov, video, deslocSeg + k * 900 + 450, cat, n]);

const M1A = { id: 1, codigo: '1A', origem: 1, destino: 'A' };

test('relatório: a matriz traz a contagem por categoria de cada movimento (null onde não coberto)', () => {
  const rel = cenario({
    videos: [{ ini: H(7), seg: 1800 }],
    movs: [M1A, { id: 2, codigo: '1B', origem: 1, destino: 'B', cobre: [[1, 0, 900]] }],
    itens: [
      [1, 1, 100, 'leves', 2],
      [1, 1, 200, 'cam'],
      [1, 1, 1000, 'moto'],
    ],
  });
  assert.equal(rel.matriz.length, 2);
  assert.deepEqual(
    { leves: rel.matriz[0].cont[1].leves, cam: rel.matriz[0].cont[1].cam },
    { leves: 2, cam: 1 },
  );
  assert.equal(rel.matriz[1].cont[1].moto, 1);
  assert.equal(rel.matriz[0].valores[1], 3);
  assert.equal(rel.matriz[1].cont[2], null);
  assert.equal(rel.matriz[1].valores[2], null);
});

test('hora pico: maior soma de 4 faixas de 15 min seguidas, com o FHP', () => {
  const rel = cenario({
    videos: [{ ini: H(7), seg: 7200 }],
    movs: [M1A],
    itens: porFaixa15(1, [10, 20, 30, 40, 50, 60, 10, 5]),
  });
  const r = resumirResultados(rel, { tipo: 'veic' });
  assert.equal(r.total, 225);
  assert.equal(r.porFaixa.length, 8);
  assert.equal(r.pico.i, H(7, 30));
  assert.equal(r.pico.f, H(8, 30));
  assert.equal(r.pico.volume, 180);
  assert.equal(r.pico.maior15, 60);
  assert.equal(r.pico.fhp, 0.75);
  assert.equal(r.pico.completo, true);
  assert.deepEqual(r.pico.incompletos, []);
  assert.deepEqual(
    r.pico.faixas.map(x => x.total),
    [30, 40, 50, 60],
  );
  assert.equal(r.porMovimento[0].naHoraPico, 180);
  assert.equal(r.mediaHora, 112.5);
});

test('hora pico: faixas parciais nas pontas não entram na janela', () => {
  // Vídeo de 07:10 às 09:10: faixas de 5, 15 (x7) e 10 min; as pontas têm quase tudo
  const rel = cenario({
    videos: [{ ini: H(7, 10), seg: 7200 }],
    movs: [M1A],
    itens: [
      [1, 1, 60, 'leves', 500],
      ...porFaixa15(1, [10, 10, 10, 10, 10, 10, 10], 'leves', 1, 300),
      [1, 1, 7100, 'leves', 500],
    ],
  });
  const r = resumirResultados(rel, { tipo: 'veic' });
  assert.equal(r.porFaixa.length, 9);
  assert.equal(r.porFaixa[0].f - r.porFaixa[0].i, 5 * MIN);
  assert.equal(r.porFaixa[0].total, 500);
  assert.equal(r.pico.volume, 40);
  assert.equal(r.pico.i, H(7, 15));
});

test('hora pico: buraco sem vídeo corta a janela', () => {
  // Vídeo 1 das 07:00 às 08:00, buraco, vídeo 2 das 08:15 às 09:15
  const rel = cenario({
    videos: [
      { ini: H(7), seg: 3600 },
      { ini: H(8, 15), seg: 3600 },
    ],
    movs: [M1A],
    itens: [
      ...porFaixa15(1, [1, 1, 50, 50], 'leves', 1),
      ...porFaixa15(1, [50, 50, 1, 2], 'leves', 2),
    ],
  });
  const r = resumirResultados(rel, { tipo: 'veic' });
  assert.equal(r.porFaixa.length, 8);
  // atravessando o buraco daria 50 + 50 + 50 + 50 = 200; só valem janelas coladas
  assert.equal(r.pico.volume, 103);
  assert.equal(r.pico.i, H(8, 15));
  assert.equal(r.pico.f, H(9, 15));
});

test('hora pico: com menos de 1 h seguida, não há pico e vem o motivo', () => {
  const rel = cenario({
    videos: [{ ini: H(7), seg: 2700 }],
    movs: [M1A],
    itens: porFaixa15(1, [5, 5, 5]),
  });
  const r = resumirResultados(rel, { tipo: 'veic' });
  assert.equal(r.pico, null);
  assert.match(r.picoMotivo, /1 h seguida/);
  assert.equal(r.total, 15);
});

test('hora pico: o filtro de horário pode deixar menos de 1 h', () => {
  const rel = cenario({
    videos: [{ ini: H(7), seg: 7200 }],
    movs: [M1A],
    itens: porFaixa15(1, [1, 1, 1, 1, 1, 1, 1, 1]),
  });
  const r = resumirResultados(rel, { tipo: 'veic', de: H(7), ate: H(7, 45) });
  assert.equal(r.porFaixa.length, 3);
  assert.equal(r.pico, null);
  assert.deepEqual(r.filtros.ate, H(7, 45));
});

test('FHP com faixas de 5 min: soma de 3 em 3', () => {
  const rel = cenario({
    bloco: 5,
    videos: [{ ini: H(7), seg: 3600 }],
    movs: [M1A],
    itens: [1, 2, 3, 4, 4, 4, 5, 5, 5, 6, 6, 6].map((n, k) => [1, 1, k * 300 + 100, 'leves', n]),
  });
  const r = resumirResultados(rel, { tipo: 'veic' });
  assert.equal(r.porFaixa.length, 12);
  assert.equal(r.pico.volume, 51);
  assert.deepEqual(r.pico.sub15, [6, 12, 15, 18]);
  assert.equal(r.pico.maior15, 18);
  assert.equal(r.pico.fhp, 51 / 72);
});

for (const [bloco, seg, qtds] of [
  [10, 3600, [1, 1, 1, 1, 1, 1]],
  [30, 3600, [5, 5]],
  [60, 3600, [10]],
]) {
  test(`FHP com faixas de ${bloco} min: indisponível, com motivo, mas a hora pico existe`, () => {
    const rel = cenario({
      bloco,
      videos: [{ ini: H(7), seg }],
      movs: [M1A],
      itens: qtds.map((n, k) => [1, 1, k * bloco * 60 + 10, 'leves', n]),
    });
    const r = resumirResultados(rel, { tipo: 'veic' });
    assert.equal(
      r.pico.volume,
      qtds.reduce((s, n) => s + n, 0),
    );
    assert.equal(r.pico.fhp, null);
    assert.equal(r.pico.maior15, null);
    assert.match(r.pico.motivo, /15 min/);
  });
}

test('hora pico: movimento com cobertura incompleta marca o pico como incompleto', () => {
  const rel = cenario({
    videos: [{ ini: H(7), seg: 3600 }],
    movs: [M1A, { id: 2, codigo: '1B', origem: 1, destino: 'B', cobre: [[1, 0, 1800]] }],
    itens: [...porFaixa15(1, [5, 5, 5, 5]), ...porFaixa15(2, [3, 3])],
  });
  const r = resumirResultados(rel, { tipo: 'veic' });
  assert.equal(r.pico.completo, false);
  assert.deepEqual(r.pico.incompletos, ['1B']);
  // só o movimento completo: sem aviso
  const so1A = resumirResultados(rel, { tipo: 'veic', mov: '1' });
  assert.equal(so1A.pico.completo, true);
});

// ---------- motos, filtros e tipo ----------
const itensMistos = [
  ...porFaixa15(1, [10, 10, 10, 10], 'leves'),
  ...porFaixa15(1, [1, 1, 1, 1], 'cam'),
  ...porFaixa15(1, [2, 2, 2, 2], 'moto'),
  ...porFaixa15(2, [5, 5, 5, 5], 'leves'),
  ...porFaixa15(2, [1, 1, 1, 1], 'oni'),
  ...porFaixa15(3, [1, 1, 1, 1], 'leves'),
  ...porFaixa15(4, [3, 0, 0, 0], 'pedAdulto'),
  ...porFaixa15(4, [1, 1, 0, 0], 'cicMontado'),
];
const movsMistos = [
  M1A,
  { id: 2, codigo: '1B', origem: 1, destino: 'B' },
  { id: 3, codigo: '2A', origem: 2, destino: 'A' },
  { id: 4, codigo: '3A', origem: 3, destino: 'A', tipo: 'ped' },
];
const relMisto = () =>
  cenario({ videos: [{ ini: H(7), seg: 3600 }], movs: movsMistos, itens: itensMistos });

test('motos ficam fora do total por padrão e entram com a opção', () => {
  const rel = relMisto();
  const sem = resumirResultados(rel, { tipo: 'veic' });
  // leves 40 + 20 + 4, pesados 4 + 4
  assert.equal(sem.total, 72);
  assert.equal(sem.motosFora, 8);
  assert.equal(sem.comMotos, false);
  assert.equal(sem.rotuloTotal, 'leves + pesados');
  assert.deepEqual(
    sem.grupos.map(g => g.id),
    ['leves', 'pes'],
  );
  assert.equal(sem.composicao.find(c => c.categoria === 'moto').noTotal, false);
  assert.equal(sem.composicao.find(c => c.categoria === 'moto').n, 8);

  const com = resumirResultados(rel, { tipo: 'veic', motos: true });
  assert.equal(com.total, 80);
  assert.equal(com.motosFora, 0);
  assert.equal(com.rotuloTotal, 'leves + pesados + motos');
  assert.equal(com.grupos.find(g => g.id === 'moto').n, 8);
  assert.equal(com.composicao.find(c => c.categoria === 'moto').noTotal, true);
  assert.equal(com.porFaixa[0].grupos.moto, 2);
});

test('veículos e pedestres nunca se somam: o tipo separa os movimentos', () => {
  const rel = relMisto();
  const ped = resumirResultados(rel, { tipo: 'ped' });
  assert.equal(ped.total, 5);
  assert.equal(ped.motosFora, 0);
  assert.equal(ped.porMovimento.length, 1);
  assert.deepEqual(ped.porMovimento[0].grupos, { ped: 3, cic: 2 });
  assert.equal(ped.percentual.rotulo, 'ciclistas');
  assert.equal(ped.percentual.pct, 0.4);
  assert.equal(ped.rotuloTotal, 'pedestres + ciclistas');
  assert.equal(ped.filtros.motos, false);
  // sem pesados nem motos nas categorias
  assert.ok(ped.composicao.every(c => ['ped', 'cic'].includes(c.grupo)));
  const veic = resumirResultados(rel, { tipo: 'veic' });
  assert.equal(veic.porMovimento.length, 3);
  assert.equal(veic.percentual.rotulo, 'pesados');
  assert.equal(veic.percentual.n, 8);
  assert.equal(veic.percentual.base, 72);
});

test('filtro por origem e por movimento', () => {
  const rel = relMisto();
  const o1 = resumirResultados(rel, { tipo: 'veic', mov: 'o:1' });
  assert.deepEqual(
    o1.porMovimento.map(m => m.codigo),
    ['1A', '1B'],
  );
  assert.equal(o1.total, 40 + 4 + 20 + 4);
  assert.equal(o1.porOrigem.length, 1);
  assert.equal(o1.porOrigem[0].total, o1.total);
  assert.deepEqual(o1.od.destinos, ['A', 'B']);

  const m2 = resumirResultados(rel, { tipo: 'veic', mov: '3' });
  assert.equal(m2.total, 4);
  assert.deepEqual(m2.od.destinos, ['A']);
  assert.deepEqual(m2.od.linhas[0].valores, { A: 4 });

  // filtro de outro tipo ou inexistente volta para "todos"
  assert.equal(resumirResultados(rel, { tipo: 'veic', mov: '4' }).filtros.mov, '');
  assert.equal(resumirResultados(rel, { tipo: 'veic', mov: 'o:9' }).filtros.mov, '');
});

test('filtro por categoria e por grupo: o total passa a ser ela', () => {
  const rel = relMisto();
  const pes = resumirResultados(rel, { tipo: 'veic', cat: 'pes' });
  assert.equal(pes.total, 8);
  assert.equal(pes.motosFora, 0);
  assert.equal(pes.percentual, null);
  assert.equal(pes.rotuloTotal, 'pesados');

  const cam = resumirResultados(rel, { tipo: 'veic', cat: 'cam' });
  assert.equal(cam.total, 4);
  assert.deepEqual(
    cam.composicao.map(c => c.categoria),
    ['cam'],
  );
  assert.equal(cam.rotuloTotal, 'caminhão');

  // motos escolhidas à mão entram no total sem precisar da opção
  const moto = resumirResultados(rel, { tipo: 'veic', cat: 'moto' });
  assert.equal(moto.total, 8);
  assert.equal(moto.motosFora, 0);
  assert.equal(moto.pico.volume, 8);

  // categoria de outro tipo é ignorada
  assert.equal(resumirResultados(rel, { tipo: 'veic', cat: 'pedAdulto' }).filtros.cat, '');
  assert.equal(resumirResultados(rel, { tipo: 'ped', cat: 'cic' }).total, 2);
});

test('filtro de horário: só faixas existentes, do início de uma ao fim de outra', () => {
  const rel = relMisto();
  const faixas = faixasDoTipo(rel, 'veic');
  assert.equal(faixas.length, 4);
  const r = resumirResultados(rel, { tipo: 'veic', de: H(7, 15), ate: H(7, 45) });
  assert.equal(r.porFaixa.length, 2);
  assert.equal(r.porFaixa[0].i, H(7, 15));
  assert.equal(r.porFaixa[1].f, H(7, 45));
  assert.equal(r.total, 18 * 2);
  assert.equal(r.horas, 0.5);

  // valores que não são limites de faixa viram "sem filtro"; fim antes do início também
  assert.deepEqual(normalizarFiltros(rel, { de: H(7, 10), ate: H(7, 40) }), {
    tipo: 'veic',
    mov: '',
    cat: '',
    de: null,
    ate: null,
    motos: false,
  });
  assert.equal(normalizarFiltros(rel, { de: H(7, 30), ate: H(7, 15) }).ate, null);
});

test('por origem: subtotais e FHP por aproximação na hora pico', () => {
  const rel = relMisto();
  const r = resumirResultados(rel, { tipo: 'veic' });
  assert.equal(r.porOrigem.length, 2);
  const [o1, o2] = r.porOrigem;
  assert.equal(o1.total, 68);
  assert.deepEqual(o1.grupos, { leves: 60, moto: 0, pes: 8 });
  assert.equal(o2.total, 4);
  assert.equal(o1.naHoraPico, 68);
  const noPico = r.porOrigemNoPico.find(o => o.codigo === '1');
  assert.equal(noPico.volume, 68);
  assert.equal(noPico.maior15, 17);
  assert.equal(noPico.fhp, 1);
  assert.equal(r.od.max, 44);
  assert.equal(r.porMovimento[0].pctPesados, 4 / 44);
});

test('sem contagens do tipo: tudo zerado e sem pico', () => {
  const rel = cenario({
    videos: [{ ini: H(7), seg: 3600 }],
    movs: [M1A],
    itens: [],
  });
  const r = resumirResultados(rel, { tipo: 'ped' });
  assert.equal(r.total, 0);
  assert.equal(r.pico, null);
  assert.equal(r.porFaixa.length, 0);
  assert.equal(r.mediaHora, 0);
  assert.deepEqual(r.composicao, []);
  const v = resumirResultados(rel, { tipo: 'veic' });
  assert.equal(v.total, 0);
  assert.equal(v.pico.volume, 0);
  assert.equal(v.pico.fhp, null);
});

// ---------------------------------------------------------------------------
// Fase 2: filtros na entrada, janela, estimados e conferência
// ---------------------------------------------------------------------------

test('filtrarEntrada: pessoa e vídeo valem para itens e trechos; estimados só tira itens', () => {
  const dados = {
    contagens: [
      { pessoa_id: 1, video_id: 1, estimado: 0 },
      { pessoa_id: 1, video_id: 2, estimado: 1 },
      { pessoa_id: 2, video_id: 1, estimado: 1 },
    ],
    coberturas: [
      { pessoa_id: 1, video_id: 1 },
      { pessoa_id: 2, video_id: 1 },
      { pessoa_id: 2, video_id: 2 },
    ],
    projeto: { nome: 'x' },
  };
  assert.deepEqual(filtrarEntrada(dados), dados);

  const ana = filtrarEntrada(dados, { pessoa: 1 });
  assert.equal(ana.contagens.length, 2);
  assert.equal(ana.coberturas.length, 1);
  assert.equal(ana.projeto, dados.projeto);

  const v2 = filtrarEntrada(dados, { video: 2 });
  assert.equal(v2.contagens.length, 1);
  assert.equal(v2.coberturas.length, 1);

  const sem = filtrarEntrada(dados, { estimados: false });
  assert.equal(sem.contagens.length, 1);
  assert.equal(sem.coberturas.length, 3); // o trecho assistido continua valendo

  const os3 = filtrarEntrada(dados, { pessoa: 2, video: 1, estimados: false });
  assert.equal(os3.contagens.length, 0);
  assert.equal(os3.coberturas.length, 1);
  assert.equal(dados.contagens.length, 3); // não altera a entrada
});

test('montarRelatorio: janela recorta itens e trechos sem mudar as faixas de dentro', () => {
  const cfg = {
    videos: [{ ini: H(7), seg: 7200 }],
    movs: [M1A],
    itens: porFaixa15(1, [10, 20, 30, 40, 50, 60, 10, 5]),
  };
  const cheio = resumirResultados(cenario(cfg), { tipo: 'veic' });
  const dentro = cenario({ ...cfg, janela: { i: H(8), f: H(9) } });
  const r = resumirResultados(dentro, { tipo: 'veic' });
  assert.deepEqual(
    r.porFaixa.map(x => [x.i, x.f, x.total]),
    cheio.porFaixa.filter(x => x.i >= H(8) && x.f <= H(9)).map(x => [x.i, x.f, x.total]),
  );
  assert.equal(r.total, 50 + 60 + 10 + 5);
  assert.equal(r.pico.volume, 125);
  assert.equal(dentro.movimentos[0].cobertura, 1); // cobertura relativa à janela, não ao período todo
  assert.equal(dentro.periodoSeg, 3600);

  // pontas abertas
  const soFim = resumirResultados(cenario({ ...cfg, janela: { i: null, f: H(7, 30) } }), {
    tipo: 'veic',
  });
  assert.equal(soFim.total, 30);

  // sem janela, nada muda
  assert.deepEqual(
    resumirResultados(cenario({ ...cfg, janela: null }), { tipo: 'veic' }).porFaixa,
    cheio.porFaixa,
  );
});

test('estimados: contados por movimento (por categoria) e no resumo, respeitando motos e categoria', () => {
  const rel = cenario({
    videos: [{ ini: H(7), seg: 3600 }],
    movs: [M1A],
    itens: [
      [1, 1, 100, 'leves', 10],
      [1, 1, 200, 'leves', 2, { estimado: 1 }],
      [1, 1, 300, 'cam', 1, { estimado: 1 }],
      [1, 1, 400, 'moto', 3, { estimado: 1 }],
    ],
  });
  assert.equal(rel.movimentos[0].estimados.leves, 2);
  assert.equal(rel.movimentos[0].estimados.moto, 3);
  assert.equal(resumirResultados(rel, { tipo: 'veic' }).estimados, 3); // motos fora do total
  assert.equal(resumirResultados(rel, { tipo: 'veic', motos: true }).estimados, 6);
  assert.equal(resumirResultados(rel, { tipo: 'veic', cat: 'moto' }).estimados, 3);
  assert.equal(resumirResultados(rel, { tipo: 'ped' }).estimados, 0);
});

test('conferência: faixa com menos de 60% das vizinhas é aviso, com quem contou', () => {
  const rel = cenario({
    videos: [{ ini: H(7), seg: 3600 }],
    movs: [M1A],
    itens: porFaixa15(1, [50, 50, 10, 50]),
  });
  const { avisos } = conferir(rel, { tipo: 'veic' });
  assert.equal(avisos.length, 1);
  assert.equal(avisos[0].tipo, 'faixa');
  assert.equal(avisos[0].i, H(7, 30));
  assert.equal(avisos[0].total, 10);
  assert.equal(avisos[0].media, 50);
  assert.deepEqual(avisos[0].pessoas, ['Ana']);
  assert.match(avisos[0].texto, /1A.*07:30/);

  // 60% exato (30 de média 50) não é aviso
  const limite = cenario({
    videos: [{ ini: H(7), seg: 3600 }],
    movs: [M1A],
    itens: porFaixa15(1, [50, 50, 30, 50]),
  });
  assert.deepEqual(conferir(limite, { tipo: 'veic' }).avisos, []);
});

test('conferência: sem falso alarme em faixa parcial, volume baixo ou movimento sem vizinhas', () => {
  // vídeo começa 07:10: faixa parcial (5 min) na ponta, e uma faixa cheia baixa logo depois
  const parcial = cenario({
    videos: [{ ini: H(7, 10), seg: 3600 }],
    movs: [M1A],
    itens: [
      [1, 1, 60, 'leves', 1], // faixa parcial de 5 min com 1 item
      ...porFaixa15(1, [60, 60, 60], 'leves', 1, 300),
    ],
  });
  assert.deepEqual(conferir(parcial, { tipo: 'veic' }).avisos, []);

  // a parcial no meio de duas cheias grandes também não é candidata
  const meio = cenario({
    videos: [
      { ini: H(7), seg: 900 },
      { ini: H(7, 15), seg: 300 },
      { ini: H(7, 20), seg: 900 },
    ],
    movs: [M1A],
    itens: [
      [1, 1, 100, 'leves', 60],
      [1, 2, 100, 'leves', 1],
      [1, 3, 100, 'leves', 60],
    ],
  });
  assert.deepEqual(conferir(meio, { tipo: 'veic' }).avisos, []);

  // volume baixo (vizinhas com média 5)
  const baixo = cenario({
    videos: [{ ini: H(7), seg: 2700 }],
    movs: [M1A],
    itens: porFaixa15(1, [5, 0, 5]),
  });
  assert.deepEqual(conferir(baixo, { tipo: 'veic' }).avisos, []);

  // só duas faixas: sem vizinhas dos dois lados
  const duas = cenario({
    videos: [{ ini: H(7), seg: 1800 }],
    movs: [M1A],
    itens: porFaixa15(1, [50, 5]),
  });
  assert.deepEqual(conferir(duas, { tipo: 'veic' }).avisos, []);
});

test('conferência: mais de 3% de estimados num movimento (com um mínimo de itens)', () => {
  const com = n =>
    cenario({
      bloco: 60,
      videos: [{ ini: H(7), seg: 3600 }],
      movs: [M1A],
      itens: [
        [1, 1, 100, 'leves', 100 - n],
        [1, 1, 200, 'leves', n, { estimado: 1 }],
      ],
    });
  assert.deepEqual(conferir(com(3), { tipo: 'veic' }).avisos, []); // 3% não passa de 3%
  const [aviso] = conferir(com(4), { tipo: 'veic' }).avisos;
  assert.equal(aviso.tipo, 'estimados');
  assert.equal(aviso.n, 4);
  assert.equal(aviso.total, 100);
  assert.match(aviso.texto, /1A.*4 de 100/);

  // poucos itens: um estimado entre dez não gera aviso
  const pouco = cenario({
    bloco: 60,
    videos: [{ ini: H(7), seg: 3600 }],
    movs: [M1A],
    itens: [
      [1, 1, 100, 'leves', 9],
      [1, 1, 200, 'leves', 1, { estimado: 1 }],
    ],
  });
  assert.deepEqual(conferir(pouco, { tipo: 'veic' }).avisos, []);
});

test('conferência: vídeo com problema, com o que já foi recontado', () => {
  const rel = cenario({
    videos: [
      { ini: H(7), seg: 1800, problema: 'tremido' },
      { ini: H(8), seg: 1800 },
    ],
    movs: [
      { ...M1A, cobre: [[1, 0, 1800]] },
      {
        id: 2,
        codigo: '1B',
        origem: 1,
        destino: 'B',
        cobre: [[1, 0, 600]],
        sessao: 2,
        substitui: true,
        pessoa: 'Beto',
        pessoa_id: 2,
      },
    ],
    itens: [
      [1, 1, 100, 'leves', 5],
      [2, 1, 100, 'leves', 3, { sessao_id: 2, pessoa: 'Beto', pessoa_id: 2 }],
    ],
  });
  const { avisos } = conferir(rel, { tipo: 'veic' });
  const v = avisos.filter(a => a.tipo === 'video');
  assert.equal(v.length, 1);
  assert.equal(v[0].video, 'v1.mp4');
  assert.equal(v[0].problema, 'tremido');
  assert.deepEqual(v[0].recontado, { sessoes: 1, itens: 3, segundos: 600, pessoas: ['Beto'] });
  assert.match(v[0].texto, /tremido.*3 itens em 10 min/);

  const semRecontagem = cenario({
    videos: [{ ini: H(7), seg: 1800, problema: 'sem som' }],
    movs: [M1A],
    itens: [],
  });
  const [s] = conferir(semRecontagem, { tipo: 'veic' }).avisos;
  assert.equal(s.recontado.sessoes, 0);
  assert.match(s.texto, /Nada foi recontado/);
});

test('conferência: tabelas por pessoa (itens, tempo, movimentos) e por vídeo (itens, horário)', () => {
  const rel = cenario({
    videos: [
      { ini: H(7), seg: 1800 },
      { ini: H(8), seg: 1800 },
    ],
    movs: [
      M1A,
      { id: 2, codigo: '1B', origem: 1, destino: 'B', pessoa: 'Beto', pessoa_id: 2, sessao: 2 },
    ],
    itens: [
      [1, 1, 100, 'leves', 4],
      [1, 2, 100, 'leves', 2],
      [2, 2, 100, 'cam', 7, { pessoa: 'Beto', pessoa_id: 2, sessao_id: 2 }],
    ],
  });
  const c = conferir(rel, { tipo: 'veic' });
  assert.deepEqual(
    c.porPessoa.map(p => [p.nome, p.itens, p.segundos, p.movimentos]),
    [
      ['Beto', 7, 3600, ['1B']],
      ['Ana', 6, 3600, ['1A']],
    ],
  );
  assert.deepEqual(
    c.porVideo.map(v => [v.nome, v.itens, v.inicio, v.fim]),
    [
      ['v1.mp4', 4, H(7), H(7, 30)],
      ['v2.mp4', 9, H(8), H(8, 30)],
    ],
  );
  // o filtro de movimento vale para as tabelas
  const so1A = conferir(rel, { tipo: 'veic', mov: 'o:1' });
  assert.equal(so1A.porPessoa.length, 2);
  const um = conferir(rel, { tipo: 'veic', mov: '2' });
  assert.deepEqual(
    um.porPessoa.map(p => p.nome),
    ['Beto'],
  );
});

test('pessoas, filtros completos e descrição dos filtros', () => {
  const dados = {
    contagens: [{ pessoa_id: 2, pessoa: 'Beto' }],
    coberturas: [
      { pessoa_id: 1, pessoa: 'Ana' },
      { pessoa_id: 2, pessoa: 'Beto' },
    ],
  };
  const pessoas = pessoasDaEntrada(dados);
  assert.deepEqual(pessoas, [
    { id: 1, nome: 'Ana' },
    { id: 2, nome: 'Beto' },
  ]);

  const rel = cenario({
    videos: [{ ini: H(7), seg: 7200 }],
    movs: [M1A],
    itens: porFaixa15(1, [1, 1, 1, 1]),
  });
  const padrao = normalizarFiltrosCompletos(rel, pessoas, {});
  assert.equal(padrao.pessoa, null);
  assert.equal(padrao.video, null);
  assert.equal(padrao.estimados, true);
  assert.equal(temFiltros(padrao), false);

  const f = normalizarFiltrosCompletos(rel, pessoas, {
    mov: 'o:1',
    cat: 'pes',
    de: H(7, 15),
    pessoa: 2,
    video: 1,
    estimados: false,
    motos: true,
  });
  assert.equal(f.pessoa, 2);
  assert.equal(f.video, 1);
  assert.equal(f.estimados, false);
  assert.equal(temFiltros(f), true);
  assert.equal(normalizarFiltrosCompletos(rel, pessoas, { pessoa: 99, video: 99 }).pessoa, null);
  assert.equal(temFiltros({ ...padrao, estimados: false }), true);

  assert.deepEqual(descreverFiltros(rel, f, pessoas, 'veic'), [
    ['Tipo', 'Veículos'],
    ['Movimento', 'Toda a origem 1'],
    ['Categoria', 'Pesados'],
    ['Horário', 'das 07:15 até o fim'],
    ['Quem contou', 'Beto'],
    ['Vídeo', 'v1.mp4'],
    ['Itens estimados', 'Não incluídos'],
    ['Motos no total', 'Sim'],
  ]);
});
