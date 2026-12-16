// Presença: qual janela do navegador está com qual contagem aberta (uma janela por vez) e quem
// está contando agora.
import { ConflictError, BadRequestError } from '../../http/errors.js';
import { readText } from '../../http/validation.js';
import { toSqlValue } from '../../database/connection.js';
import { PRESENCA_VALIDADE } from '../../config.js';
import { rotuloSessao } from './sessoes.service.js';
import { inicioVideo } from '../../../public/js/faixas.js';
import { descricaoMov } from '../../../public/js/rotulos.js';

export class PresencaService {
  #presencasRepository;
  #sessoesService;
  #projetosService;
  #cadastroService;
  #videosService;
  #eventosService;
  #transaction;
  #now;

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
   */
  abrir(pessoa, sessaoId, dados) {
    const sessao = this.#sessoesService.obter(sessaoId);
    const janela = readText(dados.janela, 64);
    if (!janela) throw new BadRequestError('Janela inválida');
    if (sessao.status === 'descartada') throw new ConflictError('Esta contagem foi descartada');
    this.#projetosService.exigirAberto(this.#projetosService.obter(sessao.projeto_id));

    // A conferência e a gravação ficam na mesma transação: duas janelas não abrem a sessão juntas
    const janelaNova = this.#transaction(() => {
      this.#presencasRepository.apagarVencidas(this.#now() - PRESENCA_VALIDADE);

      const outra = this.#presencasRepository.outraJanela(sessao.id, janela);
      if (outra) this.#exigirPodeTomarDeOutraJanela(outra, pessoa, dados.forcar);

      const jaEstavaAqui = this.#presencasRepository.daJanela(janela, sessao.id);
      this.#presencasRepository.apagarOutrasJanelas(sessao.id, janela);
      this.#presencasRepository.registrar(janela, sessao.id, pessoa.id, this.#now());

      return !jaEstavaAqui;
    });

    if (janelaNova && sessao.pessoa_id !== pessoa.id) {
      const movimento = this.#cadastroService.obterMovimento(sessao.movimento_id);
      const video = this.#videosService.obter(sessao.video_id);
      this.#eventosService.registrar(
        sessao.projeto_id,
        pessoa.id,
        `abriu para revisar ${rotuloSessao(sessao, movimento, video)} (de ${sessao.pessoa})`,
      );
    }

    return { ok: true };
  }

  /** A janela avisa a cada poucos segundos que continua aberta (e em que ponto do vídeo está). */
  sinal(dados) {
    const posicao = Number(dados.posicao);
    const renovadas = this.#presencasRepository.renovar(
      this.#now(),
      isFinite(posicao) ? posicao : null,
      toSqlValue(readText(dados.janela, 64)),
      this.#now() - PRESENCA_VALIDADE,
    );

    return { ok: renovadas > 0 };
  }

  /** A janela fechou ou saiu da contagem. */
  liberar(janelaInformada) {
    const janela = readText(janelaInformada, 64);
    if (janela) this.#presencasRepository.liberar(janela);

    return { ok: true };
  }

  /**
   * Janelas abertas agora (quem está contando o quê), de todos os projetos ou de um só.
   * Nunca devolve o código de janela de outra pessoa; `minha` é sempre falso nesta lista.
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
      const horarioConhecido = inicio != null;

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
        hora:
          horarioConhecido && presenca.posicao != null ? inicio + presenca.posicao * 1000 : null,
        relogio_ini: horarioConhecido ? inicio + presenca.ini * 1000 : null,
        relogio_fim: horarioConhecido ? inicio + presenca.fim * 1000 : null,
        minha: false,
      };
    });
  }

  /**
   * Outra pessoa nunca perde a janela; a mesma pessoa só troca de janela se confirmar (`forcar`).
   */
  #exigirPodeTomarDeOutraJanela(outra, pessoa, forcar) {
    if (outra.pessoa_id !== pessoa.id) {
      throw new ConflictError(outra.nome + ' está com esta contagem aberta agora', {
        outra_janela: true,
        aberta_por: outra.nome,
        mesma_pessoa: false,
      });
    }

    if (!forcar) {
      throw new ConflictError('Esta contagem já está aberta em outra janela sua', {
        outra_janela: true,
        mesma_pessoa: true,
      });
    }
  }
}
