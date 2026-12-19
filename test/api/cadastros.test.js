// Origens (número) e movimentos (origem → destino, letra): cadastro, edição e exclusão.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  criarAmbiente,
  montarCenario,
  iniciarSessao,
  contar,
  cobrir,
  salvar,
} from '../helpers/ambiente.js';

let amb;
before(async () => {
  amb = await criarAmbiente();
});
after(async () => {
  await amb.fechar();
});

const dados = async c => (await amb.get('/api/projetos/' + c.projetoId, c.ana)).corpo;
const eventos = async c =>
  (await amb.get(`/api/projetos/${c.projetoId}/painel?eventos=100`, c.ana)).corpo.eventos.map(
    e => e.texto,
  );

test('POST origem: valida código e tipo, normaliza o código e recusa repetida', async () => {
  const c = await montarCenario(amb, { videos: false });
  const url = `/api/projetos/${c.projetoId}/origens`;
  assert.equal((await amb.post(url, null, { codigo: '3', tipo: 'veic' })).status, 401);
  let r = await amb.post(url, c.ana, { codigo: '  ', tipo: 'veic' });
  assert.equal(r.status, 400);
  assert.equal(r.corpo.erro, 'Informe o número da origem (ex.: 1)');
  r = await amb.post(url, c.ana, { codigo: '3', tipo: 'bike' });
  assert.equal(r.status, 400);
  assert.equal(r.corpo.erro, 'Tipo inválido');
  r = await amb.post(url, c.ana, { codigo: ' a b ', tipo: 'ped', nome: '  Rua   do Meio ' });
  assert.equal(r.status, 200);
  assert.equal(r.corpo.codigo, 'AB');
  const o = (await dados(c)).origens.find(x => x.codigo === 'AB');
  assert.deepEqual([o.nome, o.tipo, o.ordem], ['Rua do Meio', 'ped', 3]); // já existiam as origens 1 e 2
  r = await amb.post(url, c.ana, { codigo: '1', tipo: 'veic' });
  assert.equal(r.status, 409);
  assert.equal(r.corpo.erro, 'Já existe a origem 1');
  assert.ok((await eventos(c)).includes('cadastrou a origem AB – Rua do Meio'));
});

test('POST movimento: destino vira maiúsculo, o código é origem+destino, o tipo acompanha a origem', async () => {
  const c = await montarCenario(amb, { videos: false });
  const url = `/api/origens/${c.origens.o2}/movimentos`;
  let r = await amb.post(url, c.ana, { destino: ' ' });
  assert.equal(r.status, 400);
  assert.equal(r.corpo.erro, 'Informe a letra do destino (ex.: A)');
  r = await amb.post(url, c.ana, { destino: 'c', nome: 'Escola' });
  assert.equal(r.status, 200);
  assert.equal(r.corpo.codigo, '2C');
  const m = (await dados(c)).movimentos.find(x => x.codigo === '2C');
  assert.deepEqual([m.destino, m.nome, m.tipo, m.origem_codigo], ['C', 'Escola', 'ped', '2']);
  r = await amb.post(url, c.ana, { destino: 'A' }); // 2A já existe no cenário
  assert.equal(r.status, 409);
  assert.equal(r.corpo.erro, 'A origem 2 já tem o destino A');
  assert.equal(
    (await amb.post('/api/origens/99999/movimentos', c.ana, { destino: 'A' })).status,
    404,
  );
});

test('destino único por origem, mas o mesmo destino pode existir em outras origens', async () => {
  const c = await montarCenario(amb, { videos: false });
  const d = await dados(c);
  assert.equal(d.movimentos.filter(m => m.destino === 'A').length, 2); // 1A e 2A
  const r = await amb.post(`/api/origens/${c.origens.o1}/movimentos`, c.ana, { destino: 'B' });
  assert.equal(r.status, 409);
});

test('PUT origem: o código novo propaga para o código dos movimentos (1A → 7A)', async () => {
  const c = await montarCenario(amb, { videos: false });
  const r = await amb.put('/api/origens/' + c.origens.o1, c.ana, { codigo: '7' });
  assert.equal(r.status, 200);
  const d = await dados(c);
  assert.deepEqual(
    d.movimentos.map(m => m.codigo),
    ['2A', '7A', '7B'],
  );
  assert.deepEqual(
    d.movimentos.filter(m => m.origem_codigo === '7').map(m => m.destino),
    ['A', 'B'],
  );
  assert.ok((await eventos(c)).includes('editou a origem 7 – Av. Norte'));
});

