// Sessão de contagem (rascunho "andamento", "salva" ou "descartada"). Cada sessão é de um movimento, um vídeo e uma pessoa.
export function criarSessoesRepository(db) {
  const porId = db.prepare(
    'SELECT s.*, pe.nome AS pessoa FROM sessoes s JOIN pessoas pe ON pe.id = s.pessoa_id WHERE s.id = ?',
  );
  const doProjeto = db.prepare(`
      SELECT s.*, pe.nome AS pessoa, m.codigo, m.destino, m.nome, m.tipo, o.codigo AS origem_codigo, o.nome AS origem_nome,
             (SELECT COUNT(*) FROM contagens c WHERE c.sessao_id = s.id AND c.apagado_em IS NULL) AS contagens,
             (SELECT COALESCE(SUM(fim - ini), 0) FROM coberturas co WHERE co.sessao_id = s.id) AS segundos,
             (SELECT MAX(sinal_em) FROM presencas pr WHERE pr.sessao_id = s.id) AS sinal_em
        FROM sessoes s
        JOIN pessoas pe ON pe.id = s.pessoa_id
        JOIN movimentos m ON m.id = s.movimento_id
        JOIN origens o ON o.id = m.origem_id
       WHERE s.projeto_id = ?
       ORDER BY CASE s.status WHEN 'andamento' THEN 0 WHEN 'salva' THEN 1 ELSE 2 END, s.atualizado_em DESC`);
  const inserir = db.prepare(
    `INSERT INTO sessoes (projeto_id, movimento_id, video_id, pessoa_id, ini, fim, substitui, status, criado_em, atualizado_em)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'andamento', ?, ?)`,
  );
  const atualizarTrecho = db.prepare(
    'UPDATE sessoes SET ini = ?, fim = ?, substitui = ?, atualizado_em = ? WHERE id = ?',
  );
  const tocar = db.prepare('UPDATE sessoes SET atualizado_em = ? WHERE id = ?');
  const marcarSalva = db.prepare(
    "UPDATE sessoes SET status = 'salva', salvo_em = COALESCE(salvo_em, ?), atualizado_em = ? WHERE id = ?",
  );
  const marcarDescartada = db.prepare(
    "UPDATE sessoes SET status = 'descartada', descartado_em = ?, descartado_por = ?, atualizado_em = ? WHERE id = ?",
  );
  const contarEmAndamento = db.prepare("SELECT COUNT(*) n FROM sessoes WHERE projeto_id = ? AND status = 'andamento'");
  const contarPorStatus = db.prepare('SELECT status, COUNT(*) n FROM sessoes WHERE projeto_id = ? GROUP BY status');
  const contarNaoDescartadasDoVideo = db.prepare(
    "SELECT COUNT(*) n FROM sessoes WHERE video_id = ? AND status <> 'descartada'",
  );
  const outrasSalvasDoMovimento = db.prepare(
    "SELECT id, video_id FROM sessoes WHERE movimento_id = ? AND status = 'salva' AND id <> ?",
  );
  const rascunhosDoMovimento = db.prepare(`
      SELECT s.id AS sessao_id, s.video_id, s.ini, s.fim, pe.nome AS pessoa, s.pessoa_id
        FROM sessoes s JOIN pessoas pe ON pe.id = s.pessoa_id
       WHERE s.movimento_id = ? AND s.status = 'andamento'`);

  // Apagar sessões leva junto presenças, contagens e coberturas (filhos primeiro).
  // `filtro` escolhe quais sessões: por projeto, movimento, origem ou vídeo.
  function apagadorPor(filtro) {
    const sess = `SELECT id FROM sessoes WHERE ${filtro}`;
    const stmts = [
      db.prepare(`DELETE FROM presencas WHERE sessao_id IN (${sess})`),
      db.prepare(`DELETE FROM contagens WHERE sessao_id IN (${sess})`),
      db.prepare(`DELETE FROM coberturas WHERE sessao_id IN (${sess})`),
      db.prepare(`DELETE FROM sessoes WHERE ${filtro}`),
    ];
    return param => {
      for (const s of stmts) s.run(param);
    };
  }
  const apagarDoProjeto = apagadorPor('projeto_id = ?');
  const apagarDoMovimento = apagadorPor('movimento_id = ?');
  const apagarDaOrigem = apagadorPor('movimento_id IN (SELECT id FROM movimentos WHERE origem_id = ?)');
  const apagarDoVideo = apagadorPor('video_id = ?');

  return {
    porId: id => porId.get(Number(id)),
    doProjeto: projetoId => doProjeto.all(projetoId),
    inserir: (s, agora) =>
      Number(
        inserir.run(s.projeto_id, s.movimento_id, s.video_id, s.pessoa_id, s.ini, s.fim, s.substitui, agora, agora)
          .lastInsertRowid,
      ),
    atualizarTrecho: (ini, fim, substitui, agora, id) => atualizarTrecho.run(ini, fim, substitui, agora, id),
    tocar: (agora, id) => tocar.run(agora, id),
    marcarSalva: (agora, id) => marcarSalva.run(agora, agora, id),
    marcarDescartada: (agora, por, id) => marcarDescartada.run(agora, por, agora, id),
    contarEmAndamento: projetoId => contarEmAndamento.get(projetoId).n,
    contarPorStatus: projetoId => contarPorStatus.all(projetoId),
    contarNaoDescartadasDoVideo: videoId => contarNaoDescartadasDoVideo.get(videoId).n,
    outrasSalvasDoMovimento: (movimentoId, exceto) => outrasSalvasDoMovimento.all(movimentoId, exceto),
    rascunhosDoMovimento: movimentoId => rascunhosDoMovimento.all(movimentoId),
    apagarDoProjeto,
    apagarDoMovimento,
    apagarDaOrigem,
    apagarDoVideo,
  };
}
