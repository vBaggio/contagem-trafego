import test from 'node:test';
import assert from 'node:assert/strict';

import {
  aplicarMudancas,
  conferirPeriodo,
  descreverMudancas,
  lerSegundoDoDia,
  mudouPeriodo,
} from '../../../src/domain/periodo.js';

const H = (h, m = 0, s = 0) => Date.UTC(2026, 9, 16, h, m, s);

const projeto = {
  id: 1,
  nome: 'Cruzamento',
  local: null,
  obs: null,
  pasta_videos: null,
  fuso: -3,
  meta_utc: 0,
  bloco_min: 15,
  encerrado: 0,
  data: null,
  hora_ini: null,
  hora_fim: null,
  duracao_min: null,
  faixa_base: 'periodo',
};

test('lerSegundoDoDia: vazio é null; arredonda; recusa fora de 0 a 86399', () => {
  assert.deepEqual(lerSegundoDoDia(undefined), { valor: null });
  assert.deepEqual(lerSegundoDoDia(null), { valor: null });
  assert.deepEqual(lerSegundoDoDia(''), { valor: null });
  assert.deepEqual(lerSegundoDoDia(0), { valor: 0 });
  assert.deepEqual(lerSegundoDoDia('3600.4'), { valor: 3600 });
  assert.deepEqual(lerSegundoDoDia(86399), { valor: 86399 });
  assert.deepEqual(lerSegundoDoDia(86400), { erro: 'Horário inválido' });
  assert.deepEqual(lerSegundoDoDia(-1), { erro: 'Horário inválido' });
  assert.deepEqual(lerSegundoDoDia('abc'), { erro: 'Horário inválido' });
});

test('aplicarMudancas: só os campos enviados mudam e o projeto original não é alterado', () => {
  const r = aplicarMudancas(projeto, { nome: 'Novo', fuso: '-2', encerrado: 1 });

  assert.deepEqual(r.projeto, { ...projeto, nome: 'Novo', fuso: -2, encerrado: 1 });
  assert.equal(projeto.nome, 'Cruzamento');
  assert.deepEqual(aplicarMudancas(projeto, {}).projeto, projeto);
});

test('aplicarMudancas: textos opcionais aceitam null; nome vazio é recusado', () => {
  assert.equal(
    aplicarMudancas({ ...projeto, local: 'Rua A' }, { local: null }).projeto.local,
    null,
  );
  assert.deepEqual(aplicarMudancas(projeto, { nome: null }), { erro: 'Dê um nome ao projeto' });
});

test('aplicarMudancas: fuso entre -12 e 14', () => {
  assert.equal(aplicarMudancas(projeto, { fuso: 14 }).projeto.fuso, 14);
  assert.equal(aplicarMudancas(projeto, { fuso: -12 }).projeto.fuso, -12);
  assert.deepEqual(aplicarMudancas(projeto, { fuso: 15 }), { erro: 'Fuso inválido' });
  assert.deepEqual(aplicarMudancas(projeto, { fuso: 'x' }), { erro: 'Fuso inválido' });
});

test('aplicarMudancas: meta_utc e encerrado viram 0 ou 1', () => {
  const r = aplicarMudancas(projeto, { meta_utc: 'sim', encerrado: 0 });
  assert.equal(r.projeto.meta_utc, 1);
  assert.equal(r.projeto.encerrado, 0);
});

test('aplicarMudancas: bloco só 0, 5, 10, 15, 30 ou 60', () => {
  assert.equal(aplicarMudancas(projeto, { bloco_min: '30' }).projeto.bloco_min, 30);
  assert.equal(aplicarMudancas(projeto, { bloco_min: 0 }).projeto.bloco_min, 0);
  assert.deepEqual(aplicarMudancas(projeto, { bloco_min: 7 }), { erro: 'Bloco inválido' });
});

test('aplicarMudancas: data no formato AAAA-MM-DD; vazia vira null', () => {
  assert.equal(aplicarMudancas(projeto, { data: '2026-10-16' }).projeto.data, '2026-10-16');
  assert.equal(
    aplicarMudancas({ ...projeto, data: '2026-10-16' }, { data: null }).projeto.data,
    null,
  );
  assert.deepEqual(aplicarMudancas(projeto, { data: '16/10/2026' }), { erro: 'Data inválida' });
});

