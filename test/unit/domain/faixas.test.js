import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  HORA,
  inicioVideo,
  horaDoNome,
  detectarMetaUtc,
  juntar,
  subtrair,
  preencherPulos,
  periodoContagem,
  montarFaixas,
  cortarEmBlocos,
  fmtHMS,
  fmtHM,
  fmtDur,
  trechosRelogio,
  faixaExata,
  faixaMaisPerto,
  origemInicio,
} from '../../../src/domain/faixas.js';

const H = (h, m = 0, s = 0) => Date.UTC(2026, 9, 16, h, m, s); // horário de relógio 16/10/2026
const projeto = { fuso: -3, meta_utc: 0, bloco_min: 15, origem_faixas: 0 };

// ---------- inicioVideo ----------
test('inicioVideo: ajuste à mão vale mais que nome e arquivo', () => {
  assert.equal(inicioVideo({ inicio_manual: 5, inicio_nome: 6, inicio_meta: 7 }, projeto), 5);
});
test('inicioVideo: nome do arquivo vale mais que o horário gravado', () => {
  assert.equal(
    inicioVideo({ inicio_nome: H(16, 38, 31), inicio_meta: H(19, 0) }, projeto),
    H(16, 38, 31),
  );
});
test('inicioVideo: horário gravado é hora local por padrão do projeto', () => {
  assert.equal(inicioVideo({ inicio_meta: H(16, 37, 26) }, projeto), H(16, 37, 26));
});
test('inicioVideo: horário gravado em UTC é convertido pelo fuso (projeto ou vídeo)', () => {
  assert.equal(
    inicioVideo({ inicio_meta: H(19, 37, 26) }, { ...projeto, meta_utc: 1 }),
    H(16, 37, 26),
  );
  assert.equal(inicioVideo({ inicio_meta: H(19, 37, 26), meta_utc: 1 }, projeto), H(16, 37, 26));
  // o do vídeo vale mais que o do projeto
  assert.equal(
    inicioVideo({ inicio_meta: H(16, 37, 26), meta_utc: 0 }, { ...projeto, meta_utc: 1 }),
    H(16, 37, 26),
  );
});
test('inicioVideo: sem nenhum dado (ou sem vídeo) devolve null', () => {
  assert.equal(inicioVideo({}, projeto), null);
  assert.equal(inicioVideo(null, projeto), null);
});
test('inicioVideo: ajuste à mão 0 conta como definido', () => {
  assert.equal(inicioVideo({ inicio_manual: 0, inicio_nome: 9 }, projeto), 0);
});

// ---------- horaDoNome ----------
test('horaDoNome: nomes de celular e de drone', () => {
  assert.equal(horaDoNome('20261016_163831.mp4'), H(16, 38, 31));
  assert.equal(horaDoNome('DJI_20261016163737_0001.MP4'), H(16, 37, 37));
  assert.equal(horaDoNome('VID-20261016-163831.mp4'), H(16, 38, 31));
});
test('horaDoNome: sem data/hora ou fora de faixa devolve null', () => {
  assert.equal(horaDoNome('DJI_0001.MOV'), null);
  assert.equal(horaDoNome('20261316_163831.mp4'), null); // mês 13
  assert.equal(horaDoNome('20261016_253831.mp4'), null); // hora 25
  assert.equal(horaDoNome('20261016_166131.mp4'), null); // minuto 61
  assert.equal(horaDoNome('19991016_163831.mp4'), null); // só anos 20xx
});

// ---------- detectarMetaUtc ----------
test('detectarMetaUtc: arquivo igual ao nome → hora local (0)', () => {
  assert.equal(detectarMetaUtc(H(16, 38, 31), H(16, 38, 31), -3, 100), 0);
});
test('detectarMetaUtc: arquivo = nome − fuso → UTC (1)', () => {
  assert.equal(detectarMetaUtc(H(19, 38, 31), H(16, 38, 31), -3, 100), 1);
});
test('detectarMetaUtc: tolerância de 2 min (120000 ms inclusive)', () => {
  assert.equal(detectarMetaUtc(H(16, 38, 31) + 120000, H(16, 38, 31), -3, 0), 0);
  assert.equal(detectarMetaUtc(H(16, 38, 31) + 120001, H(16, 38, 31), -3, 0), null);
  assert.equal(detectarMetaUtc(H(19, 38, 31) - 120000, H(16, 38, 31), -3, 0), 1);
  assert.equal(detectarMetaUtc(H(19, 38, 31) - 120001, H(16, 38, 31), -3, 0), null);
});
test('detectarMetaUtc: celular que grava o horário do fim (meta − duração = nome)', () => {
  const dur = 600;
  assert.equal(detectarMetaUtc(H(16, 38, 31) + dur * 1000, H(16, 38, 31), -3, dur), 0);
  assert.equal(detectarMetaUtc(H(19, 38, 31) + dur * 1000, H(16, 38, 31), -3, dur), 1);
});
test('detectarMetaUtc: faltando meta ou nome devolve null; fuso 0 empata e vale hora local', () => {
  assert.equal(detectarMetaUtc(null, H(16), -3), null);
  assert.equal(detectarMetaUtc(H(16), null, -3), null);
  assert.equal(detectarMetaUtc(H(16), H(16), 0), 0);
});
test('detectarMetaUtc: horários que não batem de jeito nenhum devolvem null', () => {
  assert.equal(detectarMetaUtc(H(10), H(16), -3, 60), null);
});

