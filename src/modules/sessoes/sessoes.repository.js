// Sessão de contagem (rascunho "andamento", "salva" ou "descartada").
// Cada sessão é de um movimento, um vídeo e uma pessoa.
import { SqliteRepository } from '../../database/sqlite-repository.js';

/** @typedef {import('../../types.js').SessaoComPessoa} SessaoComPessoa */
/** @typedef {import('../../types.js').SessaoDaLista} SessaoDaLista */
/** @typedef {import('../../types.js').Sessao} Sessao */
/** @typedef {import('../../types.js').Rascunho} Rascunho */

export class SessoesRepository extends SqliteRepository {
  /**
   * @param {number|string} id
   * @returns {SessaoComPessoa|undefined}
   */
  porId(id) {
    const sql = `
      SELECT s.*, pe.nome AS pessoa
        FROM sessoes s
        JOIN pessoas pe ON pe.id = s.pessoa_id
       WHERE s.id = ?`;

    return this.get(sql, Number(id));
  }

  /**
   * Sessões do projeto com movimento, origem e totais; em andamento primeiro, depois salvas.
   * @param {number} projetoId
   * @returns {SessaoDaLista[]}
   */
  doProjeto(projetoId) {
    const sql = `
      SELECT s.*, pe.nome AS pessoa, m.codigo, m.destino, m.nome, m.tipo,
             o.codigo AS origem_codigo, o.nome AS origem_nome,
             (SELECT COUNT(*)
                FROM contagens c
               WHERE c.sessao_id = s.id AND c.apagado_em IS NULL) AS contagens,
             (SELECT COALESCE(SUM(fim - ini), 0)
                FROM coberturas co
               WHERE co.sessao_id = s.id) AS segundos,
             (SELECT MAX(sinal_em)
                FROM presencas pr
               WHERE pr.sessao_id = s.id) AS sinal_em
        FROM sessoes s
        JOIN pessoas pe ON pe.id = s.pessoa_id
        JOIN movimentos m ON m.id = s.movimento_id
        JOIN origens o ON o.id = m.origem_id
       WHERE s.projeto_id = ?
       ORDER BY CASE s.status WHEN 'andamento' THEN 0 WHEN 'salva' THEN 1 ELSE 2 END,
                s.atualizado_em DESC`;

    return this.all(sql, projetoId);
  }

  /**
   * Sessões do projeto que não foram descartadas (usado pelas migrações de dados).
   * @param {number} projetoId
   * @returns {Sessao[]}
   */
  naoDescartadasDoProjeto(projetoId) {
    const sql = `
      SELECT *
        FROM sessoes
       WHERE projeto_id = ? AND status <> 'descartada'`;

    return this.all(sql, projetoId);
  }

  /**
   * Cria a sessão em andamento; devolve o id.
   * @param {Pick<Sessao, 'projeto_id'|'movimento_id'|'video_id'|'pessoa_id'|'ini'|'fim'|'substitui'>} sessao
   * @param {number} now
   */
  inserir(sessao, now) {
    const sql = `
      INSERT INTO sessoes (projeto_id, movimento_id, video_id, pessoa_id, ini, fim, substitui,
                           status, criado_em, atualizado_em)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'andamento', ?, ?)`;

    const { lastInsertRowid } = this.run(
      sql,
      sessao.projeto_id,
      sessao.movimento_id,
      sessao.video_id,
      sessao.pessoa_id,
      sessao.ini,
      sessao.fim,
      sessao.substitui,
      now,
      now,
    );
    return Number(lastInsertRowid);
  }

  /**
   * @param {number} ini
   * @param {number} fim
   * @param {number} substitui
   * @param {number} now
   * @param {number} id
   */
  atualizarTrecho(ini, fim, substitui, now, id) {
    const sql = `
      UPDATE sessoes
         SET ini = ?, fim = ?, substitui = ?, atualizado_em = ?
       WHERE id = ?`;

    return this.run(sql, ini, fim, substitui, now, id);
  }

  /**
   * Marca que a sessão teve atividade agora.
   * @param {number} now
   * @param {number} id
   */
  tocar(now, id) {
    const sql = `
      UPDATE sessoes
         SET atualizado_em = ?
       WHERE id = ?`;

    return this.run(sql, now, id);
  }

