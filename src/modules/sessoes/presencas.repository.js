// Janela de navegador com uma sessão aberta (impede a mesma sessão em duas janelas e mostra quem
// está contando). `desde` = instante a partir do qual o sinal ainda vale (agora - PRESENCA_VALIDADE).
import { SqliteRepository } from '../../shared/db/sqlite-repository.js';

const SELECT_COM_SESSAO = `
      SELECT pr.janela, pr.sessao_id, pr.pessoa_id, pr.desde, pr.posicao, pe.nome AS pessoa,
             s.projeto_id, s.movimento_id, s.video_id, s.ini, s.fim, s.status,
             m.codigo, m.destino, m.nome, o.codigo AS origem_codigo, o.nome AS origem_nome,
             vi.nome AS video, pj.nome AS projeto,
             vi.inicio_manual, vi.inicio_meta, vi.inicio_nome, vi.meta_utc AS v_meta_utc,
             pj.fuso, pj.meta_utc AS p_meta_utc
        FROM presencas pr
        JOIN pessoas pe ON pe.id = pr.pessoa_id
        JOIN sessoes s ON s.id = pr.sessao_id
        JOIN movimentos m ON m.id = s.movimento_id
        JOIN origens o ON o.id = m.origem_id
        JOIN videos vi ON vi.id = s.video_id
        JOIN projetos pj ON pj.id = s.projeto_id`;

export class PresencasRepository extends SqliteRepository {
  /** Presenças com sinal recente, com os dados da sessão; opcionalmente só as de um projeto. */
  ativas(desde, projetoId = null) {
    if (projetoId == null) {
      const sql = `${SELECT_COM_SESSAO}
       WHERE pr.sinal_em >= ?
       ORDER BY pr.desde`;

      return this.all(sql, desde);
    }

    const sql = `${SELECT_COM_SESSAO}
       WHERE pr.sinal_em >= ? AND s.projeto_id = ?
       ORDER BY pr.desde`;

    return this.all(sql, desde, projetoId);
  }

  /** Esquece as janelas sem sinal desde `limite`. @param {number} limite */
  apagarVencidas(limite) {
    const sql = `
      DELETE FROM presencas
       WHERE sinal_em < ?`;

    return this.run(sql, limite);
  }

  /** Outra janela (diferente de `janela`) com a sessão aberta, se houver. */
  outraJanela(sessaoId, janela) {
    const sql = `
      SELECT pr.janela, pr.pessoa_id, pe.nome
        FROM presencas pr
        JOIN pessoas pe ON pe.id = pr.pessoa_id
       WHERE pr.sessao_id = ? AND pr.janela <> ?`;

    return this.get(sql, sessaoId, janela);
  }

  /** Esta janela já está com esta sessão? @returns {boolean} */
  daJanela(janela, sessaoId) {
    const sql = `
      SELECT 1
        FROM presencas
       WHERE janela = ? AND sessao_id = ?`;

    return !!this.get(sql, janela, sessaoId);
  }

  apagarOutrasJanelas(sessaoId, janela) {
    const sql = `
      DELETE FROM presencas
       WHERE sessao_id = ? AND janela <> ?`;

    return this.run(sql, sessaoId, janela);
  }

  /**
   * Abre (ou renova) a presença da janela. Se a janela trocou de sessão, `desde` recomeça;
   * se continua na mesma, `desde` é preservado.
   */
  registrar(janela, sessaoId, pessoaId, agora) {
    const sql = `
      INSERT INTO presencas (janela, sessao_id, pessoa_id, desde, sinal_em, posicao)
      VALUES (?, ?, ?, ?, ?, NULL)
      ON CONFLICT (janela) DO UPDATE SET
        sessao_id = excluded.sessao_id,
        sinal_em = excluded.sinal_em,
        desde = CASE WHEN presencas.sessao_id = excluded.sessao_id
                     THEN presencas.desde
                     ELSE excluded.desde END`;

    return this.run(sql, janela, sessaoId, pessoaId, agora, agora);
  }

  /** Renova o sinal; devolve quantas janelas foram renovadas (0 = a presença já tinha vencido). */
  renovar(agora, posicao, janela, desde) {
    const sql = `
      UPDATE presencas
         SET sinal_em = ?, posicao = ?
       WHERE janela = ? AND sinal_em >= ?`;

    return this.run(sql, agora, posicao, janela, desde).changes;
  }

  /** @param {string} janela */
  liberar(janela) {
    const sql = `
      DELETE FROM presencas
       WHERE janela = ?`;

    return this.run(sql, janela);
  }

  /** Quem está com a sessão aberta agora (primeira janela com sinal válido). */
  ativaDaSessao(sessaoId, desde) {
    const sql = `
      SELECT pr.janela, pr.pessoa_id, pe.nome AS pessoa
        FROM presencas pr
        JOIN pessoas pe ON pe.id = pr.pessoa_id
       WHERE pr.sessao_id = ? AND pr.sinal_em >= ?`;

    return this.get(sql, sessaoId, desde);
  }

  /** Esta janela tem a sessão aberta, com sinal válido? @returns {boolean} */
  janelaValida(janela, sessaoId, desde) {
    const sql = `
      SELECT 1
        FROM presencas
       WHERE janela = ? AND sessao_id = ? AND sinal_em >= ?`;

    return !!this.get(sql, janela, sessaoId, desde);
  }

  /** Esta pessoa tem a sessão aberta, com sinal válido? @returns {boolean} */
  abertaPorPessoa(sessaoId, pessoaId, desde) {
    const sql = `
      SELECT 1
        FROM presencas
       WHERE sessao_id = ? AND pessoa_id = ? AND sinal_em >= ?`;

    return !!this.get(sql, sessaoId, pessoaId, desde);
  }

  /** Alguém tem a sessão aberta, com sinal válido? @returns {boolean} */
  abertaPorAlguem(sessaoId, desde) {
    const sql = `
      SELECT 1
        FROM presencas
       WHERE sessao_id = ? AND sinal_em >= ?`;

    return !!this.get(sql, sessaoId, desde);
  }

  /** @param {number} sessaoId */
  apagarDaSessao(sessaoId) {
    const sql = `
      DELETE FROM presencas
       WHERE sessao_id = ?`;

    return this.run(sql, sessaoId);
  }

  /** @param {number} projetoId */
  apagarDoProjeto(projetoId) {
    const sql = `
      DELETE FROM presencas
       WHERE sessao_id IN (SELECT id FROM sessoes WHERE projeto_id = ?)`;

    return this.run(sql, projetoId);
  }
}
