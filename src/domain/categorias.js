// Categorias de contagem por tipo de movimento.
// Arquivo usado pelo navegador e pelo servidor (mesmas regras nos dois lados).

export const TIPOS = {
  veic: {
    id: 'veic',
    nome: 'Veículos',
    categorias: [
      {
        id: 'leves',
        nome: 'Leves',
        code: 'Space',
        tecla: 'Espaço',
        grupo: 'leves',
        cor: 'var(--leves)',
      },
      { id: 'cam', nome: 'Caminhão', code: 'KeyZ', tecla: 'Z', grupo: 'pes', cor: 'var(--cam)' },
      { id: 'oni', nome: 'Ônibus', code: 'KeyX', tecla: 'X', grupo: 'pes', cor: 'var(--oni)' },
      { id: 'car', nome: 'Carreta', code: 'KeyC', tecla: 'C', grupo: 'pes', cor: 'var(--car)' },
      { id: 'moto', nome: 'Motos', code: 'KeyM', tecla: 'M', grupo: 'moto', cor: 'var(--moto)' },
    ],
    grupos: [
      { id: 'leves', nome: 'Leves', cor: 'var(--leves)' },
      { id: 'moto', nome: 'Motos', cor: 'var(--moto)' },
      { id: 'pes', nome: 'Pesados', cor: 'var(--cam)' },
    ],
    quadro: { colunas: '3fr 2fr', areas: '"leves moto" "pes pes"' },
    // Total geral = leves + pesados (motos ficam de fora)
    somas(cont) {
      let leves = 0,
        pesados = 0,
        motos = 0;
      for (const c of this.categorias) {
        const n = cont[c.id] || 0;
        if (c.grupo === 'leves') leves += n;
        else if (c.grupo === 'moto') motos += n;
        else pesados += n;
      }
      return { leves, pesados, motos, geral: leves + pesados };
    },
    cartoesTotais: [
      ['leves', 'Leves'],
      ['pesados', 'Pesados'],
      ['motos', 'Motos'],
      ['geral', 'Leves + pesados'],
    ],
    colunasResumo: [
      ['pesados', 'Pesados'],
      ['geral', 'Total (leves + pesados)'],
    ],
    rotuloGeral: 'leves + pesados',
  },
  ped: {
    id: 'ped',
    nome: 'Pedestres e ciclistas',
    categorias: [
      { id: 'pedAdulto', nome: 'Adulto', code: 'Space', tecla: 'Espaço', grupo: 'ped' },
      { id: 'pedPne', nome: 'PNE', code: 'KeyZ', tecla: 'Z', grupo: 'ped' },
      { id: 'pedIdoso', nome: 'Idoso', code: 'KeyX', tecla: 'X', grupo: 'ped' },
      { id: 'pedCrianca', nome: 'Criança', code: 'KeyC', tecla: 'C', grupo: 'ped' },
      { id: 'cicMontado', nome: 'Montado', code: 'KeyV', tecla: 'V', grupo: 'cic' },
      { id: 'cicEmpurr', nome: 'Empurrando', code: 'KeyB', tecla: 'B', grupo: 'cic' },
      { id: 'cicEsporte', nome: 'Esporte', code: 'KeyN', tecla: 'N', grupo: 'cic' },
      { id: 'cicTrab', nome: 'Trabalhador', code: 'KeyM', tecla: 'M', grupo: 'cic' },
    ],
    grupos: [
      { id: 'ped', nome: 'Pedestre', cor: 'var(--cam)' },
      { id: 'cic', nome: 'Ciclista', cor: 'var(--car)' },
    ],
    quadro: { colunas: '1fr', areas: '"ped" "cic"' },
    somas(cont) {
      let ped = 0,
        cic = 0;
      for (const c of this.categorias) {
        const n = cont[c.id] || 0;
        if (c.grupo === 'ped') ped += n;
        else cic += n;
      }
      return { ped, cic, geral: ped + cic };
    },
    cartoesTotais: [
      ['ped', 'Pedestres'],
      ['cic', 'Ciclistas'],
      ['geral', 'Total'],
    ],
    colunasResumo: [
      ['ped', 'Pedestres'],
      ['cic', 'Ciclistas'],
      ['geral', 'Total'],
    ],
    rotuloGeral: 'pedestres + ciclistas',
  },
};

// "Pedestre Adulto", "Ciclista Montado"; para veículos é só o nome
/**
 * @param {'veic'|'ped'} tipo
 * @param {any} c
 * @returns {string}
 */
export function nomeCategoria(tipo, c) {
  const T = TIPOS[tipo];
  if (tipo === 'ped') return T.grupos.find(g => g.id === c.grupo).nome + ' ' + c.nome;
  return c.nome;
}

/**
 * @param {'veic'|'ped'} tipo
 * @returns {Record<string, number>}
 */
export function zeros(tipo) {
  return Object.fromEntries(TIPOS[tipo].categorias.map(c => [c.id, 0]));
}

/**
 * @param {'veic'|'ped'} tipo
 * @param {Record<string, number>} cont
 * @returns {any}
 */
export function somar(tipo, cont) {
  return TIPOS[tipo].somas(cont);
}

/**
 * @param {string} tipo
 * @param {unknown} id
 * @returns {boolean}
 */
export function categoriaValida(tipo, id) {
  return !!TIPOS[tipo] && TIPOS[tipo].categorias.some(c => c.id === id);
}

// Contagem de um movimento por grupo (chaves = ids de TIPOS[tipo].grupos). Regra única de
// "motos fora do total": sem comMotos, o grupo das motos vale zero.
/**
 * @param {'veic'|'ped'} tipo
 * @param {Record<string, number>} cont
 * @param {{ comMotos?: boolean }} [opcoes]
 * @returns {Record<string, number>}
 */
export function gruposDe(tipo, cont, { comMotos = false } = {}) {
  const s = somar(tipo, cont);
  if (tipo === 'ped') return { ped: s.ped, cic: s.cic };
  return { leves: s.leves, pes: s.pesados, moto: comMotos ? s.motos : 0 };
}

// Total de um movimento: leves + pesados (+ motos, se pedido); pedestres + ciclistas.
/**
 * @param {'veic'|'ped'} tipo
 * @param {Record<string, number>} cont
 * @param {{ comMotos?: boolean }} [opcoes]
 * @returns {number}
 */
export function totalDe(tipo, cont, opcoes) {
  return Object.values(gruposDe(tipo, cont, opcoes)).reduce((soma, n) => soma + n, 0);
}
