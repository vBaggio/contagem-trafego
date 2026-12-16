import { v } from '../../shared/db/conexao.js';

export function criarProjetosRepository(db) {
  const porId = db.prepare('SELECT * FROM projetos WHERE id = ?');
  const idsParaVisaoGeral = db.prepare('SELECT id FROM projetos ORDER BY encerrado, criado_em DESC');
  const inserir = db.prepare(
    'INSERT INTO projetos (nome, local, obs, pasta_videos, criado_em, criado_por) VALUES (?, ?, ?, ?, ?, ?)',
  );
  const atualizar = db.prepare(
    'UPDATE projetos SET nome = ?, local = ?, obs = ?, pasta_videos = ?, fuso = ?, meta_utc = ?, bloco_min = ?, encerrado = ?, data = ?, hora_ini = ?, hora_fim = ?, duracao_min = ?, faixa_base = ? WHERE id = ?',
  );
  const definirPasta = db.prepare('UPDATE projetos SET pasta_videos = ? WHERE id = ?');
  const excluir = db.prepare('DELETE FROM projetos WHERE id = ?');

  return {
    porId: id => porId.get(Number(id)),
    ids: () => idsParaVisaoGeral.all().map(({ id }) => id),
    inserir: (p, criadoEm, criadoPor) =>
      Number(inserir.run(p.nome, p.local, p.obs, p.pasta_videos, criadoEm, criadoPor).lastInsertRowid),
    atualizar: (n, id) =>
      atualizar.run(
        n.nome,
        v(n.local),
        v(n.obs),
        v(n.pasta_videos),
        n.fuso,
        n.meta_utc,
        n.bloco_min,
        n.encerrado,
        v(n.data),
        v(n.hora_ini),
        v(n.hora_fim),
        v(n.duracao_min),
        n.faixa_base,
        id,
      ),
    definirPasta: (pasta, id) => definirPasta.run(pasta, id),
    excluir: id => excluir.run(id),
  };
}
