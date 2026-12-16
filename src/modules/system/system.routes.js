import express, { Router } from 'express';

import { LIMITE_TEXTO_LOG } from '../../config.js';
import { canPickFolder } from '../../lib/windows-folder-picker.js';
import { isLocalAddress, lanAddresses, logTime, requestIp } from '../../lib/network.js';

const recortar = (valor, max) => String(valor || '').slice(0, max);

// O navegador manda o erro como JSON (ou, no sendBeacon, como texto); texto que não é JSON vira { msg }
function lerErroDoNavegador(corpo) {
  if (typeof corpo !== 'string') return corpo || {};

  try {
    return JSON.parse(corpo) || {};
  } catch {
    return { msg: corpo };
  }
}

// Erros que acontecem no navegador de quem acessa (a página manda para cá). Fica antes da identificação:
// o navegador manda no sendBeacon, sem cabeçalhos próprios.
export function createClientErrorLogRouter() {
  const router = Router();

  router.post(
    '/api/log-erro',
    express.text({ type: '*/*', limit: LIMITE_TEXTO_LOG }),
    (req, res) => {
      const erro = lerErroDoNavegador(req.body);
      const origem = erro.arquivo
        ? ` [${recortar(erro.arquivo, 120)}${erro.linha ? ':' + erro.linha : ''}]`
        : '';

      console.log(
        `${logTime()}  ${requestIp(req).padEnd(15)} ERRO NO NAVEGADOR: ${recortar(erro.msg, 300)}${origem}  página: ${recortar(erro.pagina, 120)}`,
      );
      res.status(204).end();
    },
  );

  return router;
}

export function createSystemRouter({ port }) {
  const router = Router();

  // Sobre o servidor: se quem pede está no próprio computador (pode abrir a janela de pasta) e os endereços na rede
  router.get('/servidor', (req, res) => {
    const local = isLocalAddress(requestIp(req));

    res.json({
      local,
      escolher_pasta: local && canPickFolder(),
      enderecos: lanAddresses().map(ip => `http://${ip}:${port}`),
    });
  });

  return router;
}
