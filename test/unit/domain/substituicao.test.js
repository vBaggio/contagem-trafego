import test from 'node:test';
import assert from 'node:assert/strict';

import { planejarSubstituicao } from '../../../src/domain/substituicao.js';

const H = (h, m = 0, s = 0) => Date.UTC(2026, 9, 16, h, m, s);

test('planejarSubstituicao: a outra sessão no mesmo vídeo perde o que a minha cobre', () => {
  const minha = { inicio: H(10), coberturas: [[100, 200]] };
  const outras = [{ sessaoId: 7, inicio: H(10), coberturas: [[0, 300]] }];

  assert.deepEqual(planejarSubstituicao(minha, outras), [
    {
      sessaoId: 7,
      trechosATirar: [[100, 200]],
      coberturasRestantes: [
        [0, 100],
        [200, 300],
      ],
    },
  ]);
});

test('planejarSubstituicao: converte o horário para o vídeo de cada outra sessão', () => {
  // o meu vídeo começou 10:00:00; o outro, 10:01:40 (100 s depois)
  const minha = { inicio: H(10), coberturas: [[100, 200]] };
  const outras = [{ sessaoId: 8, inicio: H(10, 1, 40), coberturas: [[0, 150]] }];

  const [plano] = planejarSubstituicao(minha, outras);
  assert.deepEqual(plano.trechosATirar, [[0, 100]]);
  assert.deepEqual(plano.coberturasRestantes, [[100, 150]]);
});

test('planejarSubstituicao: sem cobertura minha não tira nada', () => {
  const outras = [{ sessaoId: 1, inicio: H(10), coberturas: [[0, 50]] }];
  const [plano] = planejarSubstituicao({ inicio: H(10), coberturas: [] }, outras);

  assert.deepEqual(plano.trechosATirar, []);
  assert.deepEqual(plano.coberturasRestantes, [[0, 50]]);
});

test('planejarSubstituicao: sessão cujo vídeo não tem horário fica de fora', () => {
  const minha = { inicio: H(10), coberturas: [[0, 100]] };
  const outras = [
    { sessaoId: 1, inicio: null, coberturas: [[0, 50]] },
    { sessaoId: 2, inicio: H(10), coberturas: [[0, 50]] },
  ];

  const plano = planejarSubstituicao(minha, outras);
  assert.deepEqual(
    plano.map(p => p.sessaoId),
    [2],
  );
  assert.deepEqual(plano[0].coberturasRestantes, []);
});

test('planejarSubstituicao: sem outras sessões, plano vazio', () => {
  assert.deepEqual(planejarSubstituicao({ inicio: 0, coberturas: [[0, 1]] }, []), []);
});
