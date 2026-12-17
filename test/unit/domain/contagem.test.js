import test from 'node:test';
import assert from 'node:assert/strict';

import {
  acharJaContado,
  estaForaDoTrecho,
  limitesParaApagar,
  ordenarTrecho,
  recortarCoberturasPedidas,
} from '../../../src/domain/contagem.js';

const sessao = { ini: 10, fim: 100 };

test('estaForaDoTrecho: dentro, nas bordas e com 0,5 s de tolerância', () => {
  assert.equal(estaForaDoTrecho(50, sessao), false);
  assert.equal(estaForaDoTrecho(10, sessao), false);
  assert.equal(estaForaDoTrecho(100, sessao), false);
  assert.equal(estaForaDoTrecho(9.5, sessao), false);
  assert.equal(estaForaDoTrecho(100.5, sessao), false);
  assert.equal(estaForaDoTrecho(9.4, sessao), true);
  assert.equal(estaForaDoTrecho(100.6, sessao), true);
});

test('acharJaContado: só vale dentro do trecho, com 300 ms de folga nas bordas', () => {
  const trechos = [{ i: 1000, f: 5000, pessoa: 'Ana' }];

  assert.equal(acharJaContado(3000, trechos).pessoa, 'Ana');
  assert.equal(acharJaContado(1301, trechos).pessoa, 'Ana');
  assert.equal(acharJaContado(1300, trechos), undefined);
  assert.equal(acharJaContado(4700, trechos), undefined);
  assert.equal(acharJaContado(9000, trechos), undefined);
  assert.equal(acharJaContado(3000, []), undefined);
});

test('recortarCoberturasPedidas: recorta ao trecho da sessão', () => {
  assert.deepEqual(
    recortarCoberturasPedidas(
      [
        [20, 30],
        [0, 15],
        [90, 500],
      ],
      sessao,
    ),
    [
      [20, 30],
      [10, 15],
      [90, 100],
    ],
  );
});

test('recortarCoberturasPedidas: descarta o que não é número, o invertido e o fora do trecho', () => {
  const pedidos = [
    [30, 20], // invertido
    ['a', 5], // não é número
    [null, 40], // null vira 0: recortado para começar no trecho
    null, // sem trecho
    [200, 300], // depois do trecho
    [50, 50], // ponto isolado vale
  ];

  assert.deepEqual(recortarCoberturasPedidas(pedidos, sessao), [
    [10, 40],
    [50, 50],
  ]);
});

test('recortarCoberturasPedidas: o que não é lista vira lista vazia', () => {
  assert.deepEqual(recortarCoberturasPedidas(undefined, sessao), []);
  assert.deepEqual(recortarCoberturasPedidas('x', sessao), []);
  assert.deepEqual(recortarCoberturasPedidas({}, sessao), []);
});

test('recortarCoberturasPedidas: no máximo 2000 trechos por pedido', () => {
  const pedidos = Array.from({ length: 2500 }, () => [20, 30]);
  assert.equal(recortarCoberturasPedidas(pedidos, sessao).length, 2000);
});

test('ordenarTrecho: números como texto valem; invertido é desinvertido; inválido é null', () => {
  assert.deepEqual(ordenarTrecho(10, 20), { ini: 10, fim: 20 });
  assert.deepEqual(ordenarTrecho('20', '10'), { ini: 10, fim: 20 });
  assert.deepEqual(ordenarTrecho(5, 5), { ini: 5, fim: 5 });
  assert.equal(ordenarTrecho('a', 10), null);
  assert.equal(ordenarTrecho(10, undefined), null);
  assert.equal(ordenarTrecho(Infinity, 10), null);
});

test('limitesParaApagar: folga de 0,05 s nas pontas', () => {
  const { de, ate } = limitesParaApagar({ ini: 10, fim: 20 });
  assert.ok(Math.abs(de - 9.95) < 1e-9);
  assert.ok(Math.abs(ate - 20.05) < 1e-9);
});
