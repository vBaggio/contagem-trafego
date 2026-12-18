// Como mostrar origens, destinos e movimentos.
// Convenção: origem = número (1, 2, 3…), destino = letra (A, B, C…), movimento = par (1A, 2B…).
// As descrições são opcionais. Usado no navegador e no servidor.

// Descrição do movimento a partir das descrições opcionais ("Av. Norte → Posto"), ou vazio
/**
 * @param {{ origem_nome?: string|null, nome?: string|null }} m
 * @returns {string}
 */
export function descricaoMov(m) {
  const o = m.origem_nome || '';
  const d = m.nome || '';
  // só o que foi preenchido: "Av. Norte → Posto", "Posto" ou ""
  return [o, d].filter(Boolean).join(' → ');
}

// "1A" ou "1A (Av. Norte → Posto)"
/**
 * @param {{ codigo: string, destino?: string|null, origem_codigo?: string|null, origem_nome?: string|null, nome?: string|null }} m
 * @returns {string}
 */
export function rotuloMov(m) {
  const d = descricaoMov(m);
  return m.codigo + (d ? ' (' + d + ')' : '');
}

// "1" ou "1 – Av. Norte"
/**
 * @param {{ codigo: string, nome?: string|null }} o
 * @returns {string}
 */
export const rotuloOrigem = o => o.codigo + (o.nome ? ' – ' + o.nome : '');
// "A" ou "A – Posto"
/**
 * @param {string} letra
 * @param {string|null|undefined} nome
 * @returns {string}
 */
export const rotuloDestino = (letra, nome) => letra + (nome ? ' – ' + nome : '');

// Código do destino: só letras/números, em maiúsculas
/**
 * @param {string|null|undefined} s
 * @returns {string}
 */
export const normalizarCodigo = s =>
  String(s ?? '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '');

// Ordem natural dos códigos (1, 2, 10 / A, B, C)
/**
 * @param {string|null|undefined} a
 * @param {string|null|undefined} b
 * @returns {number}
 */
export const compararCodigo = (a, b) =>
  String(a ?? '').localeCompare(String(b ?? ''), 'pt-BR', { numeric: true, sensitivity: 'base' });
/**
 * @param {{ codigo: string }[]} lista
 * @returns {any[]}
 */
export const ordenarOrigens = lista => lista.sort((a, b) => compararCodigo(a.codigo, b.codigo));
/**
 * @param {{ origem_codigo?: string, destino?: string|null }[]} lista
 * @returns {any[]}
 */
export const ordenarMovimentos = lista =>
  lista.sort(
    (a, b) =>
      compararCodigo(a.origem_codigo, b.origem_codigo) || compararCodigo(a.destino, b.destino),
  );

/**
 * Texto do que uma exclusão apagou, para a atividade e o log (ex.: " (2 contagens, 120 itens)");
 * vazio se não havia contagem.
 * @param {{ sessoes: number, contagens: number }} totais
 * @returns {string}
 */
export function descreverTotais({ sessoes, contagens }) {
  if (!sessoes) return '';

  // Na tela, cada sessão é uma "contagem" e cada coisa contada é um "item"
  return ` (${sessoes} ${sessoes === 1 ? 'contagem' : 'contagens'}, ${contagens} ${contagens === 1 ? 'item' : 'itens'})`;
}
