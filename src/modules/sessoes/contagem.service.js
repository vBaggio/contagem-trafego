// O que acontece dentro de uma sessão aberta: itens contados, trechos assistidos, desfazer, reiniciar,
// apagar trecho. Para mexer na contagem, a sessão precisa estar aberta na janela que está pedindo
// (ver presenca.service.js).
import { ConflictError, BadRequestError, ForbiddenError } from '../../http/errors.js';
import { readText } from '../../http/validation.js';
import { toSqlValue } from '../../database/connection.js';
import {
  APAGAR_TRECHO_FOLGA_S,
  COBERTURAS_MAX_POR_PEDIDO,
  FORA_DO_TRECHO_TOLERANCIA_S,
  JA_CONTADO_FOLGA_MS,
  PRESENCA_VALIDADE,
} from '../../config.js';
import { paraVideo } from '../relatorio/ocupacao.service.js';
import { rotuloSessao } from './sessoes.service.js';
import { categoriaValida } from '../../../public/js/categorias.js';
import { fmtHMS, preencherPulos, subtrair } from '../../../public/js/faixas.js';

export class ContagemService {
  #contagensRepository;
  #coberturasRepository;
  #sessoesRepository;
  #presencasRepository;
  #sessoesService;
  #projetosService;
  #cadastroService;
  #videosService;
  #eventosService;
  #ocupacaoService;
  #transaction;
  #now;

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

  /** Registra um item contado. Repetir o mesmo id (reenvio) é aceito e não duplica. */
  registrar(pessoa, ip, sessaoId, dados) {
    const { sessao, projeto } = this.#exigirEdicao(sessaoId, dados.janela);

    const id = readText(dados.id, 64);
    if (!id) throw new BadRequestError('Contagem sem identificador');

    const movimento = this.#cadastroService.obterMovimento(sessao.movimento_id);
    if (!categoriaValida(movimento.tipo, dados.categoria)) {
      throw new BadRequestError('Categoria inválida para este movimento');
    }

    const t = Number(dados.t);
    if (!isFinite(t)) throw new BadRequestError('Tempo do vídeo inválido');

    if (this.#contagensRepository.existe(id)) return { ok: true, repetida: true };

    const foraDoTrecho =
      t < sessao.ini - FORA_DO_TRECHO_TOLERANCIA_S || t > sessao.fim + FORA_DO_TRECHO_TOLERANCIA_S;
    if (foraDoTrecho) throw new ConflictError('Fora do trecho escolhido para esta contagem');

    // Uma contagem que não substitui não pode contar um horário que outra pessoa já salvou
    if (!sessao.substitui) {
      const videos = this.#ocupacaoService.iniciosDoProjeto(projeto);
      const horario = videos.get(sessao.video_id).inicio + t * 1000;
      const jaContado = this.#ocupacaoService
        .trechosContados(movimento.id, videos, { exceto: sessao.id })
        .find(
          trecho =>
            horario > trecho.i + JA_CONTADO_FOLGA_MS && horario < trecho.f - JA_CONTADO_FOLGA_MS,
        );

      if (jaContado) {
        throw new ConflictError(
          `O horário ${fmtHMS(horario)} de ${movimento.codigo} já foi contado por ${jaContado.pessoa} (${jaContado.video})`,
          { trecho_de: jaContado.pessoa },
        );
      }
    }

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

    return { ok: true };
  }

  /** Desfaz um item: de quem contou, ou de quem está com a contagem aberta (revisão). */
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
    this.#contagensRepository.apagarUma(this.#now(), pessoa.id, motivo, contagem.id);
    this.#sessoesRepository.tocar(this.#now(), sessao.id);

    return { ok: true };
  }

  /**
   * Trechos assistidos: só dentro do trecho da sessão e, se ela não substitui, fora do que já foi salvo.
   */
  cobrir(pessoa, sessaoId, dados) {
    const { sessao, projeto } = this.#exigirEdicao(sessaoId, dados.janela);

    const pedidos = Array.isArray(dados.trechos) ? dados.trechos : [];
    let trechos = pedidos
      .slice(0, COBERTURAS_MAX_POR_PEDIDO)
      .map(trecho => [
        Math.max(sessao.ini, Number(trecho && trecho[0])),
        Math.min(sessao.fim, Number(trecho && trecho[1])),
      ])
      .filter(([de, ate]) => isFinite(de) && isFinite(ate) && ate >= de);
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
    });

    return { ok: true };
  }

  /**
   * Reiniciar: zera os itens e o trecho assistido desta contagem para começar de novo
   * (os itens ficam guardados como "reiniciada" para conferência).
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

      return apagados;
    });

    this.#eventosService.registrar(
      projeto.id,
      pessoa.id,
      `reiniciou ${rotuloSessao(sessao, movimento, video)} (${zerados} itens zerados)`,
    );

    return { ok: true, zerados };
  }

  /**
   * Apaga os itens de um trecho do vídeo (de qualquer pessoa; opcionalmente só uma categoria).
   * Os itens ficam guardados como apagados, com quem apagou.
   */
  apagarTrecho(pessoa, sessaoId, dados) {
    const { sessao, projeto } = this.#exigirEdicao(sessaoId, dados.janela);

    let ini = Number(dados.ini);
    let fim = Number(dados.fim);
    if (!isFinite(ini) || !isFinite(fim)) throw new BadRequestError('Trecho inválido');
    if (fim < ini) [ini, fim] = [fim, ini];

    const movimento = this.#cadastroService.obterMovimento(sessao.movimento_id);
    const categoria = dados.categoria ? String(dados.categoria) : null;
    if (categoria && !categoriaValida(movimento.tipo, categoria)) {
      throw new BadRequestError('Categoria inválida');
    }

    const video = this.#videosService.obter(sessao.video_id);
    const inicioVideo = this.#ocupacaoService.iniciosDoProjeto(projeto).get(sessao.video_id).inicio;
    const faixa =
      inicioVideo != null
        ? `${fmtHMS(inicioVideo + ini * 1000)}–${fmtHMS(inicioVideo + fim * 1000)}`
        : `${ini.toFixed(1)}–${fim.toFixed(1)} s`;

    const apagados = this.#contagensRepository.apagarNoTrecho({
      now: this.#now(),
      por: pessoa.id,
      motivo: 'apagado no trecho ' + faixa,
      sessaoId: sessao.id,
      de: ini - APAGAR_TRECHO_FOLGA_S,
      ate: fim + APAGAR_TRECHO_FOLGA_S,
      categoria,
    });
    this.#sessoesRepository.tocar(this.#now(), sessao.id);

    if (apagados) {
      this.#eventosService.registrar(
        projeto.id,
        pessoa.id,
        `apagou ${apagados} itens de ${faixa} em ${rotuloSessao(sessao, movimento, video)}${categoria ? ` (só ${categoria})` : ''}`,
      );
    }

    return { ok: true, apagados };
  }

  /** Para contar ou registrar trechos, a sessão precisa estar aberta nesta janela. */
  #exigirEdicao(sessaoId, janelaInformada) {
    const sessao = this.#sessoesService.obter(sessaoId);
    if (sessao.status === 'descartada') throw new ConflictError('Esta contagem foi descartada');

    const projeto = this.#projetosService.obter(sessao.projeto_id);
    this.#projetosService.exigirAberto(projeto);

    const janela = readText(janelaInformada, 64);
    const aberta = this.#presencasRepository.janelaValida(
      toSqlValue(janela),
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
