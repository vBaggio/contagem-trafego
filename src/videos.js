// Leitura de vídeos de uma pasta do servidor com ffprobe.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { horaDoNome } from '../public/js/faixas.js';

const EXTENSOES = /\.(mov|mp4|m4v)$/i;

function ffprobe(arquivo) {
  return new Promise((res, rej) => {
    execFile('ffprobe', ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', arquivo],
      { maxBuffer: 10 * 1024 * 1024, windowsHide: true },
      (erro, saida) => {
        if (erro) return rej(erro);
        try { res(JSON.parse(saida)); } catch (e) { rej(e); }
      });
  });
}

// Lê os dados de um vídeo: duração, codec, resolução e horário de criação (UTC)
export async function lerVideo(arquivo) {
  const stat = fs.statSync(arquivo);
  const info = { nome: path.basename(arquivo), caminho: arquivo, tamanho: stat.size, duracao: null, codec: null, largura: null, altura: null, inicio_meta: null, inicio_nome: horaDoNome(path.basename(arquivo)) };
  try {
    const p = await ffprobe(arquivo);
    const fmt = p.format || {};
    const vs = (p.streams || []).find(s => s.codec_type === 'video') || {};
    info.duracao = Number(fmt.duration || vs.duration) || null;
    info.codec = vs.codec_name || null;
    info.largura = vs.width || null;
    info.altura = vs.height || null;
    const criacao = (fmt.tags && fmt.tags.creation_time) || (vs.tags && vs.tags.creation_time);
    if (criacao) {
      const ms = Date.parse(criacao);
      const ano = new Date(ms).getUTCFullYear();
      if (isFinite(ms) && ano >= 2000 && ano <= 2100) info.inicio_meta = ms;
    }
  } catch (e) {
    info.erro = e.code === 'ENOENT'
      ? 'ffprobe não encontrado no servidor (instale o FFmpeg)'
      : 'não consegui ler os dados do vídeo';
  }
  return info;
}

export function listarPasta(pasta) {
  const st = fs.statSync(pasta);
  if (!st.isDirectory()) throw new Error('não é uma pasta');
  return fs.readdirSync(pasta)
    .filter(n => EXTENSOES.test(n))
    .map(n => path.join(pasta, n))
    .filter(c => fs.statSync(c).isFile())
    .sort((a, b) => a.localeCompare(b));
}
