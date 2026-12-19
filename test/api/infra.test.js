// Infraestrutura da API: identificação das pessoas, /api/servidor, prévia de pasta, erros e páginas.
import { test, before, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { criarAmbiente, PORTA_FALSA, H } from '../helpers/ambiente.js';
import { gravarMp4 } from '../helpers/mp4.js';
import { canPickFolder } from '../../src/lib/windows-folder-picker.js';

let amb;
before(async () => {
  amb = await criarAmbiente();
});
after(async () => {
  await amb.fechar();
});

test('POST /api/pessoas: nome muito curto ou vazio é recusado', async () => {
  let r = await amb.post('/api/pessoas', null, { nome: 'A' });
  assert.equal(r.status, 400);
  assert.deepEqual(r.corpo, { erro: 'Digite seu nome' });
  r = await amb.post('/api/pessoas', null, {});
  assert.equal(r.status, 400);
});

test('POST /api/pessoas: cria, normaliza espaços e devolve a mesma pessoa para o mesmo nome (sem diferenciar maiúsculas)', async () => {
  const a = await amb.post('/api/pessoas', null, { nome: '  Maria   Souza ' });
  assert.equal(a.status, 200);
  assert.equal(a.corpo.nome, 'Maria Souza');
  const b = await amb.post('/api/pessoas', null, { nome: 'maria souza' });
  assert.equal(b.corpo.id, a.corpo.id);
  assert.equal(b.corpo.nome, 'Maria Souza');
});

test('identificação: GET /api/pessoas/eu sem X-Pessoa ou com id desconhecido → 401', async () => {
  let r = await amb.get('/api/pessoas/eu');
  assert.equal(r.status, 401);
  assert.deepEqual(r.corpo, { erro: 'Identifique-se com seu nome antes de continuar' });
  r = await amb.get('/api/pessoas/eu', 99999);
  assert.equal(r.status, 401);
});

test('identificação: cabeçalho X-Pessoa e também pessoa_id no corpo', async () => {
  const p = await amb.pessoa('Carlos');
  const eu = await amb.get('/api/pessoas/eu', p);
  assert.deepEqual(eu.corpo, { id: p.id, nome: 'Carlos' });
  // sem cabeçalho, mas com pessoa_id no corpo
  const r = await amb.post('/api/projetos', null, { nome: 'Via corpo', pessoa_id: p.id });
  assert.equal(r.status, 200);
  const criador = amb.db
    .prepare('SELECT criado_por FROM projetos WHERE id = ?')
    .get(r.corpo.id).criado_por;
  assert.equal(criador, p.id);
  // sem nenhuma identificação
  assert.equal((await amb.post('/api/projetos', null, { nome: 'Sem pessoa' })).status, 401);
});

test('identificação: cada pedido atualiza visto_em e último IP da pessoa (relógio falso)', async () => {
  const p = await amb.pessoa('Diana');
  const vistoEm = () =>
    amb.db.prepare('SELECT visto_em, ultimo_ip FROM pessoas WHERE id = ?').get(p.id);
  amb.relogio.avancar(20_000);
  await amb.get('/api/pessoas/eu', p);
  assert.equal(vistoEm().visto_em, amb.relogio.t);
  assert.equal(vistoEm().ultimo_ip, '127.0.0.1');
});

test('identificação: pedidos seguidos não gravam de novo antes de 15 s', async () => {
  const p = await amb.pessoa('Dora');
  amb.relogio.avancar(20_000);
  await amb.get('/api/pessoas/eu', p);
  const gravado = amb.relogio.t;
  amb.relogio.avancar(14_999);
  await amb.get('/api/pessoas/eu', p);
  const vistoEm = () =>
    amb.db.prepare('SELECT visto_em FROM pessoas WHERE id = ?').get(p.id).visto_em;
  assert.equal(vistoEm(), gravado);
  amb.relogio.avancar(1);
  await amb.get('/api/pessoas/eu', p);
  assert.equal(vistoEm(), amb.relogio.t);
});

test('GET /api/pessoas/cores: ordem de cadastro de cada pessoa', async () => {
  const r = await amb.get('/api/pessoas/cores');
  const nomes = Object.keys(r.corpo);
  const doBanco = amb.db
    .prepare('SELECT nome FROM pessoas ORDER BY id')
    .all()
    .map(x => x.nome);
  assert.deepEqual(nomes, doBanco);
  assert.deepEqual(
    Object.values(r.corpo),
    doBanco.map((_, k) => k),
  );
});

test('visão geral: "online" usa o relógio injetado (45 s)', async () => {
  const e = await criarAmbiente();
  try {
    const p = await e.pessoa('Eva'); // visto_em = agora
    const ids = async () => (await e.get('/api/visao-geral')).corpo.online.map(x => x.nome);
    assert.deepEqual(await ids(), ['Eva']);
    e.relogio.avancar(45_000);
    assert.deepEqual(await ids(), ['Eva']); // exatamente 45 s ainda vale
    e.relogio.avancar(1);
    assert.deepEqual(await ids(), []);
    await e.get('/api/pessoas/eu', p); // voltou
    assert.deepEqual(await ids(), ['Eva']);
  } finally {
    await e.fechar();
  }
});

test('GET /api/servidor: acesso local, endereços com a porta informada ao createApp', async () => {
  const r = await amb.get('/api/servidor');
  assert.equal(r.status, 200);
  assert.equal(r.corpo.versao, JSON.parse(fs.readFileSync('package.json', 'utf8')).version);
  assert.equal(r.corpo.local, true);
  assert.equal(r.corpo.escolher_pasta, canPickFolder());
  assert.ok(Array.isArray(r.corpo.enderecos));
  for (const e of r.corpo.enderecos)
    assert.match(e, new RegExp('^http://\\d+\\.\\d+\\.\\d+\\.\\d+:' + PORTA_FALSA + '$'));
});

test('POST /api/escolher-pasta exige identificação (a janela do Windows não é aberta)', async () => {
  const r = await amb.post('/api/escolher-pasta', null, {});
  assert.equal(r.status, 401);
});

test('POST /api/pasta/previa: exige pessoa e pasta; pasta inexistente → 400', async () => {
  const p = await amb.pessoa('Fabio');
  assert.equal((await amb.post('/api/pasta/previa', null, { pasta: amb.dir })).status, 401);
  let r = await amb.post('/api/pasta/previa', p, {});
  assert.equal(r.status, 400);
  assert.deepEqual(r.corpo, { erro: 'Informe a pasta' });
  const falsa = path.join(amb.dir, 'nao-existe');
  r = await amb.post('/api/pasta/previa', p, { pasta: falsa });
  assert.equal(r.status, 400);
  assert.equal(r.corpo.erro, 'Não encontrei a pasta "' + falsa + '" neste computador');
});

test('POST /api/pasta/previa: lista só vídeos, em ordem de nome, com duração e erro de arquivo quebrado; aceita caminho entre aspas', async () => {
  const p = await amb.pessoa('Gil');
  const pasta = amb.pasta('previa');
  gravarMp4(pasta, 'b_segundo.mp4', { duracao: 90, criacao: H(16) });
  gravarMp4(pasta, 'a_primeiro.mov', { duracao: 30.5, criacao: H(16) });
  gravarMp4(pasta, 'quebrado.mp4', { semMoov: true });
  fs.writeFileSync(path.join(pasta, 'leia-me.txt'), 'não é vídeo');
  const r = await amb.post('/api/pasta/previa', p, { pasta: '"' + pasta + '"' });
  assert.equal(r.status, 200);
  assert.equal(r.corpo.pasta, pasta);
  assert.deepEqual(
    r.corpo.videos.map(v => [v.nome, v.duracao, v.erro ? true : null]),
    [
      ['a_primeiro.mov', 30.5, null],
      ['b_segundo.mp4', 90, null],
      ['quebrado.mp4', null, true],
    ],
  );
  assert.match(r.corpo.videos[2].erro, /moov/);
  // Horário como um projeto novo calcularia (fuso -3, arquivo em hora local): início gravado e fim = início + duração
  assert.deepEqual(
    r.corpo.videos.map(v => [v.inicio, v.fim]),
    [
      [H(16), H(16) + 30500],
      [H(16), H(16) + 90000],
      [null, null],
    ],
  );
  assert.equal(r.corpo.videos[0].tamanho, fs.statSync(path.join(pasta, 'a_primeiro.mov')).size);
});

test('POST /api/pasta/previa: pasta sem vídeos devolve lista vazia (não grava nada)', async () => {
  const p = await amb.pessoa('Helena');
  const r = await amb.post('/api/pasta/previa', p, { pasta: amb.pasta('vazia') });
  assert.equal(r.status, 200);
  assert.deepEqual(r.corpo.videos, []);
});

test('POST /api/log-erro: aceita texto puro e JSON, responde 204 e registra no console', async () => {
  const log = mock.method(console, 'log', () => {});
  try {
    let r = await fetch(amb.base + '/api/log-erro', {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify({ msg: 'quebrou', arquivo: 'x.js', linha: 7, pagina: '/projeto' }),
    });
    assert.equal(r.status, 204);
    r = await fetch(amb.base + '/api/log-erro', {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: 'texto solto',
    });
    assert.equal(r.status, 204);
    const linhas = log.mock.calls.map(c => String(c.arguments[0]));
    assert.ok(
      linhas.some(l => l.includes('ERRO NO NAVEGADOR: quebrou [x.js:7]  página: /projeto')),
    );
    assert.ok(linhas.some(l => l.includes('ERRO NO NAVEGADOR: texto solto')));
  } finally {
    log.mock.restore();
  }
});

test('rota /api desconhecida → 404 em JSON; JSON inválido → 400', async () => {
  let r = await amb.get('/api/nao-existe');
  assert.equal(r.status, 404);
  assert.deepEqual(r.corpo, { erro: 'Rota não encontrada' });
  r = await fetch(amb.base + '/api/pessoas', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{quebrado',
  });
  assert.equal(r.status, 400);
  assert.ok((await r.json()).erro);
});

test('páginas estáticas: / e /projeto (sem .html), com no-cache; sem X-Powered-By', async () => {
  let r = await fetch(amb.base + '/');
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /text\/html/);
  assert.equal(r.headers.get('cache-control'), 'no-cache');
  assert.equal(r.headers.get('x-powered-by'), null);
  r = await fetch(amb.base + '/projeto');
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /text\/html/);
  r = await fetch(amb.base + '/domain/faixas.js');
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /javascript/);
});

test('projeto inexistente → 404 com a mensagem (campos extras dos erros aparecem nos testes de sessões)', async () => {
  const p = await amb.pessoa('Ivo');
  const r = await amb.get('/api/projetos/9999', p);
  assert.equal(r.status, 404);
  assert.deepEqual(r.corpo, { erro: 'Projeto não encontrado' });
});
