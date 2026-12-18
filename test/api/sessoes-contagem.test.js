// Contar itens, coberturas (trechos assistidos), desfazer, reiniciar, apagar trecho e descartar.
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
} from '../helpers/ambiente.js';

let amb;
before(async () => {
  amb = await criarAmbiente();
});
after(async () => {
  await amb.fechar();
});

const linha = id => amb.db.prepare('SELECT * FROM contagens WHERE id = ?').get(id);
const nItens = (sessaoId, so = 'ativos') =>
  amb.db
    .prepare(
      `SELECT COUNT(*) n FROM contagens WHERE sessao_id = ?${so === 'ativos' ? ' AND apagado_em IS NULL' : ''}`,
    )
    .get(sessaoId).n;
const cobs = sessaoId =>
  amb.db
    .prepare('SELECT ini, fim FROM coberturas WHERE sessao_id = ? ORDER BY ini')
    .all(sessaoId)
    .map(x => [x.ini, x.fim]);
const eventos = async c =>
  (await amb.get(`/api/projetos/${c.projetoId}/painel?eventos=100`, c.ana)).corpo.eventos.map(
    e => e.texto,
  );

// ---------------------------------------------------------------------------
// Contar
// ---------------------------------------------------------------------------
test('contar: registra item com pessoa, IP, horário do relógio e marca de estimado; atualiza a contagem', async () => {
  const c = await montarCenario(amb);
  const s = await iniciarSessao(amb, c, { ini: 100, fim: 200 });
  amb.relogio.avancar(5000);
  const r = await contar(amb, s, 123.4, 'cam', { id: 'item-x', estimado: true });
  assert.equal(r.status, 200);
  assert.deepEqual(r.corpo, { ok: true });
  const l = linha('item-x');
  assert.deepEqual(
    [l.sessao_id, l.t, l.categoria, l.pessoa_id, l.ip, l.criado_em, l.estimado, l.apagado_em],
    [s.id, 123.4, 'cam', c.ana.id, '127.0.0.1', amb.relogio.t, 1, null],
  );
  assert.equal(
    amb.db.prepare('SELECT atualizado_em FROM sessoes WHERE id = ?').get(s.id).atualizado_em,
    amb.relogio.t,
  );
  const r2 = await contar(amb, s, 124, 'leves', { id: 'item-y' });
  assert.equal(linha('item-y').estimado, 0);
  assert.equal(r2.status, 200);
});

test('contar: exige pessoa, janela aberta e a contagem existente', async () => {
  const c = await montarCenario(amb);
  const s = await iniciarSessao(amb, c, { ini: 0, fim: 100 });
  assert.equal((await contar(amb, s, 10, 'leves', { pessoa: null })).status, 401);
  assert.equal((await contar(amb, s, 10, 'leves', { janela: 'janela-errada' })).status, 409);
  assert.equal(
    (
      await amb.post('/api/sessoes/99999/contagens', c.ana, {
        id: 'a',
        t: 1,
        categoria: 'leves',
        janela: 'x',
      })
    ).status,
    404,
  );
});

test('contar: categoria precisa ser válida para o tipo da origem (veículos × pedestres)', async () => {
  const c = await montarCenario(amb);
  const veic = await iniciarSessao(amb, c, { mov: 'm1A', ini: 0, fim: 100 });
  const ped = await iniciarSessao(amb, c, { mov: 'm2A', ini: 0, fim: 100 });
  for (const [s, cat] of [
    [veic, 'pedAdulto'],
    [veic, 'xyz'],
    [veic, null],
    [ped, 'leves'],
    [ped, 'moto'],
  ]) {
    const r = await contar(amb, s, 10, cat);
    assert.equal(r.status, 400, String(cat));
    assert.equal(r.corpo.erro, 'Categoria inválida para este movimento');
  }
  assert.equal((await contar(amb, veic, 10, 'moto')).status, 200);
  assert.equal((await contar(amb, ped, 10, 'cicMontado')).status, 200);
  assert.equal((await contar(amb, ped, 11, 'pedPne')).status, 200);
});

