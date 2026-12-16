// O que já está ocupado em cada movimento, no horário de relógio:
//  - trechos contados por sessões salvas (valem nos totais)
//  - intervalos reservados por rascunhos (sessões em andamento)
// É assim que o programa impede contar o mesmo horário duas vezes, mesmo
// a partir de vídeos diferentes (ex.: drone e celular).
import { inicioVideo, juntar } from '../../../public/js/faixas.js';

// Converte trechos de relógio para segundos de um vídeo
export function paraVideo(trechos, inicio) {
  return juntar(trechos.map(t => [(t.i - inicio) / 1000, (t.f - inicio) / 1000]));
}

// As consultas vêm dos repositórios (vídeos, coberturas, sessões); aqui só ficam as contas de horário.
export function criarOcupacao({ videos, coberturas, sessoes }) {
  // Vídeos do projeto por id, cada um com o `inicio` (ms de relógio) já calculado
  function iniciosDoProjeto(projeto) {
    const mapa = new Map();
    for (const vi of videos.doProjeto(projeto.id)) {
      mapa.set(vi.id, { ...vi, inicio: inicioVideo(vi, projeto) });
    }
    return mapa;
  }

  // Trechos contados (coberturas) das sessões de um movimento, em horário de relógio
  function trechosContados(movimentoId, vids, { status = ['salva'], exceto = null } = {}) {
    const out = [];
    for (const l of coberturas.doMovimento(movimentoId)) {
      if (!status.includes(l.status) || l.sessao_id === exceto) continue;
      const vi = vids.get(l.video_id);
      if (!vi || vi.inicio == null) continue;
      out.push({
        i: vi.inicio + l.ini * 1000,
        f: vi.inicio + l.fim * 1000,
        sessao_id: l.sessao_id,
        pessoa: l.pessoa,
        video: vi.nome,
        video_id: l.video_id,
        status: l.status,
      });
    }
    return out.sort((a, b) => a.i - b.i);
  }

  // Intervalos reservados por rascunhos de um movimento, em horário de relógio
  function rascunhos(movimentoId, vids, exceto = null) {
    const out = [];
    for (const l of sessoes.rascunhosDoMovimento(movimentoId)) {
      if (l.sessao_id === exceto) continue;
      const vi = vids.get(l.video_id);
      if (!vi || vi.inicio == null) continue;
      out.push({
        i: vi.inicio + l.ini * 1000,
        f: vi.inicio + l.fim * 1000,
        sessao_id: l.sessao_id,
        pessoa: l.pessoa,
        pessoa_id: l.pessoa_id,
        video: vi.nome,
      });
    }
    return out.sort((a, b) => a.i - b.i);
  }

  return { iniciosDoProjeto, trechosContados, rascunhos };
}