// ---------- juntar / subtrair ----------
test('juntar: ordena, une sobrepostos e encostados e não altera a entrada', () => {
  const entrada = [
    [5, 6],
    [1, 2],
    [2, 3],
    [10, 12],
    [11, 11.5],
  ];
  const copia = JSON.parse(JSON.stringify(entrada));
  assert.deepEqual(juntar(entrada), [
    [1, 3],
    [5, 6],
    [10, 12],
  ]);
  assert.deepEqual(entrada, copia);
});
test('juntar: tolerância une buracos pequenos', () => {
  assert.deepEqual(
    juntar(
      [
        [0, 1],
        [1.5, 2],
      ],
      0.5,
    ),
    [[0, 2]],
  );
  assert.deepEqual(
    juntar(
      [
        [0, 1],
        [1.6, 2],
      ],
      0.5,
    ),
    [
      [0, 1],
      [1.6, 2],
    ],
  );
  assert.deepEqual(juntar([]), []);
});
test('subtrair: tira trechos do meio, das pontas e inteiros', () => {
  assert.deepEqual(
    subtrair(
      [[0, 10]],
      [
        [2, 3],
        [5, 6],
      ],
    ),
    [
      [0, 2],
      [3, 5],
      [6, 10],
    ],
  );
  assert.deepEqual(subtrair([[0, 10]], [[0, 4]]), [[4, 10]]);
  assert.deepEqual(subtrair([[0, 10]], [[8, 20]]), [[0, 8]]);
  assert.deepEqual(subtrair([[0, 10]], [[-5, 15]]), []);
  assert.deepEqual(subtrair([[0, 10]], []), [[0, 10]]);
  assert.deepEqual(
    subtrair(
      [
        [0, 10],
        [20, 30],
      ],
      [[5, 25]],
    ),
    [
      [0, 5],
      [25, 30],
    ],
  );
});
test('subtrair: ponto isolado (vídeo parado) fica se não estiver no que sai', () => {
  assert.deepEqual(subtrair([[5, 5]], [[0, 10]]), []);
  assert.deepEqual(subtrair([[5, 5]], [[6, 7]]), [[5, 5]]);
  assert.deepEqual(subtrair([[5, 5]], [[5, 6]]), []); // as pontas contam como dentro
});

// ---------- preencherPulos ----------
test('preencherPulos: buraco de até 60 s entre trechos assistidos é preenchido', () => {
  assert.deepEqual(
    preencherPulos([
      [0, 10],
      [15, 20],
    ]),
    [[0, 20]],
  );
  assert.deepEqual(
    preencherPulos([
      [0, 10],
      [70, 80],
    ]),
    [[0, 80]],
  ); // exatamente 60 s
  assert.deepEqual(
    preencherPulos([
      [0, 10],
      [70.5, 80],
    ]),
    [
      [0, 10],
      [70.5, 80],
    ],
  ); // 60,5 s: não
});
test('preencherPulos: não invade o que está bloqueado', () => {
  assert.deepEqual(
    preencherPulos(
      [
        [0, 10],
        [15, 20],
      ],
      [[12, 13]],
    ),
    [
      [0, 12],
      [13, 20],
    ],
  );
  assert.deepEqual(
    preencherPulos(
      [
        [0, 10],
        [15, 20],
      ],
      [[9, 16]],
    ),
    [
      [0, 10],
      [15, 20],
    ],
  );
});
test('preencherPulos: pontas não são estendidas e buracos de até 0,6 s se fecham', () => {
  assert.deepEqual(preencherPulos([[10, 20]]), [[10, 20]]);
  assert.deepEqual(
    preencherPulos([
      [0, 10],
      [10.5, 20],
    ]),
    [[0, 20]],
  );
  assert.deepEqual(
    preencherPulos(
      [
        [0, 10],
        [15, 20],
      ],
      [],
      3,
    ),
    [
      [0, 10],
      [15, 20],
    ],
  ); // maxPulo menor
  assert.deepEqual(preencherPulos([]), []);
});

