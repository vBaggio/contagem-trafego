import { SqliteRepository } from '../../database/sqlite-repository.js';

export class BackupRepository extends SqliteRepository {
  /**
   * Grava uma cópia consistente do banco inteiro num arquivo novo (que não pode existir ainda).
   * VACUUM INTO funciona com o servidor em uso e inclui o que ainda está no WAL.
   * @param {string} destino
   */
  copiarPara(destino) {
    const sql = `VACUUM INTO ?`;

    this.run(sql, destino);
  }
}
