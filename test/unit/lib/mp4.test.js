import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readMp4Metadata } from '../../../src/lib/mp4.js';
import { criarMp4 } from '../../helpers/mp4.js';

let pasta;
before(() => {
  pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'contagem-mp4-'));
});
after(() => {
  fs.rmSync(pasta, { recursive: true, force: true });
});

const T = Date.UTC(2026, 9, 16, 16, 37, 26);
let n = 0;
function ler(opcoes) {
  const arq = path.join(pasta, 'f' + n++ + '.mp4');
  fs.writeFileSync(arq, criarMp4(opcoes));
  return readMp4Metadata(arq);
}

test('mvhd versão 0 com moov no fim: duração, codec, resolução e criação contada desde 1904', () => {
  const r = ler({ duracao: 546, criacao: T, formato: 'avc1', largura: 3840, altura: 2160 });
  assert.deepEqual(r, { duracao: 546, codec: 'h264', largura: 3840, altura: 2160, criacao: T });
});

test('mvhd versão 1 (campos de 64 bits)', () => {
  const r = ler({ versao: 1, duracao: 120.5, escala: 600, criacao: T });
  assert.equal(r.duracao, 120.5);
  assert.equal(r.criacao, T);
});

test('criação já contada desde 1970 (valor menor que 1904→1970) é aceita como está', () => {
  const r = ler({ duracao: 5, criacao: T, contarDe1904: false });
  assert.equal(r.criacao, T);
});

test('criação zero (não gravada) vira null', () => {
  assert.equal(ler({ duracao: 5, criacao: null }).criacao, null);
});

test('hvc1 e hev1 viram hevc; formato desconhecido fica como está', () => {
  assert.equal(ler({ formato: 'hvc1' }).codec, 'hevc');
  assert.equal(ler({ formato: 'hev1' }).codec, 'hevc');
  assert.equal(ler({ formato: 'zzzz' }).codec, 'zzzz');
});

test('moov antes do mdat também é lido', () => {
  const r = ler({ moovNoFim: false, duracao: 33, criacao: T });
  assert.equal(r.duracao, 33);
  assert.equal(r.criacao, T);
});

test('átomo moov com tamanho de 64 bits', () => {
  const r = ler({ tamanho64: true, duracao: 77, criacao: T, formato: 'hvc1' });
  assert.equal(r.duracao, 77);
  assert.equal(r.codec, 'hevc');
});

test('codec e resolução vêm da trilha de vídeo mesmo com trilha de áudio antes', () => {
  const r = ler({ trilhaAntes: true, formato: 'avc1', largura: 1280, altura: 720 });
  assert.equal(r.codec, 'h264');
  assert.equal(r.largura, 1280);
  assert.equal(r.altura, 720);
});

test('arquivo sem moov lança erro mencionando o índice (moov)', () => {
  assert.throws(() => ler({ semMoov: true }), /moov/);
});

test('arquivo vazio lança erro de moov', () => {
  const arq = path.join(pasta, 'vazio.mp4');
  fs.writeFileSync(arq, Buffer.alloc(0));
  assert.throws(() => readMp4Metadata(arq), /moov/);
});
