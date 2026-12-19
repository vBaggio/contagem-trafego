// Ciclo de vida de uma sessão de contagem: começar (rascunho), mudar o trecho, salvar ou descartar,
// mais as consultas que as telas usam (lista do projeto, estado da página de contagem, ocupação do movimento).
import { ConflictError, BadRequestError, NotFoundError } from '../../http/errors.js';
import { PRESENCA_VALIDADE } from '../../config.js';
import { videosComHorario } from '../../domain/relatorio.js';
import {
  descreverTrecho,
  fmtHMS,
  horaDoPonto,
  origemDasFaixas,
  periodoContagem,
  trechoParaRelogio,
} from '../../domain/faixas.js';
import { acharChoque, recortarTrecho } from '../../domain/intervalo.js';
import { conferirAcaoDeOutraPessoa } from '../../domain/presenca.js';
import { planejarSubstituicao } from '../../domain/substituicao.js';
import { descricaoMov } from '../../domain/rotulos.js';

/** Texto que identifica a contagem nas mensagens de atividade. */
export const rotuloSessao = (sessao, movimento, video) =>
  `a contagem #${sessao.id} de ${movimento.codigo} em ${video.nome}`;

export class SessoesService {
  /** @type {import('./sessoes.repository.js').SessoesRepository} */
  #sessoesRepository;
  /** @type {import('./presencas.repository.js').PresencasRepository} */
  #presencasRepository;
  /** @type {import('./contagens.repository.js').ContagensRepository} */
  #contagensRepository;
  /** @type {import('./coberturas.repository.js').CoberturasRepository} */
  #coberturasRepository;
  /** @type {import('../projetos/projetos.service.js').ProjetosService} */
  #projetosService;
  /** @type {import('../cadastro/cadastro.service.js').CadastroService} */
  #cadastroService;
  /** @type {import('../videos/videos.service.js').VideosService} */
  #videosService;
  /** @type {import('../eventos/eventos.service.js').EventosService} */
  #eventosService;
  /** @type {import('../relatorio/ocupacao.service.js').OcupacaoService} */
  #ocupacaoService;
  /** @type {<T>(fn: () => T) => T} */
  #transaction;
  /** @type {() => number} */
  #now;

  /**
   * @param {object} deps
   * @param {import('./sessoes.repository.js').SessoesRepository} deps.sessoesRepository
   * @param {import('./presencas.repository.js').PresencasRepository} deps.presencasRepository
   * @param {import('./contagens.repository.js').ContagensRepository} deps.contagensRepository
   * @param {import('./coberturas.repository.js').CoberturasRepository} deps.coberturasRepository
   * @param {import('../projetos/projetos.service.js').ProjetosService} deps.projetosService
   * @param {import('../cadastro/cadastro.service.js').CadastroService} deps.cadastroService
   * @param {import('../videos/videos.service.js').VideosService} deps.videosService
   * @param {import('../eventos/eventos.service.js').EventosService} deps.eventosService
   * @param {import('../relatorio/ocupacao.service.js').OcupacaoService} deps.ocupacaoService
   * @param {<T>(fn: () => T) => T} deps.transaction
   * @param {() => number} deps.now
   */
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

  /**
   * Sessão pelo id; lança NotFoundError se não existe.
   * @param {number} id
   * @returns {import('../../types.js').SessaoComPessoa}
   */
  obter(id) {
    const sessao = this.#sessoesRepository.porId(id);
    if (!sessao) throw new NotFoundError('Contagem não encontrada');

    return sessao;
  }