test('contar: identificador e tempo são obrigatórios', async () => {
  const c = await montarCenario(amb);
  const s = await iniciarSessao(amb, c, { ini: 0, fim: 100 });
  let r = await amb.post(`/api/sessoes/${s.id}/contagens`, c.ana, {
    t: 10,
    categoria: 'leves',
    janela: s.janela,
  });
  assert.equal(r.status, 400);
  assert.equal(r.corpo.erro, 'Contagem sem identificador');
  r = await amb.post(`/api/sessoes/${s.id}/contagens`, c.ana, {
    id: 'k1',
    t: 'abc',
    categoria: 'leves',
    janela: s.janela,
  });
  assert.equal(r.status, 400);
  assert.equal(r.corpo.erro, 'Tempo do vídeo inválido');
  r = await amb.post(`/api/sessoes/${s.id}/contagens`, c.ana, {
    id: 'k2',
    categoria: 'leves',
    janela: s.janela,
  });
  assert.equal(r.status, 400);
});

test('contar: item fora do trecho (tolerância de 0,5 s) → 409', async () => {
  const c = await montarCenario(amb);
  const s = await iniciarSessao(amb, c, { ini: 100, fim: 200 });
  for (const t of [99.5, 100, 200, 200.5])
    assert.equal((await contar(amb, s, t)).status, 200, 't=' + t);
  for (const t of [99.4, 200.6, 0, 500]) {
    const r = await contar(amb, s, t);
    assert.equal(r.status, 409, 't=' + t);
    assert.equal(r.corpo.erro, 'Fora do trecho escolhido para esta contagem');
  }
  assert.equal(nItens(s.id), 4);
});

test('contar: idempotente pelo id do cliente — repetir não duplica e responde "repetida"', async () => {
  const c = await montarCenario(amb);
  const s = await iniciarSessao(amb, c, { ini: 100, fim: 200 });
  const a = await contar(amb, s, 150, 'leves', { id: 'dup-1' });
  assert.deepEqual(a.corpo, { ok: true });
  const b = await contar(amb, s, 150, 'leves', { id: 'dup-1' });
  assert.equal(b.status, 200);
  assert.deepEqual(b.corpo, { ok: true, repetida: true });
  assert.equal(nItens(s.id), 1);
});

test('contar: a idempotência vem ANTES da checagem do trecho (repetição fora do trecho ainda é "repetida")', async () => {
  const c = await montarCenario(amb);
  const s = await iniciarSessao(amb, c, { ini: 100, fim: 200 });
  await contar(amb, s, 150, 'leves', { id: 'dup-2' });
  const r = await contar(amb, s, 5, 'leves', { id: 'dup-2' }); // t fora do trecho, mas o id já existe
  assert.equal(r.status, 200);
  assert.equal(r.corpo.repetida, true);
  // já um id novo com o mesmo t fora do trecho é recusado
  assert.equal((await contar(amb, s, 5, 'leves', { id: 'dup-3' })).status, 409);
  // a validação de categoria e de tempo vem antes da idempotência
  assert.equal((await contar(amb, s, 150, 'xyz', { id: 'dup-2' })).status, 400);
  // o id é único no banco inteiro: o de um item de OUTRA sessão é recusado, e nada é gravado
  const s2 = await iniciarSessao(amb, c, { mov: 'm1B', ini: 0, fim: 100 });
  const r2 = await contar(amb, s2, 10, 'leves', { id: 'dup-2' });
  assert.equal(r2.status, 409);
  assert.equal(r2.corpo.erro, 'Este identificador de contagem já foi usado em outra contagem');
  assert.equal(nItens(s2.id), 0);
  assert.equal(linha('dup-2').sessao_id, s.id);
});

