// Campos do período da contagem ("Começa" e "Termina"), usados ao criar o projeto e na aba Vídeos.
// O formulário que os contém fica com os campos ini_modo, hora_ini, fim_modo, duracao_min e hora_fim.
import { plural, horaDoDia, segundosDoDia } from '../lib/format.js';
import { ic } from '../lib/icons.js';
import { esc } from '../lib/dom.js';
import { fmtHMS, fmtDur, periodoContagem } from '/domain/faixas.js';
import { conferirPeriodo } from '/domain/periodo.js';

const HTML_CAMPOS = `
  <label class="campo">Começa
    <select name="ini_modo" title="Começa no início do primeiro vídeo ou num horário escolhido">
      <option value="video">com o 1º vídeo</option>
      <option value="hora">num horário</option>
    </select>
    <input name="hora_ini" type="time" step="1" />
  </label>
  <label class="campo">Termina
    <select name="fim_modo" title="Termina no fim do último vídeo, depois de uma duração ou num horário">
      <option value="video">com o último vídeo</option>
      <option value="duracao">após uma duração</option>
      <option value="hora">num horário</option>
    </select>
    <span class="duracao-campo"><input name="duracao_min" type="number" min="1" max="1440" step="1" value="60" /> min</span>
    <input name="hora_fim" type="time" step="1" />
  </label>`;

/** Desenha os campos dentro do elemento (que fica dentro do formulário). */
export function montarPeriodoCampos(raiz) {
  raiz.classList.add('periodo-campos');
  raiz.innerHTML = HTML_CAMPOS;
}

/** Mostra só os campos que o modo escolhido usa. */
export function ajustarPeriodoCampos(formulario) {
  formulario.hora_ini.hidden = formulario.ini_modo.value !== 'hora';
  formulario.hora_fim.hidden = formulario.fim_modo.value !== 'hora';
  formulario.querySelector('.duracao-campo').hidden = formulario.fim_modo.value !== 'duracao';
}

/** Preenche os campos com o período no formato do projeto ({ hora_ini, hora_fim, duracao_min }). */
export function preencherPeriodo(formulario, periodo) {
  formulario.ini_modo.value = periodo.hora_ini != null ? 'hora' : 'video';
  formulario.hora_ini.value = horaDoDia(periodo.hora_ini);
  formulario.fim_modo.value = periodo.duracao_min
    ? 'duracao'
    : periodo.hora_fim != null
      ? 'hora'
      : 'video';
  formulario.duracao_min.value = periodo.duracao_min || 60;
  formulario.hora_fim.value = horaDoDia(periodo.hora_fim);
  ajustarPeriodoCampos(formulario);
}

/**
 * Lê o período do formulário no formato do projeto. A data fica fora dos campos: quem a tem passa.
 * @param {any} formulario
 * @param {string|null} [data]
 */
export function lerPeriodo(formulario, data = null) {
  return {
    data: data || null,
    hora_ini:
      formulario.ini_modo.value === 'hora' ? segundosDoDia(formulario.hora_ini.value) : null,
    hora_fim:
      formulario.fim_modo.value === 'hora' ? segundosDoDia(formulario.hora_fim.value) : null,
    duracao_min:
      formulario.fim_modo.value === 'duracao' ? Number(formulario.duracao_min.value) || null : null,
  };
}

/** O período é o padrão (do 1º ao último vídeo, sem horário nem duração)? */
export const periodoPadrao = periodo =>
  periodo.hora_ini == null && periodo.hora_fim == null && !periodo.duracao_min;

/** Mensagem de erro do período, com a mesma regra do servidor (ou null se está certo). */
export const erroDoPeriodo = periodo => conferirPeriodo(periodo);

/**
 * Linha de prévia: "Contagem de 07:00:00 a 09:00:00 · 2 h 00 min · 8 faixas de 15 min".
 * @param {any} projeto período e data já mesclados ao projeto (campos do período)
 * @param {any[]} videos vídeos com `inicio` e `fim` ou `duracao`
 * @param {number} blocoMin
 * @param {string} vazio texto quando ainda não há como calcular
 */
export function htmlPreviaPeriodo(projeto, videos, blocoMin, vazio) {
  const erro = conferirPeriodo(projeto);
  if (erro) return `<span class="aviso">${ic('alerta', 15)}${esc(erro)}</span>`;

  const periodo = periodoContagem(projeto, videos);
  if (!periodo) return vazio;

  const faixas = blocoMin
    ? ` · ${plural(Math.ceil((periodo.f - periodo.i) / (blocoMin * 60000) - 1e-9), 'faixa', 'faixas')} de ${blocoMin} min`
    : '';

  return `${ic('relogio', 15)}Contagem de <b>${fmtHMS(periodo.i)}</b> a <b>${fmtHMS(periodo.f)}</b> · ${fmtDur((periodo.f - periodo.i) / 1000)}${faixas}`;
}
