// Campos Zod reutilizados pelos schemas das rotas. O schema cuida do FORMATO (campo obrigatório,
// número finito, texto não vazio), com a mensagem em português; o serviço cuida do que depende do
// banco (existe? está aberto? choca com outro?). Por isso um corpo mal formado responde 400 mesmo
// quando o recurso da rota não existe. Os campos básicos abaixo só normalizam; os "obrigatório" e
// "finito" recusam.
import { z } from 'zod';

import { cleanPath, readText } from './text.js';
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

/** Texto obrigatório: depois de enxugado não pode ficar vazio (ou ausente). */
export const textoObrigatorio = (max, mensagem) =>
  texto(max).refine(/** @returns {valor is string} */ valor => valor !== null, { error: mensagem });

/** Número finito obrigatório (recusa ausente, texto inválido, NaN e infinito). */
export const numeroFinito = mensagem =>
  numero().refine(valor => Number.isFinite(valor), { error: mensagem });

/** Verdadeiro/falso pela regra do JavaScript (0, '', null e ausente são falso). */
export const verdadeiro = () => cru().transform(Boolean);

/** Id numérico da rota (:id). Id que não é número vira NaN e a busca responde "não encontrado". */
export const idDaRota = () => numero();

/** Parâmetros de rota com um :id numérico. */
export const paramsComId = z.object({ id: idDaRota() });
