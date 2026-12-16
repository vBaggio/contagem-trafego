import { v } from '../../shared/db/conexao.js';

export function criarVideosRepository(db) {
  const porId = db.prepare('SELECT * FROM videos WHERE id = ?');
  const doProjeto = db.prepare('SELECT * FROM videos WHERE projeto_id = ?');
  const porCaminho = db.prepare('SELECT id, meta_utc FROM videos WHERE projeto_id = ? AND caminho = ?');
  const porNomeETamanho = db.prepare(
    'SELECT id, meta_utc, caminho FROM videos WHERE projeto_id = ? AND nome = ? AND tamanho = ?',
  );
  const atualizarLeitura = db.prepare(
    'UPDATE videos SET nome = ?, caminho = ?, tamanho = ?, duracao = ?, codec = ?, largura = ?, altura = ?, inicio_meta = ?, inicio_nome = ?, meta_utc = ? WHERE id = ?',
  );
  const inserir = db.prepare(
    'INSERT INTO videos (projeto_id, nome, caminho, tamanho, duracao, codec, largura, altura, inicio_meta, inicio_nome, meta_utc) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  );
  const definirInicioManual = db.prepare('UPDATE videos SET inicio_manual = ? WHERE id = ?');
  const definirMetaUtc = db.prepare('UPDATE videos SET meta_utc = ? WHERE id = ?');
  const definirProblema = db.prepare('UPDATE videos SET problema = ? WHERE id = ?');
  const excluir = db.prepare('DELETE FROM videos WHERE id = ?');
  const apagarDoProjeto = db.prepare('DELETE FROM videos WHERE projeto_id = ?');

  return {
    porId: id => porId.get(Number(id)),
    doProjeto: projetoId => doProjeto.all(projetoId),
    porCaminho: (projetoId, caminho) => porCaminho.get(projetoId, caminho),
    // mesmo arquivo (nome + tamanho) que pode ter mudado de pasta
    porNomeETamanho: (projetoId, nome, tamanho) => porNomeETamanho.all(projetoId, nome, tamanho),
    // `info` vem de lerVideo (shared/media/videos.js)
    atualizarLeitura: (info, caminho, metaUtc, id) =>
      atualizarLeitura.run(
        info.nome,
        caminho,
        info.tamanho,
        v(info.duracao),
        v(info.codec),
        v(info.largura),
        v(info.altura),
        v(info.inicio_meta),
        v(info.inicio_nome),
        metaUtc,
        id,
      ),
    inserir: (projetoId, info, caminho, metaUtc) =>
      inserir.run(
        projetoId,
        info.nome,
        caminho,
        info.tamanho,
        v(info.duracao),
        v(info.codec),
        v(info.largura),
        v(info.altura),
        v(info.inicio_meta),
        v(info.inicio_nome),
        metaUtc,
      ),
    definirInicioManual: (ms, id) => definirInicioManual.run(ms, id),
    definirMetaUtc: (val, id) => definirMetaUtc.run(val, id),
    definirProblema: (txt, id) => definirProblema.run(txt, id),
    excluir: id => excluir.run(id),
    apagarDoProjeto: projetoId => apagarDoProjeto.run(projetoId),
  };
}
