export const version = 3;
export const description =
  'Presenças: lembra se a janela já avisou que alterou uma contagem salva (um evento por janela)';

/** @param {import('node:sqlite').DatabaseSync} db */
export function up(db) {
  db.exec(`ALTER TABLE presencas ADD COLUMN alteracao_avisada INTEGER NOT NULL DEFAULT 0`);
}
