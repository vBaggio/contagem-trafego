import { z } from 'zod';

import { LIMITES } from '../../config.js';
import { cru, pasta, paramsComId, texto } from '../../http/campos.js';
import { readText } from '../../http/text.js';

const PROBLEMA_PADRAO = 'não dá para assistir direito';

// Vazio/ausente = null; senão número finito
const inicioManual = cru()
  .transform(valor => (valor == null ? null : Number(valor)))
  .refine(valor => valor === null || Number.isFinite(valor), { error: 'Horário inválido' });
// null = "usar o padrão do projeto"
const metaUtc = cru().transform(valor => (valor == null ? null : valor ? 1 : 0));
const problema = cru().transform(valor =>
  valor == null ? null : readText(valor, LIMITES.VIDEO_PROBLEMA) || PROBLEMA_PADRAO,
);

export const videosSchemas = {
  escolherPasta: { body: z.object({ inicial: texto(LIMITES.PASTA) }) },

  previaPasta: {
    body: z.object({ pasta: pasta(LIMITES.PASTA).refine(Boolean, 'Informe a pasta') }),
  },

  // Sem pasta no pedido vale a do projeto, que só o serviço conhece
  lerPasta: { params: paramsComId, body: z.object({ pasta: texto(LIMITES.PASTA) }) },

  atualizar: {
    params: paramsComId,
    body: z.object({
      inicio_manual: inicioManual.optional(),
      meta_utc: metaUtc.optional(),
      problema: problema.optional(),
    }),
  },

  porId: { params: paramsComId },
};

/** @typedef {import('zod').infer<typeof videosSchemas.atualizar.body>} MudancaDeVideo */
