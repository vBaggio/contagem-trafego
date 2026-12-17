import { z } from 'zod';

import { EVENTOS_MAX, EVENTOS_MIN, EVENTOS_PAINEL, EVENTOS_VISAO_GERAL } from '../../config.js';
import { cru, paramsComId } from '../../http/campos.js';

// ?eventos=N: quantos itens de atividade devolver (entre o mínimo e o máximo; sem número, o padrão da tela)
const queryEventos = padrao =>
  z.object({
    eventos: cru().transform(valor =>
      Math.min(EVENTOS_MAX, Math.max(EVENTOS_MIN, Number(valor) || padrao)),
    ),
  });

export const relatorioSchemas = {
  visaoGeral: { query: queryEventos(EVENTOS_VISAO_GERAL) },

  painel: { params: paramsComId, query: queryEventos(EVENTOS_PAINEL) },

  exportar: { params: paramsComId },
};
