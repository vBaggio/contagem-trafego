// Cada item contado, no segundo `t` do vídeo da sessão.
// "Apagar" só marca (apagado_em): o item fica guardado para conferência.
import { SqliteRepository } from '../../shared/db/sqlite-repository.js';

export class ContagensRepository extends SqliteRepository {
  /** @param {number|string} id */
  porId(id) {
    const sql = `
      SELECT *
        FROM contagens
       WHERE id = ?`;

    return this.get(sql, String(id));
  }

  /** @returns {boolean} */
  existe(id) {
    const sql = `
      SELECT 1
        FROM contagens
       WHERE id = ?`;

    return !!this.get(sql, id);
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

  /** Marca um item como apagado (se ainda não estava). */
  apagarUma(agora, por, motivo, id) {
    const sql = `
      UPDATE contagens
         SET apagado_em = ?, apagado_por = ?, apagado_motivo = ?
       WHERE id = ? AND apagado_em IS NULL`;

    return this.run(sql, agora, por, motivo, id);
  }

  /** Itens não apagados da sessão, na ordem em que foram contados. */
  ativasDaSessao(sessaoId) {
    const sql = `
      SELECT c.id, c.t, c.categoria, c.pessoa_id, pe.nome AS pessoa, c.criado_em, c.estimado
        FROM contagens c
        JOIN pessoas pe ON pe.id = c.pessoa_id
       WHERE c.sessao_id = ? AND c.apagado_em IS NULL
       ORDER BY c.criado_em`;

    return this.all(sql, sessaoId);
  }

  /** @returns {number} */
  contarAtivasDaSessao(sessaoId) {
    const sql = `
      SELECT COUNT(*) n
        FROM contagens
       WHERE sessao_id = ? AND apagado_em IS NULL`;

    const { n } = this.get(sql, sessaoId);
    return n;
  }

  /** Apaga todos os itens da sessão; devolve quantos foram apagados. @returns {number} */
  apagarDaSessao(agora, por, motivo, sessaoId) {
    const sql = `
      UPDATE contagens
         SET apagado_em = ?, apagado_por = ?, apagado_motivo = ?
       WHERE sessao_id = ? AND apagado_em IS NULL`;

    return this.run(sql, agora, por, motivo, sessaoId).changes;
  }

  /**
   * Apaga os itens da sessão entre `de` e `ate` (segundos do vídeo), opcionalmente só de uma
   * categoria; devolve quantos foram apagados.
   * @returns {number}
   */
  apagarNoTrecho({ agora, por, motivo, sessaoId, de, ate, categoria }) {
    const sql = `
      UPDATE contagens
         SET apagado_em = ?, apagado_por = ?, apagado_motivo = ?
       WHERE sessao_id = ? AND apagado_em IS NULL AND t >= ? AND t <= ?`;
    const params = [agora, por, motivo, sessaoId, de, ate];

    if (categoria) return this.run(`${sql} AND categoria = ?`, ...params, categoria).changes;

    return this.run(sql, ...params).changes;
  }

  /**
   * Itens ativos das sessões não descartadas de todos os movimentos da origem.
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

  /** Itens ativos das sessões não descartadas do movimento. @returns {number} */
  contarDoMovimento(movimentoId) {
    const sql = `
      SELECT COUNT(*) n
        FROM contagens c
        JOIN sessoes s ON s.id = c.sessao_id
       WHERE s.movimento_id = ? AND c.apagado_em IS NULL AND s.status <> 'descartada'`;

    const { n } = this.get(sql, movimentoId);
    return n;
  }

  /** Quando foi contado o último item do projeto (null se nenhum). */
  ultimaDoProjeto(projetoId) {
    const sql = `
      SELECT MAX(c.criado_em) ultima
        FROM contagens c
        JOIN sessoes s ON s.id = c.sessao_id
       WHERE s.projeto_id = ?`;

    const { ultima } = this.get(sql, projetoId);
    return ultima;
  }

  /** Vídeo e segundo de cada item ativo das sessões salvas do movimento. */
  temposSalvosDoMovimento(movimentoId) {
    const sql = `
      SELECT s.video_id, c.t
        FROM contagens c
        JOIN sessoes s ON s.id = c.sessao_id
       WHERE s.movimento_id = ? AND s.status = 'salva' AND c.apagado_em IS NULL`;

    return this.all(sql, movimentoId);
  }

  /** Itens ativos das sessões salvas do projeto (só o que foi salvo vale nos relatórios). */
  salvasDoProjeto(projetoId) {
    const sql = `
      SELECT s.movimento_id, s.video_id, s.id AS sessao_id, c.t, c.categoria, pe.nome AS pessoa
        FROM contagens c
        JOIN sessoes s ON s.id = c.sessao_id
        JOIN pessoas pe ON pe.id = c.pessoa_id
       WHERE s.projeto_id = ? AND s.status = 'salva' AND c.apagado_em IS NULL`;

    return this.all(sql, projetoId);
  }
}
