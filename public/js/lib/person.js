// Pessoa que está usando este navegador: guardada no localStorage, com avatar (iniciais e cor).

export const CHAVE_PESSOA = 'contagem.pessoa';

export function pessoa() {
  try {
    return JSON.parse(localStorage.getItem(CHAVE_PESSOA));
  } catch (e) {
    return null;
  }
}

export function guardarPessoa(dados) {
  localStorage.setItem(CHAVE_PESSOA, JSON.stringify(dados));
}

export function iniciais(nome) {
  return String(nome)
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(parte => parte[0].toUpperCase())
    .join('');
}

// Cores bem diferentes entre si; cada pessoa recebe uma pela ordem de cadastro (ver definirOrdemCores)
export const PALETA = [
  '#3e7bfa',
  '#e93d82',
  '#f5a524',
  '#12a5b0',
  '#8e4ec6',
  '#f76b15',
  '#30a46c',
  '#e5484d',
  '#5b5bd6',
  '#7ab800',
  '#ad7f58',
  '#6f8099',
];

let ordemCores = {};

// { nome: posição de cadastro }, vindo de /api/pessoas/cores
export function definirOrdemCores(ordem) {
  ordemCores = ordem;
}

export function corPessoa(nome) {
  if (nome in ordemCores) return PALETA[ordemCores[nome] % PALETA.length];
  let hash = 2166136261; // pessoa nova ainda não carregada: cor pelo nome
  for (const letra of String(nome)) {
    hash ^= letra.codePointAt(0);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return PALETA[hash % PALETA.length];
}
