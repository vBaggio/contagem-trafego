// O que já está ocupado em cada movimento, no horário de relógio:
//  - trechos contados por sessões salvas (valem nos totais)
//  - intervalos reservados por rascunhos (sessões em andamento)
// É assim que o programa impede contar o mesmo horário duas vezes, mesmo
// a partir de vídeos diferentes (ex.: drone e celular).
import { inicioVideo, trechoParaRelogio } from '../../domain/faixas.js';

// As consultas vêm dos repositórios; aqui só ficam as contas de horário.
export class OcupacaoService {
  /** @type {import('../videos/videos.repository.js').VideosRepository} */
  #videosRepository;
  /** @type {import('../sessoes/coberturas.repository.js').CoberturasRepository} */
  #coberturasRepository;
  /** @type {import('../sessoes/sessoes.repository.js').SessoesRepository} */
  #sessoesRepository;

  /**
   * @param {object} deps
   * @param {import('../videos/videos.repository.js').VideosRepository} deps.videosRepository
   * @param {import('../sessoes/coberturas.repository.js').CoberturasRepository} deps.coberturasRepository
   * @param {import('../sessoes/sessoes.repository.js').SessoesRepository} deps.sessoesRepository
   */
  constructor({ videosRepository, coberturasRepository, sessoesRepository }) {
    this.#videosRepository = videosRepository;
    this.#coberturasRepository = coberturasRepository;
    this.#sessoesRepository = sessoesRepository;
  }

  /**
   * Vídeos do projeto por id, cada um com o `inicio` (ms de relógio) já calculado.
   * @param {import('../../types.js').Projeto} projeto
   * @returns {Map<number, import('../../types.js').VideoComInicio>}
   */
  iniciosDoProjeto(projeto) {
    const videos = new Map();

    for (const video of this.#videosRepository.doProjeto(projeto.id)) {
      videos.set(video.id, { ...video, inicio: inicioVideo(video, projeto) });
    }

    return videos;
  }

  /**
   * Trechos contados (coberturas) das sessões de um movimento, em horário de relógio.
   * @param {number} movimentoId
   * @param {Map<number, import('../../types.js').VideoComInicio>} videos
   * @param {{ status?: string[], exceto?: number|null }} opcoes
   * @returns {import('../../types.js').TrechoOcupado[]}
   */
  trechosContados(movimentoId, videos, { status = ['salva'], exceto = null } = {}) {
    const trechos = [];

    for (const cobertura of this.#coberturasRepository.doMovimento(movimentoId)) {
      if (!status.includes(cobertura.status) || cobertura.sessao_id === exceto) continue;

      const video = videos.get(cobertura.video_id);
      if (!video || video.inicio == null) continue;

      trechos.push({
        ...trechoParaRelogio(video.inicio, cobertura.ini, cobertura.fim),
        sessao_id: cobertura.sessao_id,
        pessoa: cobertura.pessoa,
        video: video.nome,
        video_id: cobertura.video_id,
        status: cobertura.status,
      });
    }

    return trechos.sort((a, b) => a.i - b.i);
  }

  /**
   * Intervalos reservados por rascunhos de um movimento, em horário de relógio.
   * @param {number} movimentoId
   * @param {Map<number, import('../../types.js').VideoComInicio>} videos
   * @param {number|null} exceto
   * @returns {Array<import('../../types.js').TrechoOcupado & { pessoa_id: number }>}
   */
  rascunhos(movimentoId, videos, exceto = null) {
    const reservas = [];

    for (const rascunho of this.#sessoesRepository.rascunhosDoMovimento(movimentoId)) {
      if (rascunho.sessao_id === exceto) continue;

      const video = videos.get(rascunho.video_id);
      if (!video || video.inicio == null) continue;

      reservas.push({
        ...trechoParaRelogio(video.inicio, rascunho.ini, rascunho.fim),
        sessao_id: rascunho.sessao_id,
        pessoa: rascunho.pessoa,
        pessoa_id: rascunho.pessoa_id,
        video: video.nome,
      });
    }

    return reservas.sort((a, b) => a.i - b.i);
  }
}
