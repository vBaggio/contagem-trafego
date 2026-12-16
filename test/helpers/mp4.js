// Gera arquivos MP4/MOV mínimos (só os cabeçalhos que src/mp4.js lê) para os testes.
import fs from 'node:fs';

export const SEG_1904_1970 = 2082844800;

const u16 = n => {
  const b = Buffer.alloc(2);
  b.writeUInt16BE(n);
  return b;
};
const u32 = n => {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n);
  return b;
};
const u64 = n => {
  const b = Buffer.alloc(8);
  b.writeBigUInt64BE(BigInt(n));
  return b;
};

// Átomo: tamanho (4 ou 16 bytes de cabeçalho com tamanho de 64 bits) + tipo + conteúdo
export function atomo(tipo, ...partes) {
  const corpo = Buffer.concat(partes);
  return Buffer.concat([u32(8 + corpo.length), Buffer.from(tipo, 'latin1'), corpo]);
}
export function atomo64(tipo, ...partes) {
  const corpo = Buffer.concat(partes);
  return Buffer.concat([u32(1), Buffer.from(tipo, 'latin1'), u64(16 + corpo.length), corpo]);
}

// mvhd/mdhd: versão 0 (campos de 32 bits) ou 1 (64 bits)
function cabTempo(tipo, { versao, criacaoSeg, escala, duracaoUnid }) {
  if (versao === 1) {
    return atomo(
      tipo,
      Buffer.from([1, 0, 0, 0]),
      u64(criacaoSeg),
      u64(criacaoSeg),
      u32(escala),
      u64(duracaoUnid),
      Buffer.alloc(80),
    );
  }
  return atomo(
    tipo,
    Buffer.from([0, 0, 0, 0]),
    u32(criacaoSeg),
    u32(criacaoSeg),
    u32(escala),
    u32(duracaoUnid),
    Buffer.alloc(80),
  );
}

function stsd(formato, largura, altura) {
  const entrada = Buffer.concat([
    u32(86),
    Buffer.from(formato, 'latin1'),
    Buffer.alloc(6),
    u16(1),
    Buffer.alloc(16),
    u16(largura),
    u16(altura),
    Buffer.alloc(46),
  ]);
  return atomo('stsd', Buffer.from([0, 0, 0, 0]), u32(1), entrada);
}

// Opções:
//   duracao (s), escala (padrão 1000), criacao (ms desde 1970, "como gravado"), contarDe1904 (padrão true)
//   versao (0|1), formato ('avc1', 'hvc1'…), largura, altura, moovNoFim (padrão true), tamanho64 (usa átomo de 64 bits no moov)
//   semMoov (arquivo sem índice), trilhaAntes (coloca uma trilha de áudio antes da de vídeo)
export function criarMp4({
  duracao = 10,
  escala = 1000,
  criacao = null,
  contarDe1904 = true,
  versao = 0,
  formato = 'avc1',
  largura = 1920,
  altura = 1080,
  moovNoFim = true,
  tamanho64 = false,
  semMoov = false,
  trilhaAntes = false,
  bytesMdat = 64,
} = {}) {
  const ftyp = atomo(
    'ftyp',
    Buffer.from('isom', 'latin1'),
    u32(512),
    Buffer.from('isomiso2mp41', 'latin1'),
  );
  const mdat = atomo('mdat', Buffer.alloc(bytesMdat, 7));
  if (semMoov) return Buffer.concat([ftyp, mdat]);
  const criacaoSeg =
    criacao == null ? 0 : Math.round(criacao / 1000) + (contarDe1904 ? SEG_1904_1970 : 0);
  const t = { versao, criacaoSeg, escala, duracaoUnid: Math.round(duracao * escala) };
  const trilha = (tipo, fmt) =>
    atomo(
      'trak',
      atomo(
        'mdia',
        cabTempo('mdhd', t),
        atomo('hdlr', Buffer.alloc(8), Buffer.from(tipo, 'latin1'), Buffer.alloc(13)),
        atomo(
          'minf',
          atomo('stbl', fmt ? stsd(fmt, largura, altura) : atomo('stts', Buffer.alloc(8))),
        ),
      ),
    );
  const filhos = [cabTempo('mvhd', t)];
  if (trilhaAntes) filhos.push(trilha('soun', null));
  filhos.push(trilha('vide', formato));
  const moov = (tamanho64 ? atomo64 : atomo)('moov', ...filhos);
  return Buffer.concat(moovNoFim ? [ftyp, mdat, moov] : [ftyp, moov, mdat]);
}

// Grava o arquivo (e define o tamanho único pelo conteúdo) e devolve o caminho
export function gravarMp4(pasta, nome, opcoes) {
  const caminho = pasta + '/' + nome;
  fs.writeFileSync(caminho, criarMp4(opcoes));
  return caminho;
}
