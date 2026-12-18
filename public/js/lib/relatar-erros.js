// Script clássico (não módulo), carregado no <head> antes de tudo.
// Manda os erros desta página para a janela do servidor, o que ajuda a achar problemas
// em outros computadores da rede.
(function relatarErros() {
  function enviar(dados) {
    try {
      dados.pagina = location.href;
      navigator.sendBeacon('/api/log-erro', JSON.stringify(dados));
    } catch {
      /* não há o que fazer se o próprio relato falhar */
    }
  }

  addEventListener(
    'error',
    evento => {
      const alvo = /** @type {any} */ (evento.target);

      if (alvo && alvo !== window && (alvo.src || alvo.href)) {
        enviar({ msg: 'não carregou ' + (alvo.currentSrc || alvo.src || alvo.href) });
      } else {
        enviar({ msg: evento.message, arquivo: evento.filename, linha: evento.lineno });
      }
    },
    true,
  );

  addEventListener('unhandledrejection', evento => {
    const motivo = evento.reason;

    enviar({ msg: 'erro: ' + ((motivo && (motivo.message || motivo.stack)) || motivo) });
  });
})();
