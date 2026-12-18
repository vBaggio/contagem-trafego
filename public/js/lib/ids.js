// Identificadores gerados no navegador.

/**
 * Gera um identificador aleatório. `crypto.randomUUID` só existe em contexto seguro (https ou
 * localhost); pela LAN (http://192.168...) usa `getRandomValues`, que existe em qualquer contexto.
 * Nunca usa Math.random: o código da janela funciona como token de edição.
 * @returns {string}
 */
export function novoId() {
  if (crypto.randomUUID) return crypto.randomUUID();

  return [...crypto.getRandomValues(new Uint8Array(16))]
    .map(byte => byte.toString(16).padStart(2, '0'))
    .join('');
}

/** Identificador desta aba do navegador (guardado no sessionStorage). */
export function janelaId() {
  let janela = null;

  try {
    janela = sessionStorage.getItem('contagem.janela');
  } catch {
    /* ignora */
  }

  if (!janela) {
    janela = novoId();

    try {
      sessionStorage.setItem('contagem.janela', janela);
    } catch {
      /* ignora */
    }
  }

  return janela;
}
