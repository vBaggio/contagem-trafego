// Cada item contado, no segundo `t` do vídeo da sessão. "Apagar" só marca (apagado_em): fica guardado para conferência.
export function criarContagensRepository(db) {
  const porId = db.prepare('SELECT * FROM contagens WHERE id = ?');
  const existe = db.prepare('SELECT 1 FROM contagens WHERE id = ?');
  const inserir = db.prepare(
    'INSERT INTO contagens (id, sessao_id, t, categoria, pessoa_id, ip, criado_em, estimado) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
  );
  const apagarUma = db.prepare(
    'UPDATE contagens SET apagado_em = ?, apagado_por = ?, apagado_motivo = ? WHERE id = ? AND apagado_em IS NULL',
  );
  const ativasDaSessao = db.prepare(
    'SELECT c.id, c.t, c.categoria, c.pessoa_id, pe.nome AS pessoa, c.criado_em, c.estimado FROM contagens c JOIN pessoas pe ON pe.id = c.pessoa_id WHERE c.sessao_id = ? AND c.apagado_em IS NULL ORDER BY c.criado_em',
  );
  const contarAtivasDaSessao = db.prepare(
    'SELECT COUNT(*) n FROM contagens WHERE sessao_id = ? AND apagado_em IS NULL',
  );
  const apagarDaSessao = db.prepare(
    'UPDATE contagens SET apagado_em = ?, apagado_por = ?, apagado_motivo = ? WHERE sessao_id = ? AND apagado_em IS NULL',
  );
  const apagarNoIntervalo = `UPDATE contagens SET apagado_em = ?, apagado_por = ?, apagado_motivo = ?
                              WHERE sessao_id = ? AND apagado_em IS NULL AND t >= ? AND t <= ?`;
  const apagarNoTrecho = db.prepare(apagarNoIntervalo);
  const apagarNoTrechoDaCategoria = db.prepare(apagarNoIntervalo + ' AND categoria = ?');
  const contarDaOrigem = db.prepare(`
      SELECT COUNT(*) n FROM contagens c JOIN sessoes s ON s.id = c.sessao_id JOIN movimentos m ON m.id = s.movimento_id
       WHERE m.origem_id = ? AND c.apagado_em IS NULL AND s.status <> 'descartada'`);
  const contarDoMovimento = db.prepare(`
      SELECT COUNT(*) n FROM contagens c JOIN sessoes s ON s.id = c.sessao_id
       WHERE s.movimento_id = ? AND c.apagado_em IS NULL AND s.status <> 'descartada'`);
  const ultimaDoProjeto = db.prepare(
    'SELECT MAX(c.criado_em) u FROM contagens c JOIN sessoes s ON s.id = c.sessao_id WHERE s.projeto_id = ?',
  );
  const temposSalvosDoMovimento = db.prepare(`
      SELECT s.video_id, c.t FROM contagens c JOIN sessoes s ON s.id = c.sessao_id
       WHERE s.movimento_id = ? AND s.status = 'salva' AND c.apagado_em IS NULL`);
  // Só o que foi salvo vale nos relatórios
  const salvasDoProjeto = db.prepare(`
      SELECT s.movimento_id, s.video_id, s.id AS sessao_id, c.t, c.categoria, pe.nome AS pessoa
        FROM contagens c
        JOIN sessoes s ON s.id = c.sessao_id
        JOIN pessoas pe ON pe.id = c.pessoa_id
       WHERE s.projeto_id = ? AND s.status = 'salva' AND c.apagado_em IS NULL`);

  return {
    porId: id => porId.get(String(id)),
    existe: id => !!existe.get(id),
    inserir: (c, criadoEm) => inserir.run(c.id, c.sessao_id, c.t, c.categoria, c.pessoa_id, c.ip, criadoEm, c.estimado),
    apagarUma: (agora, por, motivo, id) => apagarUma.run(agora, por, motivo, id),
    ativasDaSessao: sessaoId => ativasDaSessao.all(sessaoId),
    contarAtivasDaSessao: sessaoId => contarAtivasDaSessao.get(sessaoId).n,
    // devolvem quantos itens foram apagados
    apagarDaSessao: (agora, por, motivo, sessaoId) => apagarDaSessao.run(agora, por, motivo, sessaoId).changes,
    apagarNoTrecho: ({ agora, por, motivo, sessaoId, de, ate, categoria }) =>
      (categoria
        ? apagarNoTrechoDaCategoria.run(agora, por, motivo, sessaoId, de, ate, categoria)
        : apagarNoTrecho.run(agora, por, motivo, sessaoId, de, ate)
      ).changes,
    contarDaOrigem: origemId => contarDaOrigem.get(origemId).n,
    contarDoMovimento: movimentoId => contarDoMovimento.get(movimentoId).n,
    ultimaDoProjeto: projetoId => ultimaDoProjeto.get(projetoId).u,
    temposSalvosDoMovimento: movimentoId => temposSalvosDoMovimento.all(movimentoId),
    salvasDoProjeto: projetoId => salvasDoProjeto.all(projetoId),
  };
}
