// As contagens feitas antes da regra dos avanços ficaram com buracos de 5 s (seta →).
// Esta migração preenche esses buracos como a regra da época fazia (preencherPulos).
//
// Congelada de propósito: usa só SQL direto e as funções puras copiadas abaixo, sem importar nada
// de src/. Uma migração é uma foto do código da época: se src/domain/faixas.js mudar depois, o que
// esta migração faz continua igual, porque bancos antigos têm de chegar ao mesmo resultado.
// A regra de ocupação (trechos já salvos de outras sessões do mesmo movimento, que um avanço não
// pode cobrir) também está aqui.

// ---------- Cópia das funções puras de src/domain/faixas.js (não edite) ----------

const HORA = 3600000;
const PULO_MAX = 60; // buracos de até 1 min entre trechos assistidos contam como assistidos

const dois = n => String(n).padStart(2, '0');

function fmtDur(seg) {
  seg = Math.round(seg);
  const h = Math.floor(seg / 3600),
    m = Math.floor((seg % 3600) / 60),
    s = seg % 60;
  if (h) return h + ' h ' + dois(m) + ' min';
  if (m) return m + ' min ' + dois(s) + ' s';
  return s + ' s';
}

const metaEmUtc = (v, p) => !!(v.meta_utc != null ? v.meta_utc : p.meta_utc);

// Início do vídeo no horário do local (ms "de relógio"), ou null
function inicioVideo(v, p) {
  if (!v) return null;
  if (v.inicio_manual != null) return v.inicio_manual;
  if (v.inicio_nome != null) return v.inicio_nome;
  if (v.inicio_meta != null) return v.inicio_meta + (metaEmUtc(v, p) ? p.fuso * HORA : 0);
  return null;
}

const paraRelogio = (inicio, segundos) => inicio + segundos * 1000;
const paraSegundos = (relogio, inicio) => (relogio - inicio) / 1000;

// Junta trechos que se encostam (com tolerância) — devolve lista nova e ordenada
function juntar(lista, tol = 0) {
  const ord = lista.map(([a, b]) => [a, b]).sort((x, y) => x[0] - y[0]);
  const out = [];
  for (const [a, b] of ord) {
    const u = out[out.length - 1];
    if (u && a <= u[1] + tol) u[1] = Math.max(u[1], b);
    else out.push([a, b]);
  }
  return out;
}

function dentro(lista, t, folga = 0) {
  return lista.some(([a, b]) => t >= a - folga && t <= b + folga);
}

// Tira de "lista" tudo o que já está em "outros"
function subtrair(lista, outros) {
  const tirar = juntar(outros);
  const out = [];
  for (const [a0, b] of juntar(lista)) {
    // ponto isolado (contagem feita com o vídeo parado): fica se não estiver em "outros"
    if (a0 === b) {
      if (!dentro(tirar, a0)) out.push([a0, b]);
      continue;
    }
    let a = a0;
    for (const [x, y] of tirar) {
      if (y <= a || x >= b) continue;
      if (x > a) out.push([a, x]);
      a = Math.max(a, y);
      if (a >= b) break;
    }
    if (a < b) out.push([a, b]);
  }
  return out;
}

// Preenche os buracos entre os pedaços assistidos, até "maxPulo" segundos, sem invadir
// "bloqueados" (trechos que outras contagens já cobrem)
function preencherPulos(trechos, bloqueados = [], maxPulo = PULO_MAX) {
  const j = juntar(trechos, 0.6);
  const out = [];
  for (let i = 0; i < j.length; i++) {
    out.push(j[i]);
    if (i < j.length - 1) {
      const buraco = j[i + 1][0] - j[i][1];
      if (buraco > 0 && buraco <= maxPulo)
        out.push(...subtrair([[j[i][1], j[i + 1][0]]], bloqueados));
    }
  }
  return juntar(out, 0.6);
}

// ---------- A migração ----------

export const version = 2;
export const description = 'Contagens antigas: avanços de vídeo passam a contar como assistidos';

// node:sqlite tipa toda coluna como SQLOutputValue; as linhas desta migração são lidas como any
const all = (statement, ...params) => /** @type {any[]} */ (statement.all(...params));

const sumDurations = ranges => ranges.reduce((total, [start, end]) => total + end - start, 0);

/** @param {import('node:sqlite').DatabaseSync} db */
export function up(db) {
  const projects = all(db.prepare('SELECT * FROM projetos'));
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
      all(videosOf, project.id).map(v => [v.id, { ...v, start: inicioVideo(v, project) }]),
    );

    for (const session of all(sessionsOf, project.id)) {
      const coverage = all(coverageOfSession, session.id).map(c => [c.ini, c.fim]);
      if (coverage.length < 2) continue;

      // Um avanço nunca pode cobrir o que outra pessoa já salvou neste movimento (em segundos
      // do vídeo desta sessão)
      const video = videos.get(session.video_id);
      const canBlock = !session.substitui && video && video.start != null;
      const blocked = [];

      if (canBlock) {
        for (const c of all(savedCoverageOfMovement, session.movimento_id)) {
          if (c.sessao_id === session.id) continue;

          const other = videos.get(c.video_id);
          if (!other || other.start == null) continue;

          const from = paraRelogio(other.start, c.ini);
          const to = paraRelogio(other.start, c.fim);
          blocked.push({ from, to });
        }
        blocked.sort((a, b) => a.from - b.from);
      }

      const blockedInVideo = canBlock
        ? juntar(
            blocked.map(b => [paraSegundos(b.from, video.start), paraSegundos(b.to, video.start)]),
          )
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
