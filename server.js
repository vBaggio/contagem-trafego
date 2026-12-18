// Servidor da Contagem de Tráfego: páginas + API + vídeos, para uso na rede local.
// A montagem do app (rotas) está em src/app.js; aqui só ficam as opções, o banco e a porta.
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { openDatabase } from './src/database/connection.js';
import { runMigrations } from './migrations/index.js';
import { createApp } from './src/app.js';
import { PresencasRepository } from './src/modules/sessoes/presencas.repository.js';
import { LIMPEZA_PRESENCAS_MS, LOG_REPETIDO_MS, PRESENCA_VALIDADE } from './src/config.js';
import {
  createThrottledLog,
  isLocalAddress,
  lanAddresses,
  logTime,
  socketIp,
} from './src/lib/network.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));

// Opções: --porta=8080 --banco=caminho.db (ou variáveis PORT e BANCO)
const option = nome => {
  const argumento = process.argv.find(a => a.startsWith(`--${nome}=`));
  if (!argumento) return null;

  return argumento.split('=').slice(1).join('=') || null;
};

const PORT = Number(option('porta') || process.env.PORT) || 8080;
const DB_FILE = option('banco') || process.env.BANCO || path.join(ROOT, 'dados', 'contagem.db');

// O lançador da bandeja fecha o stdin para pedir a saída (no Windows não há SIGTERM entre processos)
const STOP_WITH_STDIN = process.argv.includes('--parar-com-stdin');

const db = openDatabase(DB_FILE);
runMigrations(db);

const now = () => Date.now();
const pastaCopias = path.join(path.dirname(DB_FILE), 'copias');
const app = createApp({ db, now, port: PORT, pastaCopias });
const logOnce = createThrottledLog(now);

// Janelas sem sinal saem da lista de presenças
const presencasRepository = new PresencasRepository(db);
setInterval(
  () => presencasRepository.apagarVencidas(now() - PRESENCA_VALIDADE),
  LIMPEZA_PRESENCAS_MS,
).unref();

const server = app.listen(PORT, '0.0.0.0', () => {
  console.log('\nContagem de Tráfego rodando.');
  console.log('  Neste computador:  http://localhost:' + PORT);
  for (const ip of lanAddresses()) console.log(`  Na rede local:     http://${ip}:${PORT}`);
  console.log('\nDeixe esta janela aberta enquanto estiverem contando. Para parar: Ctrl+C.');
  console.log('Acessos vindos da rede aparecem abaixo:\n');
});

server.on('error', erro => {
  if (erro.code === 'EADDRINUSE') {
    console.error(
      `\nA porta ${PORT} já está em uso: o server já está aberto em outra janela? Feche a outra ou use iniciar.bat --porta=8081\n`,
    );
  } else {
    console.error(erro);
  }
  // Sai de fato: com --parar-com-stdin o stdin aberto manteria o processo vivo sem servidor
  process.exit(1);
});

// Cada conexão nova que chega da rede (antes mesmo de virar pedido)
server.on('connection', socket => {
  const ip = socketIp(socket);
  if (isLocalAddress(ip)) return;

  logOnce('conexao ' + ip, LOG_REPETIDO_MS, `${logTime()}  ${ip.padEnd(15)} conectou`);
});

// Encerramento limpo: para de aceitar pedidos, fecha o banco (descarrega o WAL) e sai com código 0
let encerrando = false;
function shutdown() {
  if (encerrando) return;
  encerrando = true;

  server.close(() => {
    db.close();
    process.exit(0);
  });
  server.closeAllConnections();

  // Se algo travar o fechamento, sai assim mesmo
  setTimeout(() => process.exit(0), 3000).unref();
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

if (STOP_WITH_STDIN) {
  process.stdin.on('end', shutdown);
  process.stdin.on('error', shutdown);
  process.stdin.resume();
}
