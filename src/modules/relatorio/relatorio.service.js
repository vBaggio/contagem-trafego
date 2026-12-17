// Consultas que juntam várias partes do projeto: relatório (totais por faixa e movimento), painel,
// visão geral e planilha Excel. Só contagens salvas valem aqui.
import { montarRelatorio } from '../../domain/relatorio.js';
import { nomeDoArquivoExcel } from '../../domain/exportacao.js';
import { contarSituacao } from '../../domain/progresso.js';
import { gerarExcel } from './excel.js';

export class RelatorioService {
  /** @type {import('../projetos/projetos.repository.js').ProjetosRepository} */
  #projetosRepository;
  /** @type {import('../videos/videos.repository.js').VideosRepository} */
  #videosRepository;
  /** @type {import('../cadastro/origens.repository.js').OrigensRepository} */
  #origensRepository;
  /** @type {import('../cadastro/movimentos.repository.js').MovimentosRepository} */
  #movimentosRepository;
  /** @type {import('../sessoes/contagens.repository.js').ContagensRepository} */
  #contagensRepository;
  /** @type {import('../sessoes/coberturas.repository.js').CoberturasRepository} */
  #coberturasRepository;
  /** @type {import('../sessoes/sessoes.repository.js').SessoesRepository} */
  #sessoesRepository;
  /** @type {import('../projetos/projetos.service.js').ProjetosService} */
  #projetosService;
  /** @type {import('../pessoas/pessoas.service.js').PessoasService} */
  #pessoasService;
  /** @type {import('../sessoes/sessoes.service.js').SessoesService} */
  #sessoesService;
  /** @type {import('../sessoes/presenca.service.js').PresencaService} */
  #presencaService;
  /** @type {import('../eventos/eventos.service.js').EventosService} */
  #eventosService;
  /** @type {() => number} */
  #now;

  /**
   * @param {object} deps
   * @param {import('../projetos/projetos.repository.js').ProjetosRepository} deps.projetosRepository
   * @param {import('../videos/videos.repository.js').VideosRepository} deps.videosRepository
   * @param {import('../cadastro/origens.repository.js').OrigensRepository} deps.origensRepository
   * @param {import('../cadastro/movimentos.repository.js').MovimentosRepository} deps.movimentosRepository
   * @param {import('../sessoes/contagens.repository.js').ContagensRepository} deps.contagensRepository
   * @param {import('../sessoes/coberturas.repository.js').CoberturasRepository} deps.coberturasRepository
   * @param {import('../sessoes/sessoes.repository.js').SessoesRepository} deps.sessoesRepository
   * @param {import('../projetos/projetos.service.js').ProjetosService} deps.projetosService
   * @param {import('../pessoas/pessoas.service.js').PessoasService} deps.pessoasService
   * @param {import('../sessoes/sessoes.service.js').SessoesService} deps.sessoesService
   * @param {import('../sessoes/presenca.service.js').PresencaService} deps.presencaService
   * @param {import('../eventos/eventos.service.js').EventosService} deps.eventosService
   * @param {() => number} deps.now
   */
  constructor({
    projetosRepository,
    videosRepository,
    origensRepository,
    movimentosRepository,
    contagensRepository,
    coberturasRepository,
    sessoesRepository,
    projetosService,
    pessoasService,
    sessoesService,
    presencaService,
    eventosService,
    now,
  }) {
    this.#projetosRepository = projetosRepository;
    this.#videosRepository = videosRepository;
    this.#origensRepository = origensRepository;
    this.#movimentosRepository = movimentosRepository;
    this.#contagensRepository = contagensRepository;
    this.#coberturasRepository = coberturasRepository;
    this.#sessoesRepository = sessoesRepository;
    this.#projetosService = projetosService;
    this.#pessoasService = pessoasService;
    this.#sessoesService = sessoesService;
    this.#presencaService = presencaService;
    this.#eventosService = eventosService;
    this.#now = now;
  }

