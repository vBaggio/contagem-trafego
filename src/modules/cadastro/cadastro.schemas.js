import { z } from 'zod';

import { LIMITES } from '../../config.js';
import { codigo, cru, paramsComId, textoOuVazio } from '../../http/campos.js';

// ?forcar=1 confirma a exclusão mesmo com contagens
const queryForcar = z.object({ forcar: cru().transform(valor => valor === '1') });

// As recusas (número vazio, tipo inválido...) ficam no serviço: ele busca o projeto/origem/movimento
// primeiro e só então confere a entrada (404 antes de 400).
export const cadastroSchemas = {
  criarOrigem: {
    params: paramsComId,
    body: z.object({
      codigo: codigo(LIMITES.ORIGEM_CODIGO),
      nome: textoOuVazio(LIMITES.ORIGEM_NOME),
      tipo: cru(),
    }),
  },

  atualizarOrigem: {
    params: paramsComId,
    body: z.object({
      codigo: codigo(LIMITES.ORIGEM_CODIGO).optional(),
      nome: textoOuVazio(LIMITES.ORIGEM_NOME).optional(),
      tipo: cru(),
    }),
  },

  excluirOrigem: { params: paramsComId, query: queryForcar },

  criarMovimento: {
    params: paramsComId,
    body: z.object({
      destino: codigo(LIMITES.MOVIMENTO_DESTINO),
      nome: textoOuVazio(LIMITES.MOVIMENTO_NOME),
    }),
  },

  atualizarMovimento: {
    params: paramsComId,
    body: z.object({
      destino: codigo(LIMITES.MOVIMENTO_DESTINO).optional(),
      nome: textoOuVazio(LIMITES.MOVIMENTO_NOME).optional(),
    }),
  },

  excluirMovimento: { params: paramsComId, query: queryForcar },
};
