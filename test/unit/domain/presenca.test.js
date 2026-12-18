import test from 'node:test';
import assert from 'node:assert/strict';

import { conferirAcaoDeOutraPessoa, conferirTomadaDeJanela } from '../../../src/domain/presenca.js';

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

const base = {
  acao: 'descartar',
  dono: 'Ana',
  donoId: 1,
  pessoaId: 1,
  abertaPor: null,
  confirmou: false,
};

test('ação em contagem de outra pessoa: a própria contagem não tem condição', () => {
  assert.equal(conferirAcaoDeOutraPessoa(base), null);
  assert.equal(conferirAcaoDeOutraPessoa({ ...base, abertaPor: 'Beto' }), null);
});

test('ação em contagem de outra pessoa: aberta agora por alguém é recusada, mesmo confirmando', () => {
  const situacao = { ...base, pessoaId: 2, abertaPor: 'Ana', confirmou: true };

  assert.deepEqual(conferirAcaoDeOutraPessoa(situacao), {
    mensagem: 'Ana está com esta contagem aberta agora',
  });
});

test('ação em contagem de outra pessoa: pede confirmação, citando a ação', () => {
  const situacao = { ...base, pessoaId: 2 };

  assert.deepEqual(conferirAcaoDeOutraPessoa(situacao), {
    mensagem: 'Esta contagem é de Ana. Confirme para descartar mesmo assim.',
    extra: { de_outra_pessoa: true },
  });
  assert.equal(
    conferirAcaoDeOutraPessoa({ ...situacao, acao: 'salvar' }).mensagem,
    'Esta contagem é de Ana. Confirme para salvar mesmo assim.',
  );
  assert.equal(conferirAcaoDeOutraPessoa({ ...situacao, confirmou: true }), null);
});
