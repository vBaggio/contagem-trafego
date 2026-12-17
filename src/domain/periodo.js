// Mudanças de um projeto (PUT parcial): aplicar sobre o projeto atual, conferir o período da
// contagem e descrever o que mudou para a atividade. Funções puras.
import { fmtDur, fmtHMS } from './faixas.js';
import { BLOCOS_VALIDOS_MIN } from './regras.js';

const CAMPOS_DO_PERIODO = ['data', 'hora_ini', 'hora_fim', 'duracao_min'];
const FORMATO_DATA = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Segundos do dia (0 a 86399, arredondado); vazio = null; fora disso, `{ erro }`.
 * @param {unknown} x
 * @returns {{ valor: number|null } | { erro: string }}
 */
export function lerSegundoDoDia(x) {
  if (x == null || x === '') return { valor: null };

  const n = Number(x);
  if (!isFinite(n) || n < 0 || n >= 86400) return { erro: 'Horário inválido' };

  return { valor: Math.round(n) };
}

/**
 * Aplica só os campos presentes em `mudancas` (nome, local, obs e pasta já enxugados; o resto cru)
 * sobre o projeto e devolve como ele ficaria, ou o primeiro erro, na ordem dos campos.
 * @param {import('../types.js').Projeto} projeto
 * @param {Record<string, any>} mudancas
 * @returns {{ projeto: import('../types.js').Projeto } | { erro: string }}
 */
export function aplicarMudancas(projeto, mudancas) {
  const novo = { ...projeto };

  if ('nome' in mudancas) {
    if (!mudancas.nome) return { erro: 'Dê um nome ao projeto' };
    novo.nome = mudancas.nome;
  }
  if ('local' in mudancas) novo.local = mudancas.local;
  if ('obs' in mudancas) novo.obs = mudancas.obs;
  if ('pasta_videos' in mudancas) novo.pasta_videos = mudancas.pasta_videos;

  if ('fuso' in mudancas) {
    const fuso = Number(mudancas.fuso);
    if (!isFinite(fuso) || fuso < -12 || fuso > 14) return { erro: 'Fuso inválido' };
    novo.fuso = fuso;
  }
  if ('meta_utc' in mudancas) novo.meta_utc = mudancas.meta_utc ? 1 : 0;

  if ('bloco_min' in mudancas) {
    const bloco = Number(mudancas.bloco_min);
    if (!BLOCOS_VALIDOS_MIN.includes(bloco)) return { erro: 'Bloco inválido' };
    novo.bloco_min = bloco;
  }
  if ('encerrado' in mudancas) novo.encerrado = mudancas.encerrado ? 1 : 0;

  // Período da contagem
  if ('data' in mudancas) {
    if (mudancas.data && !FORMATO_DATA.test(mudancas.data)) return { erro: 'Data inválida' };
    novo.data = mudancas.data || null;
  }
  for (const campo of ['hora_ini', 'hora_fim']) {
    if (!(campo in mudancas)) continue;

    const hora = lerSegundoDoDia(mudancas[campo]);
    if ('erro' in hora) return hora;
    novo[campo] = hora.valor;
  }
  if ('duracao_min' in mudancas) {
    const bruta = mudancas.duracao_min;
    const duracao = bruta == null || bruta === '' ? null : Number(bruta);
    if (duracao != null && (!isFinite(duracao) || duracao < 1 || duracao > 1440)) {
      return { erro: 'Duração inválida' };
    }
    novo.duracao_min = duracao == null ? null : Math.round(duracao);
  }
  if ('faixa_base' in mudancas) {
    novo.faixa_base = mudancas.faixa_base === 'relogio' ? 'relogio' : 'periodo';
  }

  const erroDoPeriodo = conferirPeriodo(novo);
  if (erroDoPeriodo) return { erro: erroDoPeriodo };

  return { projeto: novo };
}

/**
 * Início e fim do período, sem duração, precisam estar em ordem.
 * @param {Pick<import('../types.js').Projeto, 'hora_ini'|'hora_fim'|'duracao_min'>} projeto
 * @returns {string|null} a mensagem de erro, ou null se está certo
 */
export function conferirPeriodo(projeto) {
  const fimAntesDoInicio =
    projeto.hora_ini != null &&
    projeto.hora_fim != null &&
    !projeto.duracao_min &&
    projeto.hora_fim <= projeto.hora_ini;

  return fimAntesDoInicio ? 'O fim da contagem precisa ser depois do início' : null;
}

/** O período da contagem (data, horas ou duração) mudou entre o projeto antigo e o novo? */
export const mudouPeriodo = (antigo, novo) =>
  CAMPOS_DO_PERIODO.some(campo => novo[campo] !== antigo[campo]);

/**
 * Textos da atividade para o que mudou. `periodo` é o período já calculado do projeto novo
 * ({ i, f } em ms) ou null; só é lido se o período mudou.
 * @param {import('../types.js').Projeto} antigo
 * @param {import('../types.js').Projeto} novo
 * @param {import('../types.js').Periodo|null} periodo
 * @returns {string[]}
 */
export function descreverMudancas(antigo, novo, periodo) {
  const textos = [];

  if (mudouPeriodo(antigo, novo)) {
    textos.push(
      periodo
        ? `definiu o período da contagem: ${fmtHMS(periodo.i)} a ${fmtHMS(periodo.f)} (${fmtDur((periodo.f - periodo.i) / 1000)})`
        : 'mudou o período da contagem',
    );
  }

  if (novo.encerrado !== antigo.encerrado) {
    textos.push(
      novo.encerrado ? 'encerrou a contagem do projeto' : 'reabriu o projeto para contagem',
    );
  }

  if (novo.fuso !== antigo.fuso || novo.meta_utc !== antigo.meta_utc) {
    const padraoDosArquivos = novo.meta_utc ? 'UTC' : 'hora local';
    textos.push(`mudou o fuso para UTC ${novo.fuso} (padrão dos arquivos: ${padraoDosArquivos})`);
  }

  if (novo.nome !== antigo.nome || novo.local !== antigo.local) {
    textos.push('editou os dados do projeto');
  }

  return textos;
}
