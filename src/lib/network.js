// Utilidades de rede e do registro de acessos (a janela do servidor mostra o que chega pela rede).
import os from 'node:os';

// Endereço sem o prefixo IPv6-mapeado ("::ffff:192.168.0.5" → "192.168.0.5")
/**
 * @param {import('node:net').Socket|undefined} socket
 * @returns {string}
 */
export const socketIp = socket =>
  String((socket && socket.remoteAddress) || '').replace(/^::ffff:/, '');
/**
 * @param {import('express').Request} req
 * @returns {string}
 */
export const requestIp = req => socketIp(req.socket);

/**
 * @param {string} ip
 * @returns {boolean}
 */
export const isLocalAddress = ip => ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';

// Endereços IPv4 deste computador na rede local
/**
 * @returns {string[]}
 */
export const lanAddresses = () =>
  Object.values(os.networkInterfaces())
    .flat()
    .filter(i => i && i.family === 'IPv4' && !i.internal)
    .map(i => i.address);

/**
 * @returns {string}
 */
export const logTime = () => new Date().toLocaleTimeString('pt-BR');

// Imprime a linha no máximo uma vez por intervalo para a mesma chave
/**
 * @param {() => number} now
 * @returns {(chave: string, intervalo: number, linha: string) => void}
 */
export function createThrottledLog(now) {
  const ultimoLog = new Map();

  return function logOnce(chave, intervalo, linha) {
    const instante = now();
    if (instante - (ultimoLog.get(chave) || 0) < intervalo) return;

    ultimoLog.set(chave, instante);
    console.log(linha);
  };
}
