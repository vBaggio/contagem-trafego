// Presença: uma janela por contagem, validade de 30 s (relógio falso), sinal, liberar e avisos de revisão.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  criarAmbiente,
  montarCenario,
  iniciarSessao,
  contar,
  estado,
  H,
} from '../helpers/ambiente.js';

let amb;
before(async () => {
  amb = await criarAmbiente();
});
after(async () => {
  await amb.fechar();
});

const abrir = (s, pessoa, corpo) => amb.post(`/api/sessoes/${s.id}/abrir`, pessoa, corpo);
const comecar = async (c, pessoa = c.ana) =>
  (
    await amb.post('/api/sessoes', pessoa, {
      movimento_id: c.movs.m1A,
      video_id: c.videos.drone,
      ini: 0,
      fim: 200,
    })
  ).corpo;

test('abrir: exige janela, pessoa e contagem existente; descartada não abre', async () => {
  const c = await montarCenario(amb);
  const s = await comecar(c);
  assert.equal((await abrir(s, null, { janela: 'x' })).status, 401);
  let r = await abrir(s, c.ana, {});
  assert.equal(r.status, 400);
  assert.equal(r.corpo.erro, 'Janela inválida');
  assert.equal((await abrir({ id: 99999 }, c.ana, { janela: 'x' })).status, 404);
  await amb.post(`/api/sessoes/${s.id}/descartar`, c.ana, {});
  r = await abrir(s, c.ana, { janela: 'x' });
  assert.equal(r.status, 409);
  assert.equal(r.corpo.erro, 'Esta contagem foi descartada');
});

test('uma janela por contagem: outra pessoa recebe 409 com quem está com ela aberta', async () => {
  const c = await montarCenario(amb);
  const s = await comecar(c);
  assert.equal((await abrir(s, c.ana, { janela: 'ana-1' })).status, 200);
  const r = await abrir(s, c.beto, { janela: 'beto-1' });
  assert.equal(r.status, 409);
  assert.deepEqual(r.corpo, {
    erro: 'Ana está com esta contagem aberta agora',
    outra_janela: true,
    aberta_por: 'Ana',
    mesma_pessoa: false,
  });
  // forcar não vale para outra pessoa
  const f = await abrir(s, c.beto, { janela: 'beto-1', forcar: true });
  assert.equal(f.status, 409);
  assert.equal(f.corpo.mesma_pessoa, false);
});

test('a mesma pessoa em outra janela precisa de forcar; com forcar a janela antiga perde a contagem', async () => {
  const c = await montarCenario(amb);
  const s = await comecar(c);
  await abrir(s, c.ana, { janela: 'ana-1' });
  let r = await abrir(s, c.ana, { janela: 'ana-2' });
  assert.equal(r.status, 409);
  assert.deepEqual(r.corpo, {
    erro: 'Esta contagem já está aberta em outra janela sua',
    outra_janela: true,
    mesma_pessoa: true,
  });
  r = await abrir(s, c.ana, { janela: 'ana-2', forcar: true });
  assert.equal(r.status, 200);
  assert.deepEqual(
    amb.db
      .prepare('SELECT janela FROM presencas WHERE sessao_id = ?')
      .all(s.id)
      .map(x => x.janela),
    ['ana-2'],
  );
  // a janela antiga não consegue mais contar
  const velho = await amb.post(`/api/sessoes/${s.id}/contagens`, c.ana, {
    id: 'i1',
    t: 10,
    categoria: 'leves',
    janela: 'ana-1',
  });
  assert.equal(velho.status, 409);
  assert.deepEqual(velho.corpo, {
    erro: 'A contagem não está mais aberta nesta janela. Recarregue a página.',
    sem_presenca: true,
  });
  const novo = await amb.post(`/api/sessoes/${s.id}/contagens`, c.ana, {
    id: 'i2',
    t: 10,
    categoria: 'leves',
    janela: 'ana-2',
  });
  assert.equal(novo.status, 200);
});

test('reabrir na mesma janela é permitido (e mantém o "desde")', async () => {
  const c = await montarCenario(amb);
  const s = await comecar(c);
  await abrir(s, c.ana, { janela: 'ana-1' });
  const antes = amb.db.prepare('SELECT desde FROM presencas WHERE janela = ?').get('ana-1').desde;
  amb.relogio.avancar(5000);
  assert.equal((await abrir(s, c.ana, { janela: 'ana-1' })).status, 200);
  const dep = amb.db.prepare('SELECT desde, sinal_em FROM presencas WHERE janela = ?').get('ana-1');
  assert.equal(dep.desde, antes);
  assert.equal(dep.sinal_em, amb.relogio.t);
});

