// Situação dos movimentos de um projeto pela cobertura (0 a 1). Funções puras.
import { COBERTURA_COMPLETA, COBERTURA_NENHUMA } from './regras.js';

/** Todo contado? */
export const estaCompleto = cobertura => cobertura >= COBERTURA_COMPLETA;

/** Contado só em parte? (nem todo, nem sem contagem) */
export const estaParcial = cobertura =>
  cobertura > COBERTURA_NENHUMA && cobertura < COBERTURA_COMPLETA;

/**
 * Quantos movimentos estão todo contados e quantos só em parte.
 * @param {Array<{ cobertura: number }>} movimentos
 * @returns {{ feitos: number, parciais: number }}
 */
export const contarSituacao = movimentos => ({
  feitos: movimentos.filter(m => estaCompleto(m.cobertura)).length,
  parciais: movimentos.filter(m => estaParcial(m.cobertura)).length,
});
