import { SqliteRepository } from '../../database/sqlite-repository.js';

export class PessoasRepository extends SqliteRepository {
  /** @param {number} id @returns {{id: number, nome: string} | undefined} */
  porId(id) {
    const sql = `
      SELECT id, nome
        FROM pessoas
       WHERE id = ?`;

    return this.get(sql, id);
  }

  /**
   * Quando e de onde a pessoa foi vista pela última vez.
   * @param {number} id
   * @returns {{ visto_em: number|null, ultimo_ip: string|null }|undefined}
   */
  vistaPor(id) {
    const sql = `
      SELECT visto_em, ultimo_ip
        FROM pessoas
       WHERE id = ?`;

    return /** @type {any} */ (this.get(sql, id));
  }

  /** @param {string} nome @returns {{id: number, nome: string} | undefined} */
  porNome(nome) {
    const sql = `
      SELECT id, nome
        FROM pessoas
       WHERE nome = ?`;

    return this.get(sql, nome);
  }

  /**
   * Cadastra a pessoa já como vista agora; devolve o id novo.
   * @param {string} nome
   * @param {number} now
   * @param {string} ip
   */
  inserir(nome, now, ip) {
    const sql = `
      INSERT INTO pessoas (nome, criado_em, visto_em, ultimo_ip)
      VALUES (?, ?, ?, ?)`;

    const { lastInsertRowid } = this.run(sql, nome, now, now, ip);
    return Number(lastInsertRowid);
  }

  /**
   * Marca que a pessoa foi vista agora, naquele IP.
   * @param {number} id
   * @param {number} now
   * @param {string} ip
   */
  tocar(id, now, ip) {
    const sql = `
      UPDATE pessoas
         SET visto_em = ?, ultimo_ip = ?
       WHERE id = ?`;

    return this.run(sql, now, ip, id);
  }

  /** Nomes na ordem de cadastro. @returns {string[]} */
  nomesPorId() {
    const sql = `
      SELECT nome
        FROM pessoas
       ORDER BY id`;
    const pessoas = this.all(sql);

    return pessoas.map(pessoa => pessoa.nome);
  }

  /**
   * Quem foi visto de `desde` (ms) em diante.
   * @param {number} desde
   * @returns {Array<{ id: number, nome: string }>}
   */
  vistasDesde(desde) {
    const sql = `
      SELECT id, nome, visto_em, ultimo_ip
        FROM pessoas
       WHERE visto_em >= ?
       ORDER BY nome`;

    return this.all(sql, desde);
  }
}
