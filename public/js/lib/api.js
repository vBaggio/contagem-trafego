// Chamadas ao servidor: JSON, identificação da pessoa (X-Pessoa) e erros com os campos da resposta.
import { pessoa } from './person.js';

/** Tempo máximo de uma chamada comum; sem isso, Wi-Fi caído deixa a tela esperando para sempre. */
export const TIMEOUT_PADRAO_MS = 15000;

/** Ler pasta de vídeos (milhares de arquivos, disco de rede) pode demorar bem mais. */
export const TIMEOUT_LEITURA_PASTA_MS = 120000;

/**
 * Erro devolvido pela API: `status` HTTP e `dados` com os campos extras da resposta
 * (outra_janela, aberta_por, sem_presenca, de_outra_pessoa, andamento, contagens…).
 * @param {string} metodo
 * @param {string} url
 * @param {unknown} [corpo]
 * @param {{ timeoutMs?: number|null }} [opcoes] `timeoutMs: null` espera sem limite (ex.: janela
 *   do Windows para escolher pasta, que depende de a pessoa clicar).
 * @returns {Promise<any>}
 */
export async function api(metodo, url, corpo, opcoes = {}) {
  const quem = pessoa();
  const { timeoutMs = TIMEOUT_PADRAO_MS } = opcoes;
  let resposta;

  try {
    resposta = await fetch(url, {
      method: metodo,
      headers: {
        'Content-Type': 'application/json',
        ...(quem ? { 'X-Pessoa': String(quem.id) } : {}),
      },
      body: corpo !== undefined ? JSON.stringify(corpo) : undefined,
      signal: timeoutMs ? AbortSignal.timeout(timeoutMs) : undefined,
    });
  } catch (err) {
    if (err && err.name === 'TimeoutError') {
      throw new Error('O servidor demorou demais para responder. Confira a rede e tente de novo.', {
        cause: err,
      });
    }

    if (err instanceof TypeError) {
      // fetch recusa com TypeError quando não alcança o servidor (caiu, rede fora). Sem `status`.
      throw new Error(
        'Sem conexão com o servidor. Confira se o programa continua aberto e a rede.',
        {
          cause: err,
        },
      );
    }

    throw err;
  }

  let dados = null;
  try {
    dados = await resposta.json();
  } catch {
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
  } catch {
    /* ignora */
  }
}