test('validade da presença: 30 s sem sinal; no 30º segundo ainda vale, um milissegundo depois a vaga abre', async () => {
  const c = await montarCenario(amb);
  const s = await comecar(c);
  await abrir(s, c.ana, { janela: 'ana-1' });
  amb.relogio.avancar(30_000);
  let r = await abrir(s, c.beto, { janela: 'beto-1' });
  assert.equal(r.status, 409, 'com exatamente 30 s ainda vale');
  amb.relogio.avancar(1);
  r = await abrir(s, c.beto, { janela: 'beto-1' });
  assert.equal(r.status, 200);
  // a presença vencida da Ana foi apagada ao abrir
  assert.deepEqual(
    amb.db
      .prepare('SELECT janela FROM presencas WHERE sessao_id = ?')
      .all(s.id)
      .map(x => x.janela),
    ['beto-1'],
  );
  assert.equal(
    amb.db.prepare('SELECT COUNT(*) n FROM presencas WHERE janela = ?').get('ana-1').n,
    0,
  );
});

test('presença vencida não permite contar (409 sem_presenca), mesmo antes de alguém limpar a tabela', async () => {
  const c = await montarCenario(amb);
  const s = await iniciarSessao(amb, c, { ini: 0, fim: 200 });
  amb.relogio.avancar(30_000);
  assert.equal((await contar(amb, s, 10)).status, 200);
  amb.relogio.avancar(1);
  const r = await contar(amb, s, 11);
  assert.equal(r.status, 409);
  assert.equal(r.corpo.sem_presenca, true);
});

test('POST /api/presencas/sinal renova a validade e guarda a posição; vencida devolve ok:false', async () => {
  const c = await montarCenario(amb);
  const s = await iniciarSessao(amb, c, { ini: 0, fim: 200, janela: 'jan-sinal' });
  amb.relogio.avancar(20_000);
  let r = await amb.post('/api/presencas/sinal', c.ana, { janela: 'jan-sinal', posicao: 33.5 });
  assert.deepEqual(r.corpo, { ok: true });
  amb.relogio.avancar(25_000); // 45 s desde que abriu, 25 s desde o sinal
  r = await abrir(s, c.beto, { janela: 'beto-1' });
  assert.equal(r.status, 409);
  assert.equal(
    amb.db.prepare('SELECT posicao FROM presencas WHERE janela = ?').get('jan-sinal').posicao,
    33.5,
  );
  amb.relogio.avancar(5_001); // 30,001 s sem sinal
  r = await amb.post('/api/presencas/sinal', c.ana, { janela: 'jan-sinal', posicao: 40 });
  assert.deepEqual(r.corpo, { ok: false });
  // janela desconhecida e posição inválida
  r = await amb.post('/api/presencas/sinal', c.ana, { janela: 'nao-existe' });
  assert.deepEqual(r.corpo, { ok: false });
});

test('POST /api/presencas/liberar libera a janela na hora (não precisa de pessoa)', async () => {
  const c = await montarCenario(amb);
  const s = await comecar(c);
  await abrir(s, c.ana, { janela: 'ana-1' });
  assert.equal((await abrir(s, c.beto, { janela: 'beto-1' })).status, 409);
  const r = await amb.post('/api/presencas/liberar', null, { janela: 'ana-1' });
  assert.deepEqual(r.corpo, { ok: true });
  assert.equal((await abrir(s, c.beto, { janela: 'beto-1' })).status, 200);
  // sem janela não faz nada
  assert.deepEqual((await amb.post('/api/presencas/liberar', null, {})).corpo, { ok: true });
});

test('estado e painel mostram quem está contando (sem expor o código da janela dos outros)', async () => {
  const c = await montarCenario(amb);
  const s = await iniciarSessao(amb, c, { ini: 0, fim: 200, janela: 'jan-secreta' });
  await amb.post('/api/presencas/sinal', c.ana, { janela: 'jan-secreta', posicao: 12 });
  const dele = (await amb.get(`/api/sessoes/${s.id}/estado?janela=jan-secreta`, c.beto)).corpo;
  assert.deepEqual(dele.presenca, { pessoa: 'Ana', pessoa_id: c.ana.id, minha: true });
  const outra = (await amb.get(`/api/sessoes/${s.id}/estado?janela=outra`, c.beto)).corpo;
  assert.deepEqual(outra.presenca, { pessoa: 'Ana', pessoa_id: c.ana.id, minha: false });

  const painel = (await amb.get(`/api/projetos/${c.projetoId}/painel`, c.beto)).corpo;
  assert.equal(painel.contando.length, 1);
  assert.deepEqual(painel.contando[0], {
    sessao_id: s.id,
    pessoa_id: c.ana.id,
    pessoa: 'Ana',
    projeto_id: c.projetoId,
    projeto: 'Cruzamento Teste',
    movimento_id: c.movs.m1A,
    codigo: '1A',
    descricao: 'Av. Norte → Posto',
    video_id: c.videos.drone,
    video: 'DJI_0001.MOV',
    desde: amb.relogio.t,
    hora: H(16, 37, 26) + 12000,
    relogio_ini: H(16, 37, 26),
    relogio_fim: H(16, 37, 26) + 200000,
    minha: false,
  });
  assert.equal(JSON.stringify(painel).includes('jan-secreta'), false);
  const geral = (await amb.get('/api/visao-geral')).corpo;
  assert.ok(geral.contando.some(x => x.sessao_id === s.id));
  assert.equal(JSON.stringify(geral).includes('jan-secreta'), false);

  amb.relogio.avancar(30_001);
  assert.equal(
    (await amb.get(`/api/sessoes/${s.id}/estado?janela=jan-secreta`, c.ana)).corpo.presenca,
    null,
  );
  assert.equal(
    (await amb.get(`/api/projetos/${c.projetoId}/painel`, c.beto)).corpo.contando.length,
    0,
  );
});

