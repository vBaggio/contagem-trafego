import { test } from 'node:test';
import assert from 'node:assert/strict';
import { importarFront } from './helpers.js';

const assistente = await importarFront('pages/contar/calculos-assistente.js');

const INICIO = Date.UTC(2026, 9, 16, 16, 0, 0);
const seg = s => INICIO + s * 1000;
const video = { id: 1, nome: 'V1', inicio: INICIO, duracao: 600, fim: seg(600) };

const ocupacaoVazia = () => ({
  projeto: { periodo: null },
  videos: [video],
  salvas: [],
  rascunhos: [],
  contagens_salvas: [],
});

test('estadoDoMovimento: classe pela cobertura e quem está contando', () => {
  const painel = {
    movimentos: [
      { id: 1, cobertura: 1 },
      { id: 2, cobertura: 0.4 },
      { id: 3, cobertura: 0.001 },
    ],
    sessoes: [
      { movimento_id: 2, status: 'andamento', pessoa: 'Ana' },
      { movimento_id: 2, status: 'salva', pessoa: 'Bia' },
    ],
  };
  assert.equal(assistente.estadoDoMovimento(painel, { id: 1 }).classe, 'feito');
  const parcial = assistente.estadoDoMovimento(painel, { id: 2 });
  assert.equal(parcial.classe, 'parcial');
  assert.deepEqual(parcial.quem, ['Ana']);
  assert.equal(assistente.estadoDoMovimento(painel, { id: 3 }).classe, 'nada');
  assert.equal(assistente.estadoDoMovimento(painel, { id: 99 }).c, 0);
});

test('dentroDoPeriodo: parte do vídeo que vale, ou null se fica fora', () => {
  assert.deepEqual(assistente.dentroDoPeriodo(video, null), [0, 600]);
  assert.deepEqual(assistente.dentroDoPeriodo(video, { i: seg(100), f: seg(300) }), [100, 300]);
  assert.deepEqual(assistente.dentroDoPeriodo(video, { i: seg(-50), f: seg(900) }), [0, 600]);
  assert.equal(assistente.dentroDoPeriodo(video, { i: seg(700), f: seg(800) }), null);
});

test('resumirVideo: sem horário, fora do período e quanto falta contar', () => {
  assert.equal(
    assistente.resumirVideo({ inicio: null, duracao: 10 }, ocupacaoVazia()).situacao,
    'sem-horario',
  );
  const fora = ocupacaoVazia();
  fora.projeto.periodo = { i: seg(700), f: seg(800) };
  assert.equal(assistente.resumirVideo(video, fora).situacao, 'fora-do-periodo');

  const ocupacao = ocupacaoVazia();
  ocupacao.salvas = [{ i: seg(0), f: seg(200), video_id: 2 }];
  ocupacao.rascunhos = [{ i: seg(300), f: seg(400) }];
  const resumo = assistente.resumirVideo(video, ocupacao);
  assert.equal(resumo.situacao, 'ok');
  assert.equal(resumo.util, 600);
  assert.equal(resumo.livre, 300);
  assert.equal(resumo.corte, false);
});

test('analisarVideo: vídeo sem nada contado sugere o vídeo todo', () => {
  const analise = assistente.analisarVideo(video, ocupacaoVazia());
  assert.deepEqual(analise.sugestao, [0, 600]);
  assert.deepEqual(analise.faltam, [[0, 600]]);
  assert.deepEqual(analise.recontar, []);
});

test('analisarVideo: com algo salvo sugere o primeiro buraco (mínimo 5 s)', () => {
  const ocupacao = ocupacaoVazia();
  ocupacao.salvas = [
    { i: seg(0), f: seg(100), video_id: 1 },
    { i: seg(300), f: seg(598), video_id: 1 },
  ];
  const analise = assistente.analisarVideo(video, ocupacao);
  assert.deepEqual(analise.faltam, [[100, 300]]);
  assert.deepEqual(analise.sugestao, [100, 300]);
});

test('analisarVideo: recontar o que só foi contado em vídeo com problema', () => {
  const ocupacao = ocupacaoVazia();
  ocupacao.videos = [video, { id: 2, problema: 'tremido' }];
  ocupacao.salvas = [{ i: seg(0), f: seg(100), video_id: 2 }];
  assert.deepEqual(assistente.analisarVideo(video, ocupacao).recontar, [[0, 100]]);
  // o próprio vídeo com problema não oferece recontagem
  assert.deepEqual(assistente.analisarVideo({ ...video, problema: 'x' }, ocupacao).recontar, []);
});

test('limitarTrecho: limita ao período e ordena início e fim', () => {
  assert.deepEqual(assistente.limitarTrecho(50, 900, [10, 600]), [50, 600]);
  assert.deepEqual(assistente.limitarTrecho(300, 100, [0, 600]), [100, 300]);
  assert.deepEqual(assistente.limitarTrecho(-5, 3, [10, 600]), [10, 10]);
});

test('resumirTrecho: o que já foi salvo, quem conta e quantos itens há no trecho', () => {
  const ocupacao = ocupacaoVazia();
  ocupacao.salvas = [{ i: seg(0), f: seg(100), pessoa: 'Ana', video: 'V1' }];
  ocupacao.rascunhos = [{ i: seg(150), f: seg(250), pessoa: 'Bia', video: 'V1' }];
  ocupacao.contagens_salvas = [seg(10), seg(20), seg(500)];
  const resumo = assistente.resumirTrecho({
    video,
    ocupacao,
    salvos: [[0, 100]],
    ini: 50,
    fim: 200,
  });
  assert.deepEqual(resumo.salvoNoTrecho, [[50, 100]]);
  assert.equal(resumo.rascunhosNoTrecho.length, 1);
  assert.equal(resumo.itensNoTrecho, 0);
  assert.deepEqual(resumo.quemContou, ['Ana (V1)']);
  assert.equal(resumo.relogioIni, seg(50));
});
