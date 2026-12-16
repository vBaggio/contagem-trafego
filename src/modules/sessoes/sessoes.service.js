// Ciclo de vida de uma sessão de contagem: começar (rascunho), mudar o trecho, salvar ou descartar,
// mais as consultas que as telas usam (lista do projeto, estado da página de contagem, ocupação do movimento).
import { ConflictError, BadRequestError, NotFoundError } from '../../http/errors.js';
import { readText } from '../../http/validation.js';
import { FORA_DO_PERIODO_TOLERANCIA_S, PRESENCA_VALIDADE, TRECHO_MIN_S } from '../../config.js';
import { paraVideo } from '../relatorio/ocupacao.service.js';
import { videosComHorario } from '../relatorio/relatorio.js';
import { fmtHMS, periodoContagem, subtrair } from '../../../public/js/faixas.js';
import { descricaoMov } from '../../../public/js/rotulos.js';

/** Texto que identifica a contagem nas mensagens de atividade. */
export const rotuloSessao = (sessao, movimento, video) =>
  `a contagem #${sessao.id} de ${movimento.codigo} em ${video.nome}`;

export class SessoesService {
  #sessoesRepository;
  #presencasRepository;
  #contagensRepository;
  #coberturasRepository;
  #projetosService;
  #cadastroService;
  #videosService;
  #eventosService;
  #ocupacaoService;
  #transaction;
  #now;

  constructor({
    sessoesRepository,
    presencasRepository,
    contagensRepository,
    coberturasRepository,
    projetosService,
    cadastroService,
    videosService,
    eventosService,
    ocupacaoService,
    transaction,
    now,
  }) {
    this.#sessoesRepository = sessoesRepository;
    this.#presencasRepository = presencasRepository;
    this.#contagensRepository = contagensRepository;
    this.#coberturasRepository = coberturasRepository;
    this.#projetosService = projetosService;
    this.#cadastroService = cadastroService;
    this.#videosService = videosService;
    this.#eventosService = eventosService;
    this.#ocupacaoService = ocupacaoService;
    this.#transaction = transaction;
    this.#now = now;
  }

  /** Sessão pelo id; lança NotFoundError se não existe. */
  obter(id) {
    const sessao = this.#sessoesRepository.porId(id);
    if (!sessao) throw new NotFoundError('Contagem não encontrada');

    return sessao;
  }

