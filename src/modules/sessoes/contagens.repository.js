// Cada item contado, no segundo `t` do vídeo da sessão.
// "Apagar" só marca (apagado_em): o item fica guardado para conferência.
import { SqliteRepository } from '../../database/sqlite-repository.js';

/** @typedef {import('../../types.js').Contagem} Contagem */
/** @typedef {import('../../types.js').ContagemDaSessao} ContagemDaSessao */
/** @typedef {import('../../types.js').ContagemSalva} ContagemSalva */

export class ContagensRepository extends SqliteRepository {
  /**
   * @param {number|string} id
   * @returns {Contagem|undefined}
   */
  porId(id) {
    const sql = `
      SELECT *
        FROM contagens
       WHERE id = ?`;

    return this.get(sql, String(id));
  }

  /**
   * @param {{id: string, sessao_id: number, t: number, categoria: string, pessoa_id: number, ip: string, estimado: number}} contagem
   * @param {number} criadoEm
   */
  inserir(contagem, criadoEm) {
    const sql = `
      INSERT INTO contagens (id, sessao_id, t, categoria, pessoa_id, ip, criado_em, estimado)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`;

    return this.run(
      sql,
      contagem.id,
      contagem.sessao_id,
      contagem.t,
      contagem.categoria,
      contagem.pessoa_id,
      contagem.ip,
      criadoEm,
      contagem.estimado,
    );
  }

  /**
   * Marca um item como apagado (se ainda não estava).
   * @param {number} now
   * @param {number} por
   * @param {string} motivo
   * @param {string} id
   */
  apagarUma(now, por, motivo, id) {
    const sql = `
      UPDATE contagens
         SET apagado_em = ?, apagado_por = ?, apagado_motivo = ?
       WHERE id = ? AND apagado_em IS NULL`;

    return this.run(sql, now, por, motivo, id);
  }

  /**
   * Itens não apagados da sessão, na ordem em que foram contados.
   * @param {number} sessaoId
   * @returns {ContagemDaSessao[]}
   */
  ativasDaSessao(sessaoId) {
    const sql = `
      SELECT c.id, c.t, c.categoria, c.pessoa_id, pe.nome AS pessoa, c.criado_em, c.estimado
        FROM contagens c
        JOIN pessoas pe ON pe.id = c.pessoa_id
       WHERE c.sessao_id = ? AND c.apagado_em IS NULL
       ORDER BY c.criado_em`;

    return this.all(sql, sessaoId);
  }

  /**
   * @returns {number}
   * @param {number} sessaoId
   */
  contarAtivasDaSessao(sessaoId) {
    const sql = `
      SELECT COUNT(*) n
        FROM contagens
       WHERE sessao_id = ? AND apagado_em IS NULL`;

    const { n } = this.get(sql, sessaoId);
    return n;
  }

  /**
   * Apaga todos os itens da sessão; devolve quantos foram apagados.
   * @returns {number}
   * @param {number} now
   * @param {number} por
   * @param {string} motivo
   * @param {number} sessaoId
   */
  apagarDaSessao(now, por, motivo, sessaoId) {
    const sql = `
      UPDATE contagens
         SET apagado_em = ?, apagado_por = ?, apagado_motivo = ?
       WHERE sessao_id = ? AND apagado_em IS NULL`;

    return this.run(sql, now, por, motivo, sessaoId).changes;
  }

  /**
   * Apaga os itens da sessão entre `de` e `ate` (segundos do vídeo), opcionalmente só de uma
   * categoria; devolve quantos foram apagados.
   * @param {{ now: number, por: number, motivo: string, sessaoId: number, de: number, ate: number, categoria: string|null }} apagamento
   * @returns {number}
   */
  apagarNoTrecho({ now, por, motivo, sessaoId, de, ate, categoria }) {
    const sql = `
      UPDATE contagens
         SET apagado_em = ?, apagado_por = ?, apagado_motivo = ?
       WHERE sessao_id = ? AND apagado_em IS NULL AND t >= ? AND t <= ?`;
    const params = [now, por, motivo, sessaoId, de, ate];

    if (categoria) return this.run(`${sql} AND categoria = ?`, ...params, categoria).changes;

    return this.run(sql, ...params).changes;
  }

