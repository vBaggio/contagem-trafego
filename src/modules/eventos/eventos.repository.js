// Registro de atividade ("fulano salvou a contagem…"), mostrado na visão geral e no painel do projeto.
import { SqliteRepository } from '../../database/sqlite-repository.js';
import { toSqlValue } from '../../database/connection.js';

/** @typedef {import('../../types.js').EventoComPessoa} EventoComPessoa */

export class EventosRepository extends SqliteRepository {
  /**
   * Grava um evento (projeto e pessoa podem ser nulos).
   * @param {number|null} projetoId
   * @param {number|null} pessoaId
   * @param {string} texto
   * @param {number} criadoEm
   */
  registrar(projetoId, pessoaId, texto, criadoEm) {
    const sql = `
      INSERT INTO eventos (projeto_id, pessoa_id, texto, criado_em)
      VALUES (?, ?, ?, ?)`;

    return this.run(sql, toSqlValue(projetoId), toSqlValue(pessoaId), texto, criadoEm);
  }

  /**
   * Os últimos eventos de todos os projetos, do mais novo para o mais antigo.
   * @param {number} limite
   * @returns {EventoComPessoa[]}
   */
  recentes(limite) {
    const sql = `
      SELECT e.texto, e.criado_em, pe.nome AS pessoa, pr.nome AS projeto, e.projeto_id
        FROM eventos e
        LEFT JOIN pessoas pe ON pe.id = e.pessoa_id
        LEFT JOIN projetos pr ON pr.id = e.projeto_id
       ORDER BY e.id DESC
       LIMIT ?`;

    return this.all(sql, limite);
  }

  /**
   * Os últimos eventos de um projeto, do mais novo para o mais antigo.
   * @param {number} projetoId
   * @param {number} limite
   * @returns {EventoComPessoa[]}
   */
  doProjeto(projetoId, limite) {
    const sql = `
      SELECT e.texto, e.criado_em, pe.nome AS pessoa
        FROM eventos e
        LEFT JOIN pessoas pe ON pe.id = e.pessoa_id
       WHERE e.projeto_id = ?
       ORDER BY e.id DESC
       LIMIT ?`;

    return this.all(sql, projetoId, limite);
  }

  /** @param {number} projetoId */
  apagarDoProjeto(projetoId) {
    const sql = `
      DELETE FROM eventos
       WHERE projeto_id = ?`;

    return this.run(sql, projetoId);
  }
}
