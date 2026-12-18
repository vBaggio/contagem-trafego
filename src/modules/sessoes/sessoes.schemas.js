import { z } from 'zod';

import { LIMITES } from '../../config.js';
import { cru, numero, paramsComId, texto, verdadeiro } from '../../http/campos.js';

const janela = () => texto(LIMITES.JANELA);

// Em quase todas as rotas o serviço busca a sessão (e confere se ela está aberta nesta janela) antes
// de olhar os campos do corpo; por isso aqui só há normalização, e as recusas ficam nos serviços.
export const sessoesSchemas = {
  doProjeto: { params: paramsComId },

  ocupacaoDoMovimento: { params: paramsComId },

  criar: {
    body: z.object({
      movimento_id: numero(),
      video_id: numero(),
      // Segundos do vídeo, crus: o domínio decide o que é inválido (domain/intervalo.js)
      ini: cru(),
      fim: cru(),
      substitui: verdadeiro(),
    }),
  },

  estado: { params: paramsComId, query: z.object({ janela: janela() }) },

  atualizarTrecho: {
    params: paramsComId,
    body: z.object({ ini: cru(), fim: cru(), substitui: verdadeiro().optional() }),
  },

  salvar: { params: paramsComId, body: z.object({ confirmar_de_outra_pessoa: cru() }) },

  descartar: { params: paramsComId, body: z.object({ confirmar_de_outra_pessoa: cru() }) },

  abrir: { params: paramsComId, body: z.object({ janela: janela(), forcar: cru() }) },

  sinal: {
    body: z.object({
      // Posição no vídeo (s): número finito ou null
      posicao: cru().transform(valor => (isFinite(Number(valor)) ? Number(valor) : null)),
      janela: janela(),
    }),
  },

  liberar: { body: z.object({ janela: janela() }) },

  registrarContagem: {
    params: paramsComId,
    body: z.object({
      janela: janela(),
      id: texto(LIMITES.CONTAGEM_ID),
      categoria: cru(),
      t: numero(),
      estimado: verdadeiro(),
    }),
  },

  // O id da contagem é o texto que a janela gerou, não um número
  desfazerContagem: {
    params: z.object({ id: cru().transform(valor => String(valor)) }),
    query: z.object({ motivo: cru() }).transform(({ motivo }) => ({ ajuste: motivo === 'ajuste' })),
  },

  cobrir: { params: paramsComId, body: z.object({ janela: janela(), trechos: cru() }) },

  reiniciar: { params: paramsComId, body: z.object({ janela: janela() }) },

  apagarTrecho: {
    params: paramsComId,
    body: z.object({
      janela: janela(),
      ini: cru(),
      fim: cru(),
      categoria: cru().transform(categoria => (categoria ? String(categoria) : null)),
    }),
  },
};
