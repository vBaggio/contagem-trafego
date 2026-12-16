// Atividade registrada: vários serviços chamam `registrar` depois de gravar uma mudança.
export class EventosService {
  #eventosRepository;
  #agora;

  constructor({ eventosRepository, agora }) {
    this.#eventosRepository = eventosRepository;
    this.#agora = agora;
  }

  /** Grava um evento de atividade do projeto, em nome da pessoa. */
  registrar(projetoId, pessoaId, texto) {
    return this.#eventosRepository.registrar(projetoId, pessoaId, texto, this.#agora());
  }

  /** Atividade de todos os projetos, do evento mais novo para o mais antigo. */
  recentes(limite) {
    // Pede um a mais para saber se há itens além do limite (mais_eventos)
    const linhas = this.#eventosRepository.recentes(limite + 1);

    return { eventos: linhas.slice(0, limite), mais_eventos: linhas.length > limite };
  }

  /** Atividade de um projeto, do evento mais novo para o mais antigo. */
  doProjeto(projetoId, limite) {
    const linhas = this.#eventosRepository.doProjeto(projetoId, limite + 1);

    return { eventos: linhas.slice(0, limite), mais_eventos: linhas.length > limite };
  }
}
