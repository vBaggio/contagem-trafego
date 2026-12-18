import { z } from 'zod';

import { EVENTOS_MAX, EVENTOS_MIN, EVENTOS_PAINEL, EVENTOS_VISAO_GERAL } from '../../config.js';
import { TIPOS } from '../../domain/categorias.js';
import { cru, paramsComId } from '../../http/campos.js';

// ?eventos=N: quantos itens de atividade devolver (entre o mínimo e o máximo; sem número, o padrão da tela)
const queryEventos = padrao =>
  z.object({
    eventos: cru().transform(valor =>
      Math.min(EVENTOS_MAX, Math.max(EVENTOS_MIN, Number(valor) || padrao)),
    ),
  });

const ausente = valor => valor === undefined || valor === null || valor === '';

// Texto do filtro: ausente = null
const textoOuNulo = () => cru().transform(valor => (ausente(valor) ? null : String(valor)));

// Inteiro não negativo (id ou horário em ms); ausente = null, outra coisa vira NaN e é recusada
const inteiroOuNulo = mensagem =>
  cru()
    .transform(valor => (ausente(valor) ? null : Number(valor)))
    .refine(valor => valor === null || (Number.isInteger(valor) && valor >= 0), {
      error: mensagem,
    });

// "1" ou "true" = sim, "0" ou "false" = não; ausente = o padrão
const simOuNao = (padrao, mensagem) =>
  cru()
    .transform(valor => {
      if (ausente(valor)) return padrao;
      if (['1', 'true'].includes(String(valor))) return true;
      if (['0', 'false'].includes(String(valor))) return false;
      return undefined;
    })
    .refine(valor => valor !== undefined, { error: mensagem });

const CATEGORIAS = Object.values(TIPOS).flatMap(T => [
  ...T.categorias.map(c => c.id),
  ...T.grupos.map(g => g.id),
]);

// Filtros da aba Resultados e do Excel com filtros. O que for válido no formato mas não existir no
// projeto (movimento, pessoa, vídeo, horário) vale como "todos": o serviço confere.
const filtrosDeResultados = z.object({
  tipo: textoOuNulo().refine(valor => valor === null || valor === 'veic' || valor === 'ped', {
    error: 'Tipo inválido: use veic ou ped',
  }),
  mov: textoOuNulo().refine(valor => valor === null || /^(o:)?\d+$/.test(valor), {
    error: 'Movimento inválido',
  }),
  cat: textoOuNulo().refine(valor => valor === null || CATEGORIAS.includes(valor), {
    error: 'Categoria inválida',
  }),
  de: inteiroOuNulo('Horário inicial inválido'),
  ate: inteiroOuNulo('Horário final inválido'),
  pessoa: inteiroOuNulo('Pessoa inválida'),
  video: inteiroOuNulo('Vídeo inválido'),
  estimados: simOuNao(true, 'Estimados inválido: use 1 ou 0'),
  motos: simOuNao(false, 'Motos inválido: use 1 ou 0'),
});

export const relatorioSchemas = {
  visaoGeral: { query: queryEventos(EVENTOS_VISAO_GERAL) },

  painel: { params: paramsComId, query: queryEventos(EVENTOS_PAINEL) },

  resultados: { params: paramsComId, query: filtrosDeResultados },

  exportar: { params: paramsComId, query: filtrosDeResultados },
};
