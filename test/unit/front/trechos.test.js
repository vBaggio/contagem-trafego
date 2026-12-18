import { test } from 'node:test';
import assert from 'node:assert/strict';
import { importarFront } from './helpers.js';

const { recortar, somaTrechos, lerHora, maiorLivre } =
  await importarFront('pages/contar/trechos.js');

test('recortar: limita ao intervalo e descarta o que fica vazio', () => {
  assert.deepEqual(
    recortar(
      [
        [0, 10],
        [20, 30],
        [50, 60],
      ],
      5,
      25,
    ),
    [
      [5, 10],
      [20, 25],
    ],
  );
});

test('somaTrechos: soma as durações', () => {
  assert.equal(
    somaTrechos([
      [0, 10],
      [20, 25],
    ]),
    15,
  );
  assert.equal(somaTrechos([]), 0);
});

test('lerHora: hh:mm:ss no mesmo dia da referência (relógio do local em UTC)', () => {
  const referencia = Date.UTC(2026, 9, 16, 8, 0, 0);
  assert.equal(lerHora('16:37:05', referencia), Date.UTC(2026, 9, 16, 16, 37, 5));
  assert.equal(lerHora('16:37', referencia), Date.UTC(2026, 9, 16, 16, 37, 0));
});

test('maiorLivre: o maior pedaço sem bloqueio (mínimo 1 s) ou null', () => {
  assert.deepEqual(
    maiorLivre(
      [
        [10, 20],
        [90, 100],
      ],
      0,
      100,
    ),
    [20, 90],
  );
  assert.equal(maiorLivre([[0, 100]], 0, 100), null);
  assert.equal(maiorLivre([[0.5, 100]], 0, 100), null);
});
