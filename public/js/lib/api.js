// Chamadas ao servidor: JSON, identificação da pessoa (X-Pessoa) e erros com os campos da resposta.
import { pessoa } from './person.js';

/**
 * Erro devolvido pela API: `status` HTTP e `dados` com os campos extras da resposta
 * (outra_janela, aberta_por, sem_presenca, de_outra_pessoa, andamento, contagens…).
 * @param {string} metodo
 * @param {string} url
 * @param {unknown} [corpo]
 * @returns {Promise<any>}
 */
export async function api(metodo, url, corpo) {
  const quem = pessoa();
  const resposta = await fetch(url, {
    method: metodo,
    headers: {
      'Content-Type': 'application/json',
      ...(quem ? { 'X-Pessoa': String(quem.id) } : {}),
    },
    body: corpo !== undefined ? JSON.stringify(corpo) : undefined,
  });
  let dados = null;
  try {
    dados = await resposta.json();
  } catch (e) {
    /* sem corpo */
  }
  if (!resposta.ok) {
    const erro = /** @type {Error & { status?: number, dados?: any }} */ (
      new Error((dados && dados.erro) || 'Erro ' + resposta.status)
    );
    erro.status = resposta.status;
    erro.dados = dados || {};
    throw erro;
  }
  return dados;
}

// Envia mesmo com a página fechando (ex.: liberar a sessão ao sair)
export function enviarAoSair(url, corpo) {
  const quem = pessoa();
  const blob = new Blob([JSON.stringify({ ...corpo, pessoa_id: quem && quem.id })], {
    type: 'application/json',
  });
  try {
    navigator.sendBeacon(url, blob);
  } catch (e) {
    /* ignora */
  }
}
