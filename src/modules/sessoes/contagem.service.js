// O que acontece dentro de uma sessão aberta: itens contados, trechos assistidos, desfazer, reiniciar,
// apagar trecho. Para mexer na contagem, a sessão precisa estar aberta na janela que está pedindo
// (ver presenca.service.js).
import { ConflictError, BadRequestError, ForbiddenError } from '../../http/errors.js';
import { PRESENCA_VALIDADE } from '../../config.js';
import { rotuloSessao } from './sessoes.service.js';
import { categoriaValida } from '../../domain/categorias.js';
import {
  descreverTrecho,
  fmtHMS,
  horaDoPonto,
  paraVideo,
  preencherPulos,
  subtrair,
} from '../../domain/faixas.js';
import {
  acharJaContado,
  estaForaDoTrecho,
  limitesParaApagar,
  ordenarTrecho,
  recortarCoberturasPedidas,
} from '../../domain/contagem.js';

export class ContagemService {
  /** @type {import('./contagens.repository.js').ContagensRepository} */
  #contagensRepository;
  /** @type {import('./coberturas.repository.js').CoberturasRepository} */
  #coberturasRepository;
  /** @type {import('./sessoes.repository.js').SessoesRepository} */
  #sessoesRepository;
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
  /** @type {import('../relatorio/ocupacao.service.js').OcupacaoService} */
  #ocupacaoService;
  /** @type {<T>(fn: () => T) => T} */
  #transaction;
  /** @type {() => number} */
  #now;

  /**
   * @param {object} deps
   * @param {import('./contagens.repository.js').ContagensRepository} deps.contagensRepository
   * @param {import('./coberturas.repository.js').CoberturasRepository} deps.coberturasRepository
   * @param {import('./sessoes.repository.js').SessoesRepository} deps.sessoesRepository
   * @param {import('./presencas.repository.js').PresencasRepository} deps.presencasRepository
   * @param {import('./sessoes.service.js').SessoesService} deps.sessoesService
   * @param {import('../projetos/projetos.service.js').ProjetosService} deps.projetosService
   * @param {import('../cadastro/cadastro.service.js').CadastroService} deps.cadastroService
   * @param {import('../videos/videos.service.js').VideosService} deps.videosService
   * @param {import('../eventos/eventos.service.js').EventosService} deps.eventosService
   * @param {import('../relatorio/ocupacao.service.js').OcupacaoService} deps.ocupacaoService
   * @param {<T>(fn: () => T) => T} deps.transaction
   * @param {() => number} deps.now
   */
  constructor({
    contagensRepository,
    coberturasRepository,
    sessoesRepository,
    presencasRepository,
    sessoesService,
    projetosService,
    cadastroService,
    videosService,
    eventosService,
    ocupacaoService,
    transaction,
    now,
  }) {
    this.#contagensRepository = contagensRepository;
    this.#coberturasRepository = coberturasRepository;
    this.#sessoesRepository = sessoesRepository;
    this.#presencasRepository = presencasRepository;
    this.#sessoesService = sessoesService;
    this.#projetosService = projetosService;
    this.#cadastroService = cadastroService;
    this.#videosService = videosService;
    this.#eventosService = eventosService;
    this.#ocupacaoService = ocupacaoService;
    this.#transaction = transaction;
    this.#now = now;
  }

