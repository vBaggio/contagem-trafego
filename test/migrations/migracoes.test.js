// Migrações aplicadas a um banco "antigo" (user_version 1, com dados), não a um banco novo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { runMigrations } from '../../migrations/index.js';
import * as m0001 from '../../migrations/0001-initial-schema.js';

// Banco no estado em que a versão 1 o deixou, com contagens que têm "buracos" (avanços de vídeo)
function bancoNaVersao1() {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  m0001.up(db);
  db.exec('PRAGMA user_version = 1');

  const inicio = Date.UTC(2026, 9, 16, 16, 0, 0);
  db.exec(`
    INSERT INTO pessoas (id, nome, criado_em) VALUES (1, 'Ana', 0);
    INSERT INTO projetos (id, nome, criado_em) VALUES (1, 'P', 0);
    INSERT INTO videos (id, projeto_id, nome, caminho, inicio_nome) VALUES (1, 1, 'a.mp4', 'a', ${inicio});
    INSERT INTO origens (id, projeto_id, codigo, tipo, criado_em) VALUES (1, 1, '1', 'veic', 0);
    INSERT INTO movimentos (id, projeto_id, origem_id, codigo, tipo, criado_em) VALUES
      (1, 1, 1, '1A', 'veic', 0), (2, 1, 1, '1B', 'veic', 0);`);

  const sessao = (id, movimento, status, substitui) =>
    db.exec(`
      INSERT INTO sessoes (id, projeto_id, movimento_id, video_id, pessoa_id, ini, fim, substitui, status, criado_em, atualizado_em)
      VALUES (${id}, 1, ${movimento}, 1, 1, 0, 300, ${substitui}, '${status}', 0, 0)`);
  const cobertura = (sessaoId, ...trechos) =>
    trechos.forEach(([ini, fim]) =>
      db.exec(`INSERT INTO coberturas (sessao_id, ini, fim) VALUES (${sessaoId}, ${ini}, ${fim})`),
    );

  sessao(1, 1, 'andamento', 0); // buraco de 5 s: é preenchido
  cobertura(1, [0, 10], [15, 30]);
  sessao(2, 1, 'andamento', 0); // buraco de 90 s: grande demais, fica como está
  cobertura(2, [0, 10], [100, 110]);
  sessao(3, 1, 'andamento', 0); // um trecho só: nada a preencher
  cobertura(3, [0, 10]);
  sessao(4, 1, 'descartada', 0); // descartada: não é mexida
  cobertura(4, [0, 10], [15, 30]);
  sessao(5, 2, 'salva', 0); // outra pessoa já salvou 40–50 s do movimento 1B
  cobertura(5, [40, 50]);
  sessao(6, 2, 'andamento', 0); // o avanço não cobre o que a sessão 5 salvou
  cobertura(6, [0, 38], [52, 60]);
  sessao(7, 2, 'andamento', 1); // substitui: pode cobrir o buraco inteiro
  cobertura(7, [0, 38], [52, 60]);

  db.exec(
    `INSERT INTO presencas (janela, sessao_id, pessoa_id, desde, sinal_em) VALUES ('j1', 1, 1, 0, 0)`,
  );

  return db;
}

const coberturasDa = (db, sessaoId) =>
  db
    .prepare('SELECT ini, fim FROM coberturas WHERE sessao_id = ? ORDER BY ini')
    .all(sessaoId)
    .map(c => [c.ini, c.fim]);

test('migrações: um banco na versão 1 chega à última versão', () => {
  const db = bancoNaVersao1();
  runMigrations(db);

  assert.equal(db.prepare('PRAGMA user_version').get().user_version, 3);
});

test('migração 0002: avanços de até 1 min viram assistidos, sem invadir o que outra sessão salvou', () => {
  const db = bancoNaVersao1();
  runMigrations(db);

  assert.deepEqual(coberturasDa(db, 1), [[0, 30]]);
  assert.deepEqual(coberturasDa(db, 2), [
    [0, 10],
    [100, 110],
  ]);
  assert.deepEqual(coberturasDa(db, 3), [[0, 10]]);
  assert.deepEqual(coberturasDa(db, 4), [
    [0, 10],
    [15, 30],
  ]);
  assert.deepEqual(coberturasDa(db, 5), [[40, 50]]);
  assert.deepEqual(coberturasDa(db, 6), [
    [0, 40],
    [50, 60],
  ]);
  assert.deepEqual(coberturasDa(db, 7), [[0, 60]]);
});

test('migração 0003: presenças ganham a marca de alteração avisada, zerada', () => {
  const db = bancoNaVersao1();
  runMigrations(db);

  assert.equal(db.prepare('SELECT alteracao_avisada AS a FROM presencas').get().a, 0);
});

test('migrações: rodar de novo num banco já atualizado não muda nada', () => {
  const db = bancoNaVersao1();
  runMigrations(db);
  const antes = db.prepare('SELECT * FROM coberturas ORDER BY id').all();
  runMigrations(db);

  assert.deepEqual(db.prepare('SELECT * FROM coberturas ORDER BY id').all(), antes);
});
