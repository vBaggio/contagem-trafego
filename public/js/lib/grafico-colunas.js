// Gráfico de colunas empilhadas em SVG (sem biblioteca). Função pura: recebe os dados e devolve o
// texto do <svg>. As cores vêm de var(--...) e acompanham o tema claro/escuro sem JavaScript;
// as classes (.grade-y, .faixa-pico, .coluna, .cap, .rot-pico) são estilizadas em css/pages/resultados.css.
import { esc } from './dom.js';

const ALTURA = 300;
const MARGEM = { e: 46, d: 8, t: 30, b: 34 };
const LARGURA_ROTULO = 44; // espaço mínimo por rótulo do eixo X
const LARGURA_VALOR = 30; // espaço mínimo por valor no topo da coluna

const fmt = n => Math.round(n).toLocaleString('pt-BR');

/**
 * Escala "redonda" para o eixo Y: o topo e o passo são múltiplos de 1, 2, 2,5, 5 ou 10.
 * @param {number} max
 * @returns {{ topo: number, passo: number }}
 */
export function escalaEixo(max) {
  if (max <= 0) return { topo: 10, passo: 5 };
  const bruto = max / 4;
  const grandeza = 10 ** Math.floor(Math.log10(bruto));
  const passo = [1, 2, 2.5, 5, 10].map(x => x * grandeza).find(x => x >= bruto) ?? bruto;
  return { topo: Math.ceil(max / passo) * passo, passo };
}

// Retângulo com só o topo arredondado (ponta do dado) e a base reta
function barraTopo(x, y, w, h, raio) {
  const r = Math.min(raio, h, w / 2);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

/**
 * @param {object} dados
 * @param {{ rotulo: string, titulo?: string, grupos: Record<string, number>, total: number }[]} dados.faixas
 *   rotulo = texto do eixo X; titulo = texto da dica ("07:00 – 07:15")
 * @param {{ id: string, nome: string, cor: string }[]} dados.grupos de baixo para cima
 * @param {{ a: number, b: number, rotulo: string }|null} [dados.pico] índices (inclusive) das faixas da hora pico
 * @param {number|null} [dados.media] média por faixa (linha tracejada)
 * @param {number} [dados.largura] largura em pixels do desenho
 * @param {string} [dados.descricao] texto para leitores de tela
 * @returns {string}
 */
export function graficoColunas({
  faixas,
  grupos,
  pico = null,
  media = null,
  largura = 1000,
  descricao = '',
}) {
  if (!faixas.length) return '';
  const W = Math.max(520, Math.round(largura));
  const H = ALTURA;
  const m = MARGEM;
  const pw = W - m.e - m.d;
  const ph = H - m.t - m.b;
  const banda = pw / faixas.length;
  const larg = Math.min(44, banda * 0.56);
  const maxV = Math.max(0, ...faixas.map(x => x.total));
  const { topo, passo } = escalaEixo(maxV * 1.08);
  const y = v => m.t + ph - (v / topo) * ph;
  const cadaRotulo = Math.max(1, Math.ceil(LARGURA_ROTULO / banda));
  const comValor = banda >= LARGURA_VALOR;

  let s = '';
  for (let v = 0; v <= topo + 1e-9; v += passo) {
    s += `<line class="grade-y" x1="${m.e}" x2="${W - m.d}" y1="${y(v)}" y2="${y(v)}"/>`;
    s += `<text x="${m.e - 8}" y="${y(v) + 4}" text-anchor="end">${fmt(v)}</text>`;
  }

  if (pico) {
    const x0 = m.e + pico.a * banda;
    const x1 = m.e + (pico.b + 1) * banda;
    s =
      `<rect class="faixa-pico" x="${x0}" y="${m.t - 22}" width="${x1 - x0}" height="${ph + 22}" rx="6"/>` +
      s;
    s += `<text class="rot-pico" x="${x0 + 8}" y="${m.t - 8}">${esc(pico.rotulo)}</text>`;
  }

  if (media) {
    s += `<line class="linha-media" x1="${m.e}" x2="${W - m.d}" y1="${y(media)}" y2="${y(media)}" stroke="var(--muted)" stroke-width="1.5" stroke-dasharray="6 4"/>`;
  }

  faixas.forEach((faixa, k) => {
    const cx = m.e + k * banda + banda / 2;
    const x = cx - larg / 2;
    let base = y(0);
    let segmentos = '';
    const visiveis = grupos.filter(g => faixa.grupos[g.id] > 0);
    visiveis.forEach((g, gi) => {
      const h = y(0) - y(faixa.grupos[g.id]);
      const topoSeg = base - h;
      const ultimo = gi === visiveis.length - 1;
      const hDesenho = Math.max(0, h - (ultimo ? 0 : 2)); // 2 px de respiro entre segmentos
      segmentos += ultimo
        ? `<path class="seg-col" d="${barraTopo(x, topoSeg, larg, hDesenho, 4)}" fill="${esc(g.cor)}"/>`
        : `<rect class="seg-col" x="${x}" y="${topoSeg + 2}" width="${larg}" height="${hDesenho}" fill="${esc(g.cor)}"/>`;
      base = topoSeg;
    });

    const titulo = faixa.titulo || faixa.rotulo;
    const dica =
      `${titulo}${pico && k >= pico.a && k <= pico.b ? ' (hora pico)' : ''}: ${fmt(faixa.total)}` +
      (visiveis.length > 1
        ? ' (' + visiveis.map(g => `${g.nome} ${fmt(faixa.grupos[g.id])}`).join(', ') + ')'
        : '');
    s += `<g class="coluna" tabindex="0" role="img" aria-label="${esc(dica)}"><title>${esc(dica)}</title>
      <rect class="alvo" x="${m.e + k * banda + 2}" y="${m.t}" width="${Math.max(0, banda - 4)}" height="${ph}" fill="transparent" rx="6"/>
      ${segmentos}
      ${comValor ? `<text class="cap" x="${cx}" y="${y(faixa.total) - 7}" text-anchor="middle">${fmt(faixa.total)}</text>` : ''}
      ${k % cadaRotulo === 0 ? `<text x="${cx}" y="${H - m.b + 18}" text-anchor="middle">${esc(faixa.rotulo)}</text>` : ''}</g>`;
  });

  s += `<line x1="${m.e}" x2="${W - m.d}" y1="${y(0)}" y2="${y(0)}" stroke="var(--muted)" stroke-width="1"/>`;
  return `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="group" aria-label="${esc(descricao)}">${s}</svg>`;
}
