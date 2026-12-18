import { z } from 'zod';

import { LIMITES } from '../../config.js';
import {
  cru,
  numero,
  numeroFinito,
  paramsComId,
  texto,
  textoObrigatorio,
  verdadeiro,
} from '../../http/campos.js';

const janela = () => texto(LIMITES.JANELA);

// O schema recusa o que está mal formado (id vazio, tempo inválido, janela vazia); o serviço cuida do
// que depende do banco (a sessão existe? está aberta nesta janela? o trecho está livre?). Os valores
// de segundos (ini, fim, trechos) seguem crus: quem decide o que é válido é o domínio.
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

  abrir: {
    params: paramsComId,
    body: z.object({
      janela: textoObrigatorio(LIMITES.JANELA, 'Janela inválida'),
      forcar: cru(),
    }),
  },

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
      id: textoObrigatorio(LIMITES.CONTAGEM_ID, 'Contagem sem identificador'),
      categoria: cru().transform(categoria => (categoria == null ? null : String(categoria))),
      t: numeroFinito('Tempo do vídeo inválido'),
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

// Tipos dos dados que os serviços recebem, vindos dos schemas
/** @typedef {import('zod').infer<typeof sessoesSchemas.criar.body>} NovaSessao */
/** @typedef {import('zod').infer<typeof sessoesSchemas.atualizarTrecho.body>} NovoTrecho */
/** @typedef {import('zod').infer<typeof sessoesSchemas.abrir.body>} AberturaDeSessao */
/** @typedef {import('zod').infer<typeof sessoesSchemas.sinal.body>} SinalDeJanela */
/** @typedef {import('zod').infer<typeof sessoesSchemas.registrarContagem.body>} NovaContagem */
/** @typedef {import('zod').infer<typeof sessoesSchemas.desfazerContagem.query>} DesfazimentoDeContagem */
/** @typedef {import('zod').infer<typeof sessoesSchemas.cobrir.body>} NovasCoberturas */
/** @typedef {import('zod').infer<typeof sessoesSchemas.reiniciar.body>} Reinicio */
/** @typedef {import('zod').infer<typeof sessoesSchemas.apagarTrecho.body>} ApagamentoDeTrecho */
