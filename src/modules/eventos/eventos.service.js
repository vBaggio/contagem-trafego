// Atividade registrada: vários serviços chamam `registrar` depois de gravar uma mudança.
export function criarEventosService({ repo, agora }) {
  return {
    registrar: (projetoId, pessoaId, texto) => repo.registrar(projetoId, pessoaId, texto, agora()),
    // Atividade de todos os projetos. Pede um a mais para saber se há itens além do limite (mais_eventos)
    recentes(limite) {
      const linhas = repo.recentes(limite + 1);
      return { eventos: linhas.slice(0, limite), mais_eventos: linhas.length > limite };
    },
    doProjeto(projetoId, limite) {
      const linhas = repo.doProjeto(projetoId, limite + 1);
      return { eventos: linhas.slice(0, limite), mais_eventos: linhas.length > limite };
    },
  };
}
