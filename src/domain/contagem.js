// Regras de um item contado e dos trechos assistidos dentro de uma sessão aberta.
// Funções puras: recebem tudo por parâmetro.
import {
  APAGAR_TRECHO_FOLGA_S,
  COBERTURAS_MAX_POR_PEDIDO,
  FORA_DO_TRECHO_TOLERANCIA_S,
  JA_CONTADO_FOLGA_MS,
} from './regras.js';

/**
 * O item (segundo `t` do vídeo) cai fora do trecho da sessão, além da tolerância?
 * @param {number} t
 * @param {{ ini: number, fim: number }} sessao
 */
export const estaForaDoTrecho = (t, sessao) =>
  t < sessao.ini - FORA_DO_TRECHO_TOLERANCIA_S || t > sessao.fim + FORA_DO_TRECHO_TOLERANCIA_S;

/**
 * Trecho já contado (salvo por outra sessão) que cobre o horário de relógio, sem contar a folga
 * nas bordas.
 * @template {import('../types.js').Periodo} T
 * @param {number} horario
 * @param {T[]} trechosContados
 * @returns {T|undefined}
 */
export function acharJaContado(horario, trechosContados) {
  return trechosContados.find(
    trecho => horario > trecho.i + JA_CONTADO_FOLGA_MS && horario < trecho.f - JA_CONTADO_FOLGA_MS,
  );
}

/**
 * Trechos assistidos pedidos pela janela, recortados ao trecho da sessão. Descarta o que não é
 * número ou está invertido e limita a quantidade por pedido.
 * @param {unknown} pedidos  esperado: lista de [ini, fim]; outra coisa vira lista vazia
 * @param {{ ini: number, fim: number }} sessao
 * @returns {number[][]}  pares [ini, fim]
 */
export function recortarCoberturasPedidas(pedidos, sessao) {
  if (!Array.isArray(pedidos)) return [];

  return pedidos
    .slice(0, COBERTURAS_MAX_POR_PEDIDO)
    .map(
      /** @returns {[number, number]} */ trecho => [
        Math.max(sessao.ini, Number(trecho && trecho[0])),
        Math.min(sessao.fim, Number(trecho && trecho[1])),
      ],
    )
    .filter(([de, ate]) => isFinite(de) && isFinite(ate) && ate >= de);
}

/**
 * Trecho a apagar: ini e fim viram número (invertidos são desinvertidos); null se não são números.
 * @param {unknown} ini
 * @param {unknown} fim
 * @returns {{ ini: number, fim: number }|null}
 */
export function ordenarTrecho(ini, fim) {
  const de = Number(ini);
  const ate = Number(fim);
  if (!isFinite(de) || !isFinite(ate)) return null;

  return ate < de ? { ini: ate, fim: de } : { ini: de, fim: ate };
}

/** Limites (segundos do vídeo) de um trecho a apagar, com a folga nas pontas. */
export const limitesParaApagar = ({ ini, fim }) => ({
  de: ini - APAGAR_TRECHO_FOLGA_S,
  ate: fim + APAGAR_TRECHO_FOLGA_S,
});
