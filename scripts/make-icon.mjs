// Gera assets/icone.ico e public/favicon.ico a partir de public/img/icone.svg.
//
// Uso: node scripts/make-icon.mjs
// Requer, no PATH ou no local padrão, o Microsoft Edge (rasteriza o SVG com fundo transparente)
// e o ffmpeg (reduz o PNG para cada tamanho). Nada é instalado: os .ico gerados ficam versionados,
// então só é preciso rodar de novo quando o SVG mudar.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SVG = path.join(ROOT, 'public', 'img', 'icone.svg');
const BASE = 512;

const ICONES = [
  { arquivo: path.join(ROOT, 'assets', 'icone.ico'), tamanhos: [16, 24, 32, 48, 64, 128, 256] },
  { arquivo: path.join(ROOT, 'public', 'favicon.ico'), tamanhos: [16, 32, 48] },
];

const EDGES = [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
];

const esperar = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

/** Rasteriza o SVG em BASE×BASE com fundo transparente, usando o Edge sem janela. */
function rasterizar(destino, temp) {
  const edge = EDGES.find(fs.existsSync);
  if (!edge) throw new Error('Microsoft Edge não encontrado');

  const html = path.join(temp, 'icone.html');
  const img = `<img src="${pathToFileURL(SVG)}" style="width:${BASE}px;height:${BASE}px;display:block">`;
  fs.writeFileSync(
    html,
    `<html><body style="margin:0;background:transparent">${img}</body></html>`,
  );

  // Perfil temporário: sem ele o Edge se junta a uma janela já aberta e não gera a imagem
  execFileSync(
    edge,
    [
      '--headless',
      '--user-data-dir=' + path.join(temp, 'perfil'),
      '--disable-gpu',
      '--hide-scrollbars',
      '--default-background-color=00000000',
      `--window-size=${BASE},${BASE}`,
      `--screenshot=${destino}`,
      pathToFileURL(html).href,
    ],
    { timeout: 30000 },
  );

  // O Edge pode devolver o controle antes de gravar o arquivo
  const limite = Date.now() + 20000;
  while (!fs.existsSync(destino) && Date.now() < limite) esperar(200);
  if (!fs.existsSync(destino)) throw new Error('O Edge não gerou a imagem');
  esperar(300);
}

/** Reduz o PNG base para tamanho×tamanho (filtro Lanczos, mantém a transparência). */
function reduzir(origem, tamanho, destino) {
  const filtro = `scale=${tamanho}:${tamanho}:flags=lanczos,format=rgba`;
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', origem, '-vf', filtro, destino]);
}

/**
 * Monta um .ico com uma entrada PNG por tamanho (aceito desde o Windows Vista).
 * @param {{tamanho: number, png: Buffer}[]} imagens
 */
function montarIco(imagens) {
  const cabecalho = Buffer.alloc(6);
  cabecalho.writeUInt16LE(1, 2); // tipo: ícone
  cabecalho.writeUInt16LE(imagens.length, 4);

  const diretorio = Buffer.alloc(16 * imagens.length);
  let deslocamento = cabecalho.length + diretorio.length;

  imagens.forEach(({ tamanho, png }, i) => {
    const entrada = i * 16;
    diretorio.writeUInt8(tamanho >= 256 ? 0 : tamanho, entrada); // largura (0 = 256)
    diretorio.writeUInt8(tamanho >= 256 ? 0 : tamanho, entrada + 1); // altura
    diretorio.writeUInt16LE(1, entrada + 4); // planos
    diretorio.writeUInt16LE(32, entrada + 6); // bits por pixel
    diretorio.writeUInt32LE(png.length, entrada + 8);
    diretorio.writeUInt32LE(deslocamento, entrada + 12);
    deslocamento += png.length;
  });

  return Buffer.concat([cabecalho, diretorio, ...imagens.map(i => i.png)]);
}

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'contagem-icone-'));

try {
  const base = path.join(temp, 'base.png');
  rasterizar(base, temp);

  for (const { arquivo, tamanhos } of ICONES) {
    const imagens = tamanhos.map(tamanho => {
      const png = path.join(temp, `${tamanho}.png`);
      reduzir(base, tamanho, png);

      return { tamanho, png: fs.readFileSync(png) };
    });

    fs.mkdirSync(path.dirname(arquivo), { recursive: true });
    fs.writeFileSync(arquivo, montarIco(imagens));
    console.log(`${path.relative(ROOT, arquivo)}: ${tamanhos.join(', ')}`);
  }
} finally {
  fs.rmSync(temp, { recursive: true, force: true });
}
