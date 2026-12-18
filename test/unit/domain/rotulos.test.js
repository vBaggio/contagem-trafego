import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizarCodigo,
  ordenarOrigens,
  ordenarMovimentos,
  descricaoMov,
  rotuloMov,
  rotuloOrigem,
  rotuloDestino,
  compararCodigo,
} from '../../../src/domain/rotulos.js';

test('normalizarCodigo: maiúsculas, sem espaços, null vira vazio', () => {
  assert.equal(normalizarCodigo('  a b '), 'AB');
  assert.equal(normalizarCodigo('1a'), '1A');
  assert.equal(normalizarCodigo(null), '');
  assert.equal(normalizarCodigo(undefined), '');
  assert.equal(normalizarCodigo(12), '12');
});

test('ordenarOrigens: ordem natural (1, 2, 10) e ordena a própria lista', () => {
  const l = [{ codigo: '10' }, { codigo: '2' }, { codigo: '1' }];
  const r = ordenarOrigens(l);
  assert.equal(r, l);
  assert.deepEqual(
    l.map(o => o.codigo),
    ['1', '2', '10'],
  );
});

test('ordenarMovimentos: por origem (natural) e depois por destino', () => {
  const l = [
    { origem_codigo: '10', destino: 'A' },
    { origem_codigo: '2', destino: 'B' },
    { origem_codigo: '2', destino: 'A' },
    { origem_codigo: '1', destino: 'C' },
  ];
  ordenarMovimentos(l);
  assert.deepEqual(
    l.map(m => m.origem_codigo + m.destino),
    ['1C', '2A', '2B', '10A'],
  );
});

test('compararCodigo ignora maiúsculas e aceita vazios', () => {
  assert.equal(compararCodigo('a', 'A'), 0);
  assert.ok(compararCodigo(null, 'A') < 0);
});

test('rótulos: descrição só com o que foi preenchido', () => {
  assert.equal(descricaoMov({ origem_nome: 'Av. Norte', nome: 'Posto' }), 'Av. Norte → Posto');
  assert.equal(descricaoMov({ origem_nome: '', nome: 'Posto' }), 'Posto');
  assert.equal(descricaoMov({}), '');
  assert.equal(
    rotuloMov({ codigo: '1A', origem_nome: 'Av. Norte', nome: 'Posto' }),
    '1A (Av. Norte → Posto)',
  );
  assert.equal(rotuloMov({ codigo: '1A' }), '1A');
  assert.equal(rotuloOrigem({ codigo: '1', nome: 'Av. Norte' }), '1 – Av. Norte');
  assert.equal(rotuloOrigem({ codigo: '1', nome: '' }), '1');
  assert.equal(rotuloDestino('A', 'Posto'), 'A – Posto');
  assert.equal(rotuloDestino('A'), 'A');
});