test('contar (modo normal): item dentro de trecho já salvo → 409, com tolerância de 300 ms nas pontas', async () => {
  const c = await montarCenario(amb);
  // Ana salva 16:39:06–16:40:46 (drone 100–200 s). No celular (começa 65 s depois) isso é 35–135 s.
  const ana = await iniciarSessao(amb, c, { ini: 100, fim: 200 });
  await cobrir(amb, ana, [[100, 200]]);
  await salvar(amb, ana);
  const beto = await iniciarSessao(amb, c, { pessoa: c.beto, video: 'celular', ini: 0, fim: 300 });
  const r = await contar(amb, beto, 100); // 16:40:11
  assert.equal(r.status, 409);
  assert.deepEqual(r.corpo, {
    erro: 'O horário 16:40:11 de 1A já foi contado por Ana (DJI_0001.MOV)',
    trecho_de: 'Ana',
  });
  // fora do trecho salvo: pode
  assert.equal((await contar(amb, beto, 10)).status, 200);
  assert.equal((await contar(amb, beto, 200)).status, 200);
  // pontas: 250 ms para dentro ainda passa (tolerância de 300 ms); 350 ms para dentro não
  assert.equal((await contar(amb, beto, 35.25)).status, 200);
  assert.equal((await contar(amb, beto, 35.35)).status, 409);
  assert.equal((await contar(amb, beto, 134.75)).status, 200);
  assert.equal((await contar(amb, beto, 134.65)).status, 409);
});

test('contar (modo substituir): pode contar em cima de trecho já salvo; rascunho de outro não bloqueia', async () => {
  const c = await montarCenario(amb);
  const ana = await iniciarSessao(amb, c, { ini: 100, fim: 200 });
  await cobrir(amb, ana, [[100, 200]]);
  await salvar(amb, ana);
  const beto = await iniciarSessao(amb, c, {
    pessoa: c.beto,
    video: 'celular',
    ini: 0,
    fim: 300,
    substitui: true,
  });
  assert.equal((await contar(amb, beto, 100)).status, 200);
});

test('contar: só trechos SALVOS bloqueiam; rascunho de outro movimento ou descartado não', async () => {
  const c = await montarCenario(amb);
  const a = await iniciarSessao(amb, c, { ini: 100, fim: 200 }); // rascunho, não salvo
  await cobrir(amb, a, [[100, 200]]);
  // celular em outro horário (a reserva é por horário: começa depois de 16:40:46 = 135 s)
  const b = await iniciarSessao(amb, c, { pessoa: c.beto, video: 'celular', ini: 135, fim: 300 });
  assert.equal((await contar(amb, b, 140)).status, 200);
  // descartar a de Ana: ainda sem bloqueio
  await amb.post(`/api/sessoes/${a.id}/descartar`, c.ana, {});
  assert.equal((await contar(amb, b, 150)).status, 200);
});

test('COMPORTAMENTO ATUAL: contar numa contagem já salva continua permitido (o servidor só checa descartada)', async () => {
  const c = await montarCenario(amb);
  const s = await iniciarSessao(amb, c, { ini: 100, fim: 200 });
  await contar(amb, s, 150);
  await salvar(amb, s);
  assert.equal((await contar(amb, s, 160)).status, 200);
  assert.equal(nItens(s.id), 2);
  await amb.post(`/api/sessoes/${s.id}/descartar`, c.ana, {});
  const r = await contar(amb, s, 170);
  assert.equal(r.status, 409); // descartada: aí sim recusa (a janela foi apagada, mas o status é checado antes)
  assert.equal(r.corpo.erro, 'Esta contagem foi descartada');
});

