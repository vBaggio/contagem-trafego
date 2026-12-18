// Tipo de câmera de cada vídeo e cálculo da linha do tempo das câmeras (funções puras).

// Tipo de câmera pelo nome: DJI = drone; nome com data e hora = celular
export const camera = video =>
  /^DJI/i.test(video.nome) ? 'drone' : video.inicio_nome != null ? 'celular' : 'camera';

export const CAMERAS = {
  drone: { nome: 'Drone', ic: 'drone' },
  celular: { nome: 'Celular', ic: 'celular' },
  camera: { nome: 'Câmera', ic: 'video' },
};

const TOLERANCIA_UNIAO_MS = 1500; // vídeos que se tocam (ex.: DJI_0001 → DJI_0002) viram um trecho só
const SOBREPOSICAO_MIN_MS = 1000;
const SEM_VIDEO_MIN_MS = 5000;

// Junta trechos [início, fim] (ou vídeos com inicio/fim) que se encostam
export function uniao(lista) {
  const ordenada = lista
    .map(item => [item.inicio ?? item[0], item.fim ?? item[1]])
    .sort((a, b) => a[0] - b[0]);
  const resultado = [];
  for (const [inicio, fim] of ordenada) {
    const ultimo = resultado[resultado.length - 1];
    if (ultimo && inicio <= ultimo[1] + TOLERANCIA_UNIAO_MS) ultimo[1] = Math.max(ultimo[1], fim);
    else resultado.push([inicio, fim]);
  }
  return resultado;
}

// Soma de trechos [início, fim] em ms, devolvida em segundos
export const somaSegundos = lista => lista.reduce((soma, [a, b]) => soma + (b - a), 0) / 1000;

/**
 * Resumo das câmeras de um conjunto de vídeos com horário: tipos presentes, janela total,
 * horários cobertos por 2 ou mais câmeras (sobreposição) e buracos sem vídeo.
 * @param {{ nome: string, inicio: number, fim: number, inicio_nome?: number|null }[]} videos
 */
export function resumirCameras(videos) {
  const t0 = Math.min(...videos.map(v => v.inicio)),
    t1 = Math.max(...videos.map(v => v.fim));
  const tipos = ['drone', 'celular', 'camera'].filter(tipo => videos.some(v => camera(v) === tipo));
  const porTipo = Object.fromEntries(
    tipos.map(tipo => [tipo, uniao(videos.filter(v => camera(v) === tipo))]),
  );

  // sobreposição: horários cobertos por 2 ou mais câmeras
  const sobreposicoes = [];
  for (let a = 0; a < tipos.length; a++)
    for (let b = a + 1; b < tipos.length; b++)
      for (const [inicio1, fim1] of porTipo[tipos[a]])
        for (const [inicio2, fim2] of porTipo[tipos[b]]) {
          const de = Math.max(inicio1, inicio2),
            ate = Math.min(fim1, fim2);
          if (ate - de > SOBREPOSICAO_MIN_MS) sobreposicoes.push([de, ate]);
        }

  const todas = uniao(videos);
  const semVideo = [];
  for (let k = 1; k < todas.length; k++)
    if (todas[k][0] - todas[k - 1][1] > SEM_VIDEO_MIN_MS)
      semVideo.push([todas[k - 1][1], todas[k][0]]);

  return { t0, t1, tipos, sobreposicao: uniao(sobreposicoes), semVideo };
}
