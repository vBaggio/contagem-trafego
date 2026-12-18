// Presença: qual janela do navegador está com qual contagem aberta (uma janela por vez) e quem
// está contando agora.
import { ConflictError } from '../../http/errors.js';
import { PRESENCA_VALIDADE } from '../../config.js';
import { rotuloSessao } from './sessoes.service.js';
import { horaDoPonto, inicioVideo } from '../../domain/faixas.js';
import { conferirTomadaDeJanela } from '../../domain/presenca.js';
import { descricaoMov } from '../../domain/rotulos.js';

export class PresencaService {
  /** @type {import('./presencas.repository.js').PresencasRepository} */
  #presencasRepository;
  /** @type {import('./sessoes.service.js').SessoesService} */
  #sessoesService;
  /** @type {import('../projetos/projetos.service.js').ProjetosService} */
  #projetosService;
  /** @type {import('../cadastro/cadastro.service.js').CadastroService} */
  #cadastroService;
  /** @type {import('../videos/videos.service.js').VideosService} */
  #videosService;
  /** @type {import('../eventos/eventos.service.js').EventosService} */
  #eventosService;
  /** @type {<T>(fn: () => T) => T} */
  #transaction;
  /** @type {() => number} */
  #now;

  /**
   * @param {object} deps
   * @param {import('./presencas.repository.js').PresencasRepository} deps.presencasRepository
   * @param {import('./sessoes.service.js').SessoesService} deps.sessoesService
   * @param {import('../projetos/projetos.service.js').ProjetosService} deps.projetosService
   * @param {import('../cadastro/cadastro.service.js').CadastroService} deps.cadastroService
   * @param {import('../videos/videos.service.js').VideosService} deps.videosService
   * @param {import('../eventos/eventos.service.js').EventosService} deps.eventosService
   * @param {<T>(fn: () => T) => T} deps.transaction
   * @param {() => number} deps.now
   */
  constructor({
    presencasRepository,
    sessoesService,
    projetosService,
    cadastroService,
    videosService,
    eventosService,
    transaction,
    now,
  }) {
    this.#presencasRepository = presencasRepository;
    this.#sessoesService = sessoesService;
    this.#projetosService = projetosService;
    this.#cadastroService = cadastroService;
    this.#videosService = videosService;
    this.#eventosService = eventosService;
    this.#transaction = transaction;
    this.#now = now;
  }

  /**
   * Abre a sessão nesta janela para contar ou revisar. Qualquer pessoa pode revisar a contagem
   * de outra; cada item fica registrado em nome de quem o fez. Uma janela por vez.
   * @param {import('../../types.js').PessoaLogada} pessoa
   * @param {number} sessaoId
   * @param {import('./sessoes.schemas.js').AberturaDeSessao} dados
   * @returns {{ ok: true }}
   */
  abrir(pessoa, sessaoId, dados) {
    const sessao = this.#sessoesService.obter(sessaoId);
    const { janela } = dados;
    if (sessao.status === 'descartada') throw new ConflictError('Esta contagem foi descartada');
    this.#projetosService.exigirAberto(this.#projetosService.obter(sessao.projeto_id));

    // A conferência, a gravação e o evento ficam na mesma transação
    this.#transaction(() => {
      this.#presencasRepository.apagarVencidas(this.#now() - PRESENCA_VALIDADE);

      const outra = this.#presencasRepository.outraJanela(sessao.id, janela);
      const conflito = outra && conferirTomadaDeJanela(outra, pessoa.id, dados.forcar);
      if (conflito) throw new ConflictError(conflito.mensagem, conflito.extra);

      const jaEstavaAqui = this.#presencasRepository.daJanela(janela, sessao.id);
      this.#presencasRepository.apagarOutrasJanelas(sessao.id, janela);
      this.#presencasRepository.registrar(janela, sessao.id, pessoa.id, this.#now());

      if (!jaEstavaAqui && sessao.pessoa_id !== pessoa.id) {
        const movimento = this.#cadastroService.obterMovimento(sessao.movimento_id);
        const video = this.#videosService.obter(sessao.video_id);
        this.#eventosService.registrar(
          sessao.projeto_id,
          pessoa.id,
          `abriu para revisar ${rotuloSessao(sessao, movimento, video)} (de ${sessao.pessoa})`,
        );
      }
    });

    return { ok: true };
  }

  /**
   * A janela avisa a cada poucos segundos que continua aberta (e em que ponto do vídeo está).
   * @param {import('./sessoes.schemas.js').SinalDeJanela} sinal
   * @returns {{ ok: boolean }}
   */
  sinal({ posicao, janela }) {
    const renovadas = this.#presencasRepository.renovar(
      this.#now(),
      posicao,
      janela,
      this.#now() - PRESENCA_VALIDADE,
    );

    return { ok: renovadas > 0 };
  }

  /**
   * Tira da lista as janelas que pararam de mandar sinal (chamado de tempos em tempos pelo servidor).
   * @returns {void}
   */
  limparVencidas() {
    this.#presencasRepository.apagarVencidas(this.#now() - PRESENCA_VALIDADE);
  }

  /**
   * A janela fechou ou saiu da contagem.
   * @param {string|null} janela
   * @returns {{ ok: true }}
   */
  liberar(janela) {
    if (janela) this.#presencasRepository.liberar(janela);

    return { ok: true };
  }

  /**
   * Janelas abertas agora (quem está contando o quê), de todos os projetos ou de um só.
   * Nunca devolve o código de janela de outra pessoa; `minha` é sempre falso nesta lista.
   * @param {number|null} projetoId
   * @returns {any[]}
   */
  contandoAgora(projetoId = null) {
    const presencas = this.#presencasRepository.ativas(this.#now() - PRESENCA_VALIDADE, projetoId);

    return presencas.map(presenca => {
      const inicio = inicioVideo(
        {
          inicio_manual: presenca.inicio_manual,
          inicio_meta: presenca.inicio_meta,
          inicio_nome: presenca.inicio_nome,
          meta_utc: presenca.v_meta_utc,
        },
        { fuso: presenca.fuso, meta_utc: presenca.p_meta_utc },
      );
      return {
        sessao_id: presenca.sessao_id,
        pessoa_id: presenca.pessoa_id,
        pessoa: presenca.pessoa,
        projeto_id: presenca.projeto_id,
        projeto: presenca.projeto,
        movimento_id: presenca.movimento_id,
        codigo: presenca.codigo,
        descricao: descricaoMov(presenca),
        video_id: presenca.video_id,
        video: presenca.video,
        desde: presenca.desde,
        hora: presenca.posicao != null ? horaDoPonto(inicio, presenca.posicao) : null,
        relogio_ini: horaDoPonto(inicio, presenca.ini),
        relogio_fim: horaDoPonto(inicio, presenca.fim),
        minha: false,
      };
    });
  }
}
