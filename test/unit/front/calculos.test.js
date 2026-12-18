import { test } from 'node:test';
import assert from 'node:assert/strict';
import { importarFront } from './helpers.js';

const calculos = await importarFront('pages/contar/calculos.js');
const { TIPOS } = await import('../../../src/domain/categorias.js');

const INICIO = Date.UTC(2026, 9, 16, 16, 0, 0); // vídeo começa às 16:00:00
const seg = s => INICIO + s * 1000;

// Contagem de 100 a 200 s de um vídeo de 600 s; outra pessoa já salvou 0–120 e conta 400–450
function montarDados(extra = {}) {
  return {
    sessao: { id: 7, ini: 100, fim: 200, substitui: 0, pessoa: 'Ana' },
    video: { id: 1, nome: 'V1.mp4', inicio: INICIO, duracao: 600 },
    videos: [
      { id: 1, inicio: INICIO, duracao: 600 },
      { id: 2, inicio: seg(600), duracao: 300 },
    ],
    projeto: { fuso: -3, meta_utc: 0, bloco_min: 15, origem_faixas: 0, periodo: null },
    salvas: [{ i: seg(0), f: seg(120), pessoa: 'Bia', video: 'V1.mp4', sessao_id: 3 }],
    rascunhos: [{ i: seg(400), f: seg(450), pessoa: 'Caio', video: 'V1.mp4', sessao_id: 9 }],
    coberturas: [],
    contagens: [],
    ...extra,
  };
}

test('bloqueados: salvas de outros e rascunhos, em segundos do vídeo', () => {
  const lista = calculos.bloqueados(montarDados());
  assert.equal(lista.length, 2);
  assert.deepEqual(
    lista.map(z => [z.a, z.b, z.sid, z.rascunho]),
    [
      [0, 120, 3, false],
      [400, 450, 9, true],
    ],
  );
});

test('bloqueados: recontagem (substitui) ignora o que já foi salvo', () => {
  const dados = montarDados();
  dados.sessao.substitui = 1;
  assert.deepEqual(
    calculos.bloqueados(dados).map(z => z.sid),
    [9],
  );
});

test('bloqueados: descarta o que está fora do vídeo', () => {
  const dados = montarDados({
    salvas: [{ i: seg(-50), f: seg(-10), pessoa: 'X', video: 'V', sessao_id: 1 }],
    rascunhos: [{ i: seg(700), f: seg(800), pessoa: 'Y', video: 'V', sessao_id: 2 }],
  });
  assert.deepEqual(calculos.bloqueados(dados), []);
});

test('estadoEm: fora do trecho, bloqueado ou livre', () => {
  const dados = montarDados();
  assert.equal(calculos.estadoEm(dados, 50).tipo, 'fora');
  assert.equal(calculos.estadoEm(dados, 201).tipo, 'fora');
  assert.equal(calculos.estadoEm(dados, 110).tipo, 'bloq');
  assert.equal(calculos.estadoEm(dados, 110).sid, 3);
  assert.equal(calculos.estadoEm(dados, 150).tipo, 'livre');
  // a borda do bloqueio (0,3 s de folga) ainda deixa contar
  assert.equal(calculos.estadoEm(dados, 120.2).tipo, 'livre');
});

test('minhaCobertura: junta o enviado com o pendente e tira o bloqueado', () => {
  const dados = montarDados({ coberturas: [[130, 140]] });
  assert.deepEqual(calculos.minhaCobertura(dados, [[140, 150]]), [[130, 150]]);
});

test('contagensAtuais: soma as pendentes sem repetir e tira as desfeitas', () => {
  const dados = montarDados({ contagens: [{ id: 'a' }, { id: 'b' }] });
  const pendentes = [{ id: 'b' }, { id: 'c' }, { id: 'd' }];
  const lista = calculos.contagensAtuais(dados, pendentes, new Set(['a', 'd']));
  assert.deepEqual(
    lista.map(c => c.id),
    ['b', 'c'],
  );
});

test('calcularFaixas: conta por faixa e no total', () => {
  const tipo = TIPOS[Object.keys(TIPOS)[0]];
  const categoria = tipo.categorias[0].id;
  const dados = montarDados({ coberturas: [[130, 160]] });
  const contagens = [
    { id: 'a', t: 140, categoria },
    { id: 'b', t: 150, categoria },
  ];
  const { fx, porFaixa, total } = calculos.calcularFaixas({
    dados,
    tipoId: tipo.id,
    coberturaPendente: [],
    contagens,
  });
  assert.equal(fx.length, 1);
  assert.equal(porFaixa[0][categoria], 2);
  assert.equal(total[categoria], 2);
});

