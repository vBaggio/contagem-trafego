// Lupa: zoom num ponto do vídeo. Roda do mouse = zoom no cursor; arrastar = mover; + − 0 no
// teclado; o nível fica guardado por vídeo.
import { $ } from '../../lib/dom.js';
import { estado, video } from './state.js';

const ZOOM_MIN = 1,
  ZOOM_MAX = 8;
const LARGURA_MAPA = 168;

let zoom = { z: 1, x: 0, y: 0 }; // escala e deslocamento (px do player)
let chaveZoom = null;
let player = null;
let mapa = null;

function prenderZoom() {
  const largura = player.clientWidth,
    altura = player.clientHeight;
  zoom.z = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, zoom.z));
  zoom.x = Math.min(0, Math.max(largura - largura * zoom.z, zoom.x));
  zoom.y = Math.min(0, Math.max(altura - altura * zoom.z, zoom.y));
}

function aplicarZoom(guardar = true) {
  prenderZoom();
  video.style.transformOrigin = '0 0';
  video.style.transform =
    zoom.z > 1.001 ? `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.z})` : '';
  player.classList.toggle('com-zoom', zoom.z > 1.001);
  $('#zoomNivel').textContent =
    '🔍 ' + String(Math.round(zoom.z * 10) / 10).replace('.', ',') + '×';
  $('#zoomNivel').classList.toggle('sel', zoom.z > 1.001);
  mapa.hidden = zoom.z <= 1.001;
  desenharMapa();
  if (guardar)
    try {
      localStorage.setItem(chaveZoom, JSON.stringify(zoom));
    } catch (_e) {
      // ignorado de propósito
    }
}

// zoom mantendo parado o ponto (px, py) do player
function zoomEm(fator, px, py) {
  const antes = zoom.z,
    depois = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, antes * fator));
  zoom.x = px - (px - zoom.x) * (depois / antes);
  zoom.y = py - (py - zoom.y) * (depois / antes);
  zoom.z = depois;
  aplicarZoom();
}

export const zoomNoCentro = fator => zoomEm(fator, player.clientWidth / 2, player.clientHeight / 2);

export const zerarZoom = () => {
  zoom = { z: 1, x: 0, y: 0 };
  aplicarZoom();
};

// mapa pequeno no canto: o quadro inteiro e o retângulo da parte ampliada
function desenharMapa() {
  if (mapa.hidden || !video.videoWidth) return;
  const largura = player.clientWidth,
    altura = player.clientHeight;
  const larguraMapa = LARGURA_MAPA,
    alturaMapa = Math.round((larguraMapa * altura) / largura);
  if (mapa.width !== larguraMapa || mapa.height !== alturaMapa) {
    mapa.width = larguraMapa;
    mapa.height = alturaMapa;
  }
  const contexto = mapa.getContext('2d');
  contexto.fillStyle = '#000';
  contexto.fillRect(0, 0, larguraMapa, alturaMapa);
  // o vídeo dentro do player fica "contido" (com faixas pretas); repete isso no mapa
  const escala = Math.min(larguraMapa / video.videoWidth, alturaMapa / video.videoHeight);
  const larguraVideo = video.videoWidth * escala,
    alturaVideo = video.videoHeight * escala;
  try {
    contexto.drawImage(
      video,
      (larguraMapa - larguraVideo) / 2,
      (alturaMapa - alturaVideo) / 2,
      larguraVideo,
      alturaVideo,
    );
  } catch (_e) {
    // ignorado de propósito
  }
  const proporcao = larguraMapa / largura;
  contexto.strokeStyle = '#ffd34d';
  contexto.lineWidth = 2;
  contexto.strokeRect(
    (-zoom.x / zoom.z) * proporcao + 1,
    (-zoom.y / zoom.z) * proporcao + 1,
    (largura / zoom.z) * proporcao - 2,
    (altura / zoom.z) * proporcao - 2,
  );
}

export function iniciarZoom() {
  player = $('.player');
  mapa = $('#miniMapa');
  chaveZoom = 'contagem.zoom.' + estado.dados.video.id;
  try {
    const guardado = JSON.parse(localStorage.getItem(chaveZoom));
    if (guardado && guardado.z >= 1) zoom = guardado;
  } catch (_e) {
    // ignorado de propósito
  }
  player.addEventListener(
    'wheel',
    e => {
      e.preventDefault();
      const caixa = player.getBoundingClientRect();
      zoomEm(e.deltaY < 0 ? 1.2 : 1 / 1.2, e.clientX - caixa.left, e.clientY - caixa.top);
    },
    { passive: false },
  );
  let arraste = null;
  video.addEventListener('pointerdown', e => {
    if (zoom.z <= 1.001 || e.button !== 0) return;
    arraste = { px: e.clientX, py: e.clientY, x: zoom.x, y: zoom.y, moveu: false };
    video.setPointerCapture(e.pointerId);
  });
  video.addEventListener('pointermove', e => {
    if (!arraste) return;
    const dx = e.clientX - arraste.px,
      dy = e.clientY - arraste.py;
    if (Math.abs(dx) + Math.abs(dy) > 4) arraste.moveu = true;
    if (!arraste.moveu) return;
    zoom.x = arraste.x + dx;
    zoom.y = arraste.y + dy;
    aplicarZoom(false);
    player.classList.add('arrastando');
  });
  const soltar = () => {
    if (!arraste) return;
    if (arraste.moveu) {
      estado.arrastouLupa = true;
      aplicarZoom();
    }
    arraste = null;
    player.classList.remove('arrastando');
  };
  video.addEventListener('pointerup', soltar);
  video.addEventListener('pointercancel', soltar);
  $('#zoomMais').addEventListener('click', () => zoomNoCentro(1.5));
  $('#zoomMenos').addEventListener('click', () => zoomNoCentro(1 / 1.5));
  $('#zoomNivel').addEventListener('click', zerarZoom);
  window.addEventListener('resize', () => aplicarZoom(false));

  mapa.addEventListener('click', e => {
    e.stopPropagation();
    const caixa = mapa.getBoundingClientRect();
    const largura = player.clientWidth,
      altura = player.clientHeight;
    // centraliza a lupa no ponto clicado
    const cx = ((e.clientX - caixa.left) / caixa.width) * largura,
      cy = ((e.clientY - caixa.top) / caixa.height) * altura;
    zoom.x = largura / 2 - cx * zoom.z;
    zoom.y = altura / 2 - cy * zoom.z;
    aplicarZoom();
  });
  mapa.addEventListener('wheel', e => e.stopPropagation(), { passive: true });
  video.addEventListener('timeupdate', desenharMapa);
  video.addEventListener('seeked', desenharMapa);
  video.addEventListener('loadeddata', () => aplicarZoom(false));
}
