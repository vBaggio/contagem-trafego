// Movimento = origem → destino. Todas as leituras trazem o código e o nome da origem junto.
import { SqliteRepository } from '../../database/sqlite-repository.js';

/** @typedef {import('../../types.js').Movimento} Movimento */
/** @typedef {import('../../types.js').MovimentoComOrigem} MovimentoComOrigem */
/** @typedef {import('../../types.js').MovimentoComSessoes} MovimentoComSessoes */

const SELECT_COM_ORIGEM = `
      SELECT m.*, o.codigo AS origem_codigo, o.nome AS origem_nome
        FROM movimentos m
        JOIN origens o ON o.id = m.origem_id`;

export class MovimentosRepository extends SqliteRepository {
  /**
   * @param {number|string} id
   * @returns {MovimentoComOrigem|undefined}
   */
  porId(id) {
    const sql = `${SELECT_COM_ORIGEM}
       WHERE m.id = ?`;

    return this.get(sql, Number(id));
  }

  /**
   * Movimentos do projeto, cada um com quantas sessões (não descartadas) já tem.
   * @param {number} projetoId
   * @returns {MovimentoComSessoes[]}
   */
  doProjetoComSessoes(projetoId) {
    const sql = `
      SELECT m.*, o.codigo AS origem_codigo, o.nome AS origem_nome,
             (SELECT COUNT(*)
                FROM sessoes s
               WHERE s.movimento_id = m.id AND s.status <> 'descartada') AS sessoes
        FROM movimentos m
        JOIN origens o ON o.id = m.origem_id
       WHERE m.projeto_id = ?`;

    return this.all(sql, projetoId);
  }

  /**
   * @param {number} projetoId
   * @returns {MovimentoComOrigem[]}
   */
  doProjeto(projetoId) {
    const sql = `${SELECT_COM_ORIGEM}
       WHERE m.projeto_id = ?`;

    return this.all(sql, projetoId);
  }

  /**
   * A origem já tem este destino?
   * @returns {boolean}
   * @param {number} origemId
   * @param {string} destino
   */
  existeDestino(origemId, destino) {
    const sql = `
      SELECT 1
        FROM movimentos
       WHERE origem_id = ? AND destino = ?`;

    return !!this.get(sql, origemId, destino);
  }

  /**
   * A origem já tem este destino em outro movimento (que não seja `id`)?
   * @returns {boolean}
   * @param {number} origemId
   * @param {string} destino
   * @param {number} id
   */
  existeDestinoDeOutro(origemId, destino, id) {
    const sql = `
      SELECT 1
        FROM movimentos
       WHERE origem_id = ? AND destino = ? AND id <> ?`;

    return !!this.get(sql, origemId, destino, id);
  }

  /** Próximo número de ordem livre dentro da origem. @param {number} origemId */
  proximaOrdem(origemId) {
    const sql = `
      SELECT COALESCE(MAX(ordem), 0) + 1 AS proxima
        FROM movimentos
       WHERE origem_id = ?`;

    const { proxima } = this.get(sql, origemId);
    return proxima;
  }

  /**
   * Devolve o id do movimento criado.
   * @param {Pick<Movimento, 'projeto_id'|'origem_id'|'codigo'|'destino'|'nome'|'tipo'|'ordem'>} movimento
   * @param {number} criadoEm
   */
  inserir(movimento, criadoEm) {
    const sql = `
      INSERT INTO movimentos (projeto_id, origem_id, codigo, destino, nome, tipo, ordem, criado_em)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`;

    const { lastInsertRowid } = this.run(
      sql,
      movimento.projeto_id,
      movimento.origem_id,
      movimento.codigo,
      movimento.destino,
      movimento.nome,
      movimento.tipo,
      movimento.ordem,
      criadoEm,
    );
    return Number(lastInsertRowid);
  }

  /**
   * @param {{codigo: string, destino: string, nome: string}} movimento
   * @param {number} id
   */
  atualizar(movimento, id) {
    const sql = `
      UPDATE movimentos
         SET codigo = ?, destino = ?, nome = ?
       WHERE id = ?`;

    return this.run(sql, movimento.codigo, movimento.destino, movimento.nome, id);
  }

  /**
   * O código de cada movimento acompanha o número da origem (ex.: 1A → 3A).
   * @param {string} tipo
   * @param {string} codigoOrigem
   * @param {number} origemId
   */
  acompanharOrigem(tipo, codigoOrigem, origemId) {
    const sql = `
      UPDATE movimentos
         SET tipo = ?, codigo = ? || destino
       WHERE origem_id = ?`;

    return this.run(sql, tipo, codigoOrigem, origemId);
  }

  /** @param {number} id */
  excluir(id) {
    const sql = `
      DELETE FROM movimentos
       WHERE id = ?`;

    return this.run(sql, id);
  }

  /** @param {number} origemId */
  excluirDaOrigem(origemId) {
    const sql = `
      DELETE FROM movimentos
       WHERE origem_id = ?`;

    return this.run(sql, origemId);
  }

  /** @param {number} projetoId */
  apagarDoProjeto(projetoId) {
    const sql = `
      DELETE FROM movimentos
       WHERE projeto_id = ?`;

    return this.run(sql, projetoId);
  }
}
