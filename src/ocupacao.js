// O que já está ocupado em cada movimento, no horário de relógio:
//  - trechos contados por sessões salvas (valem nos totais)
//  - intervalos reservados por rascunhos (sessões em andamento)
// É assim que o programa impede contar o mesmo horário duas vezes, mesmo
// a partir de vídeos diferentes (ex.: drone e celular).
import { inicioVideo, juntar } from '../public/js/faixas.js';

export function iniciosDoProjeto(db, projeto) {
  const mapa = new Map();
  for (const vi of db.prepare('SELECT * FROM videos WHERE projeto_id = ?').all(projeto.id)) {
    mapa.set(vi.id, { ...vi, inicio: inicioVideo(vi, projeto) });
  }
  return mapa;
}

// Trechos contados (coberturas) das sessões de um movimento, em horário de relógio
export function trechosContados(db, movimentoId, vids, { status = ['salva'], exceto = null } = {}) {
  const linhas = db
    .prepare(
      `
    SELECT co.ini, co.fim, s.id AS sessao_id, s.video_id, s.status, pe.nome AS pessoa
      FROM coberturas co
      JOIN sessoes s ON s.id = co.sessao_id
      JOIN pessoas pe ON pe.id = s.pessoa_id
     WHERE s.movimento_id = ?`,
    )
    .all(movimentoId);
  const out = [];
  for (const l of linhas) {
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
export function rascunhos(db, movimentoId, vids, exceto = null) {
  const linhas = db
    .prepare(
      `
    SELECT s.id AS sessao_id, s.video_id, s.ini, s.fim, pe.nome AS pessoa, s.pessoa_id
      FROM sessoes s JOIN pessoas pe ON pe.id = s.pessoa_id
     WHERE s.movimento_id = ? AND s.status = 'andamento'`,
    )
    .all(movimentoId);
  const out = [];
  for (const l of linhas) {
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

// Converte trechos de relógio para segundos de um vídeo
export function paraVideo(trechos, inicio) {
  return juntar(trechos.map(t => [(t.i - inicio) / 1000, (t.f - inicio) / 1000]));
}
