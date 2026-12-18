import { test } from 'node:test';
import assert from 'node:assert/strict';
import { montarRelatorio } from '../../../src/domain/relatorio.js';
import {
  resumirResultados,
  normalizarFiltros,
  faixasDoTipo,
} from '../../../src/domain/resultados.js';

const H = (h, m = 0) => Date.UTC(2026, 9, 16, h, m, 0);
const MIN = 60000;

// Montagem de um relatório de verdade (montarRelatorio) a partir de um cenário pequeno.
//  videos:  [{ ini: H(7), seg: 7200 }]  (um por vídeo, ids 1, 2…)
//  movs:    [{ id, codigo, origem, destino, tipo?, cobre?: [[video, ini, fim]] }]
//  itens:   [[movId, video, tSeg, categoria, quantidade?]]
function cenario({ bloco = 15, videos, movs, itens }) {
  const projeto = { fuso: -3, meta_utc: 0, bloco_min: bloco, faixa_base: 'relogio' };
  const vids = videos.map((v, k) => ({
    id: k + 1,
    nome: `v${k + 1}.mp4`,
    duracao: v.seg,
    inicio_manual: v.ini,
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
        sessao_id: 1,
        pessoa: 'Ana',
        ini,
        fim,
      });
    }
  }
  const contagens = [];
  for (const [movimento_id, video_id, t, categoria, n = 1] of itens) {
    for (let k = 0; k < n; k++) {
      contagens.push({ movimento_id, video_id, t, categoria, pessoa: 'Ana', sessao_id: 1 });
    }
  }
  return montarRelatorio({ projeto, videos: vids, origens, movimentos, contagens, coberturas });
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
