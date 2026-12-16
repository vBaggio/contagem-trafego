// Utilidades de rede e do registro de acessos (a janela do servidor mostra o que chega pela rede).
import os from 'node:os';

// Endereço sem o prefixo IPv6-mapeado ("::ffff:192.168.0.5" → "192.168.0.5")
export const ipDoSocket = socket =>
  String((socket && socket.remoteAddress) || '').replace(/^::ffff:/, '');
export const ipDe = req => ipDoSocket(req.socket);

export const doProprioPc = ip => ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';

// Endereços IPv4 deste computador na rede local
export const enderecosRede = () =>
  Object.values(os.networkInterfaces())
    .flat()
    .filter(i => i && i.family === 'IPv4' && !i.internal)
    .map(i => i.address);

export const horaLog = () => new Date().toLocaleTimeString('pt-BR');

// Imprime a linha no máximo uma vez por intervalo para a mesma chave
export function criarLogUmaVez(agora) {
  const ultimoLog = new Map();

  return function logUmaVez(chave, intervalo, linha) {
    const instante = agora();
    if (instante - (ultimoLog.get(chave) || 0) < intervalo) return;

    ultimoLog.set(chave, instante);
    console.log(linha);
  };
}
