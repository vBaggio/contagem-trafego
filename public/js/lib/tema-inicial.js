// Script clássico (não módulo), carregado no <head> antes do CSS ser aplicado.
// Aplica o tema escolhido no botão do topo já no primeiro desenho da página, sem piscar.
// Sem escolha guardada, a página segue o tema do sistema (ver components/theme-toggle.js).
(function aplicarTemaGuardado() {
  try {
    const tema = JSON.parse(localStorage.getItem('contagem.tema') || 'null');
    if (tema === 'claro' || tema === 'escuro') document.documentElement.dataset.tema = tema;
  } catch {
    /* sem armazenamento: segue o tema do sistema */
  }
})();
