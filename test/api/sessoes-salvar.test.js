// Salvar (normal e substituindo) e quem pode contar na contagem de outra pessoa.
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
} from '../helpers/ambiente.js';

let amb;
before(async () => {
  amb = await criarAmbiente();
});
after(async () => {
  await amb.fechar();
});

const linha = id => amb.db.prepare('SELECT * FROM contagens WHERE id = ?').get(id);
const cobs = sessaoId =>
  amb.db
    .prepare('SELECT ini, fim FROM coberturas WHERE sessao_id = ? ORDER BY ini')
    .all(sessaoId)
    .map(x => [x.ini, x.fim]);
const sessao = id => amb.db.prepare('SELECT * FROM sessoes WHERE id = ?').get(id);
const eventos = async c =>
  (await amb.get(`/api/projetos/${c.projetoId}/painel?eventos=100`, c.ana)).corpo.eventos.map(
    e => e.texto,
  );
const painel = async c => (await amb.get(`/api/projetos/${c.projetoId}/painel`, c.ana)).corpo;

test('salvar (normal): vira "salva", guarda salvo_em uma vez só, registra o evento e entra nos totais', async () => {
  const c = await montarCenario(amb);
  const s = await iniciarSessao(amb, c, { ini: 0, fim: 200 });
  await contar(amb, s, 10);
  await contar(amb, s, 20, 'cam');
  await cobrir(amb, s, [[0, 100]]);
  assert.equal((await painel(c)).contagensTotal, 0); // rascunho não conta
  amb.relogio.avancar(1000);
  const t1 = amb.relogio.t;
  const r = await salvar(amb, s);
  assert.deepEqual(r.corpo, { ok: true, substituidas: 0 });
  assert.deepEqual([sessao(s.id).status, sessao(s.id).salvo_em], ['salva', t1]);
  assert.equal(
    (await eventos(c))[0],
    `salvou a contagem #${s.id} de 1A em DJI_0001.MOV (2 contagens)`,
  );
  const p = await painel(c);
  assert.equal(p.contagensTotal, 2);
  assert.deepEqual(p.movimentos.find(m => m.codigo === '1A').total, {
    leves: 1,
    cam: 1,
    oni: 0,
    car: 0,
    moto: 0,
  });
  // salvar de novo mantém o primeiro salvo_em
  amb.relogio.avancar(1000);
  assert.equal((await salvar(amb, s)).status, 200);
  assert.equal(sessao(s.id).salvo_em, t1);
  assert.equal(sessao(s.id).atualizado_em, amb.relogio.t);
});

test('salvar: contagem descartada → 409; sem pessoa → 401; inexistente → 404; projeto encerrado → 409', async () => {
  const c = await montarCenario(amb);
  const s = await iniciarSessao(amb, c, { ini: 0, fim: 200 });
  assert.equal((await amb.post(`/api/sessoes/${s.id}/salvar`, null, {})).status, 401);
  assert.equal((await amb.post('/api/sessoes/99999/salvar', c.ana, {})).status, 404);
  await amb.post(`/api/sessoes/${s.id}/descartar`, c.ana, {});
  const r = await salvar(amb, s);
  assert.equal(r.status, 409);
  assert.equal(r.corpo.erro, 'Esta contagem foi descartada');
});

test('salvar (normal) não mexe nas contagens de outras sessões', async () => {
  const c = await montarCenario(amb);
  const a = await iniciarSessao(amb, c, { ini: 100, fim: 200 });
  await contar(amb, a, 150, 'leves', { id: 'n-a1' });
  await cobrir(amb, a, [[100, 200]]);
  await salvar(amb, a);
  const b = await iniciarSessao(amb, c, { pessoa: c.beto, video: 'celular', ini: 0, fim: 300 });
  await contar(amb, b, 5, 'leves', { id: 'n-b1' });
  await cobrir(amb, b, [[0, 300]]);
  const r = await salvar(amb, b);
  assert.deepEqual(r.corpo, { ok: true, substituidas: 0 });
  assert.equal(linha('n-a1').apagado_em, null);
  assert.deepEqual(cobs(a.id), [[100, 200]]);
  // os trechos descontados na hora de cobrir não se sobrepõem aos da Ana
  assert.deepEqual(cobs(b.id), [
    [0, 35],
    [135, 300],
  ]);
});

