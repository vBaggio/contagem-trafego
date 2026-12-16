// Começar uma contagem (rascunho): reserva do horário no relógio, período da contagem, vídeo sem início.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  criarAmbiente,
  montarCenario,
  iniciarSessao,
  contar,
  cobrir,
  salvar,
  estado,
  H,
  seg,
} from '../helpers/ambiente.js';
import { gravarMp4 } from '../helpers/mp4.js';

let amb;
before(async () => {
  amb = await criarAmbiente();
});
after(async () => {
  await amb.fechar();
});

// drone: 16:37:26–16:46:32 | celular: 16:38:31–16:48:31 (começa 65 s depois do drone)
const comecar = (c, pessoa, corpo) =>
  amb.post('/api/sessoes', pessoa, {
    movimento_id: c.movs.m1A,
    video_id: c.videos.drone,
    ...corpo,
  });

test('um rascunho reserva o horário do movimento: outro rascunho sobreposto → 409 com quem reservou', async () => {
  const c = await montarCenario(amb);
  const ana = await iniciarSessao(amb, c, { ini: 0, fim: 200 }); // 16:37:26–16:40:46 no drone
  const r = await comecar(c, c.beto, { ini: 100, fim: 300 });
  assert.equal(r.status, 409);
  assert.deepEqual(r.corpo, {
    erro: 'Ana já tem uma contagem em andamento de 1A entre 16:37:26 e 16:40:46 (DJI_0001.MOV). Ela precisa ser salva ou descartada antes.',
    rascunho_de: 'Ana',
    sessao_id: ana.id,
  });
});

test('a reserva vale para qualquer vídeo: o celular não pode contar o horário que o drone reservou', async () => {
  const c = await montarCenario(amb);
  const ana = await iniciarSessao(amb, c, { ini: 0, fim: 200 });
  // celular 0–100 s = 16:38:31–16:40:11, dentro do rascunho do drone
  const r = await comecar(c, c.beto, { video_id: c.videos.celular, ini: 0, fim: 100 });
  assert.equal(r.status, 409);
  assert.equal(r.corpo.rascunho_de, 'Ana');
  assert.equal(r.corpo.sessao_id, ana.id);
  assert.match(r.corpo.erro, /\(DJI_0001\.MOV\)/);
});

test('trechos que só se encostam não conflitam; outro movimento nunca é bloqueado', async () => {
  const c = await montarCenario(amb);
  await iniciarSessao(amb, c, { ini: 0, fim: 200 }); // até 16:40:46
  // celular a partir de 135 s = 16:40:46 (exatamente onde o drone termina)
  let r = await comecar(c, c.beto, { video_id: c.videos.celular, ini: 135, fim: 300 });
  assert.equal(r.status, 200);
  // outro movimento, mesmo horário e vídeo
  r = await amb.post('/api/sessoes', c.beto, {
    movimento_id: c.movs.m1B,
    video_id: c.videos.drone,
    ini: 0,
    fim: 200,
  });
  assert.equal(r.status, 200);
  r = await amb.post('/api/sessoes', c.beto, {
    movimento_id: c.movs.m2A,
    video_id: c.videos.celular,
    ini: 0,
    fim: 200,
  });
  assert.equal(r.status, 200);
});

test('rascunho salvo ou descartado deixa de reservar o horário', async () => {
  const c = await montarCenario(amb);
  const a = await iniciarSessao(amb, c, { ini: 0, fim: 100 });
  assert.equal((await comecar(c, c.beto, { ini: 50, fim: 150 })).status, 409);
  await amb.post(`/api/sessoes/${a.id}/descartar`, c.ana, {});
  const b = await comecar(c, c.beto, { ini: 50, fim: 150 });
  assert.equal(b.status, 200);
  // salvar também libera a reserva (o horário passa a "contado": ver testes de contagem)
  await amb.post(`/api/sessoes/${b.corpo.id}/salvar`, c.beto, {});
  assert.equal((await comecar(c, c.ana, { ini: 100, fim: 200 })).status, 200);
});

