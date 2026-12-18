// Identificadores gerados no navegador.

// Identificador desta aba do navegador
export function janelaId() {
  let janela = null;
  try {
    janela = sessionStorage.getItem('contagem.janela');
  } catch (e) {
    /* ignora */
  }
  if (!janela) {
    janela = crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2) + Date.now();
    try {
      sessionStorage.setItem('contagem.janela', janela);
    } catch (e) {
      /* ignora */
    }
  }
  return janela;
}

export function novoId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return [...crypto.getRandomValues(new Uint8Array(16))]
    .map(byte => byte.toString(16).padStart(2, '0'))
    .join('');
}
