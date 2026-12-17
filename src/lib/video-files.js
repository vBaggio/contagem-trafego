// Leitura de vídeos de uma pasta do servidor (dados lidos direto do arquivo, ver mp4.js).
import fs from 'node:fs';
import path from 'node:path';
import { horaDoNome } from '../domain/faixas.js';
import { readMp4Metadata } from './mp4.js';

const EXTENSOES = /\.(mov|mp4|m4v)$/i;

// Lê os dados de um vídeo: duração, codec, resolução e horário de criação gravado no arquivo
/**
 * @param {string} arquivo
 * @returns {Promise<import('../types.js').LeituraDeVideo & { caminho: string }>}
 */
export async function readVideoInfo(arquivo) {
  const stat = fs.statSync(arquivo);
  const info = {
    nome: path.basename(arquivo),
    caminho: arquivo,
    tamanho: stat.size,
    duracao: null,
    codec: null,
    largura: null,
    altura: null,
    inicio_meta: null,
    inicio_nome: horaDoNome(path.basename(arquivo)),
  };

  try {
    const m = readMp4Metadata(arquivo);
    info.duracao = m.duracao;
    info.codec = m.codec;
    info.largura = m.largura;
    info.altura = m.altura;

    // Horário de criação fora de 2000–2100 é lixo (relógio da câmera zerado): ignora
    if (m.criacao != null) {
      const ano = new Date(m.criacao).getUTCFullYear();
      if (ano >= 2000 && ano <= 2100) info.inicio_meta = m.criacao;
    }
  } catch (e) {
    info.erro = /moov/.test(e.message) ? e.message : 'não consegui ler os dados do vídeo';
  }

  return info;
}

// Arquivos de vídeo de uma pasta, em ordem alfabética (lança erro se não for uma pasta)
/**
 * @param {string} pasta
 * @returns {string[]}
 */
export function listVideoFiles(pasta) {
  const status = fs.statSync(pasta);
  if (!status.isDirectory()) throw new Error('não é uma pasta');

  return fs
    .readdirSync(pasta)
    .filter(n => EXTENSOES.test(n))
    .map(n => path.join(pasta, n))
    .filter(c => fs.statSync(c).isFile())
    .sort((a, b) => a.localeCompare(b));
}
