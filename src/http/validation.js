// Ajudas de entrada usadas pelas rotas e serviços.
import { BadRequestError } from './errors.js';
import { EVENTOS_MAX, EVENTOS_MIN } from '../config.js';

// Express 5 deixa req.body indefinido quando ninguém leu um corpo
export const bodyOf = req => req.body || {};

// Texto enxuto: espaços repetidos viram um, corta no tamanho máximo, vazio vira null
export const readText = (x, max) =>
  x == null ? null : String(x).trim().replace(/\s+/g, ' ').slice(0, max) || null;

// Aceita o caminho colado do Explorador ("Copiar como caminho" vem entre aspas)
export const cleanPath = c =>
  String(c || '')
    .replace(/^["']+|["']+$/g, '')
    .trim() || null;

// Segundos do dia (0 a 86399); vazio = null
export function readSecondOfDay(x) {
  if (x == null || x === '') return null;
  const n = Number(x);
  if (!isFinite(n) || n < 0 || n >= 86400) throw new BadRequestError('Horário inválido');
  return Math.round(n);
}

// ?eventos=N: quantos itens de atividade devolver
export const eventsLimit = (valor, padrao) =>
  Math.min(EVENTOS_MAX, Math.max(EVENTOS_MIN, Number(valor) || padrao));
