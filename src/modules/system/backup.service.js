import fs from 'node:fs';
import path from 'node:path';

import { COPIAS_MANTIDAS } from '../../config.js';
import { ConflictError, ForbiddenError } from '../../http/errors.js';

// contagem-2026-10-17-153045.db (hora local); o nome ordena do mais antigo para o mais novo
const NOME_COPIA = /^contagem-\d{4}-\d{2}-\d{2}-\d{6}\.db$/;

const doisDigitos = numero => String(numero).padStart(2, '0');

/** @param {Date} data */
function nomeDaCopia(data) {
  const dia = `${data.getFullYear()}-${doisDigitos(data.getMonth() + 1)}-${doisDigitos(data.getDate())}`;
  const hora = `${doisDigitos(data.getHours())}${doisDigitos(data.getMinutes())}${doisDigitos(data.getSeconds())}`;

  return `contagem-${dia}-${hora}.db`;
}

export class BackupService {
  /** @type {import('./backup.repository.js').BackupRepository} */
  #backupRepository;
  /** @type {string} */
  #pasta;
  /** @type {() => number} */
  #now;

  /**
   * @param {object} deps
   * @param {import('./backup.repository.js').BackupRepository} deps.backupRepository
   * @param {string} deps.pasta  onde as cópias ficam (criada na primeira cópia)
   * @param {() => number} deps.now
   */
  constructor({ backupRepository, pasta, now }) {
    this.#backupRepository = backupRepository;
    this.#pasta = pasta;
    this.#now = now;
  }

  /**
   * Faz uma cópia do banco e apaga as mais antigas, mantendo só COPIAS_MANTIDAS.
   * @param {{ local: boolean }} opcoes  só o próprio computador pode pedir
   * @returns {{ arquivo: string }}
   */
  copiar({ local }) {
    if (!local) {
      throw new ForbiddenError('A cópia de segurança só pode ser feita no computador do programa.');
    }

    fs.mkdirSync(this.#pasta, { recursive: true });

    const arquivo = path.join(this.#pasta, nomeDaCopia(new Date(this.#now())));
    if (fs.existsSync(arquivo)) {
      throw new ConflictError('Já foi feita uma cópia neste segundo. Tente de novo em instantes.');
    }

    this.#backupRepository.copiarPara(arquivo);
    this.#apagarAntigas();

    return { arquivo };
  }

  #apagarAntigas() {
    const copias = fs
      .readdirSync(this.#pasta)
      .filter(nome => NOME_COPIA.test(nome))
      .sort();

    for (const nome of copias.slice(0, Math.max(0, copias.length - COPIAS_MANTIDAS))) {
      fs.rmSync(path.join(this.#pasta, nome), { force: true });
    }
  }
}
