import test from 'node:test';
import assert from 'node:assert/strict';

import {
  descreverTrecho,
  horaDoPonto,
  origemDasFaixas,
  paraRelogio,
  paraSegundos,
  paraVideo,
  trechoParaRelogio,
} from '../../../src/domain/faixas.js';

const H = (h, m = 0, s = 0) => Date.UTC(2026, 9, 16, h, m, s);

test('paraRelogio e paraSegundos são o caminho de ida e volta', () => {
  assert.equal(paraRelogio(H(10), 90), H(10, 1, 30));
  assert.equal(paraSegundos(H(10, 1, 30), H(10)), 90);
  assert.equal(paraSegundos(paraRelogio(H(10), 12.5), H(10)), 12.5);
  assert.equal(paraSegundos(H(9, 59, 30), H(10)), -30);
});

test('trechoParaRelogio: trecho de vídeo (segundos) como { i, f } de relógio', () => {
  assert.deepEqual(trechoParaRelogio(H(10), 60, 120), { i: H(10, 1), f: H(10, 2) });
});

test('paraVideo: trechos de relógio como segundos do vídeo, já juntos', () => {
  const trechos = [
    { i: H(10, 0, 30), f: H(10, 1) },
    { i: H(10, 1), f: H(10, 2) },
    { i: H(10, 5), f: H(10, 6) },
  ];

  assert.deepEqual(paraVideo(trechos, H(10)), [
    [30, 120],
    [300, 360],
  ]);
  assert.deepEqual(paraVideo([], H(10)), []);
  assert.deepEqual(paraVideo([{ i: H(10), f: H(10, 1) }], H(10, 0, 30)), [[-30, 30]]);
});

test('horaDoPonto: null quando o vídeo não tem horário de início', () => {
  assert.equal(horaDoPonto(H(10), 60), H(10, 1));
  assert.equal(horaDoPonto(H(10), 0), H(10));
  assert.equal(horaDoPonto(null, 60), null);
  assert.equal(horaDoPonto(undefined, 60), null);
});

test('descreverTrecho: hora:minuto:segundo de relógio', () => {
  assert.equal(descreverTrecho(H(16, 37, 37), 0, 443), '16:37:37–16:45:00');
});

test('origemDasFaixas: 0 para horas cheias; início do período quando a base é o período', () => {
  const periodo = { i: H(16, 37, 26), f: H(17) };

  assert.equal(origemDasFaixas({ faixa_base: 'periodo' }, periodo), periodo.i);
  assert.equal(origemDasFaixas({ faixa_base: 'relogio' }, periodo), 0);
  assert.equal(origemDasFaixas({ faixa_base: 'periodo' }, null), 0);
  assert.equal(origemDasFaixas({ faixa_base: 'relogio' }, null), 0);
});
