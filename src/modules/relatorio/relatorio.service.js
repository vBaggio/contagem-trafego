// Consultas que juntam várias partes do projeto: relatório (totais por faixa e movimento), painel,
// visão geral e planilha Excel. Só contagens salvas valem aqui.
import { COBERTURA_COMPLETA, COBERTURA_NENHUMA } from '../../shared/config.js';
import { montarRelatorio } from './relatorio.js';
import { gerarExcel } from './excel.js';

export class RelatorioService {
  #projetosRepository;
  #videosRepository;
  #origensRepository;
  #movimentosRepository;
  #contagensRepository;
  #coberturasRepository;
  #sessoesRepository;
  #projetosService;
  #pessoasService;
  #sessoesService;
  #presencaService;
  #eventosService;
  #agora;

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
    agora,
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
    this.#agora = agora;
  }

  /** Relatório completo do projeto (totais, faixas, matriz); null se o projeto não existe. */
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

  /** Todos os projetos, quem está online e contando, e a atividade recente. */
  visaoGeral(limiteEventos) {
    const projetos = this.#projetosRepository.ids().map(id => this.#resumoDoProjeto(id));
    const online = this.#pessoasService.online();
    const { eventos, mais_eventos } = this.#eventosService.recentes(limiteEventos);

    return {
      projetos,
      online,
      contando: this.#presencaService.contandoAgora(),
      eventos,
      mais_eventos,
    };
  }

  /** Painel do projeto: totais, faixas, matriz, linha do tempo, sessões e quem está contando. */
  painel(projetoId, limiteEventos) {
    const projeto = this.#projetosService.obter(projetoId);
    const relatorio = this.montar(projeto.id);
    const { eventos, mais_eventos } = this.#eventosService.doProjeto(projeto.id, limiteEventos);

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
   */
  async exportar(projetoId, pessoa) {
    const projeto = this.#projetosService.obter(projetoId);
    const planilha = await gerarExcel(this.montar(projeto.id));

    const hoje = new Date(this.#agora());
    const dia = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}-${String(hoje.getDate()).padStart(2, '0')}`;
    const base =
      projeto.nome
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .replace(/[^\w-]+/g, '_')
        .replace(/^_+|_+$/g, '') || 'projeto';

    if (pessoa) this.#eventosService.registrar(projeto.id, pessoa.id, 'exportou a planilha Excel');

    return { nome: `${base}_contagem_${dia}.xlsx`, buffer: Buffer.from(planilha) };
  }

  #resumoDoProjeto(id) {
    const relatorio = this.montar(id);
    const projeto = relatorio.projeto;
    const sessoesPorStatus = this.#sessoesRepository.contarPorStatus(id);
    const sessoesCom = status =>
      (sessoesPorStatus.find(linha => linha.status === status) || { n: 0 }).n;
    const movimentos = relatorio.movimentos;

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
      mov_feitos: movimentos.filter(m => m.cobertura >= COBERTURA_COMPLETA).length,
      mov_parciais: movimentos.filter(
        m => m.cobertura > COBERTURA_NENHUMA && m.cobertura < COBERTURA_COMPLETA,
      ).length,
    };
  }
}
