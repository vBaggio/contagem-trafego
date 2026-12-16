// Movimento = origem → destino. Todas as leituras trazem o código e o nome da origem junto.
export function criarMovimentosRepository(db) {
  const comOrigem = `SELECT m.*, o.codigo AS origem_codigo, o.nome AS origem_nome
                       FROM movimentos m JOIN origens o ON o.id = m.origem_id`;
  const porId = db.prepare(comOrigem + ' WHERE m.id = ?');
  const doProjetoComSessoes = db.prepare(`
      SELECT m.*, o.codigo AS origem_codigo, o.nome AS origem_nome,
             (SELECT COUNT(*) FROM sessoes s WHERE s.movimento_id = m.id AND s.status <> 'descartada') AS sessoes
        FROM movimentos m JOIN origens o ON o.id = m.origem_id
       WHERE m.projeto_id = ?`);
  const doProjeto = db.prepare(comOrigem + ' WHERE m.projeto_id = ?');
  const existeDestino = db.prepare('SELECT 1 FROM movimentos WHERE origem_id = ? AND destino = ?');
  const existeDestinoDeOutro = db.prepare('SELECT 1 FROM movimentos WHERE origem_id = ? AND destino = ? AND id <> ?');
  const proximaOrdem = db.prepare('SELECT COALESCE(MAX(ordem), 0) + 1 AS o FROM movimentos WHERE origem_id = ?');
  const inserir = db.prepare(
    'INSERT INTO movimentos (projeto_id, origem_id, codigo, destino, nome, tipo, ordem, criado_em) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
  );
  const atualizar = db.prepare('UPDATE movimentos SET codigo = ?, destino = ?, nome = ? WHERE id = ?');
  // o código de cada movimento acompanha o número da origem (ex.: 1A → 3A)
  const acompanharOrigem = db.prepare('UPDATE movimentos SET tipo = ?, codigo = ? || destino WHERE origem_id = ?');
  const excluir = db.prepare('DELETE FROM movimentos WHERE id = ?');
  const excluirDaOrigem = db.prepare('DELETE FROM movimentos WHERE origem_id = ?');
  const apagarDoProjeto = db.prepare('DELETE FROM movimentos WHERE projeto_id = ?');

  return {
    porId: id => porId.get(Number(id)),
    doProjetoComSessoes: projetoId => doProjetoComSessoes.all(projetoId),
    doProjeto: projetoId => doProjeto.all(projetoId),
    existeDestino: (origemId, destino) => !!existeDestino.get(origemId, destino),
    existeDestinoDeOutro: (origemId, destino, id) => !!existeDestinoDeOutro.get(origemId, destino, id),
    proximaOrdem: origemId => proximaOrdem.get(origemId).o,
    inserir: (m, criadoEm) =>
      Number(
        inserir.run(m.projeto_id, m.origem_id, m.codigo, m.destino, m.nome, m.tipo, m.ordem, criadoEm).lastInsertRowid,
      ),
    atualizar: (m, id) => atualizar.run(m.codigo, m.destino, m.nome, id),
    acompanharOrigem: (tipo, codigo, origemId) => acompanharOrigem.run(tipo, codigo, origemId),
    excluir: id => excluir.run(id),
    excluirDaOrigem: origemId => excluirDaOrigem.run(origemId),
    apagarDoProjeto: projetoId => apagarDoProjeto.run(projetoId),
  };
}