// ---------------------------------------------------------------------------
// Coberturas
// ---------------------------------------------------------------------------
test('coberturas: recortadas ao trecho da contagem; entradas inválidas são ignoradas', async () => {
  const c = await montarCenario(amb);
  const s = await iniciarSessao(amb, c, { ini: 100, fim: 200 });
  const r = await cobrir(amb, s, [
    [50, 150],
    [190, 400],
    [300, 350],
    ['x', 5],
    [160, 150],
    null,
    'abc',
  ]);
  assert.equal(r.status, 200);
  // [300,350] vira o ponto [200,200]; os inválidos somem; o buraco de 40 s entre 150 e 190 é preenchido (pulo)
  assert.deepEqual(cobs(s.id), [[100, 200]]);
  const e = await estado(amb, s);
  assert.deepEqual(e.coberturas, [[100, 200]]);
});

test('coberturas: sem trechos válidos não muda nada; exige janela aberta', async () => {
  const c = await montarCenario(amb);
  const s = await iniciarSessao(amb, c, { ini: 100, fim: 200 });
  await cobrir(amb, s, [[100, 120]]);
  assert.equal((await cobrir(amb, s, [])).status, 200);
  assert.equal(
    (
      await amb.post(`/api/sessoes/${s.id}/coberturas`, c.ana, {
        trechos: 'nada',
        janela: s.janela,
      })
    ).status,
    200,
  );
  assert.deepEqual(cobs(s.id), [[100, 120]]);
  const r = await amb.post(`/api/sessoes/${s.id}/coberturas`, c.ana, {
    trechos: [[100, 110]],
    janela: 'outra',
  });
  assert.equal(r.status, 409);
  assert.equal(r.corpo.sem_presenca, true);
});

test('coberturas: avanços de até 60 s entre trechos assistidos são preenchidos (preencherPulos)', async () => {
  const c = await montarCenario(amb);
  const s = await iniciarSessao(amb, c, { ini: 0, fim: 400 });
  await cobrir(amb, s, [[0, 10]]);
  await cobrir(amb, s, [[40, 50]]); // pulo de 30 s: preenche
  assert.deepEqual(cobs(s.id), [[0, 50]]);
  await cobrir(amb, s, [[120, 130]]); // pulo de 70 s: não preenche
  assert.deepEqual(cobs(s.id), [
    [0, 50],
    [120, 130],
  ]);
  await cobrir(amb, s, [[100, 110]]); // 50 s depois do 1º bloco e 10 s antes do 2º: junta tudo
  assert.deepEqual(cobs(s.id), [[0, 130]]);
});

test('coberturas: descontam o trecho já salvo por outra contagem e o pulo não invade o bloqueado', async () => {
  const c = await montarCenario(amb);
  // Ana salva drone 100–150 s (16:39:06–16:39:56) → no celular: 35–85 s
  const ana = await iniciarSessao(amb, c, { ini: 100, fim: 150 });
  await cobrir(amb, ana, [[100, 150]]);
  await salvar(amb, ana);
  const beto = await iniciarSessao(amb, c, { pessoa: c.beto, video: 'celular', ini: 0, fim: 300 });
  await cobrir(amb, beto, [[0, 300]]);
  // o buraco de 50 s (35–85) poderia ser "pulado", mas está bloqueado: continua de fora
  assert.deepEqual(cobs(beto.id), [
    [0, 35],
    [85, 300],
  ]);
  const e = await estado(amb, beto);
  assert.deepEqual(
    e.salvas.map(x => [x.i, x.f, x.pessoa]),
    [[H(16, 39, 6), H(16, 39, 56), 'Ana']],
  );
});

test('coberturas (modo substituir): não descontam o que já foi salvo', async () => {
  const c = await montarCenario(amb);
  const ana = await iniciarSessao(amb, c, { ini: 100, fim: 150 });
  await cobrir(amb, ana, [[100, 150]]);
  await salvar(amb, ana);
  const beto = await iniciarSessao(amb, c, {
    pessoa: c.beto,
    video: 'celular',
    ini: 0,
    fim: 300,
    substitui: true,
  });
  await cobrir(amb, beto, [[0, 300]]);
  assert.deepEqual(cobs(beto.id), [[0, 300]]);
});