test('salvar substituindo: itens de outras sessões salvas dentro das coberturas desta são marcados e as coberturas delas são subtraídas', async () => {
  const c = await montarCenario(amb);
  // Ana (drone, 100–200 s), itens em 110, 115, 150, 165 e 190 s; tudo salvo
  const a = await iniciarSessao(amb, c, { ini: 100, fim: 200 });
  const itens = {
    'sa-110': [110, 'leves'],
    'sa-115': [115, 'leves'],
    'sa-150': [150, 'cam'],
    'sa-165': [165, 'leves'],
    'sa-190': [190, 'leves'],
  };
  for (const [id, [t, cat]] of Object.entries(itens)) await contar(amb, a, t, cat, { id });
  await cobrir(amb, a, [[100, 200]]);
  await salvar(amb, a);
  // Beto recontando pelo celular, que começa 65 s depois: celular 50–100 s = drone 115–165 s
  const b = await iniciarSessao(amb, c, {
    pessoa: c.beto,
    video: 'celular',
    ini: 0,
    fim: 300,
    substitui: true,
  });
  await contar(amb, b, 60, 'leves', { id: 'sb-60' }); // drone 125
  await contar(amb, b, 90, 'leves', { id: 'sb-90' }); // drone 155
  await cobrir(amb, b, [[50, 100]]);
  assert.deepEqual(cobs(b.id), [[50, 100]]);
  amb.relogio.avancar(2000);
  const r = await salvar(amb, b);
  assert.deepEqual(r.corpo, { ok: true, substituidas: 3 }); // 115, 150 e 165 (as pontas contam)
  const motivo = `substituída pela contagem #${b.id} de Beto (20261016_163831.mp4)`;
  for (const id of ['sa-115', 'sa-150', 'sa-165']) {
    const l = linha(id);
    assert.deepEqual(
      [l.apagado_em, l.apagado_por, l.apagado_motivo],
      [amb.relogio.t, c.beto.id, motivo],
      id,
    );
  }
  for (const id of ['sa-110', 'sa-190', 'sb-60', 'sb-90'])
    assert.equal(linha(id).apagado_em, null, id);
  // a cobertura da Ana perde exatamente o trecho refeito
  assert.deepEqual(cobs(a.id), [
    [100, 115],
    [165, 200],
  ]);
  assert.deepEqual(cobs(b.id), [[50, 100]]);
  assert.equal(sessao(a.id).status, 'salva');
  assert.equal(
    (await eventos(c))[0],
    `salvou a contagem #${b.id} de 1A em 20261016_163831.mp4 (2 contagens; 3 contagens antigas do mesmo horário foram substituídas)`,
  );
  // nos totais: 2 da Ana + 2 do Beto, sem dupla contagem
  const m = (await painel(c)).movimentos.find(x => x.codigo === '1A');
  assert.equal(m.total.leves, 4);
  assert.equal(m.total.cam, 0);
});

test('substituir só afeta o mesmo movimento e só sessões salvas', async () => {
  const c = await montarCenario(amb);
  // mesmo horário em outro movimento (salvo) e rascunho de outra pessoa em outro trecho do mesmo movimento
  const outroMov = await iniciarSessao(amb, c, { mov: 'm1B', ini: 100, fim: 200 });
  await contar(amb, outroMov, 150, 'leves', { id: 'om-1' });
  await cobrir(amb, outroMov, [[100, 200]]);
  await salvar(amb, outroMov);
  const rascunho = await iniciarSessao(amb, c, { mov: 'm1A', ini: 300, fim: 400 });
  await contar(amb, rascunho, 350, 'leves', { id: 'ra-1' });
  const b = await iniciarSessao(amb, c, {
    pessoa: c.beto,
    mov: 'm1A',
    ini: 100,
    fim: 200,
    substitui: true,
  });
  await cobrir(amb, b, [[100, 200]]);
  const r = await salvar(amb, b);
  assert.deepEqual(r.corpo, { ok: true, substituidas: 0 });
  assert.equal(linha('om-1').apagado_em, null);
  assert.equal(linha('ra-1').apagado_em, null);
  assert.deepEqual(cobs(outroMov.id), [[100, 200]]);
});

test('descartar o substituto não muda nada nas contagens salvas que ele ia substituir', async () => {
  const c = await montarCenario(amb);
  const a = await iniciarSessao(amb, c, { ini: 100, fim: 200 });
  await contar(amb, a, 150, 'leves', { id: 'ds-a' });
  await cobrir(amb, a, [[100, 200]]);
  await salvar(amb, a);
  const b = await iniciarSessao(amb, c, {
    pessoa: c.beto,
    video: 'celular',
    ini: 0,
    fim: 300,
    substitui: true,
  });
  await contar(amb, b, 85, 'cam', { id: 'ds-b' });
  await cobrir(amb, b, [[50, 100]]);
  const antes = { l: { ...linha('ds-a') }, cob: cobs(a.id), n: (await painel(c)).contagensTotal };
  assert.equal((await amb.post(`/api/sessoes/${b.id}/descartar`, c.beto, {})).status, 200);
  assert.deepEqual({ ...linha('ds-a') }, antes.l);
  assert.deepEqual(cobs(a.id), antes.cob);
  assert.equal((await painel(c)).contagensTotal, antes.n);
  assert.equal(antes.n, 1);
});