test('itensParaTirar: primeiro os estimados, depois os mais recentes', () => {
  const tipo = TIPOS[Object.keys(TIPOS)[0]];
  const categoria = tipo.categorias[0].id;
  const dados = montarDados({ coberturas: [[130, 160]] });
  const contagens = [
    { id: 'a', t: 140, categoria, criado_em: 1 },
    { id: 'b', t: 141, categoria, criado_em: 3 },
    { id: 'c', t: 142, categoria, criado_em: 2, estimado: 1 },
  ];
  const { fx } = calculos.calcularFaixas({
    dados,
    tipoId: tipo.id,
    coberturaPendente: [],
    contagens,
  });
  const tirar = calculos.itensParaTirar({
    contagens,
    categoria,
    faixas: fx,
    indiceDaFaixa: 0,
    inicio: INICIO,
    quantidade: 2,
  });
  assert.deepEqual(
    tirar.map(c => c.id),
    ['c', 'b'],
  );
});

test('ultimaContagem e itensNoIntervalo', () => {
  const lista = [
    { id: 'a', t: 10, categoria: 'x', criado_em: 5 },
    { id: 'b', t: 20, categoria: 'y', criado_em: 9 },
  ];
  assert.equal(calculos.ultimaContagem(lista).id, 'b');
  assert.equal(calculos.ultimaContagem([]), null);
  assert.equal(calculos.itensNoIntervalo(lista, [0, 15], '').length, 1);
  assert.equal(calculos.itensNoIntervalo(lista, [0, 30], 'y').length, 1);
  assert.equal(calculos.itensNoIntervalo(lista, [0, 30], '').length, 2);
});

test('janelaVisivel, prender e posição na barra', () => {
  const dados = montarDados();
  const janela = calculos.janelaVisivel(dados, NaN);
  assert.deepEqual(janela, [90, 210]);
  assert.equal(calculos.prender(janela, 50), 90);
  assert.equal(calculos.prender(janela, 500), 210);
  assert.equal(calculos.posicaoNaBarra(janela, 150), '50.000%');
  assert.equal(calculos.larguraNaBarra(janela, 90, 150), '50.000%');
  // sem duração conhecida do vídeo, usa a do player e depois o fim do trecho
  dados.video.duracao = 0;
  assert.deepEqual(calculos.janelaVisivel(dados, 205), [90, 205]);
  assert.deepEqual(calculos.janelaVisivel(dados, NaN), [90, 200]);
});

test('trechoAssistido: só passos curtos, dentro do trecho e fora do bloqueado', () => {
  const dados = montarDados();
  assert.deepEqual(calculos.trechoAssistido(dados, 130, 131, 1), [[130, 131]]);
  assert.deepEqual(calculos.trechoAssistido(dados, 130, 140, 1), []); // salto (barra arrastada)
  assert.deepEqual(calculos.trechoAssistido(dados, 131, 130, 1), []); // voltou
  assert.deepEqual(calculos.trechoAssistido(dados, 119, 121, 1), [[120, 121]]); // bloqueado até 120
  assert.deepEqual(calculos.trechoAssistido(dados, 130, 135, 4), [[130, 135]]); // velocidade 4×
});

test('faltando: o que não foi assistido nem está bloqueado (mínimo 1 s)', () => {
  const dados = montarDados({ coberturas: [[130, 160]] });
  assert.deepEqual(calculos.faltando(dados, []), [
    [120, 130],
    [160, 200],
  ]);
  assert.deepEqual(calculos.faltando(dados, [[160, 199.5]]), [[120, 130]]);
});

test('proximoBuraco: depois do trecho, sem salvo nem rascunho, com 5 s ou mais', () => {
  const dados = montarDados();
  assert.deepEqual(calculos.proximoBuraco(dados), [200.5, 400]);
  dados.projeto.periodo = { i: seg(0), f: seg(250) };
  assert.deepEqual(calculos.proximoBuraco(dados), [200.5, 250]);
  dados.projeto.periodo = { i: seg(0), f: seg(203) };
  assert.equal(calculos.proximoBuraco(dados), null);
});

test('proximos: sem buraco e no fim do vídeo, sugere o vídeo que continua este', () => {
  const dados = montarDados();
  dados.sessao.fim = 600;
  dados.rascunhos = [{ i: seg(200), f: seg(600), pessoa: 'Caio', video: 'V1', sessao_id: 9 }];
  const { buraco, prox } = calculos.proximos(dados);
  assert.equal(buraco, null);
  assert.equal(prox.id, 2);
  assert.deepEqual([prox.ini, prox.fim], [0, 300]);
});

test('proximos: no meio do vídeo só sugere o buraco', () => {
  const { buraco, prox } = calculos.proximos(montarDados());
  assert.deepEqual(buraco, [200.5, 400]);
  assert.equal(prox, null);
});
