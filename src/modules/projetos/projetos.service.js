import { logTime } from '../../lib/network.js';
import { ConflictError, BadRequestError, NotFoundError } from '../../http/errors.js';
import { videosComHorario } from '../../domain/relatorio.js';
import { periodoContagem } from '../../domain/faixas.js';
import { descreverTotais, ordenarMovimentos, ordenarOrigens } from '../../domain/rotulos.js';
import { aplicarMudancas, descreverMudancas, mudouPeriodo } from '../../domain/periodo.js';

export class ProjetosService {
  /** @type {import('./projetos.repository.js').ProjetosRepository} */
  #projetosRepository;
  /** @type {import('../videos/videos.repository.js').VideosRepository} */
  #videosRepository;
  /** @type {import('../cadastro/origens.repository.js').OrigensRepository} */
  #origensRepository;
  /** @type {import('../cadastro/movimentos.repository.js').MovimentosRepository} */
  #movimentosRepository;
  /** @type {import('../sessoes/sessoes.repository.js').SessoesRepository} */
  #sessoesRepository;
  /** @type {import('../sessoes/contagens.repository.js').ContagensRepository} */
  #contagensRepository;
  /** @type {import('../sessoes/presencas.repository.js').PresencasRepository} */
  #presencasRepository;
  /** @type {import('../relatorio/ocupacao.service.js').OcupacaoService} */
  #ocupacaoService;
  /** @type {import('../eventos/eventos.service.js').EventosService} */
  #eventosService;
  /** @type {<T>(fn: () => T) => T} */
  #transaction;
  /** @type {() => number} */
  #now;

  /**
   * @param {object} deps
   * @param {import('./projetos.repository.js').ProjetosRepository} deps.projetosRepository
   * @param {import('../videos/videos.repository.js').VideosRepository} deps.videosRepository
   * @param {import('../cadastro/origens.repository.js').OrigensRepository} deps.origensRepository
   * @param {import('../cadastro/movimentos.repository.js').MovimentosRepository} deps.movimentosRepository
   * @param {import('../sessoes/sessoes.repository.js').SessoesRepository} deps.sessoesRepository
   * @param {import('../sessoes/contagens.repository.js').ContagensRepository} deps.contagensRepository
   * @param {import('../sessoes/presencas.repository.js').PresencasRepository} deps.presencasRepository
   * @param {import('../relatorio/ocupacao.service.js').OcupacaoService} deps.ocupacaoService
   * @param {import('../eventos/eventos.service.js').EventosService} deps.eventosService
   * @param {<T>(fn: () => T) => T} deps.transaction
   * @param {() => number} deps.now
   */
  constructor({
    projetosRepository,
    videosRepository,
    origensRepository,
    movimentosRepository,
    sessoesRepository,
    contagensRepository,
    presencasRepository,
    ocupacaoService,
    eventosService,
    transaction,
    now,
  }) {
    this.#projetosRepository = projetosRepository;
    this.#videosRepository = videosRepository;
    this.#origensRepository = origensRepository;
    this.#movimentosRepository = movimentosRepository;
    this.#sessoesRepository = sessoesRepository;
    this.#contagensRepository = contagensRepository;
    this.#presencasRepository = presencasRepository;
    this.#ocupacaoService = ocupacaoService;
    this.#eventosService = eventosService;
    this.#transaction = transaction;
    this.#now = now;
  }

  /**
   * Projeto pelo id; lança NotFoundError se não existe.
   * @param {number} id
   * @returns {import('../../types.js').Projeto}
   */
  obter(id) {
    const projeto = this.#projetosRepository.porId(id);
    if (!projeto) throw new NotFoundError('Projeto não encontrado');

    return projeto;
  }

  /**
   * Lança ConflictError se o projeto está encerrado (não dá mais para contar nele).
   * @param {import('../../types.js').Projeto} projeto
   * @returns {void}
   */
  exigirAberto(projeto) {
    if (projeto.encerrado) {
      throw new ConflictError('O projeto está encerrado. Reabra o projeto para voltar a contar.');
    }
  }