  /**
   * Itens ativos das sessões não descartadas de todos os movimentos da origem.
   * @param {number} origemId
   * @returns {number}
   */
  contarDaOrigem(origemId) {
    const sql = `
      SELECT COUNT(*) n
        FROM contagens c
        JOIN sessoes s ON s.id = c.sessao_id
        JOIN movimentos m ON m.id = s.movimento_id
       WHERE m.origem_id = ? AND c.apagado_em IS NULL AND s.status <> 'descartada'`;

    const { n } = this.get(sql, origemId);
    return n;
  }

  /**
   * Itens ativos das sessões não descartadas do movimento.
   * @returns {number}
   * @param {number} movimentoId
   */
  contarDoMovimento(movimentoId) {
    const sql = `
      SELECT COUNT(*) n
        FROM contagens c
        JOIN sessoes s ON s.id = c.sessao_id
       WHERE s.movimento_id = ? AND c.apagado_em IS NULL AND s.status <> 'descartada'`;

    const { n } = this.get(sql, movimentoId);
    return n;
  }

  /**
   * Quanto há de contado no movimento: sessões não descartadas e seus itens ativos.
   * @param {number} movimentoId
   * @returns {{ sessoes: number, contagens: number }}
   */
  totaisDoMovimento(movimentoId) {
    return this.#totaisOnde('s.movimento_id = ?', movimentoId);
  }

  /**
   * Quanto há de contado nos movimentos da origem.
   * @param {number} origemId
   * @returns {{ sessoes: number, contagens: number }}
   */
  totaisDaOrigem(origemId) {
    return this.#totaisOnde(
      's.movimento_id IN (SELECT id FROM movimentos WHERE origem_id = ?)',
      origemId,
    );
  }

  /**
   * Quanto há de contado no projeto inteiro.
   * @param {number} projetoId
   * @returns {{ sessoes: number, contagens: number }}
   */
  totaisDoProjeto(projetoId) {
    return this.#totaisOnde('s.projeto_id = ?', projetoId);
  }

  /** Sessões não descartadas que casam com `filtro` e seus itens ativos. */
  #totaisOnde(filtro, valor) {
    const sql = `
      SELECT COUNT(DISTINCT s.id) sessoes, COUNT(c.id) contagens
        FROM sessoes s
        LEFT JOIN contagens c ON c.sessao_id = s.id AND c.apagado_em IS NULL
       WHERE ${filtro} AND s.status <> 'descartada'`;

    return this.get(sql, valor);
  }

  /**
   * Quando foi contado o último item do projeto (null se nenhum).
   * @param {number} projetoId
   * @returns {number|null}
   */
  ultimaDoProjeto(projetoId) {
    const sql = `
      SELECT MAX(c.criado_em) ultima
        FROM contagens c
        JOIN sessoes s ON s.id = c.sessao_id
       WHERE s.projeto_id = ?`;

    const { ultima } = this.get(sql, projetoId);
    return ultima;
  }

  /**
   * Vídeo e segundo de cada item ativo das sessões salvas do movimento.
   * @param {number} movimentoId
   * @returns {Array<{ video_id: number, t: number }>}
   */
  temposSalvosDoMovimento(movimentoId) {
    const sql = `
      SELECT s.video_id, c.t
        FROM contagens c
        JOIN sessoes s ON s.id = c.sessao_id
       WHERE s.movimento_id = ? AND s.status = 'salva' AND c.apagado_em IS NULL`;

    return this.all(sql, movimentoId);
  }

  /**
   * Itens ativos das sessões salvas do projeto (só o que foi salvo vale nos relatórios).
   * @param {number} projetoId
   * @returns {ContagemSalva[]}
   */
  salvasDoProjeto(projetoId) {
    const sql = `
      SELECT s.movimento_id, s.video_id, s.id AS sessao_id, c.t, c.categoria, c.estimado, pe.nome AS pessoa,
             c.pessoa_id
        FROM contagens c
        JOIN sessoes s ON s.id = c.sessao_id
        JOIN pessoas pe ON pe.id = c.pessoa_id
       WHERE s.projeto_id = ? AND s.status = 'salva' AND c.apagado_em IS NULL`;

    return this.all(sql, projetoId);
  }
}