test('aplicarMudancas: horas em segundos do dia e duração de 1 a 1440 minutos (arredondada)', () => {
  const r = aplicarMudancas(projeto, { hora_ini: 36000, hora_fim: '39600', duracao_min: '30.4' });
  assert.equal(r.projeto.hora_ini, 36000);
  assert.equal(r.projeto.hora_fim, 39600);
  assert.equal(r.projeto.duracao_min, 30);

  assert.equal(
    aplicarMudancas({ ...projeto, duracao_min: 30 }, { duracao_min: '' }).projeto.duracao_min,
    null,
  );
  assert.deepEqual(aplicarMudancas(projeto, { hora_ini: 90000 }), { erro: 'Horário inválido' });
  assert.deepEqual(aplicarMudancas(projeto, { hora_fim: 'x' }), { erro: 'Horário inválido' });
  assert.deepEqual(aplicarMudancas(projeto, { duracao_min: 0 }), { erro: 'Duração inválida' });
  assert.deepEqual(aplicarMudancas(projeto, { duracao_min: 1441 }), { erro: 'Duração inválida' });
});

test('aplicarMudancas: faixa_base só relogio ou periodo', () => {
  assert.equal(aplicarMudancas(projeto, { faixa_base: 'relogio' }).projeto.faixa_base, 'relogio');
  assert.equal(aplicarMudancas(projeto, { faixa_base: 'qualquer' }).projeto.faixa_base, 'periodo');
});

test('aplicarMudancas: fim antes do início só vale com duração; confere o projeto como ficaria', () => {
  assert.deepEqual(aplicarMudancas(projeto, { hora_ini: 40000, hora_fim: 36000 }), {
    erro: 'O fim da contagem precisa ser depois do início',
  });
  assert.deepEqual(aplicarMudancas(projeto, { hora_ini: 36000, hora_fim: 36000 }), {
    erro: 'O fim da contagem precisa ser depois do início',
  });
  assert.ok(
    aplicarMudancas(projeto, { hora_ini: 40000, hora_fim: 36000, duracao_min: 10 }).projeto,
  );

  // enviar só o fim confere com o início que já estava gravado
  const comInicio = { ...projeto, hora_ini: 40000 };
  assert.ok('erro' in aplicarMudancas(comInicio, { hora_fim: 39000 }));
});

test('aplicarMudancas: o primeiro erro, na ordem dos campos', () => {
  assert.deepEqual(aplicarMudancas(projeto, { bloco_min: 7, fuso: 99 }), { erro: 'Fuso inválido' });
});

test('conferirPeriodo: null quando está certo', () => {
  assert.equal(conferirPeriodo(projeto), null);
  assert.equal(conferirPeriodo({ ...projeto, hora_ini: 10, hora_fim: 20 }), null);
  assert.equal(conferirPeriodo({ ...projeto, hora_ini: 10, hora_fim: null }), null);
});

test('mudouPeriodo: data, horas e duração', () => {
  assert.equal(mudouPeriodo(projeto, { ...projeto, nome: 'X', fuso: 0 }), false);
  assert.equal(mudouPeriodo(projeto, { ...projeto, data: '2026-10-16' }), true);
  assert.equal(mudouPeriodo(projeto, { ...projeto, hora_ini: 1 }), true);
  assert.equal(mudouPeriodo(projeto, { ...projeto, hora_fim: 1 }), true);
  assert.equal(mudouPeriodo(projeto, { ...projeto, duracao_min: 5 }), true);
});

test('descreverMudancas: nada mudou, nada a dizer', () => {
  assert.deepEqual(descreverMudancas(projeto, { ...projeto }, null), []);
  assert.deepEqual(descreverMudancas(projeto, { ...projeto, obs: 'x', bloco_min: 5 }, null), []);
});

test('descreverMudancas: período com e sem período calculado', () => {
  const novo = { ...projeto, hora_ini: 36000 };
  const periodo = { i: H(10), f: H(10, 30) };

  assert.deepEqual(descreverMudancas(projeto, novo, periodo), [
    'definiu o período da contagem: 10:00:00 a 10:30:00 (30 min 00 s)',
  ]);
  assert.deepEqual(descreverMudancas(projeto, novo, null), ['mudou o período da contagem']);
});

test('descreverMudancas: encerrar, reabrir, fuso e dados, nesta ordem', () => {
  const novo = { ...projeto, encerrado: 1, fuso: -2, meta_utc: 1, nome: 'Outro' };

  assert.deepEqual(descreverMudancas(projeto, novo, null), [
    'encerrou a contagem do projeto',
    'mudou o fuso para UTC -2 (padrão dos arquivos: UTC)',
    'editou os dados do projeto',
  ]);
  assert.deepEqual(descreverMudancas({ ...projeto, encerrado: 1 }, projeto, null), [
    'reabriu o projeto para contagem',
  ]);
  assert.deepEqual(descreverMudancas(projeto, { ...projeto, local: 'Rua B' }, null), [
    'editou os dados do projeto',
  ]);
});
