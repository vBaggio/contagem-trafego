// Salvar uma contagem em modo "substituir": o que as outras sessões salvas do movimento tinham nos
// mesmos horários sai. Aqui só o planejamento (puro); quem apaga e grava é o serviço.
import { paraVideo, subtrair, trechoParaRelogio } from './faixas.js';

/**
 * O que cada sessão salva (das outras) perde ao ser substituída por uma contagem.
 * @param {{ inicio: number, coberturas: Array<[number, number]> }} minha  sessão que substitui: início (ms) do vídeo e trechos assistidos
 * @param {Array<{ sessaoId: number, inicio: number|null, coberturas: Array<[number, number]> }>} outras
 *   sessões salvas do mesmo movimento, com o início (ms) do vídeo de cada uma e seus trechos assistidos
 * @returns {Array<{ sessaoId: number, trechosATirar: Array<[number, number]>, coberturasRestantes: Array<[number, number]> }>}
 *   por sessão: trechos (segundos do vídeo dela) cujos itens são apagados e o que sobra assistido.
 *   Sessões cujo vídeo não tem horário de início ficam de fora.
 */
export function planejarSubstituicao(minha, outras) {
  const meusTrechos = minha.coberturas.map(([ini, fim]) =>
    trechoParaRelogio(minha.inicio, ini, fim),
  );
  const plano = [];

  for (const outra of outras) {
    if (outra.inicio == null) continue;

    const trechosATirar = paraVideo(meusTrechos, outra.inicio);

    plano.push({
      sessaoId: outra.sessaoId,
      trechosATirar,
      coberturasRestantes: subtrair(outra.coberturas, trechosATirar),
    });
  }

  return plano;
}
