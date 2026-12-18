import { test } from 'node:test';
import assert from 'node:assert/strict';
import { importarFront } from './helpers.js';

const { camera, uniao, somaSegundos, resumirCameras } = await importarFront(
  'pages/projeto/cameras.js',
);
const { passoDoEixo } = await importarFront('pages/projeto/escala.js');

test('camera: DJI é drone, nome com data e hora é celular, o resto é câmera', () => {
  assert.equal(camera({ nome: 'DJI_0001.MP4', inicio_nome: null }), 'drone');
  assert.equal(camera({ nome: '20261016_163831.mp4', inicio_nome: 123 }), 'celular');
  assert.equal(camera({ nome: 'video.mp4', inicio_nome: null }), 'camera');
});

test('uniao: junta trechos que se tocam (tolerância de 1,5 s)', () => {
  assert.deepEqual(
    uniao([
      [5000, 9000],
      [0, 4000],
      [10000, 12000],
      [20000, 21000],
    ]),
    [
      [0, 12000],
      [20000, 21000],
    ],
  );
  assert.deepEqual(uniao([{ inicio: 0, fim: 100 }]), [[0, 100]]);
});

test('somaSegundos: soma de trechos em ms, em segundos', () => {
  assert.equal(
    somaSegundos([
      [0, 2000],
      [5000, 6000],
    ]),
    3,
  );
});

test('resumirCameras: tipos, sobreposição entre câmeras e buracos sem vídeo', () => {
  const resumo = resumirCameras([
    { nome: 'DJI_0001.MP4', inicio: 0, fim: 600000 },
    { nome: 'DJI_0002.MP4', inicio: 600500, fim: 1200000 },
    { nome: 'cel.mp4', inicio_nome: 1, inicio: 300000, fim: 900000 },
    { nome: 'DJI_0003.MP4', inicio: 1500000, fim: 1800000 },
  ]);
  assert.equal(resumo.t0, 0);
  assert.equal(resumo.t1, 1800000);
  assert.deepEqual(resumo.tipos, ['drone', 'celular']);
  assert.deepEqual(resumo.sobreposicao, [[300000, 900000]]);
  assert.deepEqual(resumo.semVideo, [[1200000, 1500000]]);
});

test('passoDoEixo: menor passo que deixa até o máximo de marcas', () => {
  assert.equal(passoDoEixo(8 * 60000, 10), 60000);
  assert.equal(passoDoEixo(30 * 60000, 10), 300000);
  assert.equal(passoDoEixo(60 * 3600000, 10), 3600000);
});
