// Consultas que juntam várias partes do projeto: relatório (totais por faixa e movimento), painel,
// visão geral e planilha Excel. Só contagens salvas valem aqui.
import { montarRelatorio } from '../../domain/relatorio.js';
import { nomeDoArquivoExcel } from '../../domain/exportacao.js';
import { contarSituacao } from '../../domain/progresso.js';
import {
  conferir,
  descreverFiltros,
  faixasDoTipo,
  filtrarEntrada,
  normalizarFiltrosCompletos,
  pessoasDaEntrada,
  resumirResultados,
  temFiltros,
} from '../../domain/resultados.js';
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
    const dados = this.#dados(projetoId);

    return dados ? montarRelatorio(dados) : null;
  }

  /**
   * Resultados da aba Resultados: resumo (hora pico, FHP, por movimento…), conferência e as listas
   * para montar os filtros. Pessoa, vídeo, estimados e horário filtram os dados ANTES de montar o
   * relatório; as listas vêm do relatório inteiro (escolher uma pessoa não esvazia as outras opções).
   * @param {number} projetoId
   * @param {import('../../domain/resultados.js').FiltrosBrutos & { pessoa?: number|null, video?: number|null, estimados?: boolean }} filtros
   * @returns {any}
   */
  resultados(projetoId, filtros) {
    const projeto = this.#projetosService.obter(projetoId);
    const { base, rel, f, pessoas } = this.#filtrado(projeto.id, filtros);
    // o horário já recortou o relatório: o resumo não precisa filtrá-lo de novo
    const resumo = resumirResultados(rel, { ...f, de: null, ate: null });

    return {
      ...resumo,
      filtros: f,
      conferencia: conferir(rel, f),
      listas: {
        movimentos: base.movimentos.map(m => ({
          id: m.id,
          codigo: m.codigo,
          destino: m.destino,
          nome: m.nome,
          tipo: m.tipo,
          origem_id: m.origem_id,
          origem_codigo: m.origem_codigo,
          origem_nome: m.origem_nome,
        })),
        pessoas,
        videos: base.videos.map(v => ({ id: v.id, nome: v.nome, problema: v.problema || null })),
        faixas: {
          veic: faixasDoTipo(base, 'veic').map(x => ({ i: x.i, f: x.f })),
          ped: faixasDoTipo(base, 'ped').map(x => ({ i: x.i, f: x.f })),
        },
      },
    };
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
   * @param {any} [filtros] os mesmos de resultados(); sem eles, a planilha completa
   * @returns {Promise<{ nome: string, buffer: Buffer }>}
   */
  async exportar(projetoId, pessoa, filtros = {}) {
    const projeto = this.#projetosService.obter(projetoId);
    const { base, rel, f, pessoas } = this.#filtrado(projeto.id, filtros);
    const filtrado = temFiltros(f);

    // Sem filtros, a aba Hora pico traz os dois tipos (quando existem); com filtros, só o escolhido
    const tipos = filtrado
      ? [f.tipo]
      : ['veic', 'ped'].filter(t => rel.movimentos.some(m => m.tipo === t));
    const resultados = tipos.map(tipo =>
      resumirResultados(rel, { ...f, tipo, de: null, ate: null }),
    );
    const planilha = await gerarExcel(rel, {
      resultados,
      filtros: filtrado ? descreverFiltros(base, f, pessoas, f.tipo) : null,
    });

    if (pessoa) {
      this.#eventosService.registrar(
        projeto.id,
        pessoa.id,
        filtrado ? 'exportou a planilha Excel com filtros' : 'exportou a planilha Excel',
      );
    }

    return {
      nome: nomeDoArquivoExcel(projeto.nome, new Date(this.#now()), filtrado),
      buffer: Buffer.from(planilha),
    };
  }

  // Dados lidos do banco, prontos para montarRelatorio; null se o projeto não existe
  #dados(projetoId) {
    const projeto = this.#projetosRepository.porId(projetoId);
    if (!projeto) return null;

    return {
      projeto,
      videos: this.#videosRepository.doProjeto(projetoId),
      origens: this.#origensRepository.doProjeto(projetoId),
      movimentos: this.#movimentosRepository.doProjeto(projetoId),
      contagens: this.#contagensRepository.salvasDoProjeto(projetoId),
      coberturas: this.#coberturasRepository.salvasDoProjeto(projetoId),
    };
  }

  // Relatório inteiro (base), relatório com os filtros de entrada e o horário aplicados (rel), os
  // filtros já validados contra o projeto (f) e quem contou (pessoas)
  #filtrado(projetoId, bruto) {
    const dados = this.#dados(projetoId);
    const base = montarRelatorio(dados);
    const pessoas = pessoasDaEntrada(dados);
    const f = normalizarFiltrosCompletos(base, pessoas, bruto);

    let rel = base;
    if (f.pessoa != null || f.video != null || !f.estimados || f.de != null || f.ate != null) {
      const janela = f.de != null || f.ate != null ? { i: f.de, f: f.ate } : null;
      rel = montarRelatorio({ ...filtrarEntrada(dados, f), janela });
    }

    return { base, rel, f, pessoas };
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
