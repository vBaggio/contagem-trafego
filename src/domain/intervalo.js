// Trecho de vídeo de uma sessão de contagem: recorte ao período da contagem e choque com rascunhos.
// Funções puras: recebem tudo por parâmetro (sem banco, HTTP ou relógio). Erros voltam em `{ erro }`.
import { FORA_DO_PERIODO_TOLERANCIA_S, TRECHO_MIN_S } from './regras.js';
import { fmtHMS, paraSegundos } from './faixas.js';

/**
 * Parte do vídeo que vale para a contagem: o vídeo inteiro ou só o que cai dentro do período.
 * @param {{ duracao: number|null, inicio: number, periodo: import('../types.js').Periodo|null }} video
 * @returns {{ inicial: number, final: number }} limites em segundos do vídeo
 */
export function limitesDoVideo({ duracao, inicio, periodo }) {
  const limites = { inicial: 0, final: duracao || 0 };
  if (!periodo) return limites;

  limites.inicial = Math.max(0, paraSegundos(periodo.i, inicio));
  limites.final = Math.min(limites.final, paraSegundos(periodo.f, inicio));

  return limites;
}

/**
 * Recorta o trecho pedido ao que vale para a contagem. Ini e fim vêm crus do pedido (`Number()`
 * decide; ini inválido vira 0 e fim ausente/inválido vira o fim do vídeo ou do período).
 * @param {{ duracao: number|null, inicio: number, periodo: import('../types.js').Periodo|null }} video
 * @param {unknown} iniPedido
 * @param {unknown} fimPedido
 * @returns {{ ini: number, fim: number } | { erro: string }}
 */
export function recortarTrecho(video, iniPedido, fimPedido) {
  const { periodo } = video;
  const { inicial, final } = limitesDoVideo(video);
  const fimNumerico = isFinite(Number(fimPedido)) && fimPedido != null;

  if (periodo) {
    const textoPeriodo = `${fmtHMS(periodo.i)} a ${fmtHMS(periodo.f)}`;

    if (final - inicial < TRECHO_MIN_S) {
      return { erro: `Este vídeo está fora do período da contagem (${textoPeriodo})` };
    }

    const iniEscolhido = Number(iniPedido) || 0;
    const fimEscolhido = fimNumerico ? Number(fimPedido) : video.duracao || 0;
    const foraDoPeriodo =
      iniEscolhido >= final - FORA_DO_PERIODO_TOLERANCIA_S ||
      fimEscolhido <= inicial + FORA_DO_PERIODO_TOLERANCIA_S;

    if (foraDoPeriodo) {
      return {
        erro: `Esse trecho fica fora do período da contagem (${textoPeriodo}). Ajuste o período nas Configurações do projeto, se precisar.`,
      };
    }
  }

  const ini = Math.max(inicial, Math.min(Number(iniPedido) || 0, final));
  const fim = Math.max(inicial, Math.min(fimNumerico ? Number(fimPedido) : final, final));
  if (fim - ini < TRECHO_MIN_S) return { erro: 'Escolha um trecho de pelo menos 1 segundo' };

  return { ini, fim };
}

/**
 * Primeiro rascunho (de outra sessão) que cruza o trecho de relógio [i, f]. Só encostar não é cruzar.
 * @template {import('../types.js').Periodo} T
 * @param {T[]} rascunhos
 * @param {number} i
 * @param {number} f
 * @returns {T|undefined}
 */
export function acharChoque(rascunhos, i, f) {
  return rascunhos.find(rascunho => rascunho.i < f && rascunho.f > i);
}
