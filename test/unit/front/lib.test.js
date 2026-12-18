import { test } from 'node:test';
import assert from 'node:assert/strict';
import { importarFront } from './helpers.js';

const { esc } = await importarFront('lib/dom.js');
const { iniciais, corPessoa, definirOrdemCores, PALETA } = await importarFront('lib/person.js');
const { ic } = await importarFront('lib/icons.js');
const { STATUS_SESSAO } = await importarFront('lib/status.js');

test('esc: escapa o que quebraria o HTML', () => {
  assert.equal(esc('<a href="x">&\'</a>'), '&lt;a href=&quot;x&quot;&gt;&amp;&#39;&lt;/a&gt;');
  assert.equal(esc(null), '');
  assert.equal(esc(12), '12');
});

test('iniciais: até duas letras maiúsculas', () => {
  assert.equal(iniciais('maria da silva'), 'MD');
  assert.equal(iniciais('  joão '), 'J');
});

test('corPessoa: pela ordem de cadastro, ou pelo nome enquanto não carregou', () => {
  definirOrdemCores({ Ana: 0, Bia: 13 });
  assert.equal(corPessoa('Ana'), PALETA[0]);
  assert.equal(corPessoa('Bia'), PALETA[13 % PALETA.length]);
  assert.equal(corPessoa('Novo'), corPessoa('Novo'));
  assert.ok(PALETA.includes(corPessoa('Novo')));
});

test('ic: ícone conhecido vira svg, desconhecido some', () => {
  assert.match(ic('lixeira', 20), /^<svg class="ic" width="20" height="20"/);
  assert.equal(ic('nao-existe'), '');
});

test('STATUS_SESSAO: rótulo para cada situação', () => {
  assert.equal(STATUS_SESSAO.andamento.rotulo, 'Em andamento');
  assert.deepEqual(Object.keys(STATUS_SESSAO), ['andamento', 'salva', 'descartada']);
});