  /**
   * Sessões do projeto como a tela de projeto as mostra (com horário de relógio e se está aberta).
   * @param {import('../../types.js').Projeto} projeto
   * @returns {any[]}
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
        relogio_ini: horaDoPonto(inicioVideo, sessao.ini),
        relogio_fim: horaDoPonto(inicioVideo, sessao.fim),
        contagens: sessao.contagens,
        segundos: sessao.segundos,
        criado_em: sessao.criado_em,
        atualizado_em: sessao.atualizado_em,
        salvo_em: sessao.salvo_em,
        aberta_agora: !!(sessao.sinal_em && sessao.sinal_em >= limiteDoSinal),
      };
    });
  }

  /**
   * O mesmo que `listar`, a partir do id do projeto.
   * @param {number} projetoId
   * @returns {any[]}
   */
  listarDoProjeto(projetoId) {
    return this.listar(this.#projetosService.obter(projetoId));
  }

  /**
   * Começa uma contagem (rascunho). A conferência e a gravação ficam na mesma transação:
   * é ela que reserva o trecho contra outra pessoa pedindo ao mesmo tempo.
   * @param {import('../../types.js').PessoaLogada} pessoa
   * @param {import('./sessoes.schemas.js').NovaSessao} dados
   * @returns {{ id: number }}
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
      const { ini, fim } = this.#conferirIntervalo(projeto, movimento, videos, video, {
        ini: dados.ini,
        fim: dados.fim,
        excetoSessaoId: null,
      });

      const novoId = this.#sessoesRepository.inserir(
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

      const sessao = this.obter(novoId);
      const inicioVideo = videos.get(video.id).inicio;
      const trecho = descreverTrecho(inicioVideo, sessao.ini, sessao.fim);
      const modo = sessao.substitui ? ', recontando o que já existia' : '';
      this.#eventosService.registrar(
        projeto.id,
        pessoa.id,
        `começou ${rotuloSessao(sessao, movimento, video)} (${trecho}${modo})`,
      );

      return novoId;
    });

    return { id };
  }

  /**
   * Tudo o que a página de contagem precisa (consultado a cada poucos segundos).
   * @param {number} sessaoId
   * @param {{ identificada: boolean, janela: string|null }} consulta
   * @returns {any}
   */
  estado(sessaoId, { identificada, janela }) {
    const sessao = this.obter(sessaoId);
    const movimento = this.#cadastroService.obterMovimento(sessao.movimento_id);
    const projeto = this.#projetosService.obter(sessao.projeto_id);
    const videos = this.#ocupacaoService.iniciosDoProjeto(projeto);
    const video = videos.get(sessao.video_id);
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

  /**
   * Muda o trecho ou o modo de uma contagem (só rascunho).
   * @param {number} sessaoId
   * @param {import('./sessoes.schemas.js').NovoTrecho} dados
   * @returns {{ ok: true }}
   */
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
      const { ini, fim } = this.#conferirIntervalo(projeto, movimento, videos, video, {
        ini: 'ini' in dados ? dados.ini : sessao.ini,
        fim: 'fim' in dados ? dados.fim : sessao.fim,
        excetoSessaoId: sessao.id,
      });
      const substitui = 'substitui' in dados ? (dados.substitui ? 1 : 0) : sessao.substitui;

