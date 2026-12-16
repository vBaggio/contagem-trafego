// Servidor da Contagem de Tráfego: páginas + API + vídeos, para uso na rede local.
// A montagem do app (rotas) está em src/app.js; aqui só ficam as opções, o banco e a porta.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { abrirBanco } from './src/shared/db/conexao.js';
import { migrarDados } from './src/shared/db/migracoes.js';
import { createApp } from './src/app.js';
import { criarPresencasRepository } from './src/modules/sessoes/presencas.repository.js';
import { LIMPEZA_PRESENCAS_MS, LOG_REPETIDO_MS, PRESENCA_VALIDADE } from './src/shared/config.js';
import { criarLogUmaVez, doProprioPc, enderecosRede, horaLog, ipDoSocket } from './src/shared/rede.js';

const RAIZ = path.dirname(fileURLToPath(import.meta.url));
// Opções: --porta=8080 --banco=caminho.db (ou variáveis PORT e BANCO)
const arg = nome =>
  (process.argv.find(a => a.startsWith('--' + nome + '=')) || '').split('=').slice(1).join('=') || null;
const PORTA = Number(arg('porta') || process.env.PORT) || 8080;
const db = abrirBanco(arg('banco') || process.env.BANCO || path.join(RAIZ, 'dados', 'contagem.db'));
migrarDados(db);

const agora = () => Date.now();
const app = createApp({ db, agora, porta: PORTA });
const logUmaVez = criarLogUmaVez(agora);

// Janelas sem sinal saem da lista de presenças
const presencas = criarPresencasRepository(db);
setInterval(() => presencas.apagarVencidas(agora() - PRESENCA_VALIDADE), LIMPEZA_PRESENCAS_MS).unref();

const servidor = app.listen(PORTA, '0.0.0.0', () => {
  const ips = enderecosRede();
  console.log('\nContagem de Tráfego rodando.');
  console.log('  Neste computador:  http://localhost:' + PORTA);
  for (const ip of ips) console.log('  Na rede local:     http://' + ip + ':' + PORTA);
  console.log('\nDeixe esta janela aberta enquanto estiverem contando. Para parar: Ctrl+C.');
  console.log('Acessos vindos da rede aparecem abaixo:\n');
});
servidor.on('error', e => {
  if (e.code === 'EADDRINUSE')
    console.error(
      '\nA porta ' +
        PORTA +
        ' já está em uso: o servidor já está aberto em outra janela? Feche a outra ou use iniciar.bat --porta=8081\n',
    );
  else console.error(e);
  process.exitCode = 1;
});
// Cada conexão nova que chega da rede (antes mesmo de virar pedido)
servidor.on('connection', socket => {
  const ip = ipDoSocket(socket);
  if (!doProprioPc(ip)) logUmaVez('conexao ' + ip, LOG_REPETIDO_MS, `${horaLog()}  ${ip.padEnd(15)} conectou`);
});
