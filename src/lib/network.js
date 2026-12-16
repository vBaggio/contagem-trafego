// Utilidades de rede e do registro de acessos (a janela do servidor mostra o que chega pela rede).
import os from 'node:os';

// Endereço sem o prefixo IPv6-mapeado ("::ffff:192.168.0.5" → "192.168.0.5")
export const socketIp = socket =>
  String((socket && socket.remoteAddress) || '').replace(/^::ffff:/, '');
export const requestIp = req => socketIp(req.socket);

export const isLocalAddress = ip => ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';

// Endereços IPv4 deste computador na rede local
export const lanAddresses = () =>
  Object.values(os.networkInterfaces())
    .flat()
    .filter(i => i && i.family === 'IPv4' && !i.internal)
    .map(i => i.address);

export const logTime = () => new Date().toLocaleTimeString('pt-BR');

// Imprime a linha no máximo uma vez por intervalo para a mesma chave
export function createThrottledLog(now) {
  const ultimoLog = new Map();

  return function logOnce(chave, intervalo, linha) {
    const instante = now();
    if (instante - (ultimoLog.get(chave) || 0) < intervalo) return;

    ultimoLog.set(chave, instante);
    console.log(linha);
  };
}
