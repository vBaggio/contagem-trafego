// Origem = ponto de partida de um movimento (aproximação, acesso, calçada), identificada por um número.
import { SqliteRepository } from '../../database/sqlite-repository.js';

/** @typedef {import('../../types.js').Origem} Origem */

export class OrigensRepository extends SqliteRepository {
  /**
   * @param {number|string} id
   * @returns {Origem|undefined}
   */
  porId(id) {
    const sql = `
      SELECT *
        FROM origens
       WHERE id = ?`;

    return this.get(sql, Number(id));
  }

  /**
   * @param {number} projetoId
   * @returns {Origem[]}
   */
  doProjeto(projetoId) {
    const sql = `
      SELECT *
        FROM origens
       WHERE projeto_id = ?`;

    return this.all(sql, projetoId);
  }

  /** Próximo número de ordem livre dentro do projeto. @param {number} projetoId */
  proximaOrdem(projetoId) {
    const sql = `
      SELECT COALESCE(MAX(ordem), 0) + 1 AS proxima
        FROM origens
       WHERE projeto_id = ?`;

    const { proxima } = this.get(sql, projetoId);
    return proxima;
  }

  /**
   * Devolve o id da origem criada.
   * @param {number} projetoId
   * @param {string} codigo
   * @param {string} nome
   * @param {string} tipo
   * @param {number} ordem
   * @param {number} criadoEm
   */
  inserir(projetoId, codigo, nome, tipo, ordem, criadoEm) {
    const sql = `
      INSERT INTO origens (projeto_id, codigo, nome, tipo, ordem, criado_em)
      VALUES (?, ?, ?, ?, ?, ?)`;

    const { lastInsertRowid } = this.run(sql, projetoId, codigo, nome, tipo, ordem, criadoEm);
    return Number(lastInsertRowid);
  }

  /**
   * @param {{codigo: string, nome: string, tipo: string}} origem
   * @param {number} id
   */
  atualizar(origem, id) {
    const sql = `
      UPDATE origens
         SET codigo = ?, nome = ?, tipo = ?
       WHERE id = ?`;

    return this.run(sql, origem.codigo, origem.nome, origem.tipo, id);
  }

  /** @param {number} id */
  excluir(id) {
    const sql = `
      DELETE FROM origens
       WHERE id = ?`;

    return this.run(sql, id);
  }

  /** @param {number} projetoId */
  apagarDoProjeto(projetoId) {
    const sql = `
      DELETE FROM origens
       WHERE projeto_id = ?`;

    return this.run(sql, projetoId);
  }
}
