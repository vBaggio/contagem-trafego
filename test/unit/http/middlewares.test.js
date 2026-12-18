import test from 'node:test';
import assert from 'node:assert/strict';

import { errorHandler } from '../../../src/http/middlewares.js';
import { ConflictError, InternalError } from '../../../src/http/errors.js';

// Resposta falsa que guarda o status e o corpo; o console.error é silenciado e capturado
function responder(erro) {
  const logs = [];
  const original = console.error;
  console.error = (...args) => logs.push(args);

  try {
    const res = {
      status(codigo) {
        this.codigo = codigo;
        return this;
      },
      json(corpo) {
        this.corpo = corpo;
        return this;
      },
    };
    errorHandler(erro, {}, res, () => {});

    return { res, logs };
  } finally {
    console.error = original;
  }
}

test('erro inesperado (500): o cliente recebe mensagem genérica e o detalhe vai só para o log', () => {
  const erro = new Error('SQLITE_ERROR: no such table: segredo (C:\\dados\\contagem.db)');
  const { res, logs } = responder(erro);

  assert.equal(res.codigo, 500);
  assert.match(res.corpo.erro, /^Erro interno no servidor/);
  assert.doesNotMatch(JSON.stringify(res.corpo), /SQLITE|segredo|contagem\.db/);
  assert.equal(logs[0][0], erro);
});

test('InternalError mantém a própria mensagem (escrita para ser mostrada)', () => {
  const { res } = responder(new InternalError('Não consegui abrir a janela de pastas'));

  assert.equal(res.codigo, 500);
  assert.equal(res.corpo.erro, 'Não consegui abrir a janela de pastas');
});

test('erro de domínio (4xx): mensagem e campos extras seguem para o cliente', () => {
  const { res, logs } = responder(new ConflictError('Já existe', { campo: 1 }));

  assert.equal(res.codigo, 409);
  assert.deepEqual(res.corpo, { erro: 'Já existe', campo: 1 });
  assert.equal(logs.length, 0);
});