// ---------- periodoContagem ----------
const vid = (i, f) => ({ inicio: i, fim: f });
test('periodoContagem: sem configuração vai do início do primeiro ao fim do último vídeo', () => {
  assert.deepEqual(periodoContagem({}, [vid(H(16, 40), H(16, 50)), vid(H(16, 37), H(16, 45))]), {
    i: H(16, 37),
    f: H(16, 50),
  });
});
test('periodoContagem: usa duracao quando não há "fim"', () => {
  assert.deepEqual(periodoContagem({}, [{ inicio: H(16), duracao: 600 }]), {
    i: H(16),
    f: H(16, 10),
  });
});
test('periodoContagem: sem vídeos válidos devolve null', () => {
  assert.equal(periodoContagem({}, []), null);
  assert.equal(periodoContagem({}, [{ inicio: null, fim: null }]), null);
  assert.equal(periodoContagem({ hora_ini: 3600 }, []), null);
});
test('periodoContagem: data + início e fim em segundos do dia', () => {
  const p = { data: '2026-10-16', hora_ini: 16 * 3600 + 40 * 60, hora_fim: 17 * 3600 };
  assert.deepEqual(periodoContagem(p, [vid(H(16, 37), H(17, 30))]), { i: H(16, 40), f: H(17) });
});
test('periodoContagem: sem data usa o dia do primeiro vídeo', () => {
  assert.deepEqual(
    periodoContagem({ hora_ini: 16 * 3600, hora_fim: 17 * 3600 }, [vid(H(16, 37), H(17, 30))]),
    {
      i: H(16),
      f: H(17),
    },
  );
});
test('periodoContagem: duração vale mais que hora_fim e parte do início definido', () => {
  const p = {
    data: '2026-10-16',
    hora_ini: 16 * 3600 + 40 * 60,
    hora_fim: 17 * 3600,
    duracao_min: 60,
  };
  assert.deepEqual(periodoContagem(p, [vid(H(16, 37), H(18))]), { i: H(16, 40), f: H(17, 40) });
  // duração sem hora_ini: parte do início do primeiro vídeo
  assert.deepEqual(periodoContagem({ duracao_min: 15 }, [vid(H(16, 37, 26), H(18))]), {
    i: H(16, 37, 26),
    f: H(16, 52, 26),
  });
});
test('periodoContagem: fim <= início sem duração cai para o fim do último vídeo (ou null)', () => {
  const p = { data: '2026-10-16', hora_ini: 17 * 3600, hora_fim: 16 * 3600 };
  assert.deepEqual(periodoContagem(p, [vid(H(16, 37), H(18))]), { i: H(17), f: H(18) });
  // fim do último vídeo também não passa do início → null
  assert.equal(periodoContagem(p, [vid(H(16, 37), H(16, 50))]), null);
  // fim == início
  assert.deepEqual(
    periodoContagem({ data: '2026-10-16', hora_ini: 17 * 3600, hora_fim: 17 * 3600 }, [
      vid(H(16), H(18)),
    ]),
    { i: H(17), f: H(18) },
  );
});
test('periodoContagem: só hora_fim mantém o início do primeiro vídeo', () => {
  assert.deepEqual(periodoContagem({ hora_fim: 17 * 3600 }, [vid(H(16, 37), H(18))]), {
    i: H(16, 37),
    f: H(17),
  });
});
test('periodoContagem: data inválida é ignorada', () => {
  assert.deepEqual(periodoContagem({ data: 'xx', hora_ini: 16 * 3600 }, [vid(H(16, 37), H(18))]), {
    i: H(16),
    f: H(18),
  });
});

// ---------- cortarEmBlocos / montarFaixas ----------
const v1 = { id: 1, nome: 'a.mp4', inicio_manual: H(16, 37, 26) };
const mapa = new Map([[1, v1]]);

