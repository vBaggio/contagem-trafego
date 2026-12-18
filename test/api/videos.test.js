// Vídeos: leitura da pasta, ajuste de horário, vídeo com problema, exclusão e transmissão com Range.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  criarAmbiente,
  montarCenario,
  gravarVideosPadrao,
  iniciarSessao,
  H,
} from '../helpers/ambiente.js';
import { gravarMp4 } from '../helpers/mp4.js';

let amb;
before(async () => {
  amb = await criarAmbiente();
});
after(async () => {
  await amb.fechar();
});

const lerPasta = (c, pasta, pessoa) =>
  amb.post(
    `/api/projetos/${c.projetoId}/videos/ler-pasta`,
    pessoa === undefined ? c.ana : pessoa,
    pasta === undefined ? {} : { pasta },
  );
const videos = async c => (await amb.get('/api/projetos/' + c.projetoId, c.ana)).corpo.videos;
const eventos = async c =>
  (await amb.get(`/api/projetos/${c.projetoId}/painel?eventos=100`, c.ana)).corpo.eventos.map(
    e => e.texto,
  );

test('ler-pasta: exige pessoa e uma pasta (do corpo ou já gravada no projeto)', async () => {
  const c = await montarCenario(amb, { videos: false });
  assert.equal((await lerPasta(c, amb.pasta('x'), null)).status, 401);
  let r = await lerPasta(c);
  assert.equal(r.status, 400);
  assert.equal(r.corpo.erro, 'Informe a pasta onde estão os vídeos (neste computador servidor)');
  const falsa = path.join(amb.dir, 'nada-aqui');
  r = await lerPasta(c, falsa);
  assert.equal(r.status, 400);
  assert.equal(r.corpo.erro, 'Não encontrei a pasta "' + falsa + '" neste computador');
  const vazia = amb.pasta('sem-videos');
  fs.writeFileSync(path.join(vazia, 'nota.txt'), 'x');
  r = await lerPasta(c, vazia);
  assert.equal(r.status, 400);
  assert.equal(r.corpo.erro, 'Nenhum vídeo (.mov, .mp4) na pasta "' + vazia + '"');
  assert.equal((await lerPasta(c, '/projeto-que-nao-existe-' + c.projetoId)).status, 400);
  assert.equal(
    (await amb.post('/api/projetos/99999/videos/ler-pasta', c.ana, { pasta: vazia })).status,
    404,
  );
});

test('ler-pasta: primeira leitura cria vídeos novos com duração, codec, resolução e horários', async () => {
  const c = await montarCenario(amb, { videos: false });
  const pasta = amb.pasta('padrao');
  gravarVideosPadrao(pasta);
  const r = await lerPasta(c, '"' + pasta + '"'); // caminho colado com aspas
  assert.equal(r.status, 200);
  assert.deepEqual(r.corpo, { novos: 2, atualizados: 0, erros: [], avisos: [] });
  const [drone, celular] = await videos(c);
  assert.equal(drone.nome, 'DJI_0001.MOV');
  assert.deepEqual(
    [drone.duracao, drone.codec, drone.largura, drone.altura],
    [546, 'hevc', 3840, 2160],
  );
  assert.equal(drone.inicio_meta, H(16, 37, 26));
  assert.equal(drone.inicio_nome, null);
  assert.equal(drone.meta_utc, null); // sem hora no nome não dá para saber se o arquivo está em UTC
  assert.equal(drone.inicio, H(16, 37, 26));
  assert.equal(drone.origem, 'arquivo, já em hora local');
  assert.equal(drone.tamanho, fs.statSync(path.join(pasta, 'DJI_0001.MOV')).size);
  assert.equal(celular.nome, '20261016_163831.mp4');
  assert.deepEqual(
    [celular.duracao, celular.codec, celular.largura, celular.altura],
    [600, 'h264', 1280, 720],
  );
  assert.equal(celular.inicio_nome, H(16, 38, 31));
  assert.equal(celular.meta_utc, 0); // nome e arquivo batem: já é hora local
  assert.equal(celular.inicio, H(16, 38, 31));
  assert.equal(celular.origem, 'nome do arquivo');
  const p = (await amb.get('/api/projetos/' + c.projetoId, c.ana)).corpo.projeto;
  assert.equal(p.pasta_videos, pasta); // gravou a pasta sem as aspas
  assert.ok((await eventos(c)).includes('leu a pasta de vídeos (2 novos, 0 atualizados)'));
});