test('a própria pessoa também é barrada pelo seu rascunho (a reserva é por horário, não por pessoa)', async () => {
  const c = await montarCenario(amb);
  await iniciarSessao(amb, c, { ini: 0, fim: 100 });
  const r = await comecar(c, c.ana, { ini: 50, fim: 150 });
  assert.equal(r.status, 409);
  assert.equal(r.corpo.rascunho_de, 'Ana');
});

test('sem trecho informado a contagem vem inteira (início 0 até o fim do vídeo)', async () => {
  const c = await montarCenario(amb);
  const r = await comecar(c, c.ana, {});
  assert.equal(r.status, 200);
  const s = await amb.get(`/api/sessoes/${r.corpo.id}/estado`, c.ana);
  assert.equal(s.corpo.sessao.ini, 0);
  assert.equal(s.corpo.sessao.fim, 546);
  assert.equal(s.corpo.sessao.status, 'andamento');
  assert.equal(s.corpo.sessao.pessoa, 'Ana');
});

test('trecho recortado ao período da contagem (16:40:00 a 16:45:00) e ao fim do vídeo', async () => {
  const c = await montarCenario(amb);
  const p = await amb.put('/api/projetos/' + c.projetoId, c.ana, {
    data: '2026-10-16',
    hora_ini: seg(16, 40),
    duracao_min: 5,
  });
  assert.equal(p.status, 200);
  // drone começa 16:37:26: o período vai de 154 s a 454 s
  const r = await comecar(c, c.ana, {});
  const e = (await amb.get(`/api/sessoes/${r.corpo.id}/estado`, c.ana)).corpo;
  assert.equal(e.sessao.ini, 154);
  assert.equal(e.sessao.fim, 454);
  assert.deepEqual(e.projeto.periodo, { i: H(16, 40), f: H(16, 45) });
  assert.equal(e.projeto.origem_faixas, H(16, 40));
  // pedir mais que o período também é recortado (celular: 16:38:31 → período a partir de 89 s até 389 s)
  const r2 = await amb.post('/api/sessoes', c.beto, {
    movimento_id: c.movs.m1B,
    video_id: c.videos.celular,
    ini: 0,
    fim: 9999,
  });
  assert.equal(r2.status, 200);
  const e2 = (await amb.get(`/api/sessoes/${r2.corpo.id}/estado`, c.beto)).corpo;
  assert.equal(e2.sessao.ini, 89);
  assert.equal(e2.sessao.fim, 389);
});

test('trecho fora do período → 400; vídeo inteiro fora do período → 400', async () => {
  const c = await montarCenario(amb);
  await amb.put('/api/projetos/' + c.projetoId, c.ana, {
    data: '2026-10-16',
    hora_ini: seg(16, 40),
    duracao_min: 5,
  });
  // drone 460–540 s = 16:45:06 em diante, depois do período
  let r = await comecar(c, c.ana, { ini: 460, fim: 540 });
  assert.equal(r.status, 400);
  assert.equal(
    r.corpo.erro,
    'Esse trecho fica fora do período da contagem (16:40:00 a 16:45:00). Ajuste o período nas Configurações do projeto, se precisar.',
  );
  // antes do período
  r = await comecar(c, c.ana, { ini: 0, fim: 100 });
  assert.equal(r.status, 400);
  // período em que o drone não aparece (16:47:00 a 16:48:00; o drone termina 16:46:32)
  await amb.put('/api/projetos/' + c.projetoId, c.ana, { hora_ini: seg(16, 47), duracao_min: 1 });
  r = await comecar(c, c.ana, {});
  assert.equal(r.status, 400);
  assert.equal(r.corpo.erro, 'Este vídeo está fora do período da contagem (16:47:00 a 16:48:00)');
});

