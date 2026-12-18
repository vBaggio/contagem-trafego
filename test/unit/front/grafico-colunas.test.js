import { test } from 'node:test';
import assert from 'node:assert/strict';
import { importarFront } from './helpers.js';

const { graficoColunas, escalaEixo } = await importarFront('lib/grafico-colunas.js');

const grupos = [
  { id: 'leves', nome: 'Leves', cor: 'var(--leves)' },
  { id: 'pes', nome: 'Pesados', cor: 'var(--cam)' },
];
const faixas = [
  { rotulo: '07:00', titulo: '07:00 – 07:15', grupos: { leves: 8, pes: 2 }, total: 10 },
  { rotulo: '07:15', titulo: '07:15 – 07:30', grupos: { leves: 20, pes: 0 }, total: 20 },
];

test('escalaEixo: topo e passo redondos', () => {
  assert.deepEqual(escalaEixo(0), { topo: 10, passo: 5 });
  assert.deepEqual(escalaEixo(97), { topo: 100, passo: 25 });
  assert.deepEqual(escalaEixo(23), { topo: 30, passo: 10 });
});

test('graficoColunas: uma coluna focável com dica para cada faixa, pico e média', () => {
  const svg = graficoColunas({
    faixas,
    grupos,
    pico: { a: 1, b: 1, rotulo: 'Hora pico 07:15 · 20' },
    media: 15,
    descricao: 'Volume por faixa',
  });
  assert.match(svg, /^<svg /);
  assert.equal(svg.match(/class="coluna"/g).length, 2);
  assert.equal(svg.match(/tabindex="0"/g).length, 2);
  assert.match(svg, /<title>07:00 – 07:15: 10 \(Leves 8, Pesados 2\)<\/title>/);
  assert.match(svg, /07:15 – 07:30 \(hora pico\): 20/);
  assert.match(svg, /class="faixa-pico"/);
  assert.match(svg, /stroke-dasharray/);
  assert.match(svg, /fill="var\(--cam\)"/);
});

test('graficoColunas: sem faixas não desenha nada e o texto é escapado', () => {
  assert.equal(graficoColunas({ faixas: [], grupos }), '');
  const svg = graficoColunas({
    faixas: [{ rotulo: '<b>', grupos: { leves: 1 }, total: 1 }],
    grupos: [{ id: 'leves', nome: '"x"', cor: 'var(--leves)' }],
    pico: { a: 0, b: 0, rotulo: '<script>' },
  });
  assert.ok(!svg.includes('<script>'));
  assert.ok(!svg.includes('<b>'));
  assert.match(svg, /&lt;script&gt;/);
});