test('coberturas: rascunhos de outras pessoas não descontam (só o que foi salvo)', async () => {
  const c = await montarCenario(amb);
  const ana = await iniciarSessao(amb, c, { ini: 0, fim: 100 });
  await cobrir(amb, ana, [[0, 100]]);
  const beto = await iniciarSessao(amb, c, {
    pessoa: c.beto,
    video: 'celular',
    ini: 100,
    fim: 300,
  });
  await cobrir(amb, beto, [[100, 300]]);
  assert.deepEqual(cobs(beto.id), [[100, 300]]);
});

// ---------------------------------------------------------------------------
// Desfazer
// ---------------------------------------------------------------------------
test('desfazer: marca como apagado (não apaga a linha), com quem desfez e o motivo', async () => {
  const c = await montarCenario(amb);
  const s = await iniciarSessao(amb, c, { ini: 0, fim: 100 });
  await contar(amb, s, 10, 'leves', { id: 'u1' });
  await contar(amb, s, 20, 'leves', { id: 'u2' });
  amb.relogio.avancar(7000);
  const r = await amb.del('/api/contagens/u1', c.ana);
  assert.deepEqual(r.corpo, { ok: true });
  const l = linha('u1');
  assert.deepEqual(
    [l.apagado_em, l.apagado_por, l.apagado_motivo],
    [amb.relogio.t, c.ana.id, 'desfeita'],
  );
  assert.equal(nItens(s.id, 'todos'), 2);
  assert.deepEqual(
    (await estado(amb, s)).contagens.map(x => x.id),
    ['u2'],
  );
  // motivo de ajuste manual
  await amb.del('/api/contagens/u2?motivo=ajuste', c.ana);
  assert.equal(linha('u2').apagado_motivo, 'ajuste manual do valor da faixa');
});

test('desfazer: id inexistente responde ok; desfazer duas vezes não muda a marca original', async () => {
  const c = await montarCenario(amb);
  const s = await iniciarSessao(amb, c, { ini: 0, fim: 100 });
  await contar(amb, s, 10, 'leves', { id: 'v1' });
  assert.deepEqual((await amb.del('/api/contagens/nao-existe', c.ana)).corpo, { ok: true });
  await amb.del('/api/contagens/v1', c.ana);
  const antes = linha('v1');
  amb.relogio.avancar(9000);
  assert.equal((await amb.del('/api/contagens/v1', c.ana)).status, 200);
  assert.deepEqual(linha('v1'), antes);
});

test('desfazer: quem pode — autor sempre; outra pessoa só com a contagem aberta (revisando); senão 403', async () => {
  const c = await montarCenario(amb);
  const s = await iniciarSessao(amb, c, { ini: 0, fim: 100, janela: 'ana-1' });
  await contar(amb, s, 10, 'leves', { id: 'w1' });
  await contar(amb, s, 20, 'leves', { id: 'w2' });
  // Beto não abriu a contagem
  let r = await amb.del('/api/contagens/w1', c.beto);
  assert.equal(r.status, 403);
  assert.equal(r.corpo.erro, 'Abra a contagem para desfazer itens dela');
  assert.equal(linha('w1').apagado_em, null);
  assert.equal((await amb.del('/api/contagens/w1', null)).status, 401);
  // Beto abre para revisar (depois que a Ana saiu) e então pode desfazer o item dela
  await amb.post('/api/presencas/liberar', null, { janela: 'ana-1' });
  await amb.post(`/api/sessoes/${s.id}/abrir`, c.beto, { janela: 'beto-1' });
  r = await amb.del('/api/contagens/w1', c.beto);
  assert.equal(r.status, 200);
  assert.equal(linha('w1').apagado_por, c.beto.id);
  // a presença do Beto vence: volta o 403
  amb.relogio.avancar(30_001);
  assert.equal((await amb.del('/api/contagens/w2', c.beto)).status, 403);
  // a Ana, autora, desfaz sem precisar de janela aberta
  assert.equal((await amb.del('/api/contagens/w2', c.ana)).status, 200);
  assert.equal(linha('w2').apagado_por, c.ana.id);
});