      this.#sessoesRepository.atualizarTrecho(ini, fim, substitui, this.#now(), sessao.id);
    });

    return { ok: true };
  }

  /**
   * O que está ocupado/reservado neste movimento (para escolher vídeo e trecho).
   * @param {number} movimentoId
   * @returns {any}
   */
  ocupacaoDoMovimento(movimentoId) {
    const movimento = this.#cadastroService.obterMovimento(movimentoId);
    const projeto = this.#projetosService.obter(movimento.projeto_id);
    const videos = this.#ocupacaoService.iniciosDoProjeto(projeto);

    // Horário de cada contagem salva (para dizer quantas seriam substituídas num trecho)
    const contagensSalvas = this.#contagensRepository
      .temposSalvosDoMovimento(movimento.id)
      .map(contagem => {
        const video = videos.get(contagem.video_id);
        return video ? horaDoPonto(video.inicio, contagem.t) : null;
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
   * @param {import('../../types.js').PessoaLogada} pessoa
   * @param {number} sessaoId
   * @param {unknown} confirmarDeOutraPessoa
   * @returns {{ ok: true, substituidas: number }}
   */
  salvar(pessoa, sessaoId, confirmarDeOutraPessoa) {
    const sessao = this.obter(sessaoId);
    if (sessao.status === 'descartada') throw new ConflictError('Esta contagem foi descartada');
    this.#exigirPodeAgirNaDeOutraPessoa('salvar', sessao, pessoa, confirmarDeOutraPessoa);

    const projeto = this.#projetosService.obter(sessao.projeto_id);
    this.#projetosService.exigirAberto(projeto);
    const movimento = this.#cadastroService.obterMovimento(sessao.movimento_id);
    const video = this.#videosService.obter(sessao.video_id);

    const resultado = this.#transaction(() => {
      const substituidas = sessao.substitui
        ? this.#substituirContagensAnteriores(pessoa, sessao, video, projeto)
        : 0;
      this.#sessoesRepository.marcarSalva(this.#now(), sessao.id);

      const itens = this.#contagensRepository.contarAtivasDaSessao(sessao.id);
      const aviso = substituidas
        ? `; ${substituidas} ${substituidas === 1 ? 'item antigo' : 'itens antigos'} do mesmo horário ${substituidas === 1 ? 'foi substituído' : 'foram substituídos'}`
        : '';
      this.#eventosService.registrar(
        projeto.id,
        pessoa.id,
        `salvou ${rotuloSessao(sessao, movimento, video)} (${itens} ${itens === 1 ? 'item' : 'itens'}${aviso})`,
      );

      return { substituidas };
    });

    return { ok: true, ...resultado };
  }

  /**
   * Salvar ou descartar a contagem de outra pessoa segue a mesma regra (conferirAcaoDeOutraPessoa).
   * @param {'salvar'|'descartar'} acao
   * @param {{ id: number, pessoa: string, pessoa_id: number }} sessao
   * @param {import('../../types.js').PessoaLogada} pessoa
   * @param {unknown} confirmou
   */
  #exigirPodeAgirNaDeOutraPessoa(acao, sessao, pessoa, confirmou) {
    const deOutraPessoa = sessao.pessoa_id !== pessoa.id;
    const conflito = conferirAcaoDeOutraPessoa({
      acao,
      dono: sessao.pessoa,
      donoId: sessao.pessoa_id,
      pessoaId: pessoa.id,
      abertaPor: deOutraPessoa
        ? this.#presencasRepository.abertaPorOutraPessoa(
            sessao.id,
            pessoa.id,
            this.#now() - PRESENCA_VALIDADE,
          )
        : null,
      confirmou,
    });
    if (conflito) throw new ConflictError(conflito.mensagem, conflito.extra);
  }

  /**
   * Descartar: a contagem deixa de valer (fica guardada para conferência).
   * @param {import('../../types.js').PessoaLogada} pessoa
   * @param {number} sessaoId
   * @param {unknown} confirmarDeOutraPessoa
   * @returns {{ ok: true }}
   */
  descartar(pessoa, sessaoId, confirmarDeOutraPessoa) {
    const sessao = this.obter(sessaoId);
    if (sessao.status === 'descartada') return { ok: true };

    const projeto = this.#projetosService.obter(sessao.projeto_id);
    this.#projetosService.exigirAberto(projeto);

    const deOutraPessoa = sessao.pessoa_id !== pessoa.id;
    this.#exigirPodeAgirNaDeOutraPessoa('descartar', sessao, pessoa, confirmarDeOutraPessoa);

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
      this.#eventosService.registrar(
        projeto.id,
        pessoa.id,
        `descartou ${rotuloSessao(sessao, movimento, video)}${deOutraPessoa ? ` (era de ${sessao.pessoa})` : ''}`,
      );
    });

    return { ok: true };
  }

  /**
   * Dados do projeto que as telas de contagem usam (inclui o período da contagem e a origem das
   * faixas; `origem_faixas` é lido por montarFaixas, em src/domain/faixas.js).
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
      origem_faixas: origemDasFaixas(projeto, periodo),
    };
  }

  /**
   * Confere se o intervalo de uma sessão (rascunho) cabe no período da contagem e não invade outro
   * rascunho do mesmo movimento. `pedido` traz o ini e o fim pedidos (crus) e a sessão a ignorar na
   * conferência (a própria, ao mudar o trecho). Devolve o intervalo ajustado ({ ini, fim }, em
   * segundos do vídeo).
   * @param {import('../../types.js').Projeto} projeto
   * @param {{ ini: unknown, fim: unknown, excetoSessaoId: number|null }} pedido
   */
  #conferirIntervalo(projeto, movimento, videos, video, pedido) {
    const { ini: iniPedido, fim: fimPedido, excetoSessaoId } = pedido;

    const inicio = videos.get(video.id).inicio;
    if (inicio == null) {
      throw new ConflictError(
        `O vídeo ${video.nome} está sem horário de início. Ajuste o início na página do projeto.`,
      );
    }

    const periodo = periodoContagem(projeto, [...videos.values()]);
    const recorte = recortarTrecho(
      { duracao: video.duracao, inicio, periodo },
      iniPedido,
      fimPedido,
    );
    if ('erro' in recorte) throw new BadRequestError(recorte.erro);

    // O trecho não pode cruzar o rascunho de outra pessoa no mesmo movimento
    const { ini, fim } = recorte;
    const { i, f } = trechoParaRelogio(inicio, ini, fim);
    const rascunhos = this.#ocupacaoService.rascunhos(movimento.id, videos, excetoSessaoId);
    const choque = acharChoque(rascunhos, i, f);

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
   * O que sai de cada sessão é decidido em domain/substituicao.js; aqui só se lê e se grava.
   */
  #substituirContagensAnteriores(pessoa, sessao, video, projeto) {
    const videos = this.#ocupacaoService.iniciosDoProjeto(projeto);
    const minha = {
      inicio: videos.get(sessao.video_id).inicio,
      coberturas: this.#paresDeCoberturas(sessao.id),
    };
    const outras = this.#sessoesRepository
      .outrasSalvasDoMovimento(sessao.movimento_id, sessao.id)
      .map(outra => ({
        sessaoId: outra.id,
        inicio: videos.get(outra.video_id)?.inicio ?? null,
        coberturas: this.#paresDeCoberturas(outra.id),
      }));
    const motivo = `substituída pela contagem #${sessao.id} de ${pessoa.nome} (${video.nome})`;
    let substituidas = 0;

    for (const alteracao of planejarSubstituicao(minha, outras)) {
      for (const [de, ate] of alteracao.trechosATirar) {
        substituidas += this.#contagensRepository.apagarNoTrecho({
          now: this.#now(),
          por: pessoa.id,
          motivo,
          sessaoId: alteracao.sessaoId,
          de,
          ate,
          categoria: null,
        });
      }

      this.#coberturasRepository.apagarDaSessao(alteracao.sessaoId);
      for (const [ini, fim] of alteracao.coberturasRestantes) {
        this.#coberturasRepository.inserir(alteracao.sessaoId, ini, fim);
      }
    }

    return substituidas;
  }

  /** Trechos assistidos de uma sessão como pares [ini, fim] (segundos do vídeo). */
  #paresDeCoberturas(sessaoId) {
    return this.#coberturasRepository
      .doSessao(sessaoId)
      .map(/** @returns {[number, number]} */ c => [c.ini, c.fim]);
  }
}
