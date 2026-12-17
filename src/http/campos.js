// Campos Zod reutilizados pelos schemas das rotas. A maioria só NORMALIZA (nunca recusa): a recusa
// fica com cada schema, quando não muda qual erro aparece primeiro, ou com o serviço, quando ela
// depende do que está no banco (ex.: "não encontrado" vem antes de "entrada inválida").
import { z } from 'zod';

import { cleanPath, readText } from './validation.js';
import { normalizarCodigo } from '../domain/rotulos.js';

/** Qualquer valor, inclusive ausente: o ponto de partida dos campos abaixo. */
export const cru = () => z.unknown().optional();

/** Texto enxuto (espaços repetidos viram um, corta em `max`); vazio ou ausente = null. */
export const texto = max => cru().transform(valor => readText(valor, max));

/** O mesmo, mas vazio vira '' (campos de nome opcionais, gravados sem null). */
export const textoOuVazio = max => cru().transform(valor => readText(valor, max) || '');

/** Código de origem ou destino: texto enxuto, maiúsculo e sem espaços ('' se vazio). */
export const codigo = max => cru().transform(valor => normalizarCodigo(readText(valor, max)));

/** Caminho de pasta colado do Explorador (sem aspas); vazio = null. */
export const pasta = max => cru().transform(valor => cleanPath(readText(valor, max)));

/** Número (Number(): ausente ou texto inválido vira NaN, e o serviço decide o que fazer). */
export const numero = () => cru().transform(Number);

/** Verdadeiro/falso pela regra do JavaScript (0, '', null e ausente são falso). */
export const verdadeiro = () => cru().transform(Boolean);

/** Id numérico da rota (:id). Id que não é número vira NaN e a busca responde "não encontrado". */
export const idDaRota = () => numero();

/** Parâmetros de rota com um :id numérico. */
export const paramsComId = z.object({ id: idDaRota() });
