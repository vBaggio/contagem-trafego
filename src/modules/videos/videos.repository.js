import { SqliteRepository } from '../../database/sqlite-repository.js';
import { toSqlValue } from '../../database/connection.js';

/** @typedef {import('../../types.js').Video} Video */

// Colunas de `info` (resultado de readVideoInfo, em lib/video-files.js) que viram colunas de `videos`.
// Valores ausentes viram NULL.
const valoresDaLeitura = info => [
  info.nome,
  info.tamanho,
  toSqlValue(info.duracao),
  toSqlValue(info.codec),
  toSqlValue(info.largura),
  toSqlValue(info.altura),
  toSqlValue(info.inicio_meta),
  toSqlValue(info.inicio_nome),
];

export class VideosRepository extends SqliteRepository {
  /**
   * @param {number|string} id
   * @returns {Video|undefined}
   */
  porId(id) {
    const sql = `
      SELECT *
        FROM videos
       WHERE id = ?`;

    return this.get(sql, Number(id));
  }

  /**
   * @param {number} projetoId
   * @returns {Video[]}
   */
  doProjeto(projetoId) {
    const sql = `
      SELECT *
        FROM videos
       WHERE projeto_id = ?`;

    return this.all(sql, projetoId);
  }

  /**
   * @param {number} projetoId
   * @param {string} caminho
   * @returns {Video|undefined}
   */
  porCaminho(projetoId, caminho) {
    const sql = `
      SELECT id, meta_utc
        FROM videos
       WHERE projeto_id = ? AND caminho = ?`;

    return this.get(sql, projetoId, caminho);
  }

  /**
   * Mesmo arquivo (nome + tamanho) que pode ter mudado de pasta.
   * @param {number} projetoId
   * @param {string} nome
   * @param {number} tamanho
   * @returns {Array<Pick<Video, 'id'|'meta_utc'|'caminho'>>}
   */
  porNomeETamanho(projetoId, nome, tamanho) {
    const sql = `
      SELECT id, meta_utc, caminho
        FROM videos
       WHERE projeto_id = ? AND nome = ? AND tamanho = ?`;

    return this.all(sql, projetoId, nome, tamanho);
  }

  /**
   * Atualiza um vídeo já cadastrado com uma nova leitura do arquivo.
   * @param {import('../../types.js').LeituraDeVideo} info
   * @param {string} caminho
   * @param {number|null} metaUtc
   * @param {number} id
   */
  atualizarLeitura(info, caminho, metaUtc, id) {
    const [nome, tamanho, ...demais] = valoresDaLeitura(info);

    const sql = `
      UPDATE videos
         SET nome = ?, caminho = ?, tamanho = ?, duracao = ?, codec = ?, largura = ?, altura = ?,
             inicio_meta = ?, inicio_nome = ?, meta_utc = ?
       WHERE id = ?`;

    return this.run(sql, nome, caminho, tamanho, ...demais, metaUtc, id);
  }

  /**
   * @param {number} projetoId
   * @param {import('../../types.js').LeituraDeVideo} info
   * @param {string} caminho
   * @param {number|null} metaUtc
   */
  inserir(projetoId, info, caminho, metaUtc) {
    const [nome, tamanho, ...demais] = valoresDaLeitura(info);

    const sql = `
      INSERT INTO videos (projeto_id, nome, caminho, tamanho, duracao, codec, largura, altura,
                          inicio_meta, inicio_nome, meta_utc)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;

    return this.run(sql, projetoId, nome, caminho, tamanho, ...demais, metaUtc);
  }

  /** @param {number|null} ms @param {number} id */
  definirInicioManual(ms, id) {
    const sql = `
      UPDATE videos
         SET inicio_manual = ?
       WHERE id = ?`;

    return this.run(sql, ms, id);
  }

  /** @param {number|null} metaUtc @param {number} id */
  definirMetaUtc(metaUtc, id) {
    const sql = `
      UPDATE videos
         SET meta_utc = ?
       WHERE id = ?`;

    return this.run(sql, metaUtc, id);
  }

  /** @param {string|null} problema @param {number} id */
  definirProblema(problema, id) {
    const sql = `
      UPDATE videos
         SET problema = ?
       WHERE id = ?`;

    return this.run(sql, problema, id);
  }

  /** @param {number} id */
  excluir(id) {
    const sql = `
      DELETE FROM videos
       WHERE id = ?`;

    return this.run(sql, id);
  }

  /** @param {number} projetoId */
  apagarDoProjeto(projetoId) {
    const sql = `
      DELETE FROM videos
       WHERE projeto_id = ?`;

    return this.run(sql, projetoId);
  }
}