test('trecho mínimo de 1 segundo', async () => {
  const c = await montarCenario(amb);
  for (const [ini, fim] of [
    [100, 100],
    [100, 100.9],
    [200, 100],
  ]) {
    const r = await comecar(c, c.ana, { ini, fim });
    assert.equal(r.status, 400, `${ini}-${fim}`);
    assert.equal(r.corpo.erro, 'Escolha um trecho de pelo menos 1 segundo');
  }
  assert.equal((await comecar(c, c.ana, { ini: 100, fim: 101 })).status, 200);
});

test('fim além da duração do vídeo é cortado; início negativo vira 0', async () => {
  const c = await montarCenario(amb);
  const r = await comecar(c, c.ana, { ini: -50, fim: 99999 });
  const e = (await amb.get(`/api/sessoes/${r.corpo.id}/estado`, c.ana)).corpo;
  assert.deepEqual([e.sessao.ini, e.sessao.fim], [0, 546]);
});

test('vídeo sem horário de início → 409 pedindo o ajuste do início', async () => {
  const c = await montarCenario(amb, { videos: false });
  const pasta = amb.pasta('sem-hora');
  gravarMp4(pasta, 'sem_hora.mp4', { duracao: 120 }); // sem criação no arquivo e sem data no nome
  await amb.post(`/api/projetos/${c.projetoId}/videos/ler-pasta`, c.ana, { pasta });
  const vid = (await amb.get('/api/projetos/' + c.projetoId, c.ana)).corpo.videos[0];
  assert.equal(vid.inicio, null);
  let r = await amb.post('/api/sessoes', c.ana, {
    movimento_id: c.movs.m1A,
    video_id: vid.id,
    ini: 0,
    fim: 60,
  });
  assert.equal(r.status, 409);
  assert.equal(
    r.corpo.erro,
    'O vídeo sem_hora.mp4 está sem horário de início. Ajuste o início na página do projeto.',
  );
  // ajustando o início à mão, passa
  await amb.put('/api/videos/' + vid.id, c.ana, { inicio_manual: H(10) });
  r = await amb.post('/api/sessoes', c.ana, {
    movimento_id: c.movs.m1A,
    video_id: vid.id,
    ini: 0,
    fim: 60,
  });
  assert.equal(r.status, 200);
});

test('validações: vídeo de outro projeto → 400; movimento ou vídeo inexistente → 404; sem pessoa → 401', async () => {
  const c = await montarCenario(amb);
  const outro = await montarCenario(amb, { nomeProjeto: 'Outro projeto' });
  let r = await amb.post('/api/sessoes', c.ana, {
    movimento_id: c.movs.m1A,
    video_id: outro.videos.drone,
  });
  assert.equal(r.status, 400);
  assert.equal(r.corpo.erro, 'Vídeo de outro projeto');
  r = await amb.post('/api/sessoes', c.ana, { movimento_id: 99999, video_id: c.videos.drone });
  assert.equal(r.status, 404);
  assert.equal(r.corpo.erro, 'Movimento não encontrado');
  r = await amb.post('/api/sessoes', c.ana, { movimento_id: c.movs.m1A, video_id: 99999 });
  assert.equal(r.status, 404);
  assert.equal(r.corpo.erro, 'Vídeo não encontrado');
  r = await amb.post('/api/sessoes', null, { movimento_id: c.movs.m1A, video_id: c.videos.drone });
  assert.equal(r.status, 401);
});

test('criar contagem registra o evento e o rascunho aparece na listagem do projeto', async () => {
  const c = await montarCenario(amb);
  amb.relogio.avancar(1000);
  const r = await comecar(c, c.ana, { ini: 10, fim: 70, substitui: true });
  const sess = (await amb.get(`/api/projetos/${c.projetoId}/sessoes`, c.ana)).corpo;
  assert.equal(sess.length, 1);
  assert.deepEqual(
    { ...sess[0], criado_em: undefined, atualizado_em: undefined },
    {
      id: r.corpo.id,
      status: 'andamento',
      substitui: true,
      pessoa_id: c.ana.id,
      pessoa: 'Ana',
      movimento_id: c.movs.m1A,
      codigo: '1A',
      descricao: 'Av. Norte → Posto',
      tipo: 'veic',
      video_id: c.videos.drone,
      video: 'DJI_0001.MOV',
      relogio_ini: H(16, 37, 36),
      relogio_fim: H(16, 38, 36),
      contagens: 0,
      segundos: 0,
      criado_em: undefined,
      atualizado_em: undefined,
      salvo_em: null,
      aberta_agora: false,
    },
  );
  assert.equal(sess[0].criado_em, amb.relogio.t);
  const ev = (await amb.get(`/api/projetos/${c.projetoId}/painel?eventos=100`, c.ana)).corpo
    .eventos[0].texto;
  assert.equal(
    ev,
    `começou a contagem #${r.corpo.id} de 1A em DJI_0001.MOV (16:37:36–16:38:36, recontando o que já existia)`,
  );
});

