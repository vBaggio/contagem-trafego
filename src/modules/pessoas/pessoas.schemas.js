import { z } from 'zod';

import { LIMITES } from '../../config.js';
import { texto } from '../../http/campos.js';

export const pessoasSchemas = {
  entrar: {
    body: z.object({
      nome: texto(LIMITES.PESSOA_NOME).refine(nome => nome && nome.length >= 2, 'Digite seu nome'),
    }),
  },
};
