import { z } from 'zod';

import { LIMITES } from '../../config.js';
import { cru, paramsComId, texto } from '../../http/campos.js';

export const projetosSchemas = {
  criar: {
    body: z.object({
      nome: texto(LIMITES.PROJETO_NOME).refine(Boolean, 'Dê um nome ao projeto'),
      local: texto(LIMITES.PROJETO_LOCAL),
      obs: texto(LIMITES.PROJETO_OBS),
      pasta_videos: texto(LIMITES.PASTA),
    }),
  },

  porId: { params: paramsComId },

  // Atualização parcial: só as chaves enviadas existem em `req.validated.body`. Os textos chegam
  // enxutos; fuso, bloco, período e afins chegam crus porque a conferência depende do período já
  // gravado no projeto (ver domain/periodo.js).
  atualizar: {
    params: paramsComId,
    body: z.object({
      nome: texto(LIMITES.PROJETO_NOME).optional(),
      local: texto(LIMITES.PROJETO_LOCAL).optional(),
      obs: texto(LIMITES.PROJETO_OBS).optional(),
      pasta_videos: texto(LIMITES.PASTA).optional(),
      fuso: cru(),
      meta_utc: cru(),
      bloco_min: cru(),
      encerrado: cru(),
      data: texto(LIMITES.DATA).optional(),
      hora_ini: cru(),
      hora_fim: cru(),
      duracao_min: cru(),
      faixa_base: cru(),
      forcar: cru(),
    }),
  },

  excluir: {
    params: paramsComId,
    body: z.object({ confirmar: texto(LIMITES.PROJETO_NOME) }),
  },
};

/** @typedef {import('zod').infer<typeof projetosSchemas.criar.body>} NovoProjeto */
/** @typedef {import('zod').infer<typeof projetosSchemas.atualizar.body>} MudancaDeProjeto */
