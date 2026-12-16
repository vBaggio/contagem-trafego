// Janela de navegador com uma sessão aberta (impede a mesma sessão em duas janelas e mostra quem está contando).
// `desde` = instante a partir do qual o sinal ainda vale (agora - PRESENCA_VALIDADE).
export function criarPresencasRepository(db) {
  const comSessao = `
      SELECT pr.janela, pr.sessao_id, pr.pessoa_id, pr.desde, pr.posicao, pe.nome AS pessoa,
             s.projeto_id, s.movimento_id, s.video_id, s.ini, s.fim, s.status,
             m.codigo, m.destino, m.nome, o.codigo AS origem_codigo, o.nome AS origem_nome, vi.nome AS video, pj.nome AS projeto,
             vi.inicio_manual, vi.inicio_meta, vi.inicio_nome, vi.meta_utc AS v_meta_utc, pj.fuso, pj.meta_utc AS p_meta_utc
        FROM presencas pr
        JOIN pessoas pe ON pe.id = pr.pessoa_id
        JOIN sessoes s ON s.id = pr.sessao_id
        JOIN movimentos m ON m.id = s.movimento_id
        JOIN origens o ON o.id = m.origem_id
        JOIN videos vi ON vi.id = s.video_id
        JOIN projetos pj ON pj.id = s.projeto_id
       WHERE pr.sinal_em >= ?`;
  const ativas = db.prepare(comSessao + ' ORDER BY pr.desde');
  const ativasDoProjeto = db.prepare(comSessao + ' AND s.projeto_id = ? ORDER BY pr.desde');
  const apagarVencidas = db.prepare('DELETE FROM presencas WHERE sinal_em < ?');
  const outraJanela = db.prepare(
    'SELECT pr.janela, pr.pessoa_id, pe.nome FROM presencas pr JOIN pessoas pe ON pe.id = pr.pessoa_id WHERE pr.sessao_id = ? AND pr.janela <> ?',
  );
  const daJanela = db.prepare('SELECT 1 FROM presencas WHERE janela = ? AND sessao_id = ?');
  const apagarOutrasJanelas = db.prepare('DELETE FROM presencas WHERE sessao_id = ? AND janela <> ?');
  const registrar = db.prepare(
    `INSERT INTO presencas (janela, sessao_id, pessoa_id, desde, sinal_em, posicao) VALUES (?, ?, ?, ?, ?, NULL)
     ON CONFLICT (janela) DO UPDATE SET sessao_id = excluded.sessao_id, sinal_em = excluded.sinal_em,
       desde = CASE WHEN presencas.sessao_id = excluded.sessao_id THEN presencas.desde ELSE excluded.desde END`,
  );
  const renovar = db.prepare('UPDATE presencas SET sinal_em = ?, posicao = ? WHERE janela = ? AND sinal_em >= ?');
  const liberar = db.prepare('DELETE FROM presencas WHERE janela = ?');
  const ativaDaSessao = db.prepare(
    'SELECT pr.janela, pr.pessoa_id, pe.nome AS pessoa FROM presencas pr JOIN pessoas pe ON pe.id = pr.pessoa_id WHERE pr.sessao_id = ? AND pr.sinal_em >= ?',
  );
  const janelaValida = db.prepare('SELECT 1 FROM presencas WHERE janela = ? AND sessao_id = ? AND sinal_em >= ?');
  const abertaPorPessoa = db.prepare('SELECT 1 FROM presencas WHERE sessao_id = ? AND pessoa_id = ? AND sinal_em >= ?');
  const abertaPorAlguem = db.prepare('SELECT 1 FROM presencas WHERE sessao_id = ? AND sinal_em >= ?');
  const apagarDaSessao = db.prepare('DELETE FROM presencas WHERE sessao_id = ?');
  const apagarDoProjeto = db.prepare(
    'DELETE FROM presencas WHERE sessao_id IN (SELECT id FROM sessoes WHERE projeto_id = ?)',
  );

  return {
    ativas: (desde, projetoId = null) =>
      projetoId == null ? ativas.all(desde) : ativasDoProjeto.all(desde, projetoId),
    apagarVencidas: limite => apagarVencidas.run(limite),
    outraJanela: (sessaoId, janela) => outraJanela.get(sessaoId, janela),
    daJanela: (janela, sessaoId) => !!daJanela.get(janela, sessaoId),
    apagarOutrasJanelas: (sessaoId, janela) => apagarOutrasJanelas.run(sessaoId, janela),
    registrar: (janela, sessaoId, pessoaId, agora) => registrar.run(janela, sessaoId, pessoaId, agora, agora),
    // devolve quantas janelas foram renovadas (0 = a presença já tinha vencido)
    renovar: (agora, posicao, janela, desde) => renovar.run(agora, posicao, janela, desde).changes,
    liberar: janela => liberar.run(janela),
    ativaDaSessao: (sessaoId, desde) => ativaDaSessao.get(sessaoId, desde),
    janelaValida: (janela, sessaoId, desde) => !!janelaValida.get(janela, sessaoId, desde),
    abertaPorPessoa: (sessaoId, pessoaId, desde) => !!abertaPorPessoa.get(sessaoId, pessoaId, desde),
    abertaPorAlguem: (sessaoId, desde) => !!abertaPorAlguem.get(sessaoId, desde),
    apagarDaSessao: sessaoId => apagarDaSessao.run(sessaoId),
    apagarDoProjeto: projetoId => apagarDoProjeto.run(projetoId),
  };
}
