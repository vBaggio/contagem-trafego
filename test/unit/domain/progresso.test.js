import test from 'node:test';
import assert from 'node:assert/strict';

import { contarSituacao, estaCompleto, estaParcial } from '../../../src/domain/progresso.js';

test('estaCompleto: de 99,5% para cima', () => {
  assert.equal(estaCompleto(1), true);
  assert.equal(estaCompleto(0.995), true);
  assert.equal(estaCompleto(0.994), false);
});

test('estaParcial: entre 0,5% e 99,5%, sem os extremos', () => {
  assert.equal(estaParcial(0.5), true);
  assert.equal(estaParcial(0.006), true);
  assert.equal(estaParcial(0.005), false);
  assert.equal(estaParcial(0), false);
  assert.equal(estaParcial(0.995), false);
});

test('contarSituacao: conta feitos e parciais; os sem contagem não entram', () => {
  const movimentos = [{ cobertura: 1 }, { cobertura: 0.999 }, { cobertura: 0.4 }, { cobertura: 0 }];

  assert.deepEqual(contarSituacao(movimentos), { feitos: 2, parciais: 1 });
  assert.deepEqual(contarSituacao([]), { feitos: 0, parciais: 0 });
});
