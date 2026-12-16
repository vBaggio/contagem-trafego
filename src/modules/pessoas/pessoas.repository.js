export function criarPessoasRepository(db) {
  const porId = db.prepare('SELECT id, nome FROM pessoas WHERE id = ?');
  const porNome = db.prepare('SELECT id, nome FROM pessoas WHERE nome = ?');
  const inserir = db.prepare('INSERT INTO pessoas (nome, criado_em, visto_em, ultimo_ip) VALUES (?, ?, ?, ?)');
  const tocar = db.prepare('UPDATE pessoas SET visto_em = ?, ultimo_ip = ? WHERE id = ?');
  const nomesPorId = db.prepare('SELECT nome FROM pessoas ORDER BY id');
  const online = db.prepare('SELECT id, nome, visto_em, ultimo_ip FROM pessoas WHERE visto_em >= ? ORDER BY nome');

  return {
    porId: id => porId.get(id),
    porNome: nome => porNome.get(nome),
    inserir: (nome, agora, ip) => Number(inserir.run(nome, agora, agora, ip).lastInsertRowid),
    tocar: (id, agora, ip) => tocar.run(agora, ip, id),
    nomesPorId: () => nomesPorId.all().map(p => p.nome),
    vistasDesde: desde => online.all(desde),
  };
}
