import { BadRequestError } from '../../http/errors.js';
import { readText } from '../../http/validation.js';
import { ONLINE_MS } from '../../config.js';

export class PessoasService {
  #pessoasRepository;
  #now;

  constructor({ pessoasRepository, now }) {
    this.#pessoasRepository = pessoasRepository;
    this.#now = now;
  }

  /** Confere que a pessoa existe e marca que foi vista agora (roda em todo pedido da /api). */
  identificar(id, ip) {
    const pessoa = this.#pessoasRepository.porId(id);
    if (pessoa) this.#pessoasRepository.tocar(id, this.#now(), ip);

    return pessoa;
  }

  /** Entra com um nome: reaproveita a pessoa se ele já existe, senão cadastra. */
  entrar(nomeInformado, ip) {
    const nome = readText(nomeInformado, 40);
    if (!nome || nome.length < 2) throw new BadRequestError('Digite seu nome');

    const existente = this.#pessoasRepository.porNome(nome);
    if (existente) return existente;

    return { id: this.#pessoasRepository.inserir(nome, this.#now(), ip), nome };
  }

  /** Ordem de cadastro de cada pessoa: define a cor dela (as primeiras nunca repetem cor). */
  cores() {
    const nomes = this.#pessoasRepository.nomesPorId();

    return Object.fromEntries(nomes.map((nome, posicao) => [nome, posicao]));
  }

  /** Quem foi visto há pouco tempo. */
  online() {
    return this.#pessoasRepository.vistasDesde(this.#now() - ONLINE_MS);
  }
}