test('montarFaixas: faixas a partir do início do período (origem_faixas)', () => {
  const p = { ...projeto, origem_faixas: H(16, 37, 26) };
  const fx = montarFaixas([{ video_id: 1, ini: 0, fim: 1800, pessoa: 'Ana' }], mapa, p);
  assert.deepEqual(
    fx.map(f => [fmtHMS(f.i), fmtHMS(f.f)]),
    [
      ['16:37:26', '16:52:26'],
      ['16:52:26', '17:07:26'],
    ],
  );
  assert.deepEqual(fx[0].videos, ['a.mp4']);
  assert.deepEqual(fx[0].pessoas, ['Ana']);
});
test('montarFaixas: faixas nas horas cheias (origem 0)', () => {
  const fx = montarFaixas([{ video_id: 1, ini: 0, fim: 1800, pessoa: 'Ana' }], mapa, projeto);
  assert.deepEqual(
    fx.map(f => [fmtHMS(f.i), fmtHMS(f.f)]),
    [
      ['16:37:26', '16:45:00'],
      ['16:45:00', '17:00:00'],
      ['17:00:00', '17:07:26'],
    ],
  );
});
test('montarFaixas: bloco_min 0 não divide; vários vídeos e pessoas por faixa', () => {
  const v2 = { id: 2, nome: 'b.mp4', inicio_manual: H(16, 47, 26) };
  const m2 = new Map([
    [1, v1],
    [2, v2],
  ]);
  const cobs = [
    { video_id: 1, ini: 0, fim: 600, pessoa: 'Ana' },
    { video_id: 2, ini: 0, fim: 600, pessoa: 'Beto' },
  ];
  const fx = montarFaixas(cobs, m2, { ...projeto, bloco_min: 0 });
  assert.equal(fx.length, 1); // 16:37:26–16:47:26 e 16:47:26–16:57:26 se encostam: viram um trecho
  assert.deepEqual(fx[0].videos.sort(), ['a.mp4', 'b.mp4']);
  assert.deepEqual(fx[0].pessoas.sort(), ['Ana', 'Beto']);
});
test('montarFaixas: vídeo sem horário é ignorado', () => {
  const m = new Map([[1, { id: 1, nome: 'x' }]]);
  assert.deepEqual(montarFaixas([{ video_id: 1, ini: 0, fim: 10 }], m, projeto), []);
});
test('cortarEmBlocos: bloco 0 devolve os trechos como estão', () => {
  assert.deepEqual(cortarEmBlocos([{ i: 1, f: 5 }], 0), [{ i: 1, f: 5 }]);
});
test('trechosRelogio: une trechos de vídeos diferentes que se encostam (1 s de folga)', () => {
  const v2 = { id: 2, nome: 'b', inicio_manual: H(16, 47, 26) };
  const r = trechosRelogio(
    [
      { video_id: 1, ini: 0, fim: 600 },
      { video_id: 2, ini: 0, fim: 60 },
    ],
    new Map([
      [1, v1],
      [2, v2],
    ]),
    projeto,
  );
  assert.deepEqual(r, [{ i: H(16, 37, 26), f: H(16, 48, 26) }]);
});
test('faixaExata e faixaMaisPerto', () => {
  const fx = [
    { i: 0, f: 10 },
    { i: 10, f: 20 },
    { i: 30, f: 40 },
  ];
  assert.equal(faixaExata(fx, 5), 0);
  assert.equal(faixaExata(fx, 10), 1); // na divisa vale a última faixa
  assert.equal(faixaExata(fx, 25), -1);
  assert.equal(faixaMaisPerto(fx, 27), 2);
  assert.equal(faixaMaisPerto(fx, 21), 1);
  assert.equal(faixaMaisPerto(fx, 100), 2);
  assert.equal(faixaMaisPerto([], 1), -1);
});

// ---------- formatação ----------
test('formatação de horários e durações usa campos UTC (independe do fuso do computador)', () => {
  assert.equal(fmtHMS(H(7, 5, 9)), '07:05:09');
  assert.equal(fmtHM(H(23, 59, 59)), '23:59');
  assert.equal(fmtDur(45), '45 s');
  assert.equal(fmtDur(125), '2 min 05 s');
  assert.equal(fmtDur(3 * 3600 + 120), '3 h 02 min');
  assert.equal(HORA, 3600000);
});
test('origemInicio descreve de onde veio o horário', () => {
  assert.equal(origemInicio({ inicio_manual: 1 }, projeto), 'ajustado à mão');
  assert.equal(origemInicio({ inicio_nome: 1 }, projeto), 'nome do arquivo');
  assert.equal(origemInicio({ inicio_meta: 1 }, projeto), 'arquivo, já em hora local');
  assert.equal(
    origemInicio({ inicio_meta: 1, meta_utc: 1 }, projeto),
    'arquivo, em UTC (convertido para UTC -3)',
  );
  assert.equal(origemInicio({}, projeto), 'sem horário');
});
