import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  TIPOS,
  categoriaValida,
  zeros,
  somar,
  gruposDe,
  totalDe,
  nomeCategoria,
} from '../../../src/domain/categorias.js';

test('categoriaValida: só aceita categorias do tipo do movimento', () => {
  assert.equal(categoriaValida('veic', 'leves'), true);
  assert.equal(categoriaValida('veic', 'moto'), true);
  assert.equal(categoriaValida('veic', 'pedAdulto'), false);
  assert.equal(categoriaValida('ped', 'pedAdulto'), true);
  assert.equal(categoriaValida('ped', 'leves'), false);
  assert.equal(categoriaValida('xyz', 'leves'), false);
  assert.equal(categoriaValida('veic', undefined), false);
});

test('veículos: total geral = leves + pesados (caminhão, ônibus, carreta); motos ficam de fora', () => {
  const s = somar('veic', { leves: 10, cam: 2, oni: 1, car: 1, moto: 5 });
  assert.deepEqual(s, { leves: 10, pesados: 4, motos: 5, geral: 14 });
});

test('veículos: categorias ausentes valem zero', () => {
  assert.deepEqual(somar('veic', {}), { leves: 0, pesados: 0, motos: 0, geral: 0 });
});

test('pedestres e ciclistas: geral = pedestres + ciclistas', () => {
  const s = somar('ped', {
    pedAdulto: 3,
    pedPne: 1,
    pedIdoso: 1,
    pedCrianca: 1,
    cicMontado: 2,
    cicTrab: 1,
  });
  assert.deepEqual(s, { ped: 6, cic: 3, geral: 9 });
});

test('zeros devolve todas as categorias do tipo com 0', () => {
  assert.deepEqual(zeros('veic'), { leves: 0, cam: 0, oni: 0, car: 0, moto: 0 });
  assert.equal(Object.keys(zeros('ped')).length, 8);
});

test('nomeCategoria: pedestres/ciclistas levam o grupo; veículos só o nome', () => {
  const ped = TIPOS.ped.categorias.find(c => c.id === 'pedAdulto');
  const cic = TIPOS.ped.categorias.find(c => c.id === 'cicEmpurr');
  assert.equal(nomeCategoria('ped', ped), 'Pedestre Adulto');
  assert.equal(nomeCategoria('ped', cic), 'Ciclista Empurrando');
  assert.equal(nomeCategoria('veic', TIPOS.veic.categorias[1]), 'Caminhão');
});

test('teclas: cada categoria de um tipo tem tecla própria', () => {
  for (const T of Object.values(TIPOS)) {
    const codes = T.categorias.map(c => c.code);
    assert.equal(new Set(codes).size, codes.length);
  }
});

test('gruposDe e totalDe: motos só entram no total se pedido (regra num lugar só)', () => {
  const cont = { leves: 10, cam: 2, oni: 1, car: 1, moto: 5 };
  assert.deepEqual(gruposDe('veic', cont), { leves: 10, pes: 4, moto: 0 });
  assert.deepEqual(gruposDe('veic', cont, { comMotos: true }), { leves: 10, pes: 4, moto: 5 });
  assert.equal(totalDe('veic', cont), 14);
  assert.equal(totalDe('veic', cont, { comMotos: true }), 19);
  assert.equal(totalDe('ped', { pedAdulto: 3, cicMontado: 2 }, { comMotos: true }), 5);
});
