// Repete uma função a cada "ms", sem acumular chamadas se a anterior ainda não terminou
export function repetir(fn, ms) {
  let rodando = false;
  const tique = async () => {
    if (rodando || document.hidden) return;
    rodando = true;
    try {
      await fn();
    } catch (e) {
      /* tenta de novo no próximo */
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
