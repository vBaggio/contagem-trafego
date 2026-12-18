import { z } from 'zod';

import { LIMITES } from '../../config.js';
import { TIPOS } from '../../domain/categorias.js';
import { codigo, cru, paramsComId, textoOuVazio } from '../../http/campos.js';

// ?forcar=1 confirma a exclusão mesmo com contagens
const queryForcar = z.object({ forcar: cru().transform(valor => valor === '1') });

// Tipo de contagem das origens (carro, pedestre...): só os que existem em domain/categorias.js
const tipo = () =>
  z.enum(/** @type {[keyof typeof TIPOS, ...(keyof typeof TIPOS)[]]} */ (Object.keys(TIPOS)), {
    error: 'Tipo inválido',
  });

// Código (já normalizado, '' se vazio) que não pode ficar vazio
const obrigatorio = (campo, mensagem) => campo.refine(v => v !== '', { error: mensagem });

export const cadastroSchemas = {
  criarOrigem: {
    params: paramsComId,
    body: z.object({
      codigo: obrigatorio(codigo(LIMITES.ORIGEM_CODIGO), 'Informe o número da origem (ex.: 1)'),
      nome: textoOuVazio(LIMITES.ORIGEM_NOME),
      tipo: tipo(),
    }),
  },

  atualizarOrigem: {
    params: paramsComId,
    body: z.object({
      codigo: obrigatorio(
        codigo(LIMITES.ORIGEM_CODIGO),
        'O número da origem não pode ficar vazio',
      ).optional(),
      nome: textoOuVazio(LIMITES.ORIGEM_NOME).optional(),
      tipo: tipo().optional(),
    }),
  },

  excluirOrigem: { params: paramsComId, query: queryForcar },

  criarMovimento: {
    params: paramsComId,
    body: z.object({
      destino: obrigatorio(
        codigo(LIMITES.MOVIMENTO_DESTINO),
        'Informe a letra do destino (ex.: A)',
      ),
      nome: textoOuVazio(LIMITES.MOVIMENTO_NOME),
    }),
  },

  atualizarMovimento: {
    params: paramsComId,
    body: z.object({
      destino: obrigatorio(
        codigo(LIMITES.MOVIMENTO_DESTINO),
        'A letra do destino não pode ficar vazia',
      ).optional(),
      nome: textoOuVazio(LIMITES.MOVIMENTO_NOME).optional(),
    }),
  },

  excluirMovimento: { params: paramsComId, query: queryForcar },
};

/** @typedef {import('zod').infer<typeof cadastroSchemas.criarOrigem.body>} NovaOrigem */
/** @typedef {import('zod').infer<typeof cadastroSchemas.atualizarOrigem.body>} MudancaDeOrigem */
/** @typedef {import('zod').infer<typeof cadastroSchemas.criarMovimento.body>} NovoMovimento */
/** @typedef {import('zod').infer<typeof cadastroSchemas.atualizarMovimento.body>} MudancaDeMovimento */
