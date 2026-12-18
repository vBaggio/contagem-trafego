// Projetos: criar, editar (período, fuso, blocos), encerrar/reabrir e excluir.
import { test, before, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import {
  criarAmbiente,
  montarCenario,
  iniciarSessao,
  contar,
  cobrir,
  salvar,
  seg,
} from '../helpers/ambiente.js';

let amb;
before(async () => {
  amb = await criarAmbiente();
});
after(async () => {
  await amb.fechar();
});

const eventos = async (c, pessoa) =>
  (await amb.get(`/api/projetos/${c.projetoId}/painel?eventos=100`, pessoa)).corpo.eventos.map(
    e => e.texto,
  );

test('criar projeto: exige pessoa e nome; grava padrões e registra o evento', async () => {
  const ana = await amb.pessoa('Ana');
  assert.equal((await amb.post('/api/projetos', null, { nome: 'X' })).status, 401);
  const vazio = await amb.post('/api/projetos', ana, { nome: '   ' });
  assert.equal(vazio.status, 400);
  assert.deepEqual(vazio.corpo, { erro: 'Dê um nome ao projeto' });
  const r = await amb.post('/api/projetos', ana, {
    nome: '  Meu   projeto ',
    local: 'Rua A',
    obs: 'obs',
    pasta_videos: 'C:\\videos',
  });
  assert.equal(r.status, 200);
  const p = (await amb.get('/api/projetos/' + r.corpo.id, ana)).corpo.projeto;
  assert.equal(p.nome, 'Meu projeto');
  assert.equal(p.local, 'Rua A');
  assert.equal(p.fuso, -3);
  assert.equal(p.meta_utc, 0);
  assert.equal(p.bloco_min, 15);
  assert.equal(p.faixa_base, 'periodo');
  assert.equal(p.encerrado, 0);
  assert.equal(p.criado_em, amb.relogio.t);
  assert.equal(p.criado_por, ana.id);
  assert.deepEqual(await eventos({ projetoId: r.corpo.id }, ana), ['criou o projeto']);
});

test('nome do projeto é cortado em 80 caracteres', async () => {
  const ana = await amb.pessoa('Ana');
  const r = await amb.post('/api/projetos', ana, { nome: 'x'.repeat(120) });
  const p = (await amb.get('/api/projetos/' + r.corpo.id, ana)).corpo.projeto;
  assert.equal(p.nome.length, 80);
});

test('GET /api/projetos/:id devolve projeto, vídeos com horário, origens e movimentos ordenados', async () => {
  const c = await montarCenario(amb, { nomeProjeto: 'Cadastro' });
  const r = await amb.get('/api/projetos/' + c.projetoId, c.ana);
  assert.equal(r.status, 200);
  assert.deepEqual(
    r.corpo.origens.map(o => o.codigo),
    ['1', '2'],
  );
  assert.deepEqual(
    r.corpo.movimentos.map(m => m.codigo),
    ['1A', '1B', '2A'],
  );
  assert.deepEqual(
    r.corpo.videos.map(v => v.nome),
    ['DJI_0001.MOV', '20261016_163831.mp4'],
  ); // por horário de início
  assert.equal(r.corpo.videos[0].inicio, Date.UTC(2026, 9, 16, 16, 37, 26));
  assert.equal(r.corpo.videos[0].fim, Date.UTC(2026, 9, 16, 16, 46, 32));
  assert.equal(r.corpo.videos[1].inicio, Date.UTC(2026, 9, 16, 16, 38, 31));
  assert.equal(r.corpo.movimentos[0].sessoes, 0);
  assert.equal((await amb.get('/api/projetos/99999', c.ana)).status, 404);
});

test('PUT /api/projetos/:id: exige pessoa; projeto inexistente → 404', async () => {
  const ana = await amb.pessoa('Ana');
  assert.equal((await amb.put('/api/projetos/1', null, { nome: 'Y' })).status, 401);
  assert.equal((await amb.put('/api/projetos/99999', ana, { nome: 'Y' })).status, 404);
});

test('PUT: validações de campos', async () => {
  const c = await montarCenario(amb, { videos: false, nomeProjeto: 'Validações' });
  const put = corpo => amb.put('/api/projetos/' + c.projetoId, c.ana, corpo);
  const casos = [
    [{ nome: '' }, 400, 'Dê um nome ao projeto'],
    [{ fuso: 15 }, 400, 'Fuso inválido'],
    [{ fuso: 'abc' }, 400, 'Fuso inválido'],
    [{ bloco_min: 7 }, 400, 'Bloco inválido'],
    [{ data: '16/10/2026' }, 400, 'Data inválida'],
    [{ hora_ini: 86400 }, 400, 'Horário inválido'],
    [{ hora_fim: -1 }, 400, 'Horário inválido'],
    [{ duracao_min: 0 }, 400, 'Duração inválida'],
    [{ duracao_min: 1441 }, 400, 'Duração inválida'],
  ];
  for (const [corpo, status, msg] of casos) {
    const r = await put(corpo);
    assert.equal(r.status, status, JSON.stringify(corpo));
    assert.equal(r.corpo.erro, msg, JSON.stringify(corpo));
  }
  // nada foi gravado pelas tentativas inválidas
  const p = (await amb.get('/api/projetos/' + c.projetoId, c.ana)).corpo.projeto;
  assert.equal(p.fuso, -3);
  assert.equal(p.bloco_min, 15);
});

test('PUT: período — fim precisa ser depois do início, a menos que haja duração', async () => {
  const c = await montarCenario(amb, { videos: false, nomeProjeto: 'Período' });
  const put = corpo => amb.put('/api/projetos/' + c.projetoId, c.ana, corpo);
  let r = await put({ hora_ini: seg(17), hora_fim: seg(16) });
  assert.equal(r.status, 400);
  assert.equal(r.corpo.erro, 'O fim da contagem precisa ser depois do início');
  r = await put({ hora_ini: seg(17), hora_fim: seg(17) });
  assert.equal(r.status, 400);
  // com duração o fim é ignorado, então passa
  r = await put({ hora_ini: seg(17), hora_fim: seg(16), duracao_min: 60 });
  assert.equal(r.status, 200);
  // período válido grava e registra o evento
  r = await put({
    data: '2026-10-16',
    hora_ini: seg(16, 40),
    hora_fim: seg(17),
    duracao_min: null,
    faixa_base: 'relogio',
  });
  assert.equal(r.status, 200);
  const p = (await amb.get('/api/projetos/' + c.projetoId, c.ana)).corpo.projeto;
  assert.equal(p.data, '2026-10-16');
  assert.equal(p.hora_ini, seg(16, 40));
  assert.equal(p.hora_fim, seg(17));
  assert.equal(p.duracao_min, null);
  assert.equal(p.faixa_base, 'relogio');
  const ev = await eventos(c, c.ana);
  assert.equal(ev[0], 'definiu o período da contagem: 16:40:00 a 17:00:00 (20 min 00 s)');
});

test('PUT: fuso, UTC e bloco geram evento; nome/local geram "editou os dados"; outros valores são preservados', async () => {
  const c = await montarCenario(amb, { videos: false, nomeProjeto: 'Edição' });
  const r = await amb.put('/api/projetos/' + c.projetoId, c.ana, {
    fuso: -4,
    meta_utc: true,
    bloco_min: 30,
    nome: 'Edição 2',
    local: 'Outro',
  });
  assert.equal(r.status, 200);
  const p = (await amb.get('/api/projetos/' + c.projetoId, c.ana)).corpo.projeto;
  assert.deepEqual(
    [p.fuso, p.meta_utc, p.bloco_min, p.nome, p.local],
    [-4, 1, 30, 'Edição 2', 'Outro'],
  );
  assert.equal(p.criado_em, amb.relogio.t);
  const ev = await eventos(c, c.ana);
  assert.ok(ev.includes('mudou o fuso para UTC -4 (padrão dos arquivos: UTC)'));
  assert.ok(ev.includes('editou os dados do projeto'));
  // enviar só um campo mantém os demais
  await amb.put('/api/projetos/' + c.projetoId, c.ana, { obs: 'nova obs' });
  const q = (await amb.get('/api/projetos/' + c.projetoId, c.ana)).corpo.projeto;
  assert.deepEqual([q.fuso, q.bloco_min, q.nome, q.obs], [-4, 30, 'Edição 2', 'nova obs']);
});

test('encerrar com contagem em andamento → 409 com {andamento}; com forcar encerra e apaga as presenças', async () => {
  const c = await montarCenario(amb, { nomeProjeto: 'Encerrar' });
  const s = await iniciarSessao(amb, c, { ini: 0, fim: 100 });
  assert.equal(amb.db.prepare('SELECT COUNT(*) n FROM presencas').get().n >= 1, true);
  let r = await amb.put('/api/projetos/' + c.projetoId, c.ana, { encerrado: true });
  assert.equal(r.status, 409);
  assert.deepEqual(r.corpo, {
    erro: 'Ainda há 1 contagem(ns) em andamento. Salve ou descarte antes de encerrar.',
    andamento: 1,
  });
  assert.equal((await amb.get('/api/projetos/' + c.projetoId, c.ana)).corpo.projeto.encerrado, 0);

  r = await amb.put('/api/projetos/' + c.projetoId, c.ana, { encerrado: true, forcar: true });
  assert.equal(r.status, 200);
  assert.equal(
    amb.db.prepare('SELECT COUNT(*) n FROM presencas WHERE sessao_id = ?').get(s.id).n,
    0,
  );
  assert.ok((await eventos(c, c.ana)).includes('encerrou a contagem do projeto'));
  // a sessão em andamento continua existindo (só ficou sem janela)
  assert.equal(
    amb.db.prepare('SELECT status FROM sessoes WHERE id = ?').get(s.id).status,
    'andamento',
  );
});

test('projeto encerrado bloqueia começar, abrir e contar; reabrir libera', async () => {
  const c = await montarCenario(amb, { nomeProjeto: 'Bloqueio' });
  const s = await iniciarSessao(amb, c, { ini: 0, fim: 100 });
  await amb.put('/api/projetos/' + c.projetoId, c.ana, { encerrado: true, forcar: true });
  const msg = 'O projeto está encerrado. Reabra o projeto para voltar a contar.';

  let r = await amb.post('/api/sessoes', c.ana, {
    movimento_id: c.movs.m1B,
    video_id: c.videos.drone,
    ini: 0,
    fim: 50,
  });
  assert.equal(r.status, 409);
  assert.equal(r.corpo.erro, msg);
  r = await amb.post(`/api/sessoes/${s.id}/abrir`, c.ana, { janela: 'nova-janela' });
  assert.equal(r.status, 409);
  assert.equal(r.corpo.erro, msg);
  r = await contar(amb, s, 10); // a janela antiga foi apagada, mas o projeto encerrado é checado antes
  assert.equal(r.status, 409);
  assert.equal(r.corpo.erro, msg);
  r = await amb.post(`/api/sessoes/${s.id}/salvar`, c.ana, {});
  assert.equal(r.status, 409);
  const estado = (await amb.get(`/api/sessoes/${s.id}/estado`, c.ana)).corpo;
  assert.equal(estado.pode_editar, false);

  r = await amb.put('/api/projetos/' + c.projetoId, c.ana, { encerrado: false });
  assert.equal(r.status, 200);
  assert.ok((await eventos(c, c.ana)).includes('reabriu o projeto para contagem'));
  r = await amb.post(`/api/sessoes/${s.id}/abrir`, c.ana, { janela: 'nova-janela' });
  assert.equal(r.status, 200);
});

test('encerrar sem rascunhos não pede confirmação; sessões salvas ou descartadas não contam como andamento', async () => {
  const c = await montarCenario(amb, { nomeProjeto: 'Sem rascunho' });
  const s = await iniciarSessao(amb, c, { ini: 0, fim: 100 });
  await cobrir(amb, s, [[0, 100]]);
  await salvar(amb, s);
  const r = await amb.put('/api/projetos/' + c.projetoId, c.ana, { encerrado: true });
  assert.equal(r.status, 200);
});

test('DELETE /api/projetos/:id exige pessoa e o nome exato do projeto', async () => {
  const c = await montarCenario(amb, { nomeProjeto: 'Para Excluir' });
  assert.equal(
    (await amb.del('/api/projetos/' + c.projetoId, null, { confirmar: 'Para Excluir' })).status,
    401,
  );
  const msg = 'Para excluir, digite o nome do projeto exatamente como está';
  for (const confirmar of [undefined, '', 'para excluir', 'Para']) {
    const r = await amb.del(
      '/api/projetos/' + c.projetoId,
      c.ana,
      confirmar === undefined ? {} : { confirmar },
    );
    assert.equal(r.status, 400);
    assert.equal(r.corpo.erro, msg);
  }
  assert.equal((await amb.get('/api/projetos/' + c.projetoId, c.ana)).status, 200);
});

test('DELETE com o nome certo apaga projeto, vídeos, cadastros, sessões, contagens e eventos', async () => {
  const c = await montarCenario(amb, { nomeProjeto: 'Apagar Tudo' });
  const s = await iniciarSessao(amb, c, { ini: 0, fim: 100 });
  await contar(amb, s, 10);
  await cobrir(amb, s, [[0, 100]]);
  await salvar(amb, s);
  const outro = await montarCenario(amb, { nomeProjeto: 'Fica' });
  const log = mock.method(console, 'log', () => {});
  let r;
  try {
    r = await amb.del('/api/projetos/' + c.projetoId, c.beto, {
      confirmar: '  Apagar   Tudo ',
    }); // espaços extras são ignorados
  } finally {
    log.mock.restore();
  }
  // Os eventos somem com o projeto: quem excluiu e quanto foi apagado ficam no log
  const linhas = log.mock.calls.map(x => String(x.arguments[0]));
  assert.ok(
    linhas.some(l => l.includes('Beto excluiu o projeto "Apagar Tudo" (1 contagem, 1 item)')),
    linhas.join('\n'),
  );
  assert.equal(r.status, 200);
  assert.deepEqual(r.corpo, { ok: true });
  assert.equal((await amb.get('/api/projetos/' + c.projetoId, c.ana)).status, 404);
  const n = (sql, ...a) => amb.db.prepare(sql).get(...a).n;
  assert.equal(n('SELECT COUNT(*) n FROM sessoes WHERE projeto_id = ?', c.projetoId), 0);
  assert.equal(n('SELECT COUNT(*) n FROM videos WHERE projeto_id = ?', c.projetoId), 0);
  assert.equal(n('SELECT COUNT(*) n FROM origens WHERE projeto_id = ?', c.projetoId), 0);
  assert.equal(n('SELECT COUNT(*) n FROM movimentos WHERE projeto_id = ?', c.projetoId), 0);
  assert.equal(n('SELECT COUNT(*) n FROM eventos WHERE projeto_id = ?', c.projetoId), 0);
  assert.equal(n('SELECT COUNT(*) n FROM contagens WHERE sessao_id = ?', s.id), 0);
  assert.equal(n('SELECT COUNT(*) n FROM coberturas WHERE sessao_id = ?', s.id), 0);
  // o outro projeto não foi tocado
  assert.equal(n('SELECT COUNT(*) n FROM movimentos WHERE projeto_id = ?', outro.projetoId), 3);
});
