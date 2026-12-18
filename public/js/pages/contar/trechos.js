// Operações com trechos em segundos do vídeo: listas de [início, fim] (funções puras).
import { subtrair } from '/domain/faixas.js';

// Limita os trechos ao intervalo [de, ate], descartando o que sobra vazio
export const recortar = (lista, de, ate) =>
  lista
    .map(([inicio, fim]) => [Math.max(de, inicio), Math.min(ate, fim)])
    .filter(([inicio, fim]) => fim > inicio);

export const somaTrechos = lista => lista.reduce((soma, [inicio, fim]) => soma + (fim - inicio), 0);

// "hh:mm:ss" digitado → horário de relógio (ms) no mesmo dia de `referencia`
export const lerHora = (texto, referencia) => {
  const [horas, minutos, segundos] = texto.split(':').map(Number);
  const dia = new Date(referencia);
  return Date.UTC(
    dia.getUTCFullYear(),
    dia.getUTCMonth(),
    dia.getUTCDate(),
    horas,
    minutos,
    segundos || 0,
  );
};

// O maior pedaço de [de, ate] que não está em `bloqueados` (com pelo menos 1 s), ou null
export function maiorLivre(bloqueados, de, ate) {
  const livres = subtrair([[de, ate]], bloqueados).filter(([inicio, fim]) => fim - inicio >= 1);
  return livres.sort((x, y) => y[1] - y[0] - (x[1] - x[0]))[0] || null;
}
