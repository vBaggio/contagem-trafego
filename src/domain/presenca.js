// Quem pode abrir (tomar a janela de) uma contagem e quem pode descartá-la.
// Funções puras: devolvem null se pode, ou o conflito `{ mensagem, extra }` para o serviço lançar.

/**
 * Outra janela já está com a contagem aberta. Outra pessoa nunca perde a janela; a mesma pessoa
 * só troca de janela se confirmar (`forcar`).
 * @param {{ pessoa_id: number, nome: string }} outra  presença da outra janela
 * @param {number} pessoaId  quem quer abrir
 * @param {unknown} forcar
 * @returns {import('../types.js').Conflito|null}
 */
export function conferirTomadaDeJanela(outra, pessoaId, forcar) {
  if (outra.pessoa_id !== pessoaId) {
    return {
      mensagem: `${outra.nome} está com esta contagem aberta agora`,
      extra: { outra_janela: true, aberta_por: outra.nome, mesma_pessoa: false },
    };
  }

  if (!forcar) {
    return {
      mensagem: 'Esta contagem já está aberta em outra janela sua',
      extra: { outra_janela: true, mesma_pessoa: true },
    };
  }

  return null;
}

/**
 * Descartar a contagem de outra pessoa: não pode se ela está com a contagem aberta agora e só
 * com confirmação. Descartar a própria não tem condição.
 * @param {{ dono: string, donoId: number, pessoaId: number, abertaPorAlguem: boolean, confirmou: unknown }} situacao
 * @returns {import('../types.js').Conflito|null}
 */
export function conferirDescarte({ dono, donoId, pessoaId, abertaPorAlguem, confirmou }) {
  if (donoId === pessoaId) return null;

  if (abertaPorAlguem) return { mensagem: `${dono} está com esta contagem aberta agora` };

  if (!confirmou) {
    return {
      mensagem: `Esta contagem é de ${dono}. Confirme para descartar mesmo assim.`,
      extra: { de_outra_pessoa: true },
    };
  }

  return null;
}
