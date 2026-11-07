// Como mostrar origens, destinos e movimentos.
// Convenção: origem = número (1, 2, 3…), destino = letra (A, B, C…), movimento = par (1A, 2B…).
// As descrições são opcionais. Usado no navegador e no servidor.

// Descrição do movimento a partir das descrições opcionais ("Av. Norte → Posto"), ou vazio
export function descricaoMov(m) {
  const o = m.origem_nome || '';
  const d = m.nome || '';
  if (!o && !d) return '';
  return (o || 'origem ' + m.origem_codigo) + ' → ' + (d || 'destino ' + m.destino);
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
export const normalizarCodigo = s => String(s ?? '').trim().toUpperCase().replace(/\s+/g, '');
