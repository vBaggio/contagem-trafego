// Aviso rápido no canto da tela ("Salvo", erros…).
let temporizador;

export function aviso(texto, tipo = '') {
  let caixa = document.getElementById('toast');
  if (!caixa) {
    caixa = document.createElement('div');
    caixa.id = 'toast';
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
