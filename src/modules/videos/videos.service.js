import fs from 'node:fs';

import {
  ConflictError,
  BadRequestError,
  InternalError,
  NotFoundError,
  ForbiddenError,
} from '../../http/errors.js';
import { cleanPath } from '../../http/text.js';
import { toSqlValue } from '../../database/connection.js';
import { readVideoInfo, listVideoFiles } from '../../lib/video-files.js';
import { pickFolder } from '../../lib/windows-folder-picker.js';
import { detectarMetaUtc, fmtHMS } from '../../domain/faixas.js';
import { videosComHorario } from '../../domain/relatorio.js';

// Fuso e leitura do horário gravado de um projeto recém-criado (padrões da tabela projetos): a prévia
// da pasta calcula o horário dos vídeos como o projeto novo o calcularia.
const PROJETO_NOVO = { fuso: -3, meta_utc: 0 };

export class VideosService {
  /** @type {import('./videos.repository.js').VideosRepository} */
  #videosRepository;
  /** @type {import('../projetos/projetos.repository.js').ProjetosRepository} */
  #projetosRepository;
  /** @type {import('../sessoes/sessoes.repository.js').SessoesRepository} */
  #sessoesRepository;
  /** @type {import('../projetos/projetos.service.js').ProjetosService} */
  #projetosService;
  /** @type {import('../eventos/eventos.service.js').EventosService} */
  #eventosService;
  /** @type {<T>(fn: () => T) => T} */
  #transaction;

  /**
   * @param {object} deps
   * @param {import('./videos.repository.js').VideosRepository} deps.videosRepository
   * @param {import('../projetos/projetos.repository.js').ProjetosRepository} deps.projetosRepository
   * @param {import('../sessoes/sessoes.repository.js').SessoesRepository} deps.sessoesRepository
   * @param {import('../projetos/projetos.service.js').ProjetosService} deps.projetosService
   * @param {import('../eventos/eventos.service.js').EventosService} deps.eventosService
   * @param {<T>(fn: () => T) => T} deps.transaction
   */
  constructor({
    videosRepository,
    projetosRepository,
    sessoesRepository,
    projetosService,
    eventosService,
    transaction,
  }) {
    this.#videosRepository = videosRepository;
    this.#projetosRepository = projetosRepository;
    this.#sessoesRepository = sessoesRepository;
    this.#projetosService = projetosService;
    this.#eventosService = eventosService;
    this.#transaction = transaction;
  }

  /**
   * Vídeo pelo id; lança NotFoundError se não existe.
   * @param {number} id
   * @returns {import('../../types.js').Video}
   */
  obter(id) {
    const video = this.#videosRepository.porId(id);
    if (!video) throw new NotFoundError('Vídeo não encontrado');

    return video;
  }

  /**
   * Abre a janela "Selecionar pasta" do Windows no computador do servidor.
   * @param {{ local: boolean, inicial: string|null }} opcoes
   * @returns {Promise<{ pasta: string|null }>}
   */
  async escolherPastaNoServidor({ local, inicial }) {
    if (!local) {
      throw new ForbiddenError(
        'A janela de escolher pasta só abre no computador onde o programa está rodando. Digite o caminho da pasta.',
      );
    }

    try {
      return { pasta: await pickFolder({ inicial: inicial || '' }) };
    } catch (erro) {
      if (erro.ocupado) throw new ConflictError(erro.message);
      throw new InternalError(erro.message);
    }
  }

