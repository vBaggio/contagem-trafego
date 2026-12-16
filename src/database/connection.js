// Acesso ao banco SQLite (módulo node:sqlite, já incluso no Node 22.13+).
// Aqui só abrir e configurar a conexão; o esquema é criado pelas migrações (pasta migrations/).
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

/** Abre (e cria, se preciso) o banco e liga os PRAGMAs. Não aplica esquema: veja runMigrations. */
export function openDatabase(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });

  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');

  return db;
}

// Executa a função dentro de uma transação (tudo ou nada). BEGIN IMMEDIATE trava a escrita já no
// início: a checagem e a gravação de uma regra (ex.: reservar um trecho) não se intercalam com
// as de outro pedido. Não é reentrante: não abra uma transação dentro de outra.
export function transaction(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

// node:sqlite não aceita undefined nem boolean como parâmetro
export function toSqlValue(value) {
  if (value === undefined) return null;
  if (typeof value === 'boolean') return value ? 1 : 0;

  return value;
}

// Violação de UNIQUE (ex.: código de origem repetido): os serviços a traduzem em ConflictError
export const isUniqueViolation = e => !!e && /UNIQUE constraint failed/i.test(e.message);
