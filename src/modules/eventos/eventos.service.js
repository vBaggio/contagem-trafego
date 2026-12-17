// Atividade registrada: vários serviços chamam `registrar` depois de gravar uma mudança.
export class EventosService {
  /** @type {import('./eventos.repository.js').EventosRepository} */
  #eventosRepository;
  /** @type {() => number} */
  #now;

  /**
   * @param {object} deps
   * @param {import('./eventos.repository.js').EventosRepository} deps.eventosRepository
   * @param {() => number} deps.now
   */
  constructor({ eventosRepository, now }) {
    this.#eventosRepository = eventosRepository;
    this.#now = now;
  }

  /**
   * Grava um evento de atividade do projeto, em nome da pessoa.
   * @param {number} projetoId
   * @param {number} pessoaId
   * @param {string} texto
   * @returns {any}
   */
  registrar(projetoId, pessoaId, texto) {
    return this.#eventosRepository.registrar(projetoId, pessoaId, texto, this.#now());
  }

  /**
   * Atividade de todos os projetos, do evento mais novo para o mais antigo.
   * @param {number} limite
   * @returns {{ eventos: import('../../types.js').EventoComPessoa[], mais_eventos: boolean }}
   */
  recentes(limite) {
    // Pede um a mais para saber se há itens além do limite (mais_eventos)
    const linhas = this.#eventosRepository.recentes(limite + 1);

    return { eventos: linhas.slice(0, limite), mais_eventos: linhas.length > limite };
  }

  /**
   * Atividade de um projeto, do evento mais novo para o mais antigo.
   * @param {number} projetoId
   * @param {number} limite
   * @returns {{ eventos: import('../../types.js').EventoComPessoa[], mais_eventos: boolean }}
   */
  doProjeto(projetoId, limite) {
    const linhas = this.#eventosRepository.doProjeto(projetoId, limite + 1);

    return { eventos: linhas.slice(0, limite), mais_eventos: linhas.length > limite };
  }
}
