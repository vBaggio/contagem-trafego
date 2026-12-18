// Acesso ao localStorage/sessionStorage que nunca lança erro: em navegação privada ou com o
// armazenamento bloqueado, ler devolve o padrão e guardar não faz nada (a tela segue funcionando).

/**
 * @param {() => Storage} obter Busca o armazenamento na hora (acessá-lo já pode lançar erro).
 */
function criarArmazenamento(obter) {
  return {
    /**
     * @param {string} chave
     * @param {any} [padrao]
     */
    ler(chave, padrao = null) {
      let texto;

      try {
        texto = obter().getItem(chave);
      } catch {
        return padrao;
      }

      if (texto === null) return padrao;

      // Valores gravados antes deste módulo (ex. o código da janela) eram texto puro, sem JSON
      try {
        return JSON.parse(texto);
      } catch {
        return texto;
      }
    },

    /**
     * @param {string} chave
     * @param {any} valor Guardado como JSON.
     */
    guardar(chave, valor) {
      try {
        obter().setItem(chave, JSON.stringify(valor));
      } catch {
        /* sem armazenamento: segue sem guardar */
      }
    },

    /** @param {string} chave */
    remover(chave) {
      try {
        obter().removeItem(chave);
      } catch {
        /* sem armazenamento */
      }
    },
  };
}

/** Preferências deste navegador (velocidade, zoom, largura do painel, pessoa). */
export const armazenamentoLocal = criarArmazenamento(() => localStorage);

/** Dados desta aba (código da janela, resultado da leitura de pasta). */
export const armazenamentoDaAba = criarArmazenamento(() => sessionStorage);
