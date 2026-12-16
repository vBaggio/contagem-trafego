import { ConflictError, BadRequestError, NotFoundError } from '../../http/errors.js';
import { readSecondOfDay, readText } from '../../http/validation.js';
import { videosComHorario } from '../relatorio/relatorio.js';
import { fmtDur, fmtHMS, periodoContagem } from '../../../public/js/faixas.js';
import { ordenarMovimentos, ordenarOrigens } from '../../../public/js/rotulos.js';

const BLOCOS_VALIDOS_MIN = [0, 5, 10, 15, 30, 60];
const CAMPOS_DO_PERIODO = ['data', 'hora_ini', 'hora_fim', 'duracao_min'];

export class ProjetosService {
  #projetosRepository;
  #videosRepository;
  #origensRepository;
  #movimentosRepository;
  #sessoesRepository;
  #presencasRepository;
  #eventosRepository;
  #ocupacaoService;
  #eventosService;
  #transaction;
  #now;

  constructor({
    projetosRepository,
    videosRepository,
    origensRepository,
    movimentosRepository,
    sessoesRepository,
    presencasRepository,
    eventosRepository,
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
    this.#presencasRepository = presencasRepository;
    this.#eventosRepository = eventosRepository;
    this.#ocupacaoService = ocupacaoService;
    this.#eventosService = eventosService;
    this.#transaction = transaction;
    this.#now = now;
  }

  /** Projeto pelo id; lança NotFoundError se não existe. */
  obter(id) {
    const projeto = this.#projetosRepository.porId(id);
    if (!projeto) throw new NotFoundError('Projeto não encontrado');

    return projeto;
  }

  /** Lança ConflictError se o projeto está encerrado (não dá mais para contar nele). */
  exigirAberto(projeto) {
    if (projeto.encerrado) {
      throw new ConflictError('O projeto está encerrado. Reabra o projeto para voltar a contar.');
    }
  }

  /** Cria um projeto; devolve { id }. */
  criar(pessoa, dados) {
    const nome = readText(dados.nome, 80);
    if (!nome) throw new BadRequestError('Dê um nome ao projeto');

    const id = this.#projetosRepository.inserir(
      {
        nome,
        local: readText(dados.local, 120),
        obs: readText(dados.obs, 500),
        pasta_videos: readText(dados.pasta_videos, 400),
      },
      this.#now(),
      pessoa.id,
    );
    this.#eventosService.registrar(id, pessoa.id, 'criou o projeto');

    return { id };
  }

  /** Dados básicos do projeto (cadastros): vídeos, origens e movimentos. */
  detalhe(id) {
    const projeto = this.obter(id);
    const videos = videosComHorario(this.#videosRepository.doProjeto(projeto.id), projeto);
    const origens = ordenarOrigens(this.#origensRepository.doProjeto(projeto.id));
    const movimentos = this.#movimentosRepository.doProjetoComSessoes(projeto.id);
    ordenarMovimentos(movimentos);

    return { projeto, videos, origens, movimentos };
  }

  /** Atualização parcial: só os campos enviados em `dados` mudam. */
  atualizar(pessoa, id, dados) {
    const projeto = this.obter(id);
    const novo = this.#aplicarMudancas(projeto, dados);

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

    this.#projetosRepository.atualizar(novo, projeto.id);
    this.#registrarMudancas(pessoa, projeto, novo);

    return { ok: true };
  }

  /** Exclui o projeto e tudo que é dele; exige digitar o nome para confirmar. */
  excluir(id, confirmar) {
    const projeto = this.obter(id);
    if (readText(confirmar, 80) !== projeto.nome) {
      throw new BadRequestError('Para excluir, digite o nome do projeto exatamente como está');
    }

    // A ordem respeita as chaves estrangeiras (filhos antes dos pais)
    this.#transaction(() => {
      this.#sessoesRepository.apagarDoProjeto(projeto.id);
      this.#eventosRepository.apagarDoProjeto(projeto.id);
      this.#movimentosRepository.apagarDoProjeto(projeto.id);
      this.#origensRepository.apagarDoProjeto(projeto.id);
      this.#videosRepository.apagarDoProjeto(projeto.id);
      this.#projetosRepository.excluir(projeto.id);
    });

    return { ok: true };
  }

