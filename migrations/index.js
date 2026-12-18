// Migrações do banco, aplicadas em ordem pelo número do arquivo. A versão fica em PRAGMA user_version.
//
// A 0001 é a linha de base (todo o esquema como estava quando o banco ganhou versão);
// mudanças futuras de esquema entram como 0003, 0004…, nunca editando a 0001.
// Cada arquivo exporta { version, description, up(db) }, com version igual ao número do arquivo.
// As migrações são congeladas: não importam nada de src/ (se precisam de uma função pura, copiam,
// porque a migração é uma foto do código da época). Os testes estão em test/migrations.
import * as m0001 from './0001-initial-schema.js';
import * as m0002 from './0002-mark-skipped-seconds-as-watched.js';
import * as m0003 from './0003-presenca-avisou-alteracao.js';
import { transaction } from '../src/database/connection.js';

const MIGRATIONS = [m0001, m0002, m0003];

/**
 * Aplica as migrações pendentes (version > user_version), cada uma numa transação junto com a
 * gravação do novo user_version. Chamada pelo server.js e pelos testes logo após openDatabase.
 * @param {import('node:sqlite').DatabaseSync} db
 */
export function runMigrations(db) {
  // node:sqlite tipa toda coluna como SQLOutputValue; user_version é sempre um número
  const { user_version: current } = /** @type {{ user_version: number }} */ (
    db.prepare('PRAGMA user_version').get()
  );
  const pending = MIGRATIONS.filter(m => m.version > current).sort((a, b) => a.version - b.version);

  for (const migration of pending) {
    transaction(db, () => {
      migration.up(db);
      db.exec(`PRAGMA user_version = ${migration.version}`);
    });
  }

  if (pending.length) {
    console.log(`Banco atualizado para a versão ${pending[pending.length - 1].version}.`);
  }
}
