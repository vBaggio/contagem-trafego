import { SqliteRepository } from '../../database/sqlite-repository.js';
import { toSqlValue } from '../../database/connection.js';

/** @typedef {import('../../types.js').Projeto} Projeto */

export class ProjetosRepository extends SqliteRepository {
  /**
   * @param {number|string} id
   * @returns {Projeto|undefined}
   */
  porId(id) {
    const sql = `
      SELECT *
        FROM projetos
       WHERE id = ?`;

    return this.get(sql, Number(id));
  }

  /**
   * Todos os projetos (usado pelas migrações de dados).
   * @returns {Projeto[]}
   */
  todos() {
    const sql = `
      SELECT *
        FROM projetos`;

    return this.all(sql);
  }

  /**
   * Ids na ordem da visão geral: abertos primeiro, dos mais novos aos mais antigos.
   * @returns {number[]}
   */
  ids() {
    const sql = `
      SELECT id
        FROM projetos
       ORDER BY encerrado, criado_em DESC`;
    const projetos = this.all(sql);

    return projetos.map(({ id }) => id);
  }

  /**
   * Devolve o id do projeto criado.
   * @param {Pick<Projeto, 'nome'|'local'|'obs'|'pasta_videos'>} projeto
   * @param {number} criadoEm
   * @param {number} criadoPor
   */
  inserir(projeto, criadoEm, criadoPor) {
    const sql = `
      INSERT INTO projetos (nome, local, obs, pasta_videos, criado_em, criado_por)
      VALUES (?, ?, ?, ?, ?, ?)`;

    const { lastInsertRowid } = this.run(
      sql,
      projeto.nome,
      projeto.local,
      projeto.obs,
      projeto.pasta_videos,
      criadoEm,
      criadoPor,
    );
    return Number(lastInsertRowid);
  }

  /** Grava todos os campos editáveis do projeto. @param {Projeto} projeto @param {number} id */
  atualizar(projeto, id) {
    const sql = `
      UPDATE projetos
         SET nome = ?, local = ?, obs = ?, pasta_videos = ?, fuso = ?, meta_utc = ?, bloco_min = ?,
             encerrado = ?, data = ?, hora_ini = ?, hora_fim = ?, duracao_min = ?, faixa_base = ?
       WHERE id = ?`;

    return this.run(
      sql,
      projeto.nome,
      toSqlValue(projeto.local),
      toSqlValue(projeto.obs),
      toSqlValue(projeto.pasta_videos),
      projeto.fuso,
      projeto.meta_utc,
      projeto.bloco_min,
      projeto.encerrado,
      toSqlValue(projeto.data),
      toSqlValue(projeto.hora_ini),
      toSqlValue(projeto.hora_fim),
      toSqlValue(projeto.duracao_min),
      projeto.faixa_base,
      id,
    );
  }

  /** @param {string} pasta @param {number} id */
  definirPasta(pasta, id) {
    const sql = `
      UPDATE projetos
         SET pasta_videos = ?
       WHERE id = ?`;

    return this.run(sql, pasta, id);
  }

  /** @param {number} id */
  excluir(id) {
    const sql = `
      DELETE FROM projetos
       WHERE id = ?`;

    return this.run(sql, id);
  }
}