test('desfazer: contagem descartada → 409; projeto encerrado → 409', async () => {
  const c = await montarCenario(amb);
  const s = await iniciarSessao(amb, c, { ini: 0, fim: 100 });
  await contar(amb, s, 10, 'leves', { id: 'z1' });
  await amb.put('/api/projetos/' + c.projetoId, c.ana, { encerrado: true, forcar: true });
  let r = await amb.del('/api/contagens/z1', c.ana);
  assert.equal(r.status, 409);
  assert.match(r.corpo.erro, /^O projeto está encerrado/);
  await amb.put('/api/projetos/' + c.projetoId, c.ana, { encerrado: false });
  await amb.post(`/api/sessoes/${s.id}/descartar`, c.ana, {});
  const outra = await iniciarSessao(amb, c, { mov: 'm1B', ini: 0, fim: 100 });
  await contar(amb, outra, 10, 'leves', { id: 'z2' });
  await amb.post(`/api/sessoes/${outra.id}/descartar`, c.ana, {});
  r = await amb.del('/api/contagens/z2', c.ana);
  assert.equal(r.status, 409);
  assert.equal(r.corpo.erro, 'Esta contagem foi descartada');
});

// ---------------------------------------------------------------------------
// Reiniciar e apagar trecho
// ---------------------------------------------------------------------------
test('reiniciar: zera itens e coberturas (itens ficam marcados) e registra o evento', async () => {
  const c = await montarCenario(amb);
  const s = await iniciarSessao(amb, c, { ini: 0, fim: 200 });
  await contar(amb, s, 10, 'leves', { id: 'r1' });
  await contar(amb, s, 20, 'cam', { id: 'r2' });
  await contar(amb, s, 30, 'leves', { id: 'r3' });
  await amb.del('/api/contagens/r3', c.ana); // já desfeito: não conta como zerado
  await cobrir(amb, s, [[0, 100]]);
  amb.relogio.avancar(3000);
  const r = await amb.post(`/api/sessoes/${s.id}/reiniciar`, c.ana, { janela: s.janela });
  assert.equal(r.status, 200);
  assert.deepEqual(r.corpo, { ok: true, zerados: 2 });
  assert.equal(nItens(s.id), 0);
  assert.equal(nItens(s.id, 'todos'), 3);
  assert.deepEqual(
    [linha('r1').apagado_motivo, linha('r1').apagado_por, linha('r1').apagado_em],
    ['contagem reiniciada', c.ana.id, amb.relogio.t],
  );
  assert.equal(linha('r3').apagado_motivo, 'desfeita'); // a marca antiga é preservada
  assert.deepEqual(cobs(s.id), []);
  assert.equal(
    (await eventos(c))[0],
    `reiniciou a contagem #${s.id} de 1A em DJI_0001.MOV (2 itens zerados)`,
  );
});

test('reiniciar: exige a janela aberta', async () => {
  const c = await montarCenario(amb);
  const s = await iniciarSessao(amb, c, { ini: 0, fim: 200 });
  const r = await amb.post(`/api/sessoes/${s.id}/reiniciar`, c.ana, { janela: 'outra' });
  assert.equal(r.status, 409);
  assert.equal(r.corpo.sem_presenca, true);
});

