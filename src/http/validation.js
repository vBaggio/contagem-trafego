// Ajudas de texto usadas pelos schemas (src/http/campos.js) e pelos serviços.

// Texto enxuto: espaços repetidos viram um, corta no tamanho máximo, vazio vira null
export const readText = (x, max) =>
  x == null ? null : String(x).trim().replace(/\s+/g, ' ').slice(0, max) || null;

// Aceita o caminho colado do Explorador ("Copiar como caminho" vem entre aspas)
export const cleanPath = c =>
  String(c || '')
    .replace(/^["']+|["']+$/g, '')
    .trim() || null;
