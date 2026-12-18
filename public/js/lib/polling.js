// Repete uma função a cada "ms", sem acumular chamadas se a anterior ainda não terminou.
// aoFalhar(falhasSeguidas, erro) é opcional: roda a cada falha e, no primeiro sucesso depois
// de falhas, roda com 0 (para a tela tirar o aviso de "sem conexão").
export function repetir(fn, ms, aoFalhar) {
  let rodando = false;
  let falhas = 0;
  const tique = async () => {
    if (rodando || document.hidden) return;
    rodando = true;
    try {
      await fn();
      if (falhas > 0) {
        falhas = 0;
        if (aoFalhar) aoFalhar(0);
      }
    } catch (erro) {
      // tenta de novo no próximo ciclo
      falhas++;
      if (aoFalhar) aoFalhar(falhas, erro);
    } finally {
      rodando = false;
    }
  };
  const id = setInterval(tique, ms);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) tique();
  });
  return () => clearInterval(id);
}