  /**
   * Registra um item contado. Repetir o mesmo id (reenvio) é aceito e não duplica.
   * @param {import('../../types.js').PessoaLogada} pessoa
   * @param {string} ip
   * @param {number} sessaoId
   * @param {{ janela: string|null, id: string|null, categoria: any, t: number, estimado: boolean }} dados
   * @returns {{ ok: true, repetida?: true }}
   */
  registrar(pessoa, ip, sessaoId, dados) {
    const { sessao, projeto } = this.#exigirEdicao(sessaoId, dados.janela);

    const { id, t } = dados;
    if (!id) throw new BadRequestError('Contagem sem identificador');

    const movimento = this.#cadastroService.obterMovimento(sessao.movimento_id);
    if (!categoriaValida(movimento.tipo, dados.categoria)) {
      throw new BadRequestError('Categoria inválida para este movimento');
    }

    if (!isFinite(t)) throw new BadRequestError('Tempo do vídeo inválido');

    // O id é único no banco inteiro: repetido na mesma sessão é reenvio (idempotente); vindo de
    // outra sessão é um erro de quem enviou, que não pode ser engolido em silêncio
    const existente = this.#contagensRepository.porId(id);
    if (existente) {
      if (existente.sessao_id !== sessao.id) {
        throw new ConflictError('Este identificador de contagem já foi usado em outra contagem');
      }

      return { ok: true, repetida: true };
    }

    if (estaForaDoTrecho(t, sessao))
      throw new ConflictError('Fora do trecho escolhido para esta contagem');

    // Uma contagem que não substitui não pode contar um horário que outra pessoa já salvou
    if (!sessao.substitui) {
      const videos = this.#ocupacaoService.iniciosDoProjeto(projeto);
      const horario = horaDoPonto(videos.get(sessao.video_id).inicio, t);
      const jaContado = acharJaContado(
        horario,
        this.#ocupacaoService.trechosContados(movimento.id, videos, { exceto: sessao.id }),
      );

      if (jaContado) {
        throw new ConflictError(
          `O horário ${fmtHMS(horario)} de ${movimento.codigo} já foi contado por ${jaContado.pessoa} (${jaContado.video})`,
          { trecho_de: jaContado.pessoa },
        );
      }
    }

    this.#transaction(() => {
      this.#contagensRepository.inserir(
        {
          id,
          sessao_id: sessao.id,
          t,
          categoria: dados.categoria,
          pessoa_id: pessoa.id,
          ip,
          estimado: dados.estimado ? 1 : 0,
        },
        this.#now(),
      );
      this.#sessoesRepository.tocar(this.#now(), sessao.id);
      this.#avisarAlteracaoDeSalva(pessoa, sessao, projeto.id);
    });

    return { ok: true };
  }

  /**
   * Desfaz um item: de quem contou, ou de quem está com a contagem aberta (revisão).
   * @param {import('../../types.js').PessoaLogada} pessoa
   * @param {string} contagemId
   * @param {{ ajuste: boolean }} opcoes
   * @returns {{ ok: true }}
   */
  desfazer(pessoa, contagemId, { ajuste }) {
    const contagem = this.#contagensRepository.porId(contagemId);
    if (!contagem) return { ok: true };

    const sessao = this.#sessoesService.obter(contagem.sessao_id);
    const revisando = this.#presencasRepository.abertaPorPessoa(
      sessao.id,
      pessoa.id,
      this.#now() - PRESENCA_VALIDADE,
    );
    if (contagem.pessoa_id !== pessoa.id && !revisando) {
      throw new ForbiddenError('Abra a contagem para desfazer itens dela');
    }
    if (sessao.status === 'descartada') throw new ConflictError('Esta contagem foi descartada');
    this.#projetosService.exigirAberto(this.#projetosService.obter(sessao.projeto_id));

    const motivo = ajuste ? 'ajuste manual do valor da faixa' : 'desfeita';
    this.#transaction(() => {
      this.#contagensRepository.apagarUma(this.#now(), pessoa.id, motivo, contagem.id);
      this.#sessoesRepository.tocar(this.#now(), sessao.id);
      this.#avisarAlteracaoDeSalva(pessoa, sessao, sessao.projeto_id);
    });

    return { ok: true };
  }

  /**
   * Trechos assistidos: só dentro do trecho da sessão e, se ela não substitui, fora do que já foi salvo.
   * @param {import('../../types.js').PessoaLogada} pessoa
   * @param {number} sessaoId
   * @param {{ janela: string|null, trechos?: unknown }} dados
   * @returns {{ ok: true }}
   */
  cobrir(pessoa, sessaoId, dados) {
    const { sessao, projeto } = this.#exigirEdicao(sessaoId, dados.janela);

    let trechos = recortarCoberturasPedidas(dados.trechos, sessao);
    if (!trechos.length) return { ok: true };

    this.#transaction(() => {
      let bloqueados = [];

      if (!sessao.substitui) {
        const videos = this.#ocupacaoService.iniciosDoProjeto(projeto);
        const jaContados = this.#ocupacaoService.trechosContados(sessao.movimento_id, videos, {
          exceto: sessao.id,
        });
        bloqueados = paraVideo(jaContados, videos.get(sessao.video_id).inicio);
        trechos = subtrair(trechos, bloqueados);
      }

      const meus = this.#coberturasRepository.doSessao(sessao.id).map(c => [c.ini, c.fim]);
      // Avanços dentro do trecho (ex.: semáforo parado) contam como assistidos
      const todos = preencherPulos([...meus, ...trechos], bloqueados);

      this.#coberturasRepository.apagarDaSessao(sessao.id);
      for (const [ini, fim] of todos) this.#coberturasRepository.inserir(sessao.id, ini, fim);
      this.#sessoesRepository.tocar(this.#now(), sessao.id);
      this.#avisarAlteracaoDeSalva(pessoa, sessao, projeto.id);
    });

    return { ok: true };
  }

  /**
   * Reiniciar: zera os itens e o trecho assistido desta contagem para começar de novo
   * (os itens ficam guardados como "reiniciada" para conferência).
   * @param {import('../../types.js').PessoaLogada} pessoa
   * @param {number} sessaoId
   * @param {{ janela: string|null }} dados
   * @returns {{ ok: true, zerados: number }}
   */
  reiniciar(pessoa, sessaoId, dados) {
    const { sessao, projeto } = this.#exigirEdicao(sessaoId, dados.janela);
    const movimento = this.#cadastroService.obterMovimento(sessao.movimento_id);
    const video = this.#videosService.obter(sessao.video_id);

    const zerados = this.#transaction(() => {
      const apagados = this.#contagensRepository.apagarDaSessao(
        this.#now(),
        pessoa.id,
        'contagem reiniciada',
        sessao.id,
      );
      this.#coberturasRepository.apagarDaSessao(sessao.id);
      this.#sessoesRepository.tocar(this.#now(), sessao.id);
      this.#eventosService.registrar(
        projeto.id,
        pessoa.id,
        `reiniciou ${rotuloSessao(sessao, movimento, video)} (${apagados} itens zerados)`,
      );

      return apagados;
    });

    return { ok: true, zerados };
  }

  /**
   * Apaga os itens de um trecho do vídeo (de qualquer pessoa; opcionalmente só uma categoria).
   * Os itens ficam guardados como apagados, com quem apagou.
   * @param {import('../../types.js').PessoaLogada} pessoa
   * @param {number} sessaoId
   * @param {{ janela: string|null, ini?: unknown, fim?: unknown, categoria: string|null }} dados
   * @returns {{ ok: true, apagados: number }}
   */
  apagarTrecho(pessoa, sessaoId, dados) {
    const { sessao, projeto } = this.#exigirEdicao(sessaoId, dados.janela);

    const trecho = ordenarTrecho(dados.ini, dados.fim);
    if (!trecho) throw new BadRequestError('Trecho inválido');

    const { ini, fim } = trecho;

    const movimento = this.#cadastroService.obterMovimento(sessao.movimento_id);
    const { categoria } = dados;
    if (categoria && !categoriaValida(movimento.tipo, categoria)) {
      throw new BadRequestError('Categoria inválida');
    }

    const video = this.#videosService.obter(sessao.video_id);
    const inicioVideo = this.#ocupacaoService.iniciosDoProjeto(projeto).get(sessao.video_id).inicio;
    const faixa =
      inicioVideo != null
        ? descreverTrecho(inicioVideo, ini, fim)
        : `${ini.toFixed(1)}–${fim.toFixed(1)} s`;

    const apagados = this.#transaction(() => {
      const total = this.#contagensRepository.apagarNoTrecho({
        now: this.#now(),
        por: pessoa.id,
        motivo: 'apagado no trecho ' + faixa,
        sessaoId: sessao.id,
        ...limitesParaApagar(trecho),
        categoria,
      });
      this.#sessoesRepository.tocar(this.#now(), sessao.id);
      this.#avisarAlteracaoDeSalva(pessoa, sessao, projeto.id);

      if (total) {
        this.#eventosService.registrar(
          projeto.id,
          pessoa.id,
          `apagou ${total} itens de ${faixa} em ${rotuloSessao(sessao, movimento, video)}${categoria ? ` (só ${categoria})` : ''}`,
        );
      }

      return total;
    });

    return { ok: true, apagados };
  }

  /**
   * Mexer numa contagem já salva muda os totais: registra um evento na primeira alteração de cada
   * janela (a marca fica na presença, que some quando a janela sai), não a cada item.
   * @param {import('../../types.js').PessoaLogada} pessoa
   * @param {{ id: number, status: string, movimento_id: number, video_id: number }} sessao
   * @param {number} projetoId
   */
  #avisarAlteracaoDeSalva(pessoa, sessao, projetoId) {
    if (sessao.status !== 'salva') return;

    const primeira = this.#presencasRepository.marcarAlteracaoAvisada(
      sessao.id,
      pessoa.id,
      this.#now() - PRESENCA_VALIDADE,
    );
    if (!primeira) return;

    const movimento = this.#cadastroService.obterMovimento(sessao.movimento_id);
    const video = this.#videosService.obter(sessao.video_id);
    this.#eventosService.registrar(
      projetoId,
      pessoa.id,
      `alterou a contagem salva #${sessao.id} de ${movimento.codigo} em ${video.nome}`,
    );
  }

  /** Para contar ou registrar trechos, a sessão precisa estar aberta nesta janela. */
  #exigirEdicao(sessaoId, janela) {
    const sessao = this.#sessoesService.obter(sessaoId);
    if (sessao.status === 'descartada') throw new ConflictError('Esta contagem foi descartada');

    const projeto = this.#projetosService.obter(sessao.projeto_id);
    this.#projetosService.exigirAberto(projeto);

    const aberta = this.#presencasRepository.janelaValida(
      janela,
      sessao.id,
      this.#now() - PRESENCA_VALIDADE,
    );
    if (!aberta) {
      throw new ConflictError(
        'A contagem não está mais aberta nesta janela. Recarregue a página.',
        {
          sem_presenca: true,
        },
      );
    }

    return { sessao, projeto };
  }
}