test('PUT origem: código vazio → 400; código de outra origem → 409 sem mudar nada', async () => {
  const c = await montarCenario(amb, { videos: false });
  let r = await amb.put('/api/origens/' + c.origens.o1, c.ana, { codigo: ' ' });
  assert.equal(r.status, 400);
  assert.equal(r.corpo.erro, 'O número da origem não pode ficar vazio');
  r = await amb.put('/api/origens/' + c.origens.o1, c.ana, { codigo: '2' });
  assert.equal(r.status, 409);
  assert.equal(r.corpo.erro, 'Já existe a origem 2 (ou um movimento com o mesmo código)');
  assert.deepEqual(
    (await dados(c)).movimentos.map(m => m.codigo),
    ['1A', '1B', '2A'],
  );
  assert.equal((await amb.put('/api/origens/99999', c.ana, { nome: 'x' })).status, 404);
});

test('PUT origem: o tipo muda sem contagens (e os movimentos acompanham); tipo inválido → 400', async () => {
  const c = await montarCenario(amb, { videos: false });
  let r = await amb.put('/api/origens/' + c.origens.o1, c.ana, { tipo: 'xyz' });
  assert.equal(r.status, 400);
  assert.equal(r.corpo.erro, 'Tipo inválido');
  r = await amb.put('/api/origens/' + c.origens.o1, c.ana, { tipo: 'ped' });
  assert.equal(r.status, 200);
  const d = await dados(c);
  assert.deepEqual(
    d.movimentos.filter(m => m.origem_codigo === '1').map(m => m.tipo),
    ['ped', 'ped'],
  );
  assert.equal(d.origens.find(o => o.codigo === '1').tipo, 'ped');
});

test('PUT origem: o tipo não muda quando já há contagens', async () => {
  const c = await montarCenario(amb);
  const s = await iniciarSessao(amb, c, { ini: 0, fim: 100 });
  await contar(amb, s, 10);
  await cobrir(amb, s, [[0, 100]]);
  await salvar(amb, s);
  const r = await amb.put('/api/origens/' + c.origens.o1, c.ana, { tipo: 'ped' });
  assert.equal(r.status, 409);
  assert.equal(r.corpo.erro, 'Esta origem já tem contagens; o tipo não pode mudar');
  // renomear (sem mudar o tipo) continua permitido
  assert.equal(
    (await amb.put('/api/origens/' + c.origens.o1, c.ana, { nome: 'Nova descrição', tipo: 'veic' }))
      .status,
    200,
  );
});

test('PUT movimento: troca de destino recalcula o código; destino repetido → 409; vazio → 400', async () => {
  const c = await montarCenario(amb, { videos: false });
  let r = await amb.put('/api/movimentos/' + c.movs.m1A, c.ana, { destino: 'b' });
  assert.equal(r.status, 409);
  assert.equal(r.corpo.erro, 'A origem 1 já tem o destino B');
  r = await amb.put('/api/movimentos/' + c.movs.m1A, c.ana, { destino: ' ' });
  assert.equal(r.status, 400);
  assert.equal(r.corpo.erro, 'A letra do destino não pode ficar vazia');
  r = await amb.put('/api/movimentos/' + c.movs.m1A, c.ana, { destino: 'z', nome: 'Hospital' });
  assert.equal(r.status, 200);
  const m = (await dados(c)).movimentos.find(x => x.id === c.movs.m1A);
  assert.deepEqual([m.codigo, m.destino, m.nome], ['1Z', 'Z', 'Hospital']);
  // mesmo destino do próprio movimento não conflita
  assert.equal(
    (await amb.put('/api/movimentos/' + c.movs.m1A, c.ana, { destino: 'Z' })).status,
    200,
  );
  assert.equal((await amb.put('/api/movimentos/99999', c.ana, { nome: 'x' })).status, 404);
});