  /**
   * Sessões do projeto como a tela de projeto as mostra (com horário de relógio e se está aberta).
   */
  listar(projeto) {
    const videos = this.#ocupacaoService.iniciosDoProjeto(projeto);
    const limiteDoSinal = this.#now() - PRESENCA_VALIDADE;

    return this.#sessoesRepository.doProjeto(projeto.id).map(sessao => {
      const video = videos.get(sessao.video_id);
      const inicioVideo = video ? video.inicio : null;

      return {
        id: sessao.id,
        status: sessao.status,
        substitui: !!sessao.substitui,
        pessoa_id: sessao.pessoa_id,
        pessoa: sessao.pessoa,
        movimento_id: sessao.movimento_id,
        codigo: sessao.codigo,
        descricao: descricaoMov(sessao),
        tipo: sessao.tipo,
        video_id: sessao.video_id,
        video: video ? video.nome : '?',
        relogio_ini: inicioVideo != null ? inicioVideo + sessao.ini * 1000 : null,
        relogio_fim: inicioVideo != null ? inicioVideo + sessao.fim * 1000 : null,
        contagens: sessao.contagens,
        segundos: sessao.segundos,
        criado_em: sessao.criado_em,
        atualizado_em: sessao.atualizado_em,
        salvo_em: sessao.salvo_em,
        aberta_agora: !!(sessao.sinal_em && sessao.sinal_em >= limiteDoSinal),
      };
    });
  }

  /** O mesmo que `listar`, a partir do id do projeto. */
  listarDoProjeto(projetoId) {
    return this.listar(this.#projetosService.obter(projetoId));
  }

  /**
   * Começa uma contagem (rascunho). A conferência e a gravação ficam na mesma transação:
   * é ela que reserva o trecho contra outra pessoa pedindo ao mesmo tempo.
   */
  criar(pessoa, dados) {
    const movimento = this.#cadastroService.obterMovimento(dados.movimento_id);
    const video = this.#videosService.obter(dados.video_id);
    if (video.projeto_id !== movimento.projeto_id)
      throw new BadRequestError('Vídeo de outro projeto');

    const projeto = this.#projetosService.obter(movimento.projeto_id);
    this.#projetosService.exigirAberto(projeto);

    const id = this.#transaction(() => {
      const videos = this.#ocupacaoService.iniciosDoProjeto(projeto);
      const { ini, fim } = this.#conferirIntervalo(
        movimento,
        videos,
        video,
        dados.ini,
        dados.fim,
        null,
      );

      return this.#sessoesRepository.inserir(
        {
          projeto_id: projeto.id,
          movimento_id: movimento.id,
          video_id: video.id,
          pessoa_id: pessoa.id,
          ini,
          fim,
          substitui: dados.substitui ? 1 : 0,
        },
        this.#now(),
      );
    });

    const sessao = this.obter(id);
    const inicioVideo = this.#ocupacaoService.iniciosDoProjeto(projeto).get(video.id).inicio;
    const trecho = `${fmtHMS(inicioVideo + sessao.ini * 1000)}–${fmtHMS(inicioVideo + sessao.fim * 1000)}`;
    const modo = sessao.substitui ? ', recontando o que já existia' : '';
    this.#eventosService.registrar(
      projeto.id,
      pessoa.id,
      `começou ${rotuloSessao(sessao, movimento, video)} (${trecho}${modo})`,
    );

    return { id };
  }

  /** Tudo o que a página de contagem precisa (consultado a cada poucos segundos). */
  estado(sessaoId, { identificada, janela: janelaInformada }) {
    const sessao = this.obter(sessaoId);
    const movimento = this.#cadastroService.obterMovimento(sessao.movimento_id);
    const projeto = this.#projetosService.obter(sessao.projeto_id);
    const videos = this.#ocupacaoService.iniciosDoProjeto(projeto);
    const video = videos.get(sessao.video_id);
    const janela = readText(janelaInformada, 64);
    const presenca = this.#presencasRepository.ativaDaSessao(
      sessao.id,
      this.#now() - PRESENCA_VALIDADE,
    );

    return {
      sessao: { ...sessao, substitui: !!sessao.substitui },
      movimento,
      projeto: this.#dadosDoProjetoParaTela(projeto, videos),
      video: {
        id: video.id,
        nome: video.nome,
        duracao: video.duracao,
        codec: video.codec,
        largura: video.largura,
        altura: video.altura,
        inicio: video.inicio,
      },
      videos: videosComHorario([...videos.values()], projeto).map(outro => ({
        id: outro.id,
        nome: outro.nome,
        inicio: outro.inicio,
        fim: outro.fim,
        duracao: outro.duracao,
      })),
      contagens: this.#contagensRepository.ativasDaSessao(sessao.id),
      coberturas: this.#coberturasRepository.doSessaoOrdenadas(sessao.id).map(c => [c.ini, c.fim]),
      salvas: this.#ocupacaoService.trechosContados(movimento.id, videos, { exceto: sessao.id }),
      rascunhos: this.#ocupacaoService.rascunhos(movimento.id, videos, sessao.id),
      presenca: presenca
        ? {
            pessoa: presenca.pessoa,
            pessoa_id: presenca.pessoa_id,
            minha: presenca.janela === janela,
          }
        : null,
      pode_editar: identificada && sessao.status !== 'descartada' && !projeto.encerrado,
    };
  }

  /** Muda o trecho ou o modo de uma contagem (só rascunho). */
  atualizarTrecho(sessaoId, dados) {
    const sessao = this.obter(sessaoId);
    if (sessao.status !== 'andamento') {
      throw new ConflictError('Só dá para mudar o trecho de uma contagem em andamento');
    }

    const movimento = this.#cadastroService.obterMovimento(sessao.movimento_id);
    const projeto = this.#projetosService.obter(sessao.projeto_id);
    this.#projetosService.exigirAberto(projeto);
    const video = this.#videosService.obter(sessao.video_id);

    this.#transaction(() => {
      const videos = this.#ocupacaoService.iniciosDoProjeto(projeto);
      const { ini, fim } = this.#conferirIntervalo(
        movimento,
        videos,
        video,
        'ini' in dados ? dados.ini : sessao.ini,
        'fim' in dados ? dados.fim : sessao.fim,
        sessao.id,
      );
      const substitui = 'substitui' in dados ? (dados.substitui ? 1 : 0) : sessao.substitui;

      this.#sessoesRepository.atualizarTrecho(ini, fim, substitui, this.#now(), sessao.id);
    });

    return { ok: true };
  }

  /** O que está ocupado/reservado neste movimento (para escolher vídeo e trecho). */
  ocupacaoDoMovimento(movimentoId) {
    const movimento = this.#cadastroService.obterMovimento(movimentoId);
    const projeto = this.#projetosService.obter(movimento.projeto_id);
    const videos = this.#ocupacaoService.iniciosDoProjeto(projeto);

    // Horário de cada contagem salva (para dizer quantas seriam substituídas num trecho)
    const contagensSalvas = this.#contagensRepository
      .temposSalvosDoMovimento(movimento.id)
      .map(contagem => {
        const video = videos.get(contagem.video_id);
        return video && video.inicio != null ? video.inicio + contagem.t * 1000 : null;
      })
      .filter(horario => horario != null);

    return {
      movimento,
      projeto: this.#dadosDoProjetoParaTela(projeto, videos),
      videos: videosComHorario([...videos.values()], projeto),
      salvas: this.#ocupacaoService.trechosContados(movimento.id, videos),
      rascunhos: this.#ocupacaoService.rascunhos(movimento.id, videos),
      contagens_salvas: contagensSalvas,
    };
  }

  /**
   * Salvar: a contagem passa a valer. Se ela substitui, o que outras contagens salvas tinham
   * neste mesmo horário (deste movimento, em qualquer vídeo) é descartado agora.
   */
  salvar(pessoa, sessaoId) {
    const sessao = this.obter(sessaoId);
    if (sessao.status === 'descartada') throw new ConflictError('Esta contagem foi descartada');

    const projeto = this.#projetosService.obter(sessao.projeto_id);
    this.#projetosService.exigirAberto(projeto);
    const movimento = this.#cadastroService.obterMovimento(sessao.movimento_id);
    const video = this.#videosService.obter(sessao.video_id);

    const resultado = this.#transaction(() => {
      const substituidas = sessao.substitui
        ? this.#substituirContagensAnteriores(pessoa, sessao, video, projeto)
        : 0;
      this.#sessoesRepository.marcarSalva(this.#now(), sessao.id);

      return { substituidas };
    });

    const itens = this.#contagensRepository.contarAtivasDaSessao(sessao.id);
    const aviso = resultado.substituidas
      ? `; ${resultado.substituidas} contagens antigas do mesmo horário foram substituídas`
      : '';
    this.#eventosService.registrar(
      projeto.id,
      pessoa.id,
      `salvou ${rotuloSessao(sessao, movimento, video)} (${itens} contagens${aviso})`,
    );

    return { ok: true, ...resultado };
  }

  /** Descartar: a contagem deixa de valer (fica guardada para conferência). */
  descartar(pessoa, sessaoId, confirmarDeOutraPessoa) {
    const sessao = this.obter(sessaoId);
    if (sessao.status === 'descartada') return { ok: true };

    const projeto = this.#projetosService.obter(sessao.projeto_id);
    this.#projetosService.exigirAberto(projeto);

    const deOutraPessoa = sessao.pessoa_id !== pessoa.id;
    if (deOutraPessoa) {
      const aberta = this.#presencasRepository.abertaPorAlguem(
        sessao.id,
        this.#now() - PRESENCA_VALIDADE,
      );
      if (aberta) throw new ConflictError(sessao.pessoa + ' está com esta contagem aberta agora');

      if (!confirmarDeOutraPessoa) {
        throw new ConflictError(
          `Esta contagem é de ${sessao.pessoa}. Confirme para descartar mesmo assim.`,
          {
            de_outra_pessoa: true,
          },
        );
      }
    }

    const movimento = this.#cadastroService.obterMovimento(sessao.movimento_id);
    const video = this.#videosService.obter(sessao.video_id);

    this.#transaction(() => {
      this.#contagensRepository.apagarDaSessao(
        this.#now(),
        pessoa.id,
        'contagem descartada',
        sessao.id,
      );
      this.#coberturasRepository.apagarDaSessao(sessao.id);
      this.#presencasRepository.apagarDaSessao(sessao.id);
      this.#sessoesRepository.marcarDescartada(this.#now(), pessoa.id, sessao.id);
    });
    this.#eventosService.registrar(
      projeto.id,
      pessoa.id,
      `descartou ${rotuloSessao(sessao, movimento, video)}${deOutraPessoa ? ` (era de ${sessao.pessoa})` : ''}`,
    );

    return { ok: true };
  }

  /**
   * Dados do projeto que as telas de contagem usam (inclui o período da contagem e a origem das
   * faixas; `origem_faixas` é lido por montarFaixas, em public/js/faixas.js).
   */
  #dadosDoProjetoParaTela(projeto, videos) {
    const periodo = periodoContagem(projeto, [...videos.values()]);

    return {
      id: projeto.id,
      nome: projeto.nome,
      encerrado: !!projeto.encerrado,
      fuso: projeto.fuso,
      meta_utc: projeto.meta_utc,
      bloco_min: projeto.bloco_min,
      periodo,
      origem_faixas: projeto.faixa_base === 'relogio' || !periodo ? 0 : periodo.i,
    };
  }

  /**
   * Confere se o intervalo de uma sessão (rascunho) cabe no período da contagem e não invade outro
   * rascunho do mesmo movimento. Devolve o intervalo ajustado ({ ini, fim }, em segundos do vídeo).
   */
  #conferirIntervalo(movimento, videos, video, iniPedido, fimPedido, exetoSessaoId) {
    const videoComInicio = videos.get(video.id);
    if (videoComInicio.inicio == null) {
      throw new ConflictError(
        `O vídeo ${video.nome} está sem horário de início. Ajuste o início na página do projeto.`,
      );
    }

    // Janela do vídeo que vale para a contagem: o vídeo inteiro, ou só a parte dentro do período
    let limiteInicial = 0;
    let limiteFinal = video.duracao || 0;
    const periodo = periodoContagem(this.#projetosService.obter(movimento.projeto_id), [
      ...videos.values(),
    ]);

    if (periodo) {
      limiteInicial = Math.max(0, (periodo.i - videoComInicio.inicio) / 1000);
      limiteFinal = Math.min(limiteFinal, (periodo.f - videoComInicio.inicio) / 1000);
      const textoPeriodo = `${fmtHMS(periodo.i)} a ${fmtHMS(periodo.f)}`;

      if (limiteFinal - limiteInicial < TRECHO_MIN_S) {
        throw new BadRequestError(`Este vídeo está fora do período da contagem (${textoPeriodo})`);
      }

      const iniEscolhido = Number(iniPedido) || 0;
      const fimEscolhido =
        isFinite(Number(fimPedido)) && fimPedido != null ? Number(fimPedido) : video.duracao || 0;
      const foraDoPeriodo =
        iniEscolhido >= limiteFinal - FORA_DO_PERIODO_TOLERANCIA_S ||
        fimEscolhido <= limiteInicial + FORA_DO_PERIODO_TOLERANCIA_S;

      if (foraDoPeriodo) {
        throw new BadRequestError(
          `Esse trecho fica fora do período da contagem (${textoPeriodo}). Ajuste o período nas Configurações do projeto, se precisar.`,
        );
      }
    }

    const ini = Math.max(limiteInicial, Math.min(Number(iniPedido) || 0, limiteFinal));
    const fimInformado =
      isFinite(Number(fimPedido)) && fimPedido != null ? Number(fimPedido) : limiteFinal;
    const fim = Math.max(limiteInicial, Math.min(fimInformado, limiteFinal));
    if (fim - ini < TRECHO_MIN_S)
      throw new BadRequestError('Escolha um trecho de pelo menos 1 segundo');

    // O trecho não pode cruzar o rascunho de outra pessoa no mesmo movimento
    const relogioIni = videoComInicio.inicio + ini * 1000;
    const relogioFim = videoComInicio.inicio + fim * 1000;
    const choque = this.#ocupacaoService
      .rascunhos(movimento.id, videos, exetoSessaoId)
      .find(rascunho => rascunho.i < relogioFim && rascunho.f > relogioIni);

    if (choque) {
      throw new ConflictError(
        `${choque.pessoa} já tem uma contagem em andamento de ${movimento.codigo} entre ${fmtHMS(choque.i)} e ${fmtHMS(choque.f)} (${choque.video}). Ela precisa ser salva ou descartada antes.`,
        { rascunho_de: choque.pessoa, sessao_id: choque.sessao_id },
      );
    }

    return { ini, fim };
  }

  /**
   * Ao salvar uma contagem que substitui, tira o que as outras sessões salvas do movimento tinham
   * nos mesmos horários (itens apagados e trechos assistidos recortados). Devolve quantos itens saíram.
   */
  #substituirContagensAnteriores(pessoa, sessao, video, projeto) {
    const videos = this.#ocupacaoService.iniciosDoProjeto(projeto);
    const inicioBase = videos.get(sessao.video_id).inicio;
    const meusTrechos = this.#coberturasRepository.doSessao(sessao.id).map(cobertura => ({
      i: inicioBase + cobertura.ini * 1000,
      f: inicioBase + cobertura.fim * 1000,
    }));
    const outras = this.#sessoesRepository.outrasSalvasDoMovimento(sessao.movimento_id, sessao.id);
    const motivo = `substituída pela contagem #${sessao.id} de ${pessoa.nome} (${video.nome})`;
    let substituidas = 0;

    for (const outra of outras) {
      const videoDaOutra = videos.get(outra.video_id);
      if (!videoDaOutra || videoDaOutra.inicio == null) continue;

      const trechosATirar = paraVideo(meusTrechos, videoDaOutra.inicio);
      for (const [de, ate] of trechosATirar) {
        substituidas += this.#contagensRepository.apagarNoTrecho({
          now: this.#now(),
          por: pessoa.id,
          motivo,
          sessaoId: outra.id,
          de,
          ate,
          categoria: null,
        });
      }

      const coberturas = this.#coberturasRepository.doSessao(outra.id).map(c => [c.ini, c.fim]);
      const restante = subtrair(coberturas, trechosATirar);
      this.#coberturasRepository.apagarDaSessao(outra.id);
      for (const [ini, fim] of restante) this.#coberturasRepository.inserir(outra.id, ini, fim);
    }

    return substituidas;
  }
}