test('apagar-trecho: apaga os itens do intervalo (tolerância de 0,05 s), de qualquer pessoa, com o trecho no motivo', async () => {
  const c = await montarCenario(amb);
  const s = await iniciarSessao(amb, c, { ini: 100, fim: 200, janela: 'ana-1' });
  const ts = { a: 109.9, b: 109.96, c: 110, d: 115, e: 120, f: 120.04, g: 120.1 };
  for (const [id, t] of Object.entries(ts)) await contar(amb, s, t, 'leves', { id: 'at-' + id });
  amb.relogio.avancar(2000);
  const r = await amb.post(`/api/sessoes/${s.id}/apagar-trecho`, c.ana, {
    ini: 120,
    fim: 110,
    janela: 'ana-1',
  }); // ini > fim: troca
  assert.equal(r.status, 200);
  assert.deepEqual(r.corpo, { ok: true, apagados: 5 });
  const apagados = Object.keys(ts).filter(k => linha('at-' + k).apagado_em != null);
  assert.deepEqual(apagados, ['b', 'c', 'd', 'e', 'f']);
  // 110 s do drone = 16:37:26 + 110 s
  assert.equal(linha('at-c').apagado_motivo, 'apagado no trecho 16:39:16–16:39:26');
  assert.equal(linha('at-c').apagado_por, c.ana.id);
  assert.equal(
    (await eventos(c))[0],
    `apagou 5 itens de 16:39:16–16:39:26 em a contagem #${s.id} de 1A em DJI_0001.MOV`,
  );
});

test('apagar-trecho: filtro por categoria; validações; outra pessoa com a contagem aberta também apaga', async () => {
  const c = await montarCenario(amb);
  const s = await iniciarSessao(amb, c, { ini: 100, fim: 200, janela: 'ana-1' });
  await contar(amb, s, 110, 'leves', { id: 'ct-1' });
  await contar(amb, s, 111, 'cam', { id: 'ct-2' });
  await contar(amb, s, 112, 'cam', { id: 'ct-3' });
  const url = `/api/sessoes/${s.id}/apagar-trecho`;
  let r = await amb.post(url, c.ana, { ini: 'x', fim: 5, janela: 'ana-1' });
  assert.equal(r.status, 400);
  assert.equal(r.corpo.erro, 'Trecho inválido');
  r = await amb.post(url, c.ana, { ini: 100, fim: 150, categoria: 'pedAdulto', janela: 'ana-1' });
  assert.equal(r.status, 400);
  assert.equal(r.corpo.erro, 'Categoria inválida');
  r = await amb.post(url, c.ana, { ini: 100, fim: 150, categoria: 'cam', janela: 'ana-1' });
  assert.deepEqual(r.corpo, { ok: true, apagados: 2 });
  assert.equal(linha('ct-1').apagado_em, null);
  assert.equal(linha('ct-2').apagado_motivo, 'apagado no trecho 16:39:06–16:39:56');
  // Beto abre para revisar e apaga o que sobrou (item da Ana)
  await amb.post('/api/presencas/liberar', null, { janela: 'ana-1' });
  await amb.post(`/api/sessoes/${s.id}/abrir`, c.beto, { janela: 'beto-1' });
  r = await amb.post(url, c.beto, { ini: 100, fim: 150, janela: 'beto-1' });
  assert.deepEqual(r.corpo, { ok: true, apagados: 1 });
  assert.equal(linha('ct-1').apagado_por, c.beto.id);
  // sem janela aberta
  assert.equal((await amb.post(url, c.ana, { ini: 100, fim: 150, janela: 'ana-1' })).status, 409);
});

// ---------------------------------------------------------------------------
// Descartar
// ---------------------------------------------------------------------------
test('descartar a própria contagem: itens marcados, coberturas e presenças apagadas, status e quem descartou', async () => {
  const c = await montarCenario(amb);
  const s = await iniciarSessao(amb, c, { ini: 0, fim: 200 });
  await contar(amb, s, 10, 'leves', { id: 'd1' });
  await cobrir(amb, s, [[0, 100]]);
  amb.relogio.avancar(4000);
  const r = await amb.post(`/api/sessoes/${s.id}/descartar`, c.ana, {});
  assert.deepEqual(r.corpo, { ok: true });
  const row = amb.db.prepare('SELECT * FROM sessoes WHERE id = ?').get(s.id);
  assert.deepEqual(
    [row.status, row.descartado_em, row.descartado_por, row.atualizado_em],
    ['descartada', amb.relogio.t, c.ana.id, amb.relogio.t],
  );
  assert.deepEqual(
    [linha('d1').apagado_motivo, linha('d1').apagado_por],
    ['contagem descartada', c.ana.id],
  );
  assert.deepEqual(cobs(s.id), []);
  assert.equal(
    amb.db.prepare('SELECT COUNT(*) n FROM presencas WHERE sessao_id = ?').get(s.id).n,
    0,
  );
  assert.equal((await estado(amb, s)).pode_editar, false);
  // descartar de novo é inofensivo
  assert.deepEqual((await amb.post(`/api/sessoes/${s.id}/descartar`, c.ana, {})).corpo, {
    ok: true,
  });
  assert.equal((await eventos(c))[0], `descartou a contagem #${s.id} de 1A em DJI_0001.MOV`);
});

