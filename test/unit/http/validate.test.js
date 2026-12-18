import test from 'node:test';
import assert from 'node:assert/strict';
import { z } from 'zod';

import { validate } from '../../../src/http/validate.js';
import { BadRequestError } from '../../../src/http/errors.js';
import {
  codigo,
  cru,
  idDaRota,
  pasta,
  texto,
  textoOuVazio,
  verdadeiro,
} from '../../../src/http/campos.js';
import { projetosSchemas } from '../../../src/modules/projetos/projetos.schemas.js';
import { pessoasSchemas } from '../../../src/modules/pessoas/pessoas.schemas.js';
import { relatorioSchemas } from '../../../src/modules/relatorio/relatorio.schemas.js';
import { sessoesSchemas } from '../../../src/modules/sessoes/sessoes.schemas.js';
import { videosSchemas } from '../../../src/modules/videos/videos.schemas.js';

// Roda o middleware com um pedido falso; devolve req (com `validated`) ou o erro lançado
function rodar(schemas, req) {
  const pedido = { params: {}, query: {}, body: undefined, ...req };
  let chamouNext = false;

  try {
    validate(schemas)(pedido, {}, () => {
      chamouNext = true;
    });
  } catch (erro) {
    return { erro };
  }

  return { chamouNext, req: pedido };
}

test('validate: guarda params, query e corpo convertidos em req.validated e chama next', () => {
  const req = { params: { id: '7' }, query: { n: '3' }, body: { nome: ' Ana ' } };
  const schemas = {
    params: z.object({ id: idDaRota() }),
    query: z.object({ n: cru().transform(Number) }),
    body: z.object({ nome: texto(10) }),
  };

  const resultado = rodar(schemas, req);
  assert.equal(resultado.chamouNext, true);
  assert.deepEqual(resultado.req.validated, {
    params: { id: 7 },
    query: { n: 3 },
    body: { nome: 'Ana' },
  });
});

test('validate: falha vira BadRequestError com a mensagem do schema e não chama next', () => {
  const resultado = rodar(pessoasSchemas.entrar, { body: { nome: ' ' } });

  assert.ok(resultado.erro instanceof BadRequestError);
  assert.equal(resultado.erro.message, 'Digite seu nome');
  assert.equal(resultado.chamouNext, undefined);
});

test('validate: sem corpo, corpo que não é objeto ou lista valem como corpo vazio', () => {
  for (const body of [undefined, null, [], 'texto', 5]) {
    const resultado = rodar(pessoasSchemas.entrar, { body });
    assert.equal(resultado.erro.message, 'Digite seu nome');
  }
});

test('validate: mensagem padrão quando o schema não traz uma em português', () => {
  const resultado = rodar({ body: z.object({ n: z.number() }) }, { body: { n: 'x' } });
  assert.equal(resultado.erro.message.length > 0, true);
  assert.ok(resultado.erro instanceof BadRequestError);
});

test('validate: o primeiro erro é o do primeiro campo do schema', () => {
  const schemas = {
    body: z.object({
      a: texto(5).refine(Boolean, 'Falta A'),
      b: texto(5).refine(Boolean, 'Falta B'),
    }),
  };

  assert.equal(rodar(schemas, { body: {} }).erro.message, 'Falta A');
  assert.equal(rodar(schemas, { body: { a: 'x' } }).erro.message, 'Falta B');
  assert.equal(rodar(schemas, { body: { a: 'x', b: 'y' } }).chamouNext, true);
});

test('campos: texto enxuga, corta no limite e vazio vira null', () => {
  const campo = texto(5);

  assert.equal(campo.parse('  a   b  '), 'a b');
  assert.equal(campo.parse('abcdefgh'), 'abcde');
  assert.equal(campo.parse(''), null);
  assert.equal(campo.parse('   '), null);
  assert.equal(campo.parse(null), null);
  assert.equal(campo.parse(undefined), null);
  assert.equal(campo.parse(42), '42');
});

test('campos: textoOuVazio, codigo e pasta', () => {
  assert.equal(textoOuVazio(10).parse(null), '');
  assert.equal(textoOuVazio(10).parse(' x '), 'x');
  assert.equal(codigo(6).parse(' a b '), 'AB');
  assert.equal(codigo(6).parse(null), '');
  assert.equal(pasta(400).parse('"C:\\Videos\\Rua"'), 'C:\\Videos\\Rua');
  assert.equal(pasta(400).parse('   '), null);
});

test('campos: id da rota vira número; o que não é número vira NaN (e a busca dá 404)', () => {
  assert.equal(idDaRota().parse('12'), 12);
  assert.ok(Number.isNaN(idDaRota().parse('abc')));
  assert.equal(verdadeiro().parse(undefined), false);
  assert.equal(verdadeiro().parse('x'), true);
});

test('projetos: criar exige nome; atualização parcial só traz as chaves enviadas', () => {
  assert.equal(
    rodar(projetosSchemas.criar, { body: { nome: '' } }).erro.message,
    'Dê um nome ao projeto',
  );

  const criado = rodar(projetosSchemas.criar, { body: { nome: ' Rua  A ', obs: '', extra: 1 } });
  assert.deepEqual(criado.req.validated.body, {
    nome: 'Rua A',
    local: null,
    obs: null,
    pasta_videos: null,
  });

  const parcial = rodar(projetosSchemas.atualizar, {
    params: { id: '3' },
    body: { nome: 'Novo', fuso: '-2', local: null },
  });
  assert.deepEqual(parcial.req.validated.body, { nome: 'Novo', fuso: '-2', local: null });
  assert.equal(parcial.req.validated.params.id, 3);
});