test('excluir movimento com contagens → 409 com {contagens}; com ?forcar=1 apaga movimento e sessões', async () => {
  const c = await montarCenario(amb);
  const s = await iniciarSessao(amb, c, { ini: 0, fim: 100 });
  await contar(amb, s, 10);
  await contar(amb, s, 20, 'cam');
  await cobrir(amb, s, [[0, 100]]);
  await salvar(amb, s);
  let r = await amb.del('/api/movimentos/' + c.movs.m1A, c.ana);
  assert.equal(r.status, 409);
  assert.deepEqual(r.corpo, { erro: 'O movimento 1A tem 2 itens contados', contagens: 2 });
  r = await amb.del('/api/movimentos/' + c.movs.m1A + '?forcar=1', c.ana);
  assert.equal(r.status, 200);
  assert.equal(
    amb.db.prepare('SELECT COUNT(*) n FROM sessoes WHERE movimento_id = ?').get(c.movs.m1A).n,
    0,
  );
  assert.equal(
    amb.db.prepare('SELECT COUNT(*) n FROM contagens WHERE sessao_id = ?').get(s.id).n,
    0,
  );
  assert.equal(
    amb.db.prepare('SELECT COUNT(*) n FROM movimentos WHERE id = ?').get(c.movs.m1A).n,
    0,
  );
  assert.ok(
    (await eventos(c)).includes('excluiu o movimento 1A (Av. Norte → Posto) (1 contagem, 2 itens)'),
  );
});

test('excluir movimento sem contagens (ou só com itens desfeitos/descartados) não pede confirmação', async () => {
  const c = await montarCenario(amb);
  // rascunho com um item desfeito: nada ativo
  const s = await iniciarSessao(amb, c, { mov: 'm1B', ini: 0, fim: 100 });
  const item = await contar(amb, s, 10);
  assert.equal(item.status, 200);
  const idItem = amb.db.prepare('SELECT id FROM contagens WHERE sessao_id = ?').get(s.id).id;
  await amb.del('/api/contagens/' + idItem, c.ana);
  assert.equal((await amb.del('/api/movimentos/' + c.movs.m1B, c.ana)).status, 200);
});

test('excluir origem com contagens → 409 com {contagens}; ?forcar=1 apaga origem, movimentos e sessões', async () => {
  const c = await montarCenario(amb);
  const s = await iniciarSessao(amb, c, { mov: 'm1A', ini: 0, fim: 100 });
  await contar(amb, s, 10);
  await cobrir(amb, s, [[0, 100]]);
  await salvar(amb, s);
  const s2 = await iniciarSessao(amb, c, { mov: 'm1B', ini: 0, fim: 100 }); // rascunho também conta
  await contar(amb, s2, 11);
  let r = await amb.del('/api/origens/' + c.origens.o1, c.ana);
  assert.equal(r.status, 409);
  assert.deepEqual(r.corpo, {
    erro: 'A origem 1 tem 2 itens contados nos seus destinos',
    contagens: 2,
  });
  r = await amb.del('/api/origens/' + c.origens.o1 + '?forcar=1', c.ana);
  assert.equal(r.status, 200);
  const d = await dados(c);
  assert.deepEqual(
    d.origens.map(o => o.codigo),
    ['2'],
  );
  assert.deepEqual(
    d.movimentos.map(m => m.codigo),
    ['2A'],
  );
  assert.equal(
    amb.db.prepare('SELECT COUNT(*) n FROM sessoes WHERE projeto_id = ?').get(c.projetoId).n,
    0,
  );
  assert.equal(
    amb.db.prepare('SELECT COUNT(*) n FROM presencas WHERE sessao_id IN (?, ?)').get(s.id, s2.id).n,
    0,
  );
  assert.ok((await eventos(c)).includes('excluiu a origem 1 (2 contagens, 2 itens)'));
});

test('excluir origem sem contagens apaga também os movimentos dela', async () => {
  const c = await montarCenario(amb, { videos: false });
  const r = await amb.del('/api/origens/' + c.origens.o2, c.ana);
  assert.equal(r.status, 200);
  assert.deepEqual(
    (await dados(c)).movimentos.map(m => m.codigo),
    ['1A', '1B'],
  );
});
