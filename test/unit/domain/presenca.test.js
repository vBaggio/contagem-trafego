import test from 'node:test';
import assert from 'node:assert/strict';

import { conferirDescarte, conferirTomadaDeJanela } from '../../../src/domain/presenca.js';

test('tomar janela: outra pessoa nunca perde a janela (nem com forcar)', () => {
  const outra = { pessoa_id: 2, nome: 'Bia' };
  const esperado = {
    mensagem: 'Bia está com esta contagem aberta agora',
    extra: { outra_janela: true, aberta_por: 'Bia', mesma_pessoa: false },
  };

  assert.deepEqual(conferirTomadaDeJanela(outra, 1, false), esperado);
  assert.deepEqual(conferirTomadaDeJanela(outra, 1, true), esperado);
});

test('tomar janela: a mesma pessoa só troca de janela se confirmar', () => {
  const outra = { pessoa_id: 1, nome: 'Ana' };

  assert.deepEqual(conferirTomadaDeJanela(outra, 1, false), {
    mensagem: 'Esta contagem já está aberta em outra janela sua',
    extra: { outra_janela: true, mesma_pessoa: true },
  });
  assert.equal(conferirTomadaDeJanela(outra, 1, true), null);
  assert.equal(conferirTomadaDeJanela(outra, 1, 'sim'), null);
});

const base = { dono: 'Ana', donoId: 1, pessoaId: 1, abertaPorAlguem: false, confirmou: false };

test('descartar: a própria contagem não tem condição', () => {
  assert.equal(conferirDescarte(base), null);
  assert.equal(conferirDescarte({ ...base, abertaPorAlguem: true }), null);
});

test('descartar: contagem de outra pessoa aberta agora é recusada, mesmo confirmando', () => {
  const situacao = { ...base, pessoaId: 2, abertaPorAlguem: true, confirmou: true };

  assert.deepEqual(conferirDescarte(situacao), {
    mensagem: 'Ana está com esta contagem aberta agora',
  });
});

test('descartar: contagem de outra pessoa pede confirmação', () => {
  const situacao = { ...base, pessoaId: 2 };

  assert.deepEqual(conferirDescarte(situacao), {
    mensagem: 'Esta contagem é de Ana. Confirme para descartar mesmo assim.',
    extra: { de_outra_pessoa: true },
  });
  assert.equal(conferirDescarte({ ...situacao, confirmou: true }), null);
});