  /**
   * Prévia de uma pasta (já limpa pelo schema): quantos vídeos e quanto tempo, sem gravar nada.
   * @param {string} pasta
   * @returns {{ pasta: string, videos: any[] }}
   */
  previaPasta(pasta) {
    const videos = this.#listarArquivos(pasta).map(arquivo => {
      const info = readVideoInfo(arquivo);
      const detectado = detectarMetaUtc(
        info.inicio_meta,
        info.inicio_nome,
        PROJETO_NOVO.fuso,
        info.duracao,
      );
      const [comHorario] = videosComHorario(
        [{ ...info, meta_utc: toSqlValue(detectado) }],
        PROJETO_NOVO,
      );

      return {
        nome: info.nome,
        tamanho: info.tamanho,
        duracao: info.duracao,
        inicio: comHorario.inicio,
        fim: comHorario.fim,
        erro: info.erro || null,
      };
    });

    return { pasta, videos };
  }

  /**
   * Cadastra (ou atualiza) os vídeos de uma pasta. Lê todos os arquivos primeiro e grava tudo
   * (vídeos, pasta do projeto e evento) numa transação só: se algo falhar, nada fica gravado.
   * Um arquivo ilegível não interrompe: é gravado com o erro, para a pessoa ver na lista.
   * @param {import('../../types.js').PessoaLogada} pessoa
   * @param {number} projetoId
   * @param {string|null} pastaInformada
   * @returns {{ novos: number, atualizados: number, erros: string[], avisos: string[], movidos?: number }}
   */
  lerPasta(pessoa, projetoId, pastaInformada) {
    const projeto = this.#projetosService.obter(projetoId);
    const pasta = cleanPath(pastaInformada || projeto.pasta_videos);
    if (!pasta)
      throw new BadRequestError('Informe a pasta onde estão os vídeos (neste computador servidor)');

    const arquivos = this.#listarArquivos(pasta);
    if (!arquivos.length)
      throw new BadRequestError(`Nenhum vídeo (.mov, .mp4) na pasta "${pasta}"`);

    const resultado = { novos: 0, atualizados: 0, erros: [], avisos: [] };

    // Primeiro a leitura de tudo (arquivos e consultas), sem gravar nada
    const lidos = arquivos.map(arquivo => {
      const info = readVideoInfo(arquivo);
      if (info.erro) resultado.erros.push(`${info.nome}: ${info.erro}`);

      const detectado = detectarMetaUtc(
        info.inicio_meta,
        info.inicio_nome,
        projeto.fuso,
        info.duracao,
      );
      if (info.inicio_meta != null && info.inicio_nome != null && detectado == null) {
        resultado.avisos.push(
          info.nome +
            ': o horário gravado no arquivo e o do nome do arquivo não batem — confira o início',
        );
      }

      // Mesmo caminho; ou o mesmo arquivo (nome + tamanho) que mudou de pasta ou de computador
      const existente =
        this.#videosRepository.porCaminho(projeto.id, arquivo) ||
        this.#videosRepository
          .porNomeETamanho(projeto.id, info.nome, info.tamanho)
          .find(video => !fs.existsSync(video.caminho));

      return { arquivo, info, detectado, existente };
    });

    this.#transaction(() => {
      for (const { arquivo, info, detectado, existente } of lidos) {
        if (existente) {
          const metaUtc = existente.meta_utc != null ? existente.meta_utc : toSqlValue(detectado);
          this.#videosRepository.atualizarLeitura(info, arquivo, metaUtc, existente.id);
          if (existente.caminho) resultado.movidos = (resultado.movidos || 0) + 1;
          resultado.atualizados++;
        } else {
          this.#videosRepository.inserir(projeto.id, info, arquivo, toSqlValue(detectado));
          resultado.novos++;
        }
      }

      this.#projetosRepository.definirPasta(pasta, projeto.id);
      this.#eventosService.registrar(
        projeto.id,
        pessoa.id,
        `leu a pasta de vídeos (${resultado.novos} novos, ${resultado.atualizados} atualizados)`,
      );
    });

    return resultado;
  }

  /**
   * Atualização parcial do vídeo: início manual, padrão de UTC e marca de problema.
   * @param {import('../../types.js').PessoaLogada} pessoa
   * @param {number} id
   * @param {import('./videos.schemas.js').MudancaDeVideo} dados
   * @returns {{ ok: true }}
   */
  atualizar(pessoa, id, dados) {
    const video = this.obter(id);
    const registrar = texto => this.#eventosService.registrar(video.projeto_id, pessoa.id, texto);

    this.#transaction(() => {
      if ('inicio_manual' in dados) {
        const ms = dados.inicio_manual;

        this.#videosRepository.definirInicioManual(ms, video.id);
        registrar(
          ms == null
            ? `voltou o início de ${video.nome} para o horário do arquivo`
            : `ajustou o início de ${video.nome} para ${fmtHMS(ms)}`,
        );
      }

      if ('meta_utc' in dados) {
        const metaUtc = dados.meta_utc;
        let descricao = 'hora local';
        if (metaUtc == null) descricao = 'padrão do projeto';
        else if (metaUtc) descricao = 'UTC';

        this.#videosRepository.definirMetaUtc(metaUtc, video.id);
        registrar(`marcou o horário do arquivo de ${video.nome} como ${descricao}`);
      }

      if ('problema' in dados) {
        const { problema } = dados;

        this.#videosRepository.definirProblema(problema, video.id);
        registrar(
          problema
            ? `marcou ${video.nome} como vídeo com problema (${problema})`
            : 'tirou a marca de problema de ' + video.nome,
        );
      }
    });

    return { ok: true };
  }

  /**
   * Tira o vídeo da lista; só se ainda não tiver contagens.
   * @param {import('../../types.js').PessoaLogada} pessoa
   * @param {number} id
   * @returns {{ ok: true }}
   */
  excluir(pessoa, id) {
    const video = this.obter(id);
    if (this.#sessoesRepository.contarNaoDescartadasDoVideo(video.id)) {
      throw new ConflictError('Este vídeo já tem contagens e não pode sair da lista');
    }

    this.#transaction(() => {
      this.#videosRepository.excluir(video.id);
      this.#eventosService.registrar(
        video.projeto_id,
        pessoa.id,
        `tirou o vídeo ${video.nome} da lista`,
      );
    });

    return { ok: true };
  }

  /**
   * Caminho do arquivo para transmitir (a rota cuida do Range).
   * @param {number} id
   * @returns {string}
   */
  caminhoDoArquivo(id) {
    const video = this.obter(id);
    if (!fs.existsSync(video.caminho)) {
      throw new NotFoundError('O arquivo do vídeo não está mais em ' + video.caminho);
    }

    return video.caminho;
  }

  #listarArquivos(pasta) {
    try {
      return listVideoFiles(pasta);
    } catch {
      throw new BadRequestError(`Não encontrei a pasta "${pasta}" neste computador`);
    }
  }
}