test('projetos: recusas que dependem de o projeto existir não saem do schema', () => {
  const r = rodar(projetosSchemas.atualizar, {
    params: { id: '3' },
    body: { nome: '', fuso: 99, bloco_min: 7 },
  });

  assert.equal(r.chamouNext, true);
  assert.equal(r.req.validated.body.nome, null);
});

test('relatório: ?eventos limita entre 5 e 300 e usa o padrão da tela sem número', () => {
  const eventos = valor =>
    rodar(relatorioSchemas.visaoGeral, { query: { eventos: valor } }).req.validated.query.eventos;

  assert.equal(eventos(undefined), 25);
  assert.equal(eventos('abc'), 25);
  assert.equal(eventos('0'), 25);
  assert.equal(eventos('1'), 5);
  assert.equal(eventos('50'), 50);
  assert.equal(eventos('9999'), 300);
  assert.equal(
    rodar(relatorioSchemas.painel, { params: { id: '1' }, query: {} }).req.validated.query.eventos,
    20,
  );
});

test('sessões: sinal, contagem, desfazer e apagar trecho normalizam o pedido', () => {
  const sinal = body => rodar(sessoesSchemas.sinal, { body }).req.validated.body;
  assert.deepEqual(sinal({ posicao: '12.5', janela: ' j1 ' }), { posicao: 12.5, janela: 'j1' });
  assert.deepEqual(sinal({}), { posicao: null, janela: null });
  assert.equal(sinal({ posicao: 'x' }).posicao, null);

  const contagem = rodar(sessoesSchemas.registrarContagem, {
    params: { id: '4' },
    body: { janela: 'j', id: ' abc ', categoria: 'carro', t: '3.5', estimado: 1 },
  }).req.validated;
  assert.deepEqual(contagem.body, {
    janela: 'j',
    id: 'abc',
    categoria: 'carro',
    t: 3.5,
    estimado: true,
  });

  // O formato é recusado na borda, com a mensagem em português
  const recusa = body =>
    rodar(sessoesSchemas.registrarContagem, { params: { id: '4' }, body: { janela: 'j', ...body } })
      .erro.message;
  assert.equal(recusa({ t: 1 }), 'Contagem sem identificador');
  assert.equal(recusa({ id: '   ', t: 1 }), 'Contagem sem identificador');
  assert.equal(recusa({ id: 'a' }), 'Tempo do vídeo inválido');
  assert.equal(recusa({ id: 'a', t: 'x' }), 'Tempo do vídeo inválido');
  assert.equal(recusa({ id: 'a', t: Infinity }), 'Tempo do vídeo inválido');
  assert.equal(
    rodar(sessoesSchemas.abrir, { params: { id: '1' }, body: {} }).erro.message,
    'Janela inválida',
  );

  const desfazer = rodar(sessoesSchemas.desfazerContagem, {
    params: { id: 'uuid-1' },
    query: { motivo: 'ajuste' },
  }).req.validated;
  assert.deepEqual(desfazer, { params: { id: 'uuid-1' }, query: { ajuste: true } });

  const apagar = rodar(sessoesSchemas.apagarTrecho, {
    params: { id: '1' },
    body: { categoria: '' },
  });
  assert.equal(apagar.req.validated.body.categoria, null);
});

test('sessões: atualizar o trecho só traz ini, fim e substitui se vierem no corpo', () => {
  const corpo = body =>
    rodar(sessoesSchemas.atualizarTrecho, { params: { id: '1' }, body }).req.validated.body;

  assert.deepEqual(corpo({}), {});
  assert.deepEqual(corpo({ ini: 5, substitui: 1 }), { ini: 5, substitui: true });
  assert.deepEqual(corpo({ fim: null }), { fim: null });
});

test('vídeos: prévia exige a pasta; atualização normaliza início, UTC e problema', () => {
  assert.equal(
    rodar(videosSchemas.previaPasta, { body: { pasta: ' "" ' } }).erro.message,
    'Informe a pasta',
  );
  assert.equal(
    rodar(videosSchemas.previaPasta, { body: { pasta: ' "C:\\v" ' } }).req.validated.body.pasta,
    'C:\\v',
  );

  const atualizar = body =>
    rodar(videosSchemas.atualizar, { params: { id: '1' }, body }).req.validated.body;
  assert.deepEqual(atualizar({}), {});
  assert.deepEqual(atualizar({ inicio_manual: null, meta_utc: null, problema: null }), {
    inicio_manual: null,
    meta_utc: null,
    problema: null,
  });
  assert.deepEqual(atualizar({ inicio_manual: '1000', meta_utc: 'x', problema: '  ' }), {
    inicio_manual: 1000,
    meta_utc: 1,
    problema: 'não dá para assistir direito',
  });
  assert.equal(
    rodar(videosSchemas.atualizar, { params: { id: '1' }, body: { inicio_manual: 'abc' } }).erro
      .message,
    'Horário inválido',
  );
});