test('ler-pasta: de novo (sem informar a pasta) atualiza os mesmos vídeos, sem duplicar', async () => {
  const c = await montarCenario(amb);
  const antes = await videos(c);
  const r = await lerPasta(c); // usa pasta_videos do projeto
  assert.equal(r.status, 200);
  assert.deepEqual(r.corpo, { novos: 0, atualizados: 2, erros: [], avisos: [] });
  assert.deepEqual(
    (await videos(c)).map(v => v.id),
    antes.map(v => v.id),
  );
});

test('ler-pasta: preserva meta_utc já definido; preenche o que estava nulo com a detecção', async () => {
  const c = await montarCenario(amb);
  // celular: o ajuste manual de "UTC" não é sobrescrito pela detecção (que daria 0)
  await amb.put('/api/videos/' + c.videos.celular, c.ana, { meta_utc: true });
  await lerPasta(c);
  let cel = (await videos(c)).find(v => v.id === c.videos.celular);
  assert.equal(cel.meta_utc, 1);
  // voltando ao padrão do projeto (nulo), a leitura detecta de novo
  await amb.put('/api/videos/' + c.videos.celular, c.ana, { meta_utc: null });
  await lerPasta(c);
  cel = (await videos(c)).find(v => v.id === c.videos.celular);
  assert.equal(cel.meta_utc, 0);
});

test('ler-pasta: aviso quando o horário do nome e o do arquivo não batem; arquivo sem índice vira erro mas entra na lista', async () => {
  const c = await montarCenario(amb, { videos: false });
  const pasta = amb.pasta('avisos');
  gravarMp4(pasta, '20261016_170000.mp4', { duracao: 60, criacao: H(16, 38, 31) }); // nome 17:00:00, arquivo 16:38:31
  gravarMp4(pasta, 'quebrado.mp4', { semMoov: true });
  const r = await lerPasta(c, pasta);
  assert.equal(r.status, 200);
  assert.equal(r.corpo.novos, 2);
  assert.deepEqual(r.corpo.avisos, [
    '20261016_170000.mp4: o horário gravado no arquivo e o do nome do arquivo não batem — confira o início',
  ]);
  assert.equal(r.corpo.erros.length, 1);
  assert.match(r.corpo.erros[0], /^quebrado\.mp4: arquivo sem o índice do vídeo \(moov\)/);
  const vs = await videos(c);
  const q = vs.find(v => v.nome === 'quebrado.mp4');
  assert.equal(q.duracao, null);
  assert.equal(q.inicio, null);
  assert.equal(q.origem, 'sem horário');
  // em caso de conflito vale o nome do arquivo
  assert.equal(vs.find(v => v.nome === '20261016_170000.mp4').inicio, H(17));
});

test('ler-pasta: vídeo que mudou de pasta é reconhecido por nome + tamanho (movidos) e mantém o id', async () => {
  const c = await montarCenario(amb);
  const antigos = await videos(c);
  const nova = amb.pasta('nova-pasta');
  for (const n of fs.readdirSync(c.pasta)) fs.renameSync(path.join(c.pasta, n), path.join(nova, n));
  const r = await lerPasta(c, nova);
  assert.equal(r.status, 200);
  assert.deepEqual(r.corpo, { novos: 0, atualizados: 2, erros: [], avisos: [], movidos: 2 });
  const depois = await videos(c);
  assert.deepEqual(
    depois.map(v => v.id),
    antigos.map(v => v.id),
  );
  assert.ok(depois.every(v => v.caminho.startsWith(nova)));
});

test('ler-pasta: cópia em outra pasta (original ainda existe) entra como vídeo novo', async () => {
  const c = await montarCenario(amb);
  const copia = amb.pasta('copia');
  for (const n of fs.readdirSync(c.pasta))
    fs.copyFileSync(path.join(c.pasta, n), path.join(copia, n));
  const r = await lerPasta(c, copia);
  assert.deepEqual([r.corpo.novos, r.corpo.atualizados, r.corpo.movidos], [2, 0, undefined]);
  assert.equal((await videos(c)).length, 4);
});