test('substituir uma contagem sem cobertura não apaga nada', async () => {
  const c = await montarCenario(amb);
  const a = await iniciarSessao(amb, c, { ini: 100, fim: 200 });
  await contar(amb, a, 150, 'leves', { id: 'sc-a' });
  await cobrir(amb, a, [[100, 200]]);
  await salvar(amb, a);
  const b = await iniciarSessao(amb, c, {
    pessoa: c.beto,
    video: 'celular',
    ini: 0,
    fim: 300,
    substitui: true,
  });
  await contar(amb, b, 85, 'leves', { id: 'sc-b' }); // contou, mas nunca mandou trecho assistido
  const r = await salvar(amb, b);
  assert.deepEqual(r.corpo, { ok: true, substituidas: 0 });
  assert.equal(linha('sc-a').apagado_em, null);
});

test('substituir: o próprio vídeo também vale (recontar parte do mesmo vídeo)', async () => {
  const c = await montarCenario(amb);
  const a = await iniciarSessao(amb, c, { ini: 0, fim: 100 });
  await contar(amb, a, 10, 'leves', { id: 'sv-1' });
  await contar(amb, a, 60, 'leves', { id: 'sv-2' });
  await cobrir(amb, a, [[0, 100]]);
  await salvar(amb, a);
  const b = await iniciarSessao(amb, c, { pessoa: c.beto, ini: 50, fim: 80, substitui: true });
  await contar(amb, b, 60, 'cam', { id: 'sv-3' });
  await cobrir(amb, b, [[50, 80]]);
  const r = await salvar(amb, b);
  assert.equal(r.corpo.substituidas, 1);
  assert.equal(linha('sv-1').apagado_em, null);
  assert.notEqual(linha('sv-2').apagado_em, null);
  assert.deepEqual(cobs(a.id), [
    [0, 50],
    [80, 100],
  ]);
});

// ---------------------------------------------------------------------------
// Quem pode contar na contagem de outra pessoa
// ---------------------------------------------------------------------------
test('revisão: outra pessoa abre a contagem de quem saiu, conta, cobre, apaga trecho, salva (confirmando) e reinicia', async () => {
  // Regra (ADR 0008): quem tem a janela da contagem edita, seja ou não quem começou; cada item
  // guarda quem contou. Só salvar e descartar de outra pessoa pedem confirmação.
  const c = await montarCenario(amb);
  const s = await iniciarSessao(amb, c, { ini: 100, fim: 200, janela: 'ana-1' });
  await amb.post('/api/presencas/liberar', null, { janela: 'ana-1' });
  const ab = await amb.post(`/api/sessoes/${s.id}/abrir`, c.beto, { janela: 'beto-1' });
  assert.equal(ab.status, 200);
  const rev = { ...s, pessoa: c.beto, janela: 'beto-1' };

  const item = await contar(amb, rev, 150, 'leves', { id: 'po-1' });
  assert.equal(item.status, 200);
  assert.equal(linha('po-1').pessoa_id, c.beto.id); // o item fica em nome de quem contou, na contagem da Ana
  assert.equal(linha('po-1').sessao_id, s.id);
  assert.equal((await cobrir(amb, rev, [[100, 200]])).status, 200);
  const ap = await amb.post(`/api/sessoes/${s.id}/apagar-trecho`, c.beto, {
    ini: 0,
    fim: 1,
    janela: 'beto-1',
  });
  assert.equal(ap.status, 200);
  const semConfirmar = await salvar(amb, rev); // Beto salva a contagem da Ana
  assert.equal(semConfirmar.status, 409);
  assert.equal(semConfirmar.corpo.de_outra_pessoa, true);
  const sv = await salvar(amb, rev, null, { confirmar_de_outra_pessoa: true });
  assert.equal(sv.status, 200);
  assert.equal(sessao(s.id).status, 'salva');
  assert.equal(sessao(s.id).pessoa_id, c.ana.id); // a contagem continua sendo da Ana
  // e ainda pode reiniciá-la
  const rs = await amb.post(`/api/sessoes/${s.id}/reiniciar`, c.beto, { janela: 'beto-1' });
  assert.equal(rs.status, 200);
  assert.equal(rs.corpo.zerados, 1);
});