test('descartar contagem de outra pessoa: bloqueado se ela está com a janela aberta; senão pede confirmação', async () => {
  const c = await montarCenario(amb);
  const s = await iniciarSessao(amb, c, { ini: 0, fim: 200 });
  await contar(amb, s, 10, 'leves', { id: 'o1' });
  // Ana está com a contagem aberta: nem confirmando
  let r = await amb.post(`/api/sessoes/${s.id}/descartar`, c.beto, {
    confirmar_de_outra_pessoa: true,
  });
  assert.equal(r.status, 409);
  assert.equal(r.corpo.erro, 'Ana está com esta contagem aberta agora');
  // a Ana sai: ainda precisa confirmar
  amb.relogio.avancar(30_001);
  r = await amb.post(`/api/sessoes/${s.id}/descartar`, c.beto, {});
  assert.equal(r.status, 409);
  assert.deepEqual(r.corpo, {
    erro: 'Esta contagem é de Ana. Confirme para descartar mesmo assim.',
    de_outra_pessoa: true,
  });
  assert.equal(
    amb.db.prepare('SELECT status FROM sessoes WHERE id = ?').get(s.id).status,
    'andamento',
  );
  // confirmando, descarta
  r = await amb.post(`/api/sessoes/${s.id}/descartar`, c.beto, { confirmar_de_outra_pessoa: true });
  assert.equal(r.status, 200);
  assert.equal(
    amb.db.prepare('SELECT status, descartado_por FROM sessoes WHERE id = ?').get(s.id)
      .descartado_por,
    c.beto.id,
  );
  assert.equal(linha('o1').apagado_por, c.beto.id);
  assert.equal(
    (await eventos(c))[0],
    `descartou a contagem #${s.id} de 1A em DJI_0001.MOV (era de Ana)`,
  );
});

test('descartar uma contagem já salva também é permitido e tira o trecho dos totais', async () => {
  const c = await montarCenario(amb);
  const s = await iniciarSessao(amb, c, { ini: 0, fim: 200 });
  await contar(amb, s, 10);
  await cobrir(amb, s, [[0, 100]]);
  await salvar(amb, s);
  assert.equal(
    (await amb.get(`/api/projetos/${c.projetoId}/painel`, c.ana)).corpo.contagensTotal,
    1,
  );
  assert.equal((await amb.post(`/api/sessoes/${s.id}/descartar`, c.ana, {})).status, 200);
  assert.equal(
    (await amb.get(`/api/projetos/${c.projetoId}/painel`, c.ana)).corpo.contagensTotal,
    0,
  );
});

test('descartar: exige pessoa, projeto aberto e contagem existente', async () => {
  const c = await montarCenario(amb);
  const s = await iniciarSessao(amb, c, { ini: 0, fim: 200 });
  assert.equal((await amb.post(`/api/sessoes/${s.id}/descartar`, null, {})).status, 401);
  assert.equal((await amb.post('/api/sessoes/99999/descartar', c.ana, {})).status, 404);
  await amb.put('/api/projetos/' + c.projetoId, c.ana, { encerrado: true, forcar: true });
  assert.equal((await amb.post(`/api/sessoes/${s.id}/descartar`, c.ana, {})).status, 409);
});
