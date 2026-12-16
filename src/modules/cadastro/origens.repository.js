export function criarOrigensRepository(db) {
  const porId = db.prepare('SELECT * FROM origens WHERE id = ?');
  const doProjeto = db.prepare('SELECT * FROM origens WHERE projeto_id = ?');
  const proximaOrdem = db.prepare('SELECT COALESCE(MAX(ordem), 0) + 1 AS o FROM origens WHERE projeto_id = ?');
  const inserir = db.prepare(
    'INSERT INTO origens (projeto_id, codigo, nome, tipo, ordem, criado_em) VALUES (?, ?, ?, ?, ?, ?)',
  );
  const atualizar = db.prepare('UPDATE origens SET codigo = ?, nome = ?, tipo = ? WHERE id = ?');
  const excluir = db.prepare('DELETE FROM origens WHERE id = ?');
  const apagarDoProjeto = db.prepare('DELETE FROM origens WHERE projeto_id = ?');

  return {
    porId: id => porId.get(Number(id)),
    doProjeto: projetoId => doProjeto.all(projetoId),
    proximaOrdem: projetoId => proximaOrdem.get(projetoId).o,
    inserir: (projetoId, codigo, nome, tipo, ordem, criadoEm) =>
      Number(inserir.run(projetoId, codigo, nome, tipo, ordem, criadoEm).lastInsertRowid),
    atualizar: (o, id) => atualizar.run(o.codigo, o.nome, o.tipo, id),
    excluir: id => excluir.run(id),
    apagarDoProjeto: projetoId => apagarDoProjeto.run(projetoId),
  };
}
