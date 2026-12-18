// Trechos do vídeo da sessão já assistidos/contados (segundos no vídeo).
import { SqliteRepository } from '../../database/sqlite-repository.js';

/** @typedef {import('../../types.js').Cobertura} Cobertura */
/** @typedef {import('../../types.js').CoberturaDoMovimento} CoberturaDoMovimento */
/** @typedef {import('../../types.js').CoberturaSalva} CoberturaSalva */

export class CoberturasRepository extends SqliteRepository {
  /**
   * @param {number} sessaoId
   * @returns {Cobertura[]}
   */
  doSessao(sessaoId) {
    const sql = `
      SELECT ini, fim
        FROM coberturas
       WHERE sessao_id = ?`;

    return this.all(sql, sessaoId);
  }

  /**
   * @param {number} sessaoId
   * @returns {Cobertura[]}
   */
  doSessaoOrdenadas(sessaoId) {
    const sql = `
      SELECT ini, fim
        FROM coberturas
       WHERE sessao_id = ?
       ORDER BY ini`;

    return this.all(sql, sessaoId);
  }

  /** @param {number} sessaoId */
  apagarDaSessao(sessaoId) {
    const sql = `
      DELETE FROM coberturas
       WHERE sessao_id = ?`;

    return this.run(sql, sessaoId);
  }

  /** @param {number} sessaoId @param {number} ini @param {number} fim */
  inserir(sessaoId, ini, fim) {
    const sql = `
      INSERT INTO coberturas (sessao_id, ini, fim)
      VALUES (?, ?, ?)`;

    return this.run(sql, sessaoId, ini, fim);
  }

  /**
   * Trechos de todas as sessões do movimento (qualquer status), para a ocupação.
   * @param {number} movimentoId
   * @returns {CoberturaDoMovimento[]}
   */
  doMovimento(movimentoId) {
    const sql = `
      SELECT co.ini, co.fim, s.id AS sessao_id, s.video_id, s.status, pe.nome AS pessoa
        FROM coberturas co
        JOIN sessoes s ON s.id = co.sessao_id
        JOIN pessoas pe ON pe.id = s.pessoa_id
       WHERE s.movimento_id = ?`;

    return this.all(sql, movimentoId);
  }

  /**
   * Trechos das sessões salvas do projeto (só o que foi salvo vale nos relatórios).
   * @param {number} projetoId
   * @returns {CoberturaSalva[]}
   */
  salvasDoProjeto(projetoId) {
    const sql = `
      SELECT s.movimento_id, s.video_id, s.id AS sessao_id, s.substitui, co.ini, co.fim,
             pe.nome AS pessoa, s.pessoa_id
        FROM coberturas co
        JOIN sessoes s ON s.id = co.sessao_id
        JOIN pessoas pe ON pe.id = s.pessoa_id
       WHERE s.projeto_id = ? AND s.status = 'salva'`;

    return this.all(sql, projetoId);
  }
}
