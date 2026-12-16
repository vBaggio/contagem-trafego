// As contagens feitas antes da regra dos avanços ficaram com buracos de 5 s (seta →).
// Esta migração preenche esses buracos como a regra nova faz (preencherPulos).
//
// Autocontida de propósito: usa só SQL direto e as funções puras de public/js/faixas.js, sem
// importar classes de src/modules. Uma migração é "congelada": se os módulos mudarem depois,
// ela continua fazendo o que fazia quando foi escrita. Por isso a regra de ocupação (trechos já
// salvos de outras sessões do mesmo movimento, que um avanço não pode cobrir) está copiada aqui.
import { fmtDur, inicioVideo, juntar, preencherPulos } from '../public/js/faixas.js';

export const version = 2;
export const description = 'Contagens antigas: avanços de vídeo passam a contar como assistidos';

const sumDurations = ranges => ranges.reduce((total, [start, end]) => total + end - start, 0);

/** @param {import('node:sqlite').DatabaseSync} db */
export function up(db) {
  const projects = db.prepare('SELECT * FROM projetos').all();
  const videosOf = db.prepare('SELECT * FROM videos WHERE projeto_id = ?');
  const sessionsOf = db.prepare(
    "SELECT * FROM sessoes WHERE projeto_id = ? AND status <> 'descartada'",
  );
  const coverageOfSession = db.prepare('SELECT ini, fim FROM coberturas WHERE sessao_id = ?');
  const savedCoverageOfMovement = db.prepare(`
    SELECT co.ini, co.fim, s.id AS sessao_id, s.video_id
      FROM coberturas co
      JOIN sessoes s ON s.id = co.sessao_id
     WHERE s.movimento_id = ? AND s.status = 'salva'`);
  const deleteCoverage = db.prepare('DELETE FROM coberturas WHERE sessao_id = ?');
  const insertCoverage = db.prepare(
    'INSERT INTO coberturas (sessao_id, ini, fim) VALUES (?, ?, ?)',
  );

  let fixedSessions = 0;
  let filledSeconds = 0;

  for (const project of projects) {
    const videos = new Map(
      videosOf.all(project.id).map(v => [v.id, { ...v, start: inicioVideo(v, project) }]),
    );

    for (const session of sessionsOf.all(project.id)) {
      const coverage = coverageOfSession.all(session.id).map(c => [c.ini, c.fim]);
      if (coverage.length < 2) continue;

      // Um avanço nunca pode cobrir o que outra pessoa já salvou neste movimento (em segundos
      // do vídeo desta sessão)
      const video = videos.get(session.video_id);
      const canBlock = !session.substitui && video && video.start != null;
      const blocked = [];

      if (canBlock) {
        for (const c of savedCoverageOfMovement.all(session.movimento_id)) {
          if (c.sessao_id === session.id) continue;

          const other = videos.get(c.video_id);
          if (!other || other.start == null) continue;

          const from = other.start + c.ini * 1000;
          const to = other.start + c.fim * 1000;
          blocked.push({ from, to });
        }
        blocked.sort((a, b) => a.from - b.from);
      }

      const blockedInVideo = canBlock
        ? juntar(blocked.map(b => [(b.from - video.start) / 1000, (b.to - video.start) / 1000]))
        : [];

      const filled = preencherPulos(coverage, blockedInVideo);
      const gain = sumDurations(filled) - sumDurations(coverage);
      if (gain < 0.01) continue;

      deleteCoverage.run(session.id);
      for (const [start, end] of filled) insertCoverage.run(session.id, start, end);

      fixedSessions++;
      filledSeconds += gain;
    }
  }

  if (fixedSessions) {
    console.log(
      `Avanços de vídeo das contagens antigas passaram a contar como assistidos: ${fixedSessions} contagens, ${fmtDur(filledSeconds)} a mais.`,
    );
  }
}
