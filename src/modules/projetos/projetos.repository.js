import { SqliteRepository } from '../../shared/db/sqlite-repository.js';
import { v } from '../../shared/db/conexao.js';

export class ProjetosRepository extends SqliteRepository {
  /** @param {number|string} id */
  porId(id) {
    const sql = `
      SELECT *
        FROM projetos
       WHERE id = ?`;

    return this.get(sql, Number(id));
  }

  /** Todos os projetos (usado pelas migrações de dados). */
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
   * @param {object} projeto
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

  /** Grava todos os campos editáveis do projeto. @param {object} projeto @param {number} id */
  atualizar(projeto, id) {
    const sql = `
      UPDATE projetos
         SET nome = ?, local = ?, obs = ?, pasta_videos = ?, fuso = ?, meta_utc = ?, bloco_min = ?,
             encerrado = ?, data = ?, hora_ini = ?, hora_fim = ?, duracao_min = ?, faixa_base = ?
       WHERE id = ?`;

    return this.run(
      sql,
      projeto.nome,
      v(projeto.local),
      v(projeto.obs),
      v(projeto.pasta_videos),
      projeto.fuso,
      projeto.meta_utc,
      projeto.bloco_min,
      projeto.encerrado,
      v(projeto.data),
      v(projeto.hora_ini),
      v(projeto.hora_fim),
      v(projeto.duracao_min),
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
