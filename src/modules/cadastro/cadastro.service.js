// Origens (número) e movimentos (origem → destino) de um projeto.
import { TIPOS } from '../../domain/categorias.js';
import { rotuloMov, rotuloOrigem } from '../../domain/rotulos.js';
import { ConflictError, BadRequestError, NotFoundError } from '../../http/errors.js';
import { isUniqueViolation } from '../../database/connection.js';

export class CadastroService {
  /** @type {import('./origens.repository.js').OrigensRepository} */
  #origensRepository;
  /** @type {import('./movimentos.repository.js').MovimentosRepository} */
  #movimentosRepository;
  /** @type {import('../sessoes/contagens.repository.js').ContagensRepository} */
  #contagensRepository;
  /** @type {import('../sessoes/sessoes.repository.js').SessoesRepository} */
  #sessoesRepository;
  /** @type {import('../projetos/projetos.service.js').ProjetosService} */
  #projetosService;
  /** @type {import('../eventos/eventos.service.js').EventosService} */
  #eventosService;
  /** @type {<T>(fn: () => T) => T} */
  #transaction;
  /** @type {() => number} */
  #now;

  /**
   * @param {object} deps
   * @param {import('./origens.repository.js').OrigensRepository} deps.origensRepository
   * @param {import('./movimentos.repository.js').MovimentosRepository} deps.movimentosRepository
   * @param {import('../sessoes/contagens.repository.js').ContagensRepository} deps.contagensRepository
   * @param {import('../sessoes/sessoes.repository.js').SessoesRepository} deps.sessoesRepository
   * @param {import('../projetos/projetos.service.js').ProjetosService} deps.projetosService
   * @param {import('../eventos/eventos.service.js').EventosService} deps.eventosService
   * @param {<T>(fn: () => T) => T} deps.transaction
   * @param {() => number} deps.now
   */
  constructor({
    origensRepository,
    movimentosRepository,
    contagensRepository,
    sessoesRepository,
    projetosService,
    eventosService,
    transaction,
    now,
  }) {
    this.#origensRepository = origensRepository;
    this.#movimentosRepository = movimentosRepository;
    this.#contagensRepository = contagensRepository;
    this.#sessoesRepository = sessoesRepository;
    this.#projetosService = projetosService;
    this.#eventosService = eventosService;
    this.#transaction = transaction;
    this.#now = now;
  }

  /**
   * Movimento (com os dados da origem) pelo id; lança NotFoundError se não existe.
   * @param {number} id
   * @returns {import('../../types.js').MovimentoComOrigem}
   */
  obterMovimento(id) {
    const movimento = this.#movimentosRepository.porId(id);
    if (!movimento) throw new NotFoundError('Movimento não encontrado');

    return movimento;
  }

  /**
   * Cadastra uma origem (número, ex.: 1; descrição opcional). Devolve { id, codigo }.
   * `dados` chega normalizado pelo schema; as recusas ficam aqui, depois de achar o projeto.
   * @param {import('../../types.js').PessoaLogada} pessoa
   * @param {number} projetoId
   * @param {{ codigo: string, nome: string, tipo: any }} dados
   * @returns {{ id: number, codigo: string }}
   */
  criarOrigem(pessoa, projetoId, dados) {
    const projeto = this.#projetosService.obter(projetoId);
    const { codigo, nome, tipo } = dados;

    if (!codigo) throw new BadRequestError('Informe o número da origem (ex.: 1)');
    if (!TIPOS[tipo]) throw new BadRequestError('Tipo inválido');

    const ordem = this.#origensRepository.proximaOrdem(projeto.id);

    try {
      const id = this.#transaction(() => {
        const novoId = this.#origensRepository.inserir(
          projeto.id,
          codigo,
          nome,
          tipo,
          ordem,
          this.#now(),
        );
        this.#eventosService.registrar(
          projeto.id,
          pessoa.id,
          'cadastrou a origem ' + rotuloOrigem({ codigo, nome }),
        );

