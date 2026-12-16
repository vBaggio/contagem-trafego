// Registro de atividade ("fulano salvou a contagem…"), mostrado na visão geral e no painel do projeto.
import { v } from '../../shared/db/conexao.js';

export function criarEventosRepository(db) {
  const inserir = db.prepare('INSERT INTO eventos (projeto_id, pessoa_id, texto, criado_em) VALUES (?, ?, ?, ?)');
  const recentes = db.prepare(`
      SELECT e.texto, e.criado_em, pe.nome AS pessoa, pr.nome AS projeto, e.projeto_id
        FROM eventos e LEFT JOIN pessoas pe ON pe.id = e.pessoa_id LEFT JOIN projetos pr ON pr.id = e.projeto_id
       ORDER BY e.id DESC LIMIT ?`);
  const doProjeto = db.prepare(`
      SELECT e.texto, e.criado_em, pe.nome AS pessoa FROM eventos e LEFT JOIN pessoas pe ON pe.id = e.pessoa_id
       WHERE e.projeto_id = ? ORDER BY e.id DESC LIMIT ?`);
  const apagarDoProjeto = db.prepare('DELETE FROM eventos WHERE projeto_id = ?');

  return {
    registrar: (projetoId, pessoaId, texto, criadoEm) => inserir.run(v(projetoId), v(pessoaId), texto, criadoEm),
    recentes: limite => recentes.all(limite),
    doProjeto: (projetoId, limite) => doProjeto.all(projetoId, limite),
    apagarDoProjeto: projetoId => apagarDoProjeto.run(projetoId),
  };
}