  /** Valida só os campos enviados (PUT parcial) e devolve o projeto como ficaria. */
  #aplicarMudancas(projeto, dados) {
    const novo = { ...projeto };

    if ('nome' in dados) {
      novo.nome = readText(dados.nome, 80);
      if (!novo.nome) throw new BadRequestError('Dê um nome ao projeto');
    }
    if ('local' in dados) novo.local = readText(dados.local, 120);
    if ('obs' in dados) novo.obs = readText(dados.obs, 500);
    if ('pasta_videos' in dados) novo.pasta_videos = readText(dados.pasta_videos, 400);

    if ('fuso' in dados) {
      const fuso = Number(dados.fuso);
      if (!isFinite(fuso) || fuso < -12 || fuso > 14) throw new BadRequestError('Fuso inválido');
      novo.fuso = fuso;
    }
    if ('meta_utc' in dados) novo.meta_utc = dados.meta_utc ? 1 : 0;

    if ('bloco_min' in dados) {
      const bloco = Number(dados.bloco_min);
      if (!BLOCOS_VALIDOS_MIN.includes(bloco)) throw new BadRequestError('Bloco inválido');
      novo.bloco_min = bloco;
    }
    if ('encerrado' in dados) novo.encerrado = dados.encerrado ? 1 : 0;

    // Período da contagem
    if ('data' in dados) {
      const data = readText(dados.data, 10);
      if (data && !/^\d{4}-\d{2}-\d{2}$/.test(data)) throw new BadRequestError('Data inválida');
      novo.data = data || null;
    }
    if ('hora_ini' in dados) novo.hora_ini = readSecondOfDay(dados.hora_ini);
    if ('hora_fim' in dados) novo.hora_fim = readSecondOfDay(dados.hora_fim);
    if ('duracao_min' in dados) {
      const vazia = dados.duracao_min == null || dados.duracao_min === '';
      const duracao = vazia ? null : Number(dados.duracao_min);
      if (duracao != null && (!isFinite(duracao) || duracao < 1 || duracao > 1440)) {
        throw new BadRequestError('Duração inválida');
      }
      novo.duracao_min = duracao == null ? null : Math.round(duracao);
    }
    if ('faixa_base' in dados)
      novo.faixa_base = dados.faixa_base === 'relogio' ? 'relogio' : 'periodo';

    const fimAntesDoInicio =
      novo.hora_ini != null &&
      novo.hora_fim != null &&
      !novo.duracao_min &&
      novo.hora_fim <= novo.hora_ini;
    if (fimAntesDoInicio)
      throw new BadRequestError('O fim da contagem precisa ser depois do início');

    return novo;
  }

  /** Registra na atividade o que mudou entre o projeto antigo e o novo. */
  #registrarMudancas(pessoa, antigo, novo) {
    const registrar = texto => this.#eventosService.registrar(antigo.id, pessoa.id, texto);

    if (CAMPOS_DO_PERIODO.some(campo => novo[campo] !== antigo[campo])) {
      const periodo = periodoContagem(novo, [
        ...this.#ocupacaoService.iniciosDoProjeto(novo).values(),
      ]);

      if (periodo) {
        const duracao = fmtDur((periodo.f - periodo.i) / 1000);
        registrar(
          `definiu o período da contagem: ${fmtHMS(periodo.i)} a ${fmtHMS(periodo.f)} (${duracao})`,
        );
      } else {
        registrar('mudou o período da contagem');
      }
    }

    if (novo.encerrado !== antigo.encerrado) {
      // Encerrar libera as janelas que ainda estavam com alguma contagem
      if (novo.encerrado) this.#presencasRepository.apagarDoProjeto(antigo.id);
      registrar(
        novo.encerrado ? 'encerrou a contagem do projeto' : 'reabriu o projeto para contagem',
      );
    }

    if (novo.fuso !== antigo.fuso || novo.meta_utc !== antigo.meta_utc) {
      const padraoDosArquivos = novo.meta_utc ? 'UTC' : 'hora local';
      registrar(`mudou o fuso para UTC ${novo.fuso} (padrão dos arquivos: ${padraoDosArquivos})`);
    }

    if (novo.nome !== antigo.nome || novo.local !== antigo.local)
      registrar('editou os dados do projeto');
  }
}
