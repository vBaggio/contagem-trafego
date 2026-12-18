// Atalhos de DOM usados em todas as páginas.

/**
 * Primeiro elemento que casa com o seletor (HTMLElement; para input/select/textarea use $campo).
 * @param {string} seletor
 * @param {ParentNode} [raiz]
 * @returns {HTMLElement}
 */
export const $ = (seletor, raiz = document) =>
  /** @type {HTMLElement} */ (raiz.querySelector(seletor));

/**
 * Campo de formulário (input, select ou textarea): todos têm `value`.
 * @param {string} seletor
 * @param {ParentNode} [raiz]
 * @returns {HTMLInputElement}
 */
export const $campo = (seletor, raiz = document) =>
  /** @type {HTMLInputElement} */ (raiz.querySelector(seletor));

/**
 * Formulário, com os campos acessíveis pelo nome (form.nome, form.pasta…).
 * @param {string} seletor
 * @returns {HTMLFormElement & Record<string, any>}
 */
export const $form = seletor => /** @type {any} */ (document.querySelector(seletor));

/**
 * Todos os elementos que casam com o seletor.
 * @param {string} seletor
 * @param {ParentNode} [raiz]
 * @returns {HTMLElement[]}
 */
export const $$ = (seletor, raiz = document) => [
  .../** @type {NodeListOf<HTMLElement>} */ (raiz.querySelectorAll(seletor)),
];

// Escapa texto para entrar em HTML montado com template literal
export const esc = texto =>
  String(texto ?? '').replace(
    /[&<>"']/g,
    ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch],
  );

// Tela de "campo em edição": não redesenhar enquanto a pessoa digita
export const editando = raiz =>
  !!(
    document.activeElement &&
    raiz.contains(document.activeElement) &&
    document.activeElement.matches('input, select, textarea')
  );

// Elemento mais próximo do alvo do evento que casa com o seletor (null se nenhum)
/**
 * @param {Event} evento
 * @param {string} seletor
 * @returns {HTMLElement | null}
 */
export const alvo = (evento, seletor) =>
  /** @type {HTMLElement | null} */ (/** @type {HTMLElement} */ (evento.target).closest(seletor));

// Ancestral (ou o próprio elemento) que casa com o seletor (null se nenhum)
/**
 * @param {Element} elemento
 * @param {string} seletor
 * @returns {HTMLElement | null}
 */
export const ancestral = (elemento, seletor) =>
  /** @type {HTMLElement | null} */ (elemento.closest(seletor));