  /**
   * Cria um projeto (dados já enxutos e validados pelo schema); devolve { id }.
   * @param {import('../../types.js').PessoaLogada} pessoa
   * @param {import('./projetos.schemas.js').NovoProjeto} dados
   * @returns {{ id: number }}
   */
  criar(pessoa, dados) {
    const { nome, local, obs, pasta_videos } = dados;

    const id = this.#transaction(() => {
      const novoId = this.#projetosRepository.inserir(
        { nome, local, obs, pasta_videos },
        this.#now(),
        pessoa.id,
      );
      this.#eventosService.registrar(novoId, pessoa.id, 'criou o projeto');

      return novoId;
    });

    return { id };
  }

  /**
   * Dados básicos do projeto (cadastros): vídeos, origens e movimentos.
   * @param {number} id
   * @returns {{ projeto: import('../../types.js').Projeto, videos: any[], origens: import('../../types.js').Origem[], movimentos: import('../../types.js').MovimentoComSessoes[] }}
   */
  detalhe(id) {
    const projeto = this.obter(id);
    const videos = videosComHorario(this.#videosRepository.doProjeto(projeto.id), projeto);
    const origens = ordenarOrigens(this.#origensRepository.doProjeto(projeto.id));
    const movimentos = this.#movimentosRepository.doProjetoComSessoes(projeto.id);
    ordenarMovimentos(movimentos);

    return { projeto, videos, origens, movimentos };
  }

  /**
   * Atualização parcial: só os campos enviados em `dados` mudam.
   * @param {import('../../types.js').PessoaLogada} pessoa
   * @param {number} id
   * @param {import('./projetos.schemas.js').MudancaDeProjeto} dados
   * @returns {{ ok: true }}
   */
  atualizar(pessoa, id, dados) {
    const projeto = this.obter(id);
    const mudanca = aplicarMudancas(projeto, dados);
    if ('erro' in mudanca) throw new BadRequestError(mudanca.erro);

    const novo = mudanca.projeto;

    // Encerrar com contagens abertas só com confirmação (`forcar`)
    if (novo.encerrado && !projeto.encerrado) {
      const emAndamento = this.#sessoesRepository.contarEmAndamento(projeto.id);
      if (emAndamento && !dados.forcar) {
        throw new ConflictError(
          `Ainda há ${emAndamento} contagem(ns) em andamento. Salve ou descarte antes de encerrar.`,
          { andamento: emAndamento },
        );
      }
    }

    this.#transaction(() => {
      this.#projetosRepository.atualizar(novo, projeto.id);
      // Encerrar libera as janelas que ainda estavam com alguma contagem
      if (novo.encerrado && !projeto.encerrado)
        this.#presencasRepository.apagarDoProjeto(projeto.id);
      this.#registrarMudancas(pessoa, projeto, novo);
    });

    return { ok: true };
  }

  /**
   * Exclui o projeto e tudo que é dele; exige digitar o nome para confirmar.
   * Os eventos somem com o projeto, então quem excluiu e o quanto foi apagado vão para o log.
   * @param {import('../../types.js').PessoaLogada} pessoa
   * @param {number} id
   * @param {string|null} confirmar
   * @returns {{ ok: true }}
   */
  excluir(pessoa, id, confirmar) {
    const projeto = this.obter(id);
    if (confirmar !== projeto.nome) {
      throw new BadRequestError('Para excluir, digite o nome do projeto exatamente como está');
    }

    const totais = this.#contagensRepository.totaisDoProjeto(projeto.id);

    // O esquema tem ON DELETE CASCADE: apagar o projeto leva junto tudo o que é dele
    this.#transaction(() => this.#projetosRepository.excluir(projeto.id));
    console.log(
      `${logTime()}  ${pessoa.nome} excluiu o projeto "${projeto.nome}"${descreverTotais(totais) || ' (sem contagens)'}`,
    );

    return { ok: true };
  }

  /** Registra na atividade o que mudou entre o projeto antigo e o novo. */
  #registrarMudancas(pessoa, antigo, novo) {
    const periodo = mudouPeriodo(antigo, novo)
      ? periodoContagem(novo, [...this.#ocupacaoService.iniciosDoProjeto(novo).values()])
      : null;

    for (const texto of descreverMudancas(antigo, novo, periodo)) {
      this.#eventosService.registrar(antigo.id, pessoa.id, texto);
    }
  }
}
