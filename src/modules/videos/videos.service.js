import fs from 'node:fs';

import {
  Conflito,
  EntradaInvalida,
  ErroInterno,
  NaoEncontrado,
  Proibido,
} from '../../shared/http/erros.js';
import { limparCaminho, texto } from '../../shared/http/validar.js';
import { v } from '../../shared/db/conexao.js';
import { lerVideo, listarPasta } from '../../shared/media/videos.js';
import { escolherPasta } from '../../shared/windows/seletor-pasta.js';
import { detectarMetaUtc, fmtHMS } from '../../../public/js/faixas.js';

export class VideosService {
  #videosRepository;
  #projetosRepository;
  #sessoesRepository;
  #projetosService;
  #eventosService;
  #transacao;

  constructor({
    videosRepository,
    projetosRepository,
    sessoesRepository,
    projetosService,
    eventosService,
    transacao,
  }) {
    this.#videosRepository = videosRepository;
    this.#projetosRepository = projetosRepository;
    this.#sessoesRepository = sessoesRepository;
    this.#projetosService = projetosService;
    this.#eventosService = eventosService;
    this.#transacao = transacao;
  }

  /** Vídeo pelo id; lança NaoEncontrado se não existe. */
  obter(id) {
    const video = this.#videosRepository.porId(id);
    if (!video) throw new NaoEncontrado('Vídeo não encontrado');

    return video;
  }

  /** Abre a janela "Selecionar pasta" do Windows no computador do servidor. */
  async escolherPastaNoServidor({ local, inicial }) {
    if (!local) {
      throw new Proibido(
        'A janela de escolher pasta só abre no computador onde o programa está rodando. Digite o caminho da pasta.',
      );
    }

    try {
      return { pasta: await escolherPasta({ inicial: texto(inicial, 400) || '' }) };
    } catch (erro) {
      if (erro.ocupado) throw new Conflito(erro.message);
      throw new ErroInterno(erro.message);
    }
  }

  /** Prévia de uma pasta: quantos vídeos e quanto tempo, sem gravar nada. */
  async previaPasta(pastaInformada) {
    const pasta = limparCaminho(texto(pastaInformada, 400));
    if (!pasta) throw new EntradaInvalida('Informe a pasta');

    const arquivos = this.#listarArquivos(pasta);
    const videos = [];

    for (const arquivo of arquivos) {
      const info = await lerVideo(arquivo);
      videos.push({
        nome: info.nome,
        tamanho: info.tamanho,
        duracao: info.duracao,
        erro: info.erro || null,
      });
    }

    return { pasta, videos };
  }

  /**
   * Cadastra (ou atualiza) os vídeos de uma pasta. Cada vídeo é gravado logo depois de lido, sem lote.
   */
  async lerPasta(pessoa, projetoId, pastaInformada) {
    const projeto = this.#projetosService.obter(projetoId);
    const pasta = limparCaminho(texto(pastaInformada, 400) || projeto.pasta_videos);
    if (!pasta)
      throw new EntradaInvalida('Informe a pasta onde estão os vídeos (neste computador servidor)');

    const arquivos = this.#listarArquivos(pasta);
    if (!arquivos.length)
      throw new EntradaInvalida(`Nenhum vídeo (.mov, .mp4) na pasta "${pasta}"`);

    const resultado = { novos: 0, atualizados: 0, erros: [], avisos: [] };

    for (const arquivo of arquivos) {
      const info = await lerVideo(arquivo);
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

      if (existente) {
        const metaUtc = existente.meta_utc != null ? existente.meta_utc : v(detectado);
        this.#videosRepository.atualizarLeitura(info, arquivo, metaUtc, existente.id);
        if (existente.caminho) resultado.movidos = (resultado.movidos || 0) + 1;
        resultado.atualizados++;
      } else {
        this.#videosRepository.inserir(projeto.id, info, arquivo, v(detectado));
        resultado.novos++;
      }
    }

    this.#projetosRepository.definirPasta(pasta, projeto.id);
    this.#eventosService.registrar(
      projeto.id,
      pessoa.id,
      `leu a pasta de vídeos (${resultado.novos} novos, ${resultado.atualizados} atualizados)`,
    );

    return resultado;
  }

  /** Atualização parcial do vídeo: início manual, padrão de UTC e marca de problema. */
  atualizar(pessoa, id, dados) {
    const video = this.obter(id);
    const registrar = texto => this.#eventosService.registrar(video.projeto_id, pessoa.id, texto);

    if ('inicio_manual' in dados) {
      const ms = dados.inicio_manual == null ? null : Number(dados.inicio_manual);
      if (ms != null && !isFinite(ms)) throw new EntradaInvalida('Horário inválido');

      this.#videosRepository.definirInicioManual(ms, video.id);
      registrar(
        ms == null
          ? `voltou o início de ${video.nome} para o horário do arquivo`
          : `ajustou o início de ${video.nome} para ${fmtHMS(ms)}`,
      );
    }

    if ('meta_utc' in dados) {
      const metaUtc = dados.meta_utc == null ? null : dados.meta_utc ? 1 : 0;
      let descricao = 'hora local';
      if (metaUtc == null) descricao = 'padrão do projeto';
      else if (metaUtc) descricao = 'UTC';

      this.#videosRepository.definirMetaUtc(metaUtc, video.id);
      registrar(`marcou o horário do arquivo de ${video.nome} como ${descricao}`);
    }

    if ('problema' in dados) {
      const problema =
        dados.problema == null
          ? null
          : texto(dados.problema, 200) || 'não dá para assistir direito';

      this.#videosRepository.definirProblema(problema, video.id);
      registrar(
        problema
          ? `marcou ${video.nome} como vídeo com problema (${problema})`
          : 'tirou a marca de problema de ' + video.nome,
      );
    }

    return { ok: true };
  }

  /** Tira o vídeo da lista; só se ainda não tiver contagens. */
  excluir(pessoa, id) {
    const video = this.obter(id);
    if (this.#sessoesRepository.contarNaoDescartadasDoVideo(video.id)) {
      throw new Conflito('Este vídeo já tem contagens e não pode sair da lista');
    }

    this.#transacao(() => {
      this.#sessoesRepository.apagarDoVideo(video.id);
      this.#videosRepository.excluir(video.id);
    });
    this.#eventosService.registrar(
      video.projeto_id,
      pessoa.id,
      `tirou o vídeo ${video.nome} da lista`,
    );

    return { ok: true };
  }

  /** Caminho do arquivo para transmitir (a rota cuida do Range). */
  caminhoDoArquivo(id) {
    const video = this.obter(id);
    if (!fs.existsSync(video.caminho)) {
      throw new NaoEncontrado('O arquivo do vídeo não está mais em ' + video.caminho);
    }

    return video.caminho;
  }

  #listarArquivos(pasta) {
    try {
      return listarPasta(pasta);
    } catch {
      throw new EntradaInvalida(`Não encontrei a pasta "${pasta}" neste computador`);
    }
  }
}