test('PUT /api/sessoes/:id muda o trecho do rascunho, sem conflitar com ele mesmo; só em andamento', async () => {
  const c = await montarCenario(amb);
  const a = await iniciarSessao(amb, c, { ini: 0, fim: 100 });
  const b = await iniciarSessao(amb, c, { pessoa: c.beto, ini: 200, fim: 300 });
  // ampliar o próprio trecho (sobrepõe a si mesmo, mas não ao dos outros)
  let r = await amb.put('/api/sessoes/' + a.id, c.ana, { fim: 150 });
  assert.equal(r.status, 200);
  assert.equal((await estado(amb, a)).sessao.fim, 150);
  // invadir o do Beto
  r = await amb.put('/api/sessoes/' + a.id, c.ana, { fim: 250 });
  assert.equal(r.status, 409);
  assert.equal(r.corpo.rascunho_de, 'Beto');
  assert.equal((await estado(amb, a)).sessao.fim, 150);
  // mudar o modo
  await amb.put('/api/sessoes/' + a.id, c.ana, { substitui: true });
  assert.equal((await estado(amb, a)).sessao.substitui, true);
  // salva: não muda mais
  await cobrir(amb, b, [[200, 300]]);
  await salvar(amb, b);
  r = await amb.put('/api/sessoes/' + b.id, c.beto, { fim: 280 });
  assert.equal(r.status, 409);
  assert.equal(r.corpo.erro, 'Só dá para mudar o trecho de uma contagem em andamento');
});

test('GET /api/movimentos/:id/ocupacao: salvas, rascunhos e horário das contagens salvas', async () => {
  const c = await montarCenario(amb);
  const s1 = await iniciarSessao(amb, c, { ini: 100, fim: 200 });
  await contar(amb, s1, 110);
  await contar(amb, s1, 150);
  await cobrir(amb, s1, [[100, 200]]);
  await salvar(amb, s1);
  const s2 = await iniciarSessao(amb, c, { pessoa: c.beto, video: 'celular', ini: 300, fim: 400 });
  const r = await amb.get('/api/movimentos/' + c.movs.m1A + '/ocupacao', c.ana);
  assert.equal(r.status, 200);
  const o = r.corpo;
  assert.equal(o.movimento.codigo, '1A');
  assert.equal(o.projeto.nome, 'Cruzamento Teste');
  assert.deepEqual(o.projeto.periodo, { i: H(16, 37, 26), f: H(16, 48, 31) });
  assert.equal(o.videos.length, 2);
  assert.deepEqual(
    o.salvas.map(x => [x.i, x.f, x.pessoa, x.video, x.status]),
    [[H(16, 39, 6), H(16, 40, 46), 'Ana', 'DJI_0001.MOV', 'salva']],
  );
  assert.deepEqual(
    o.rascunhos.map(x => [x.i, x.f, x.pessoa, x.video, x.sessao_id]),
    [[H(16, 43, 31), H(16, 45, 11), 'Beto', '20261016_163831.mp4', s2.id]],
  );
  assert.deepEqual(o.contagens_salvas.sort(), [H(16, 37, 26) + 110000, H(16, 37, 26) + 150000]);
  assert.equal((await amb.get('/api/movimentos/99999/ocupacao', c.ana)).status, 404);
});
