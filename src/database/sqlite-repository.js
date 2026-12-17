/** Base dos repositórios: guarda os statements preparados por texto do SQL. */
export class SqliteRepository {
  #db;
  #statements = new Map();

  /** @param {import('node:sqlite').DatabaseSync} db */
  constructor(db) {
    this.#db = db;
  }

  /**
   * Prepara o SQL uma única vez e reaproveita nas chamadas seguintes (o cache é por texto do SQL).
   * @protected
   * @param {string} sql
   */
  statement(sql) {
    let preparado = this.#statements.get(sql);
    if (!preparado) {
      preparado = this.#db.prepare(sql);
      this.#statements.set(sql, preparado);
    }
    return preparado;
  }

  /**
   * Primeira linha do resultado (ou undefined). O tipo da linha é declarado por quem chama.
   * @protected
   * @param {string} sql
   * @param {...any} params
   * @returns {any}
   */
  get(sql, ...params) {
    return this.statement(sql).get(...params);
  }

  /**
   * Todas as linhas do resultado. O tipo da linha é declarado por quem chama.
   * @protected
   * @param {string} sql
   * @param {...any} params
   * @returns {any[]}
   */
  all(sql, ...params) {
    return this.statement(sql).all(...params);
  }

  /**
   * Executa uma escrita; devolve { changes, lastInsertRowid }.
   * @protected
   * @param {string} sql
   * @param {...any} params
   */
  run(sql, ...params) {
    return this.statement(sql).run(...params);
  }
}
