// Trechos do vídeo da sessão já assistidos/contados (segundos no vídeo).
export function criarCoberturasRepository(db) {
  const doSessao = db.prepare('SELECT ini, fim FROM coberturas WHERE sessao_id = ?');
  const doSessaoOrdenadas = db.prepare('SELECT ini, fim FROM coberturas WHERE sessao_id = ? ORDER BY ini');
  const apagarDaSessao = db.prepare('DELETE FROM coberturas WHERE sessao_id = ?');
  const inserir = db.prepare('INSERT INTO coberturas (sessao_id, ini, fim) VALUES (?, ?, ?)');
  const doMovimento = db.prepare(`
      SELECT co.ini, co.fim, s.id AS sessao_id, s.video_id, s.status, pe.nome AS pessoa
        FROM coberturas co
        JOIN sessoes s ON s.id = co.sessao_id
        JOIN pessoas pe ON pe.id = s.pessoa_id
       WHERE s.movimento_id = ?`);
  const salvasDoProjeto = db.prepare(`
      SELECT s.movimento_id, s.video_id, s.id AS sessao_id, s.substitui, co.ini, co.fim, pe.nome AS pessoa
        FROM coberturas co
        JOIN sessoes s ON s.id = co.sessao_id
        JOIN pessoas pe ON pe.id = s.pessoa_id
       WHERE s.projeto_id = ? AND s.status = 'salva'`);

  return {
    doSessao: sessaoId => doSessao.all(sessaoId),
    doSessaoOrdenadas: sessaoId => doSessaoOrdenadas.all(sessaoId),
    apagarDaSessao: sessaoId => apagarDaSessao.run(sessaoId),
    inserir: (sessaoId, ini, fim) => inserir.run(sessaoId, ini, fim),
    // Trechos de todas as sessões do movimento (qualquer status), para a ocupação
    doMovimento: movimentoId => doMovimento.all(movimentoId),
    salvasDoProjeto: projetoId => salvasDoProjeto.all(projetoId),
  };
}