        return novoId;
      });

      return { id, codigo };
    } catch (erro) {
      if (isUniqueViolation(erro)) throw new ConflictError('Já existe a origem ' + codigo);
      throw erro;
    }
  }

  /**
   * Atualização parcial de uma origem; o código dos movimentos acompanha o número dela.
   * @param {import('../../types.js').PessoaLogada} pessoa
   * @param {number} id
   * @param {{ codigo?: string, nome?: string, tipo?: any }} dados
   * @returns {{ ok: true }}
   */
  atualizarOrigem(pessoa, id, dados) {
    const origem = this.#obterOrigem(id);
    const nova = { ...origem };

    if ('codigo' in dados) {
      nova.codigo = dados.codigo;
      if (!nova.codigo) throw new BadRequestError('O número da origem não pode ficar vazio');
    }
    if ('nome' in dados) nova.nome = dados.nome;
    if ('tipo' in dados && dados.tipo !== origem.tipo) {
      if (!TIPOS[dados.tipo]) throw new BadRequestError('Tipo inválido');
      if (this.#contagensRepository.contarDaOrigem(origem.id)) {
        throw new ConflictError('Esta origem já tem contagens; o tipo não pode mudar');
      }
      nova.tipo = dados.tipo;
    }

    try {
      this.#transaction(() => {
        this.#origensRepository.atualizar(nova, origem.id);
        this.#movimentosRepository.acompanharOrigem(nova.tipo, nova.codigo, origem.id);

        if (
          nova.codigo !== origem.codigo ||
          nova.nome !== origem.nome ||
          nova.tipo !== origem.tipo
        ) {
          this.#eventosService.registrar(
            origem.projeto_id,
            pessoa.id,
            'editou a origem ' + rotuloOrigem(nova),
          );
        }
      });
    } catch (erro) {
      if (isUniqueViolation(erro)) {
        throw new ConflictError(
          `Já existe a origem ${nova.codigo} (ou um movimento com o mesmo código)`,
        );
      }
      throw erro;
    }

    return { ok: true };
  }

  /**
   * Exclui a origem e seus movimentos; com contagens, só se `forcar`.
   * @param {import('../../types.js').PessoaLogada} pessoa
   * @param {number} id
   * @param {boolean} forcar
   * @returns {{ ok: true }}
   */
  excluirOrigem(pessoa, id, forcar) {
    const origem = this.#obterOrigem(id);
    const contagens = this.#contagensRepository.contarDaOrigem(origem.id);

    if (contagens && !forcar) {
      throw new ConflictError(
        `A origem ${origem.codigo} tem ${contagens} contagens nos seus destinos`,
        {
          contagens,
        },
      );
    }

    this.#transaction(() => {
      this.#sessoesRepository.apagarDaOrigem(origem.id);
      this.#movimentosRepository.excluirDaOrigem(origem.id);
      this.#origensRepository.excluir(origem.id);
      this.#eventosService.registrar(
        origem.projeto_id,
        pessoa.id,
        `excluiu a origem ${origem.codigo}${contagens ? ` e ${contagens} contagens` : ''}`,
      );
    });

    return { ok: true };
  }

  /**
   * Cadastra um destino (letra, ex.: A); o movimento fica com o código origem+destino (ex.: 1A).
   * @param {import('../../types.js').PessoaLogada} pessoa
   * @param {number} origemId
   * @param {{ destino: string, nome: string }} dados
   * @returns {{ id: number, codigo: string }}
   */
  criarMovimento(pessoa, origemId, dados) {
    const origem = this.#obterOrigem(origemId);
    const { destino } = dados;
    if (!destino) throw new BadRequestError('Informe a letra do destino (ex.: A)');
    if (this.#movimentosRepository.existeDestino(origem.id, destino)) {
      throw new ConflictError(`A origem ${origem.codigo} já tem o destino ${destino}`);
    }

    const { nome } = dados;
    const codigo = origem.codigo + destino;
    const ordem = this.#movimentosRepository.proximaOrdem(origem.id);

    try {
      const id = this.#transaction(() => {
        const novoId = this.#movimentosRepository.inserir(
          {
            projeto_id: origem.projeto_id,
            origem_id: origem.id,
            codigo,
            destino,
            nome,
            tipo: origem.tipo,
            ordem,
          },
          this.#now(),
        );
        const rotulo = rotuloMov({
          codigo,
          destino,
          nome,
          origem_codigo: origem.codigo,
          origem_nome: origem.nome,
        });
        this.#eventosService.registrar(
          origem.projeto_id,
          pessoa.id,
          'cadastrou o movimento ' + rotulo,
        );

        return novoId;
      });

      return { id, codigo };
    } catch (erro) {
      if (isUniqueViolation(erro))
        throw new ConflictError('Já existe um movimento com o código ' + codigo);
      throw erro;
    }
  }

  /**
   * Atualização parcial de um movimento (destino e nome).
   * @param {import('../../types.js').PessoaLogada} pessoa
   * @param {number} id
   * @param {{ destino?: string, nome?: string }} dados
   * @returns {{ ok: true }}
   */
  atualizarMovimento(pessoa, id, dados) {
    const movimento = this.obterMovimento(id);
    const novo = { ...movimento };

    if ('destino' in dados) {
      novo.destino = dados.destino;
      if (!novo.destino) throw new BadRequestError('A letra do destino não pode ficar vazia');
      if (
        this.#movimentosRepository.existeDestinoDeOutro(
          movimento.origem_id,
          novo.destino,
          movimento.id,
        )
      ) {
        throw new ConflictError(
          `A origem ${movimento.origem_codigo} já tem o destino ${novo.destino}`,
        );
      }
      novo.codigo = movimento.origem_codigo + novo.destino;
    }
    if ('nome' in dados) novo.nome = dados.nome;

    try {
      this.#transaction(() => {
        this.#movimentosRepository.atualizar(novo, movimento.id);

        if (novo.codigo !== movimento.codigo || novo.nome !== movimento.nome) {
          this.#eventosService.registrar(
            movimento.projeto_id,
            pessoa.id,
            'editou o movimento ' + rotuloMov(novo),
          );
        }
      });
    } catch (erro) {
      if (isUniqueViolation(erro))
        throw new ConflictError('Já existe um movimento com o código ' + novo.codigo);
      throw erro;
    }

    return { ok: true };
  }

  /**
   * Exclui o movimento e suas contagens; com contagens, só se `forcar`.
   * @param {import('../../types.js').PessoaLogada} pessoa
   * @param {number} id
   * @param {boolean} forcar
   * @returns {{ ok: true }}
   */
  excluirMovimento(pessoa, id, forcar) {
    const movimento = this.obterMovimento(id);
    const contagens = this.#contagensRepository.contarDoMovimento(movimento.id);

    if (contagens && !forcar) {
      throw new ConflictError(`O movimento ${movimento.codigo} tem ${contagens} contagens`, {
        contagens,
      });
    }

    this.#transaction(() => {
      this.#sessoesRepository.apagarDoMovimento(movimento.id);
      this.#movimentosRepository.excluir(movimento.id);
      this.#eventosService.registrar(
        movimento.projeto_id,
        pessoa.id,
        `excluiu o movimento ${rotuloMov(movimento)}${contagens ? ` e suas ${contagens} contagens` : ''}`,
      );
    });

    return { ok: true };
  }

  #obterOrigem(id) {
    const origem = this.#origensRepository.porId(id);
    if (!origem) throw new NotFoundError('Origem não encontrada');

    return origem;
  }
}