test('PUT vídeo: inicio_manual muda o horário (e volta ao do arquivo com null); valor inválido → 400', async () => {
  const c = await montarCenario(amb);
  const id = c.videos.drone;
  const inicio = async () => (await videos(c)).find(v => v.id === id);
  let r = await amb.put('/api/videos/' + id, c.ana, { inicio_manual: 'abc' });
  assert.equal(r.status, 400);
  assert.equal(r.corpo.erro, 'Horário inválido');
  r = await amb.put('/api/videos/' + id, c.ana, { inicio_manual: H(16, 40) });
  assert.equal(r.status, 200);
  let v = await inicio();
  assert.equal(v.inicio, H(16, 40));
  assert.equal(v.origem, 'ajustado à mão');
  assert.equal(v.fim, H(16, 40) + 546000);
  await amb.put('/api/videos/' + id, c.ana, { inicio_manual: null });
  v = await inicio();
  assert.equal(v.inicio, H(16, 37, 26));
  const ev = await eventos(c);
  assert.ok(ev.includes('ajustou o início de DJI_0001.MOV para 16:40:00'));
  assert.ok(ev.includes('voltou o início de DJI_0001.MOV para o horário do arquivo'));
  assert.equal((await amb.put('/api/videos/99999', c.ana, { inicio_manual: 1 })).status, 404);
  assert.equal((await amb.put('/api/videos/' + id, null, { inicio_manual: 1 })).status, 401);
});

test('PUT vídeo: meta_utc converte o horário do arquivo pelo fuso do projeto (−3 h)', async () => {
  const c = await montarCenario(amb);
  const id = c.videos.drone;
  await amb.put('/api/videos/' + id, c.ana, { meta_utc: true });
  let v = (await videos(c)).find(x => x.id === id);
  assert.equal(v.meta_utc, 1);
  assert.equal(v.inicio, H(13, 37, 26));
  assert.match(v.origem, /^arquivo, em UTC/);
  await amb.put('/api/videos/' + id, c.ana, { meta_utc: false });
  v = (await videos(c)).find(x => x.id === id);
  assert.equal(v.meta_utc, 0);
  assert.equal(v.inicio, H(16, 37, 26));
  assert.ok(
    (await eventos(c)).includes('marcou o horário do arquivo de DJI_0001.MOV como hora local'),
  );
});

test('PUT vídeo: problema (texto livre, padrão se vazio, null remove)', async () => {
  const c = await montarCenario(amb);
  const id = c.videos.celular;
  const prob = async () => (await videos(c)).find(v => v.id === id).problema;
  await amb.put('/api/videos/' + id, c.ana, { problema: 'tremido' });
  assert.equal(await prob(), 'tremido');
  await amb.put('/api/videos/' + id, c.ana, { problema: '  ' });
  assert.equal(await prob(), 'não dá para assistir direito');
  await amb.put('/api/videos/' + id, c.ana, { problema: null });
  assert.equal(await prob(), null);
  const ev = await eventos(c);
  assert.ok(ev.includes('marcou 20261016_163831.mp4 como vídeo com problema (tremido)'));
  assert.ok(ev.includes('tirou a marca de problema de 20261016_163831.mp4'));
});

test('DELETE vídeo: com contagens (rascunho ou salva) → 409; sem sessões, ou só com sessão descartada, sai da lista', async () => {
  const c = await montarCenario(amb);
  const s = await iniciarSessao(amb, c, { video: 'drone', ini: 0, fim: 100 });
  let r = await amb.del('/api/videos/' + c.videos.drone, c.ana);
  assert.equal(r.status, 409);
  assert.equal(r.corpo.erro, 'Este vídeo já tem contagens e não pode sair da lista');
  // descartada não impede
  await amb.post(`/api/sessoes/${s.id}/descartar`, c.ana, {});
  r = await amb.del('/api/videos/' + c.videos.drone, c.ana);
  assert.equal(r.status, 200);
  assert.deepEqual(
    (await videos(c)).map(v => v.nome),
    ['20261016_163831.mp4'],
  );
  assert.equal(amb.db.prepare('SELECT COUNT(*) n FROM sessoes WHERE id = ?').get(s.id).n, 0);
  assert.ok((await eventos(c)).includes('tirou o vídeo DJI_0001.MOV da lista'));
  // o arquivo em disco não é tocado
  assert.ok(fs.existsSync(path.join(c.pasta, 'DJI_0001.MOV')));
  assert.equal((await amb.del('/api/videos/99999', c.ana)).status, 404);
});