test('listagem de contagens: aberta_agora segue a validade de 30 s', async () => {
  const c = await montarCenario(amb);
  const s = await iniciarSessao(amb, c, { ini: 0, fim: 200 });
  const aberta = async () =>
    (await amb.get(`/api/projetos/${c.projetoId}/sessoes`, c.ana)).corpo.find(x => x.id === s.id)
      .aberta_agora;
  assert.equal(await aberta(), true);
  amb.relogio.avancar(30_000);
  assert.equal(await aberta(), true);
  amb.relogio.avancar(1);
  assert.equal(await aberta(), false);
});

test('revisar contagem de outra pessoa: o evento "abriu para revisar" sai uma vez só por janela', async () => {
  const c = await montarCenario(amb);
  const s = await iniciarSessao(amb, c, { ini: 0, fim: 200, janela: 'ana-1' });
  await amb.post('/api/presencas/liberar', null, { janela: 'ana-1' });
  const textos = async () =>
    (await amb.get(`/api/projetos/${c.projetoId}/painel?eventos=100`, c.ana)).corpo.eventos.map(
      e => e.texto,
    );
  await abrir(s, c.beto, { janela: 'beto-1' });
  await abrir(s, c.beto, { janela: 'beto-1' });
  const rev = (await textos()).filter(t => t.startsWith('abriu para revisar'));
  assert.deepEqual(rev, [`abriu para revisar a contagem #${s.id} de 1A em DJI_0001.MOV (de Ana)`]);
  // a dona abrindo a própria contagem não gera evento
  const s2 = await iniciarSessao(amb, c, { mov: 'm1B', ini: 0, fim: 100 });
  assert.equal((await textos()).filter(t => t.startsWith('abriu para revisar')).length, 1);
  assert.ok(s2.id);
});

test('GET /api/sessoes/:id/estado devolve o conjunto que a página de contagem usa', async () => {
  const c = await montarCenario(amb);
  const s = await iniciarSessao(amb, c, { ini: 0, fim: 200, janela: 'jan-estado' });
  amb.relogio.avancar(1000);
  await contar(amb, s, 10, 'leves', { id: 'a' });
  amb.relogio.avancar(1000);
  await contar(amb, s, 20, 'cam', { id: 'b' });
  const e = await estado(amb, s);
  assert.deepEqual(
    Object.keys(e).sort(),
    [
      'contagens',
      'coberturas',
      'movimento',
      'pode_editar',
      'presenca',
      'projeto',
      'rascunhos',
      'salvas',
      'sessao',
      'video',
      'videos',
    ].sort(),
  );
  assert.deepEqual(
    e.contagens.map(x => [x.id, x.t, x.categoria, x.pessoa, x.estimado]),
    [
      ['a', 10, 'leves', 'Ana', 0],
      ['b', 20, 'cam', 'Ana', 0],
    ],
  );
  assert.deepEqual(e.video, {
    id: c.videos.drone,
    nome: 'DJI_0001.MOV',
    duracao: 546,
    codec: 'hevc',
    largura: 3840,
    altura: 2160,
    inicio: H(16, 37, 26),
  });
  assert.deepEqual(
    e.videos.map(v => v.nome),
    ['DJI_0001.MOV', '20261016_163831.mp4'],
  );
  assert.deepEqual(e.projeto, {
    id: c.projetoId,
    nome: 'Cruzamento Teste',
    encerrado: false,
    fuso: -3,
    meta_utc: 0,
    bloco_min: 15,
    periodo: { i: H(16, 37, 26), f: H(16, 48, 31) },
    origem_faixas: H(16, 37, 26),
  });
  assert.equal(e.pode_editar, true);
  assert.equal(e.sessao.substitui, false);
  assert.equal(e.movimento.codigo, '1A');
  // sem identificação: pode ver, mas não editar
  const anon = (await amb.get(`/api/sessoes/${s.id}/estado`)).corpo;
  assert.equal(anon.pode_editar, false);
  assert.equal((await amb.get('/api/sessoes/99999/estado')).status, 404);
});

test('limpeza periódica apaga as presenças vencidas e mantém as recentes', async () => {
  const c = await montarCenario(amb);
  const s = await comecar(c);
  await abrir(s, c.ana, { janela: 'limpeza' });
  const total = () =>
    amb.db.prepare('SELECT COUNT(*) n FROM presencas WHERE sessao_id = ?').get(s.id).n;

  amb.app.locals.limparPresencas();
  assert.equal(total(), 1);

  amb.relogio.avancar(60_000);
  amb.app.locals.limparPresencas();
  assert.equal(total(), 0);
});
