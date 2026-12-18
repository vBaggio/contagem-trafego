import fs from 'node:fs';
import express, { Router } from 'express';

import { LIMITE_TEXTO_LOG } from '../../config.js';
import { canPickFolder } from '../../lib/windows-folder-picker.js';
import { isLocalAddress, lanAddresses, logTime, requestIp } from '../../lib/network.js';

// Versão do programa, lida uma vez do package.json (que acompanha o programa no zip)
const VERSAO = JSON.parse(
  fs.readFileSync(new URL('../../../package.json', import.meta.url), 'utf8'),
).version;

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

/**
 * @param {object} deps
 * @param {number} deps.port
 * @param {import('./backup.service.js').BackupService} deps.backupService
 */
export function createSystemRouter({ port, backupService }) {
  const router = Router();

  // Sobre o servidor: a versão, se quem pede está no próprio computador (pode abrir a janela de pasta) e os endereços na rede
  router.get('/servidor', (req, res) => {
    const local = isLocalAddress(requestIp(req));

    res.json({
      versao: VERSAO,
      local,
      escolher_pasta: local && canPickFolder(),
      enderecos: lanAddresses().map(ip => `http://${ip}:${port}`),
    });
  });

  // Cópia de segurança do banco (o ícone da bandeja chama); só do próprio computador
  router.post('/sistema/copia-de-seguranca', (req, res) => {
    res.json(backupService.copiar({ local: isLocalAddress(requestIp(req)) }));
  });

  return router;
}