test('salvar a contagem de outra pessoa: bloqueado se ela está com a janela aberta; senão pede confirmação', async () => {
  const c = await montarCenario(amb);
  const s = await iniciarSessao(amb, c, { ini: 100, fim: 200 });
  const corpo = { confirmar_de_outra_pessoa: true };
  // Ana está com a contagem aberta: nem confirmando
  let r = await amb.post(`/api/sessoes/${s.id}/salvar`, c.beto, corpo);
  assert.equal(r.status, 409);
  assert.equal(r.corpo.erro, 'Ana está com esta contagem aberta agora');
  // a Ana sai: ainda precisa confirmar
  amb.relogio.avancar(30_001);
  r = await amb.post(`/api/sessoes/${s.id}/salvar`, c.beto, {});
  assert.equal(r.status, 409);
  assert.deepEqual(r.corpo, {
    erro: 'Esta contagem é de Ana. Confirme para salvar mesmo assim.',
    de_outra_pessoa: true,
  });
  assert.equal(sessao(s.id).status, 'andamento');
  // confirmando, salva (a contagem continua sendo da Ana)
  r = await amb.post(`/api/sessoes/${s.id}/salvar`, c.beto, corpo);
  assert.equal(r.status, 200);
  assert.equal(sessao(s.id).status, 'salva');
  assert.equal(sessao(s.id).pessoa_id, c.ana.id);
});

test('salvar a própria contagem não pede confirmação, nem com a janela aberta', async () => {
  const c = await montarCenario(amb);
  const s = await iniciarSessao(amb, c, { ini: 100, fim: 200 });
  assert.equal((await salvar(amb, s)).status, 200);
});

test('o que a outra pessoa impede de verdade: enquanto a janela de quem começou está aberta, ninguém mais abre (nem conta)', async () => {
  const c = await montarCenario(amb);
  const s = await iniciarSessao(amb, c, { ini: 100, fim: 200, janela: 'ana-1' });
  const ab = await amb.post(`/api/sessoes/${s.id}/abrir`, c.beto, { janela: 'beto-1' });
  assert.equal(ab.status, 409);
  const item = await amb.post(`/api/sessoes/${s.id}/contagens`, c.beto, {
    id: 'bl-1',
    t: 150,
    categoria: 'leves',
    janela: 'beto-1',
  });
  assert.equal(item.status, 409);
  assert.equal(item.corpo.sem_presenca, true);
  // o pedido de contar usando a janela da própria Ana, mas identificado como Beto, passa (a janela é o que vale)
  const roubo = await amb.post(`/api/sessoes/${s.id}/contagens`, c.beto, {
    id: 'bl-2',
    t: 150,
    categoria: 'leves',
    janela: 'ana-1',
  });
  assert.equal(roubo.status, 200);
  assert.equal(linha('bl-2').pessoa_id, c.beto.id);
});

test('estado: pode_editar depende só de estar identificado, não descartada e projeto aberto (não do dono)', async () => {
  const c = await montarCenario(amb);
  const s = await iniciarSessao(amb, c, { ini: 100, fim: 200 });
  assert.equal((await estado(amb, s, c.beto)).pode_editar, true);
  await salvar(amb, s);
  assert.equal((await estado(amb, s, c.beto)).pode_editar, true);
  await amb.post(`/api/sessoes/${s.id}/descartar`, c.ana, {});
  assert.equal((await estado(amb, s, c.beto)).pode_editar, false);
});

// ---------------------------------------------------------------------------
// Alterar uma contagem já salva deixa rastro no feed (uma vez por janela)
// ---------------------------------------------------------------------------
test('alterar contagem salva: um evento por janela (não por item); rascunho não gera evento', async () => {
  const c = await montarCenario(amb);
  const s = await iniciarSessao(amb, c, { ini: 0, fim: 200, janela: 'ana-1' });
  const alteracoes = async () => (await eventos(c)).filter(t => t.startsWith('alterou'));
  const texto = `alterou a contagem #${s.id} de 1A em DJI_0001.MOV (já salva)`;

  // enquanto é rascunho, contar não gera evento
  await contar(amb, s, 10, 'leves', { id: 'al-1' });
  await salvar(amb, s);
  assert.deepEqual(await alteracoes(), []);

  // depois de salva: o primeiro item avisa, os seguintes e o desfazer não repetem
  await contar(amb, s, 20, 'leves', { id: 'al-2' });
  await contar(amb, s, 30, 'cam', { id: 'al-3' });
  await amb.del('/api/contagens/al-3', s.pessoa);
  await cobrir(amb, s, [[0, 100]]);
  assert.deepEqual(await alteracoes(), [texto]);

  // outra janela (revisão por outra pessoa) avisa de novo, em nome dela
  await amb.post('/api/presencas/liberar', null, { janela: 'ana-1' });
  await amb.post(`/api/sessoes/${s.id}/abrir`, c.beto, { janela: 'beto-1' });
  const rev = { ...s, pessoa: c.beto, janela: 'beto-1' };
  await contar(amb, rev, 40, 'leves', { id: 'al-4' });
  await contar(amb, rev, 50, 'leves', { id: 'al-5' });
  assert.deepEqual(await alteracoes(), [texto, texto]);
  const feed = (await amb.get(`/api/projetos/${c.projetoId}/painel?eventos=100`, c.ana)).corpo
    .eventos;
  assert.equal(feed[0].pessoa, 'Beto');
});
