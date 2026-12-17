// Nome do arquivo da planilha Excel. Função pura.

const dois = n => String(n).padStart(2, '0');

/**
 * "Nome_do_projeto_contagem_2026-10-17.xlsx": sem acentos, só letras, números, "_" e "-", e a
 * data de hoje (no fuso do computador). Projeto sem nome aproveitável vira "projeto".
 * @param {string} nomeDoProjeto
 * @param {Date} hoje
 */
export function nomeDoArquivoExcel(nomeDoProjeto, hoje) {
  const dia = `${hoje.getFullYear()}-${dois(hoje.getMonth() + 1)}-${dois(hoje.getDate())}`;
  const base =
    nomeDoProjeto
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^\w-]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'projeto';

  return `${base}_contagem_${dia}.xlsx`;
}