test('GET /api/videos/:id/arquivo: 200 completo com Accept-Ranges; 206 com os bytes certos para Range', async () => {
  const c = await montarCenario(amb);
  const arq = path.join(c.pasta, 'DJI_0001.MOV');
  const bytes = fs.readFileSync(arq);
  const url = amb.base + '/api/videos/' + c.videos.drone + '/arquivo';

  let r = await fetch(url);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('accept-ranges'), 'bytes');
  assert.equal(r.headers.get('content-type'), 'video/mp4');
  assert.equal(r.headers.get('content-length'), String(bytes.length));
  assert.deepEqual(Buffer.from(await r.arrayBuffer()), bytes);

  r = await fetch(url, { headers: { Range: 'bytes=10-29' } });
  assert.equal(r.status, 206);
  assert.equal(r.headers.get('content-range'), `bytes 10-29/${bytes.length}`);
  assert.equal(r.headers.get('content-length'), '20');
  assert.deepEqual(Buffer.from(await r.arrayBuffer()), bytes.subarray(10, 30));

  r = await fetch(url, { headers: { Range: 'bytes=-8' } }); // últimos 8 bytes
  assert.equal(r.status, 206);
  assert.deepEqual(Buffer.from(await r.arrayBuffer()), bytes.subarray(bytes.length - 8));

  r = await fetch(url, { headers: { Range: 'bytes=' + (bytes.length - 5) + '-' } }); // até o fim
  assert.equal(r.status, 206);
  assert.deepEqual(Buffer.from(await r.arrayBuffer()), bytes.subarray(bytes.length - 5));

  r = await fetch(url, {
    headers: { Range: 'bytes=' + (bytes.length + 100) + '-' + (bytes.length + 200) },
  });
  assert.equal(r.status, 416);
  await r.arrayBuffer();
});

test('GET /api/videos/:id/arquivo: vídeo desconhecido ou arquivo apagado do disco → 404 em JSON', async () => {
  const c = await montarCenario(amb);
  let r = await amb.get('/api/videos/99999/arquivo');
  assert.equal(r.status, 404);
  assert.equal(r.corpo.erro, 'Vídeo não encontrado');
  const arq = path.join(c.pasta, '20261016_163831.mp4');
  fs.unlinkSync(arq);
  r = await amb.get('/api/videos/' + c.videos.celular + '/arquivo');
  assert.equal(r.status, 404);
  assert.equal(r.corpo.erro, 'O arquivo do vídeo não está mais em ' + arq);
});

test('ler-pasta: uma falha ao gravar desfaz tudo (vídeos, pasta do projeto e evento)', async () => {
  const c = await montarCenario(amb, { videos: false });
  const pasta = amb.pasta('tudo-ou-nada');
  gravarMp4(pasta, 'a.mp4', { duracao: 60, criacao: H(10, 0, 0) });
  gravarMp4(pasta, 'b.mp4', { duracao: 60, criacao: H(10, 5, 0) });

  // O evento é a última gravação: se ele falha, os vídeos já inseridos precisam voltar
  amb.db.exec(
    `CREATE TRIGGER falha_evento BEFORE INSERT ON eventos
     WHEN NEW.texto LIKE 'leu a pasta%' BEGIN SELECT RAISE(ABORT, 'falha de teste'); END`,
  );
  try {
    const r = await lerPasta(c, pasta);
    assert.equal(r.status, 500);
  } finally {
    amb.db.exec('DROP TRIGGER falha_evento');
  }

  assert.equal((await videos(c)).length, 0);
  assert.equal(
    amb.db.prepare('SELECT pasta_videos p FROM projetos WHERE id = ?').get(c.projetoId).p,
    null,
  );

  // Sem a falha, a mesma leitura grava os dois
  assert.equal((await lerPasta(c, pasta)).corpo.novos, 2);
});
