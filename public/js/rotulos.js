// Como mostrar origens, destinos e movimentos.
// Convenção: origem = número (1, 2, 3…), destino = letra (A, B, C…), movimento = par (1A, 2B…).
// As descrições são opcionais. Usado no navegador e no servidor.

// Descrição do movimento a partir das descrições opcionais ("Av. Norte → Posto"), ou vazio
export function descricaoMov(m) {
  const o = m.origem_nome || '';
  const d = m.nome || '';
  // só o que foi preenchido: "Av. Norte → Posto", "Posto" ou ""
  return [o, d].filter(Boolean).join(' → ');
}

// "1A" ou "1A (Av. Norte → Posto)"
export function rotuloMov(m) {
  const d = descricaoMov(m);
  return m.codigo + (d ? ' (' + d + ')' : '');
}

// "1" ou "1 – Av. Norte"
export const rotuloOrigem = o => o.codigo + (o.nome ? ' – ' + o.nome : '');
// "A" ou "A – Posto"
export const rotuloDestino = (letra, nome) => letra + (nome ? ' – ' + nome : '');

// Código do destino: só letras/números, em maiúsculas
export const normalizarCodigo = s =>
  String(s ?? '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '');

// Ordem natural dos códigos (1, 2, 10 / A, B, C)
export const compararCodigo = (a, b) =>
  String(a ?? '').localeCompare(String(b ?? ''), 'pt-BR', { numeric: true, sensitivity: 'base' });
export const ordenarOrigens = lista => lista.sort((a, b) => compararCodigo(a.codigo, b.codigo));
export const ordenarMovimentos = lista =>
  lista.sort(
    (a, b) =>
      compararCodigo(a.origem_codigo, b.origem_codigo) || compararCodigo(a.destino, b.destino),
  );
