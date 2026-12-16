// O que já está ocupado em cada movimento, no horário de relógio:
//  - trechos contados por sessões salvas (valem nos totais)
//  - intervalos reservados por rascunhos (sessões em andamento)
// É assim que o programa impede contar o mesmo horário duas vezes, mesmo
// a partir de vídeos diferentes (ex.: drone e celular).
import { inicioVideo, juntar } from '../../../public/js/faixas.js';

/** Converte trechos de relógio para segundos de um vídeo que começou em `inicio` (ms). */
export function paraVideo(trechos, inicio) {
  return juntar(trechos.map(trecho => [(trecho.i - inicio) / 1000, (trecho.f - inicio) / 1000]));
}

// As consultas vêm dos repositórios; aqui só ficam as contas de horário.
export class OcupacaoService {
  #videosRepository;
  #coberturasRepository;
  #sessoesRepository;

  constructor({ videosRepository, coberturasRepository, sessoesRepository }) {
    this.#videosRepository = videosRepository;
    this.#coberturasRepository = coberturasRepository;
    this.#sessoesRepository = sessoesRepository;
  }

  /** Vídeos do projeto por id, cada um com o `inicio` (ms de relógio) já calculado. */
  iniciosDoProjeto(projeto) {
    const videos = new Map();

    for (const video of this.#videosRepository.doProjeto(projeto.id)) {
      videos.set(video.id, { ...video, inicio: inicioVideo(video, projeto) });
    }

    return videos;
  }

  /** Trechos contados (coberturas) das sessões de um movimento, em horário de relógio. */
  trechosContados(movimentoId, videos, { status = ['salva'], exceto = null } = {}) {
    const trechos = [];

    for (const cobertura of this.#coberturasRepository.doMovimento(movimentoId)) {
      if (!status.includes(cobertura.status) || cobertura.sessao_id === exceto) continue;

      const video = videos.get(cobertura.video_id);
      if (!video || video.inicio == null) continue;

      trechos.push({
        i: video.inicio + cobertura.ini * 1000,
        f: video.inicio + cobertura.fim * 1000,
        sessao_id: cobertura.sessao_id,
        pessoa: cobertura.pessoa,
        video: video.nome,
        video_id: cobertura.video_id,
        status: cobertura.status,
      });
    }

    return trechos.sort((a, b) => a.i - b.i);
  }

  /** Intervalos reservados por rascunhos de um movimento, em horário de relógio. */
  rascunhos(movimentoId, videos, exceto = null) {
    const reservas = [];

    for (const rascunho of this.#sessoesRepository.rascunhosDoMovimento(movimentoId)) {
      if (rascunho.sessao_id === exceto) continue;

      const video = videos.get(rascunho.video_id);
      if (!video || video.inicio == null) continue;

      reservas.push({
        i: video.inicio + rascunho.ini * 1000,
        f: video.inicio + rascunho.fim * 1000,
        sessao_id: rascunho.sessao_id,
        pessoa: rascunho.pessoa,
        pessoa_id: rascunho.pessoa_id,
        video: video.nome,
      });
    }

    return reservas.sort((a, b) => a.i - b.i);
  }
}
