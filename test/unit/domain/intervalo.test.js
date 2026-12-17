import test from 'node:test';
import assert from 'node:assert/strict';

import { acharChoque, limitesDoVideo, recortarTrecho } from '../../../src/domain/intervalo.js';

const H = (h, m = 0, s = 0) => Date.UTC(2026, 9, 16, h, m, s);

// Vídeo de 10 min que começou às 10:00:00
const video = { duracao: 600, inicio: H(10), periodo: null };

test('limitesDoVideo: sem período vale o vídeo inteiro', () => {
  assert.deepEqual(limitesDoVideo(video), { inicial: 0, final: 600 });
  assert.deepEqual(limitesDoVideo({ ...video, duracao: null }), { inicial: 0, final: 0 });
});

test('limitesDoVideo: com período vale só a parte dentro dele', () => {
  const periodo = { i: H(10, 2), f: H(10, 8) };
  assert.deepEqual(limitesDoVideo({ ...video, periodo }), { inicial: 120, final: 480 });

  // período começa antes e termina depois do vídeo: o vídeo inteiro
  const largo = { i: H(9), f: H(11) };
  assert.deepEqual(limitesDoVideo({ ...video, periodo: largo }), { inicial: 0, final: 600 });
});

test('recortarTrecho: ini e fim dentro do vídeo ficam como pedidos', () => {
  assert.deepEqual(recortarTrecho(video, 10, 100), { ini: 10, fim: 100 });
  assert.deepEqual(recortarTrecho(video, '10', '100'), { ini: 10, fim: 100 });
});

test('recortarTrecho: sem fim vale até o fim do vídeo; sem ini, desde o começo', () => {
  assert.deepEqual(recortarTrecho(video, 30), { ini: 30, fim: 600 });
  assert.deepEqual(recortarTrecho(video, undefined, null), { ini: 0, fim: 600 });
  assert.deepEqual(recortarTrecho(video, 'abc', 'xyz'), { ini: 0, fim: 600 });
});

test('recortarTrecho: pontas fora do vídeo são recortadas', () => {
  assert.deepEqual(recortarTrecho(video, -50, 99999), { ini: 0, fim: 600 });
});

test('recortarTrecho: menos de 1 segundo é recusado (1 s exato vale)', () => {
  assert.deepEqual(recortarTrecho(video, 10, 10.5), {
    erro: 'Escolha um trecho de pelo menos 1 segundo',
  });
  assert.deepEqual(recortarTrecho(video, 10, 11), { ini: 10, fim: 11 });
  assert.deepEqual(recortarTrecho({ ...video, duracao: 0 }, 0, 100), {
    erro: 'Escolha um trecho de pelo menos 1 segundo',
  });
});

test('recortarTrecho: com período, recorta ao período', () => {
  const periodo = { i: H(10, 2), f: H(10, 8) }; // 120 s a 480 s do vídeo
  const comPeriodo = { ...video, periodo };

  assert.deepEqual(recortarTrecho(comPeriodo, 0, 600), { ini: 120, fim: 480 });
  assert.deepEqual(recortarTrecho(comPeriodo, 200, 300), { ini: 200, fim: 300 });
});

test('recortarTrecho: trecho fora do período é recusado, com 0,5 s de tolerância', () => {
  const comPeriodo = { ...video, periodo: { i: H(10, 2), f: H(10, 8) } };
  const texto = '10:02:00 a 10:08:00';

  const antes = recortarTrecho(comPeriodo, 0, 100);
  assert.match(
    antes.erro,
    new RegExp(`^Esse trecho fica fora do período da contagem \\(${texto}\\)`),
  );
  const depois = recortarTrecho(comPeriodo, 500, 600);
  assert.ok('erro' in depois);

  // encosta 0,4 s dentro do período: ainda é recusado; passando de 0,5 s, vale
  assert.ok('erro' in recortarTrecho(comPeriodo, 0, 120.4));
  assert.deepEqual(recortarTrecho(comPeriodo, 0, 122), { ini: 120, fim: 122 });
});

test('recortarTrecho: vídeo inteiro fora do período é recusado com outra mensagem', () => {
  const comPeriodo = { ...video, periodo: { i: H(11), f: H(12) } };
  assert.deepEqual(recortarTrecho(comPeriodo, 0, 600), {
    erro: 'Este vídeo está fora do período da contagem (11:00:00 a 12:00:00)',
  });
});

test('acharChoque: devolve o primeiro rascunho que cruza; só encostar não cruza', () => {
  const rascunhos = [
    { i: 100, f: 200, pessoa: 'Ana' },
    { i: 300, f: 400, pessoa: 'Bia' },
  ];

  assert.equal(acharChoque(rascunhos, 150, 350).pessoa, 'Ana');
  assert.equal(acharChoque(rascunhos, 250, 350).pessoa, 'Bia');
  assert.equal(acharChoque(rascunhos, 200, 300), undefined);
  assert.equal(acharChoque(rascunhos, 0, 100), undefined);
  assert.equal(acharChoque([], 0, 1000), undefined);
});