  /**
   * Relatório completo do projeto (totais, faixas, matriz); null se o projeto não existe.
   * @param {number} projetoId
   * @returns {any}
   */
  montar(projetoId) {
    const projeto = this.#projetosRepository.porId(projetoId);
    if (!projeto) return null;

    return montarRelatorio({
      projeto,
      videos: this.#videosRepository.doProjeto(projetoId),
      origens: this.#origensRepository.doProjeto(projetoId),
      movimentos: this.#movimentosRepository.doProjeto(projetoId),
      contagens: this.#contagensRepository.salvasDoProjeto(projetoId),
      coberturas: this.#coberturasRepository.salvasDoProjeto(projetoId),
    });
  }

  /**
   * Todos os projetos, quem está online e contando, e a atividade recente.
   * @param {number} eventsLimit
   * @returns {any}
   */
  visaoGeral(eventsLimit) {
    const projetos = this.#projetosRepository.ids().map(id => this.#resumoDoProjeto(id));
    const online = this.#pessoasService.online();
    const { eventos, mais_eventos } = this.#eventosService.recentes(eventsLimit);

    return {
      projetos,
      online,
      contando: this.#presencaService.contandoAgora(),
      eventos,
      mais_eventos,
    };
  }

  /**
   * Painel do projeto: totais, faixas, matriz, linha do tempo, sessões e quem está contando.
   * @param {number} projetoId
   * @param {number} eventsLimit
   * @returns {any}
   */
  painel(projetoId, eventsLimit) {
    const projeto = this.#projetosService.obter(projetoId);
    const relatorio = this.montar(projeto.id);
    const { eventos, mais_eventos } = this.#eventosService.doProjeto(projeto.id, eventsLimit);

    return {
      ...relatorio,
      sessoes: this.#sessoesService.listar(projeto),
      contando: this.#presencaService.contandoAgora(projeto.id),
      eventos,
      mais_eventos,
    };
  }

  /**
   * Planilha Excel do projeto, com o nome do arquivo sugerido (sem acentos, com a data de hoje).
   * @param {number} projetoId
   * @param {import('../../types.js').PessoaLogada|undefined} pessoa
   * @returns {Promise<{ nome: string, buffer: Buffer }>}
   */
  async exportar(projetoId, pessoa) {
    const projeto = this.#projetosService.obter(projetoId);
    const planilha = await gerarExcel(this.montar(projeto.id));

    if (pessoa) this.#eventosService.registrar(projeto.id, pessoa.id, 'exportou a planilha Excel');

    return {
      nome: nomeDoArquivoExcel(projeto.nome, new Date(this.#now())),
      buffer: Buffer.from(planilha),
    };
  }

  #resumoDoProjeto(id) {
    const relatorio = this.montar(id);
    const projeto = relatorio.projeto;
    const sessoesPorStatus = this.#sessoesRepository.contarPorStatus(id);
    const sessoesCom = status =>
      (sessoesPorStatus.find(linha => linha.status === status) || { n: 0 }).n;
    const movimentos = relatorio.movimentos;
    const situacao = contarSituacao(movimentos);

    return {
      id: projeto.id,
      nome: projeto.nome,
      local: projeto.local,
      encerrado: !!projeto.encerrado,
      criado_em: projeto.criado_em,
      origens: relatorio.origens.length,
      movimentos: movimentos.length,
      videos: relatorio.videos.length,
      periodo: relatorio.periodo,
      contagens: relatorio.contagensTotal,
      progresso: relatorio.progresso,
      sessoes_andamento: sessoesCom('andamento'),
      sessoes_salvas: sessoesCom('salva'),
      pessoas: relatorio.pessoas.map(pessoa => pessoa.nome),
      ultima_contagem: this.#contagensRepository.ultimaDoProjeto(id),
      // Movimentos por situação: todo contado / em parte / sem contagem
      mov_feitos: situacao.feitos,
      mov_parciais: situacao.parciais,
    };
  }
}