  /**
   * Salva a sessão; `salvo_em` guarda a primeira vez que foi salva.
   * @param {number} now
   * @param {number} id
   */
  marcarSalva(now, id) {
    const sql = `
      UPDATE sessoes
         SET status = 'salva', salvo_em = COALESCE(salvo_em, ?), atualizado_em = ?
       WHERE id = ?`;

    return this.run(sql, now, now, id);
  }

  /**
   * @param {number} now
   * @param {number} por
   * @param {number} id
   */
  marcarDescartada(now, por, id) {
    const sql = `
      UPDATE sessoes
         SET status = 'descartada', descartado_em = ?, descartado_por = ?, atualizado_em = ?
       WHERE id = ?`;

    return this.run(sql, now, por, now, id);
  }

  /**
   * @returns {number}
   * @param {number} projetoId
   */
  contarEmAndamento(projetoId) {
    const sql = `
      SELECT COUNT(*) n
        FROM sessoes
       WHERE projeto_id = ? AND status = 'andamento'`;

    const { n } = this.get(sql, projetoId);
    return n;
  }

  /**
   * @returns {{status: string, n: number}[]}
   * @param {number} projetoId
   */
  contarPorStatus(projetoId) {
    const sql = `
      SELECT status, COUNT(*) n
        FROM sessoes
       WHERE projeto_id = ?
       GROUP BY status`;

    return this.all(sql, projetoId);
  }

  /**
   * @returns {number}
   * @param {number} videoId
   */
  contarNaoDescartadasDoVideo(videoId) {
    const sql = `
      SELECT COUNT(*) n
        FROM sessoes
       WHERE video_id = ? AND status <> 'descartada'`;

    const { n } = this.get(sql, videoId);
    return n;
  }

  /**
   * Sessões salvas do movimento, menos a `exceto`.
   * @param {number} movimentoId
   * @param {number} exceto
   * @returns {Sessao[]}
   */
  outrasSalvasDoMovimento(movimentoId, exceto) {
    const sql = `
      SELECT id, video_id
        FROM sessoes
       WHERE movimento_id = ? AND status = 'salva' AND id <> ?`;

    return this.all(sql, movimentoId, exceto);
  }

  /**
   * Sessões em andamento do movimento (reservam o trecho).
   * @param {number} movimentoId
   * @returns {Rascunho[]}
   */
  rascunhosDoMovimento(movimentoId) {
    const sql = `
      SELECT s.id AS sessao_id, s.video_id, s.ini, s.fim, pe.nome AS pessoa, s.pessoa_id
        FROM sessoes s
        JOIN pessoas pe ON pe.id = s.pessoa_id
       WHERE s.movimento_id = ? AND s.status = 'andamento'`;

    return this.all(sql, movimentoId);
  }

  /** @param {number} projetoId */
  apagarDoProjeto(projetoId) {
    this.#apagarSessoesOnde('projeto_id = ?', projetoId);
  }

  /** @param {number} movimentoId */
  apagarDoMovimento(movimentoId) {
    this.#apagarSessoesOnde('movimento_id = ?', movimentoId);
  }

  /** @param {number} origemId */
  apagarDaOrigem(origemId) {
    this.#apagarSessoesOnde(
      'movimento_id IN (SELECT id FROM movimentos WHERE origem_id = ?)',
      origemId,
    );
  }

  /** @param {number} videoId */
  apagarDoVideo(videoId) {
    this.#apagarSessoesOnde('video_id = ?', videoId);
  }

  /**
   * Apaga as sessões que casam com `filtro`, levando junto presenças, contagens e coberturas
   * (as chaves estrangeiras exigem apagar os filhos primeiro).
   */
  #apagarSessoesOnde(filtro, valor) {
    const sessoes = `SELECT id FROM sessoes WHERE ${filtro}`;

    this.run(`DELETE FROM presencas WHERE sessao_id IN (${sessoes})`, valor);
    this.run(`DELETE FROM contagens WHERE sessao_id IN (${sessoes})`, valor);
    this.run(`DELETE FROM coberturas WHERE sessao_id IN (${sessoes})`, valor);
    this.run(`DELETE FROM sessoes WHERE ${filtro}`, valor);
  }
}
