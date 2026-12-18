// Aviso rápido no canto da tela ("Salvo", erros…). Anunciado por leitores de tela (role="status").
let temporizador;

export function aviso(texto, tipo = '') {
  let caixa = document.getElementById('toast');

  if (!caixa) {
    caixa = document.createElement('div');
    caixa.id = 'toast';
    caixa.setAttribute('role', 'status');
    caixa.setAttribute('aria-live', 'polite');
    document.body.appendChild(caixa);
  }

  caixa.textContent = texto;
  caixa.className = 'show ' + tipo;
  clearTimeout(temporizador);
  temporizador = setTimeout(
    () => {
      caixa.className = '';
    },
    tipo === 'erro' ? 4500 : 2200,
  );
}

/**
 * Mostra o erro de uma chamada à API como aviso vermelho.
 * @param {Error} erro
 */
export function avisarErro(erro) {
  aviso(erro.message, 'erro');
}
