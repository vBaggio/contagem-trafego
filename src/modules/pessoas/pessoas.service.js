import { ONLINE_MS, VISTO_ATUALIZA_MS } from '../../config.js';

export class PessoasService {
  /** @type {import('./pessoas.repository.js').PessoasRepository} */
  #pessoasRepository;
  /** @type {() => number} */
  #now;

  /**
   * @param {object} deps
   * @param {import('./pessoas.repository.js').PessoasRepository} deps.pessoasRepository
   * @param {() => number} deps.now
   */
  constructor({ pessoasRepository, now }) {
    this.#pessoasRepository = pessoasRepository;
    this.#now = now;
  }

  /**
   * Confere que a pessoa existe e marca que foi vista agora (roda em todo pedido da /api, mas só
   * grava se passou VISTO_ATUALIZA_MS desde a última marca ou se o IP mudou).
   * @param {number} id
   * @param {string} ip
   * @returns {import('../../types.js').PessoaLogada|undefined}
   */
  identificar(id, ip) {
    const pessoa = this.#pessoasRepository.porId(id);
    const agora = this.#now();
    const visto = pessoa && this.#pessoasRepository.vistaPor(id);
    if (
      visto &&
      (!visto.visto_em || agora - visto.visto_em >= VISTO_ATUALIZA_MS || visto.ultimo_ip !== ip)
    ) {
      this.#pessoasRepository.tocar(id, agora, ip);
    }

    return pessoa;
  }

  /**
   * Entra com um nome (já enxuto e validado pelo schema): reaproveita a pessoa se ele já existe, senão cadastra.
   * @param {string} nome
   * @param {string} ip
   * @returns {{ id: number, nome: string }}
   */
  entrar(nome, ip) {
    const existente = this.#pessoasRepository.porNome(nome);
    if (existente) return existente;

    return { id: this.#pessoasRepository.inserir(nome, this.#now(), ip), nome };
  }

  /**
   * Ordem de cadastro de cada pessoa: define a cor dela (as primeiras nunca repetem cor).
   * @returns {Record<string, number>}
   */
  cores() {
    const nomes = this.#pessoasRepository.nomesPorId();

    return Object.fromEntries(nomes.map((nome, posicao) => [nome, posicao]));
  }

  /**
   * Quem foi visto há pouco tempo.
   * @returns {Array<{ id: number, nome: string }>}
   */
  online() {
    return this.#pessoasRepository.vistasDesde(this.#now() - ONLINE_MS);
  }
}
