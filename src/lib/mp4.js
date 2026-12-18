// Leitura dos dados de vídeos MP4/MOV direto do arquivo, sem ffprobe.
//
// Um MP4/MOV é uma árvore de "átomos" (tamanho + tipo + conteúdo). Os dados que
// interessam ficam no átomo moov (que pode estar no fim de um arquivo de vários GB):
//   moov/mvhd                 duração total e horário de criação
//   moov/trak/mdia/hdlr       tipo da trilha (vide = vídeo)
//   moov/trak/mdia/mdhd       duração e horário de criação da trilha
//   moov/trak/mdia/minf/stbl/stsd   codec, largura e altura
// Só os cabeçalhos são lidos: as tabelas grandes (stco, stsz…) e o vídeo em si são pulados.
import fs from 'node:fs';

const CONTEINERES = new Set(['moov', 'trak', 'mdia', 'minf', 'stbl', 'mvex']);
const SEG_1904_1970 = 2082844800; // segundos entre 01/01/1904 (início do relógio do MP4) e 01/01/1970

const CODECS = {
  avc1: 'h264',
  avc3: 'h264',
  hvc1: 'hevc',
  hev1: 'hevc',
  dvh1: 'hevc',
  dvhe: 'hevc',
  av01: 'av1',
  vp09: 'vp9',
  mp4v: 'mpeg4',
  apch: 'prores',
  apcn: 'prores',
  apcs: 'prores',
  apco: 'prores',
  ap4h: 'prores',
};

function ler(fd, pos, tam) {
  const b = Buffer.alloc(tam);
  const n = fs.readSync(fd, b, 0, tam, pos);
  return n === tam ? b : b.subarray(0, n);
}

// Percorre os átomos entre [inicio, fim) chamando visitar(tipo, iniConteudo, fimAtomo)
function percorrer(fd, inicio, fim, visitar) {
  let pos = inicio;
  while (pos + 8 <= fim) {
    const cab = ler(fd, pos, 16);
    if (cab.length < 8) break;
    let tam = cab.readUInt32BE(0);
    const tipo = cab.toString('latin1', 4, 8);
    let hdr = 8;
    if (tam === 1) {
      // tamanho de 64 bits (átomos maiores que 4 GB)
      if (cab.length < 16) break;
      tam = Number(cab.readBigUInt64BE(8));
      hdr = 16;
    } else if (tam === 0) {
      tam = fim - pos; // vai até o fim
    }
    if (tam < hdr) break;

    visitar(tipo, pos + hdr, Math.min(pos + tam, fim));
    pos += tam;
  }
}

// mvhd e mdhd têm o mesmo começo: versão, criação, modificação, escala de tempo, duração
function lerTempos(b) {
  if (b[0] === 1)
    return {
      criacao: Number(b.readBigUInt64BE(4)),
      escala: b.readUInt32BE(20),
      duracao: Number(b.readBigUInt64BE(24)),
    };
  return { criacao: b.readUInt32BE(4), escala: b.readUInt32BE(12), duracao: b.readUInt32BE(16) };
}

// Mesmo critério do FFmpeg: o normal é contar a partir de 1904; valores menores já estão contados a partir de 1970
function criacaoEmMs(seg) {
  if (!seg) return null;
  return (seg >= SEG_1904_1970 ? seg - SEG_1904_1970 : seg) * 1000;
}

// Codec (4 letras) e, se houver espaço, resolução da primeira entrada de descrição da trilha (stsd)
function lerFormatoDaTrilha(trilha, b) {
  if (b.length < 16 || b.readUInt32BE(4) <= 0) return;

  trilha.formato = b.toString('latin1', 12, 16);
  if (b.length >= 44) {
    trilha.largura = b.readUInt16BE(40);
    trilha.altura = b.readUInt16BE(42);
  }
}

// Duração em segundos: do mvhd; senão do mehd (fragmentado); senão a maior das trilhas
function duracaoDoArquivo(mvhd, fragmentos, trilhas) {
  if (mvhd && mvhd.escala && mvhd.duracao) return mvhd.duracao / mvhd.escala;
  if (mvhd && mvhd.escala && fragmentos) return fragmentos / mvhd.escala;

  const ds = trilhas
    .filter(t => t.tempos && t.tempos.escala && t.tempos.duracao)
    .map(t => t.tempos.duracao / t.tempos.escala);

  return ds.length ? Math.max(...ds) : null;
}

// Devolve { duracao (s), codec, largura, altura, criacao (ms, como gravado no arquivo) }
/**
 * @param {string} arquivo
 * @returns {{ duracao: number|null, codec: string|null, largura: number|null, altura: number|null, criacao: number|null }}
 */
export function readMp4Metadata(arquivo) {
  const fd = fs.openSync(arquivo, 'r');
  try {
    const tamArquivo = fs.fstatSync(fd).size;
    let mvhd = null;
    let fragmentos = null;
    let achouMoov = false;
    let trilha = null;
    const trilhas = [];

    const visitar = (tipo, ini, fim) => {
      if (tipo === 'moov') achouMoov = true;
      if (tipo === 'trak') {
        trilha = {};
        trilhas.push(trilha);
      }
      if (CONTEINERES.has(tipo)) return percorrer(fd, ini, fim, visitar);
      if (tipo === 'mvhd') mvhd = lerTempos(ler(fd, ini, 32));
      else if (tipo === 'mehd') {
        // MP4 fragmentado: duração total fica aqui
        const b = ler(fd, ini, 12);
        fragmentos = b[0] === 1 ? Number(b.readBigUInt64BE(4)) : b.readUInt32BE(4);
      } else if (trilha && tipo === 'hdlr')
        trilha.tipo = ler(fd, ini, 12).toString('latin1', 8, 12);
      else if (trilha && tipo === 'mdhd') trilha.tempos = lerTempos(ler(fd, ini, 32));
      else if (trilha && tipo === 'stsd' && !trilha.formato)
        lerFormatoDaTrilha(trilha, ler(fd, ini, 44));
    };

    percorrer(fd, 0, tamArquivo, (tipo, ini, fim) => {
      if (tipo === 'moov') visitar(tipo, ini, fim);
    });
    if (!achouMoov)
      throw new Error(
        'arquivo sem o índice do vídeo (moov): gravação interrompida ou arquivo incompleto',
      );

    const video = trilhas.find(t => t.tipo === 'vide');

    return {
      duracao: duracaoDoArquivo(mvhd, fragmentos, trilhas),
      codec: video && video.formato ? CODECS[video.formato] || video.formato.trim() : null,
      largura: (video && video.largura) || null,
      altura: (video && video.altura) || null,
      criacao:
        criacaoEmMs(mvhd && mvhd.criacao) ??
        criacaoEmMs(video && video.tempos && video.tempos.criacao),
    };
  } finally {
    fs.closeSync(fd);
  }
}
