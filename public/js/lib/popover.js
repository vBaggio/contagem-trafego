// Painel que abre abaixo de um botão do topo (rede, menu da pessoa): abre e fecha no botão,
// fecha ao clicar fora ou com Esc, e mantém o aria-expanded do botão em dia.

/**
 * @param {object} partes
 * @param {HTMLElement} partes.caixa  envolve o botão e o painel (clique dentro dela não fecha)
 * @param {HTMLButtonElement} partes.botao
 * @param {HTMLElement} partes.painel
 * @param {() => void} [partes.aoAbrir]  preenche o painel na hora de abrir
 * @returns {{ fechar: () => void }}
 */
export function ligarPopover({ caixa, botao, painel, aoAbrir }) {
  function abrir() {
    painel.hidden = false;
    botao.setAttribute('aria-expanded', 'true');
    if (aoAbrir) aoAbrir();
  }

  function fechar() {
    painel.hidden = true;
    botao.setAttribute('aria-expanded', 'false');
  }

  botao.addEventListener('click', () => (painel.hidden ? abrir() : fechar()));

  document.addEventListener('click', evento => {
    if (!painel.hidden && !caixa.contains(/** @type {Node} */ (evento.target))) fechar();
  });

  document.addEventListener('keydown', evento => {
    if (evento.key !== 'Escape' || painel.hidden) return;
    fechar();
    botao.focus();
  });

  return { fechar };
}
