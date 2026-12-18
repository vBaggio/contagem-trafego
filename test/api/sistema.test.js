// Cópia de segurança do banco (POST /api/sistema/copia-de-seguranca) e encerramento limpo do server.js.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { criarAmbiente } from '../helpers/ambiente.js';
import { lanAddresses } from '../../src/lib/network.js';
import { COPIAS_MANTIDAS } from '../../src/config.js';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const ROTA = '/api/sistema/copia-de-seguranca';

let amb;
before(async () => {
  amb = await criarAmbiente();
});
after(async () => {
  await amb.fechar();
});

test('copia de segurança: do próprio computador cria o arquivo, que abre como banco com os mesmos dados', async () => {
  const ana = await amb.pessoa('Ana');
  const r = await amb.post(ROTA, null, {});
  assert.equal(r.status, 200);
  assert.equal(path.dirname(r.corpo.arquivo), amb.pastaCopias);
  assert.match(path.basename(r.corpo.arquivo), /^contagem-\d{4}-\d{2}-\d{2}-\d{6}\.db$/);
  assert.ok(fs.existsSync(r.corpo.arquivo));

  const copia = new DatabaseSync(r.corpo.arquivo, { readOnly: true });
  try {
    const nome = copia.prepare('SELECT nome FROM pessoas WHERE id = ?').get(ana.id);
    assert.equal(nome.nome, 'Ana');
  } finally {
    copia.close();
  }
});

test('copia de segurança: duas no mesmo segundo → 409; mantém só as mais recentes', async () => {
  amb.relogio.avancar(60_000);
  assert.equal((await amb.post(ROTA, null, {})).status, 200);
  assert.equal((await amb.post(ROTA, null, {})).status, 409);

  for (let i = 0; i < COPIAS_MANTIDAS + 3; i++) {
    amb.relogio.avancar(1000);
    await amb.post(ROTA, null, {});
  }

  const copias = fs.readdirSync(amb.pastaCopias);
  assert.equal(copias.length, COPIAS_MANTIDAS);
});

test('copia de segurança: pedido vindo de outro endereço da máquina (não loopback) → 403', async t => {
  const ip = lanAddresses()[0];
  if (!ip) return t.skip('sem endereço de rede neste computador');

  const servidor = await new Promise(ok => {
    const s = amb.app.listen(0, ip, () => ok(s));
  });

  try {
    const antes = fs.readdirSync(amb.pastaCopias).length;
    const r = await fetch(`http://${ip}:${servidor.address().port}${ROTA}`, { method: 'POST' });
    assert.equal(r.status, 403);
    assert.equal(fs.readdirSync(amb.pastaCopias).length, antes);
  } finally {
    servidor.closeAllConnections();
    await new Promise(ok => servidor.close(ok));
  }
});

// Porta livre para o servidor de verdade
const portaLivre = () =>
  new Promise(ok => {
    const s = net.createServer().listen(0, () => {
      const { port } = s.address();
      s.close(() => ok(port));
    });
  });

test('server.js --parar-com-stdin: fechar o stdin encerra com código 0 e fecha o banco', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'contagem-parar-'));
  const porta = await portaLivre();
  const filho = spawn(
    process.execPath,
    [
      '--disable-warning=ExperimentalWarning',
      path.join(RAIZ, 'server.js'),
      `--porta=${porta}`,
      `--banco=${path.join(dir, 'dados', 'contagem.db')}`,
      '--parar-com-stdin',
    ],
    { stdio: ['pipe', 'pipe', 'inherit'] },
  );

  try {
    await new Promise((ok, falha) => {
      const prazo = setTimeout(() => falha(new Error('o servidor não subiu')), 15000);
      filho.stdout.on('data', dados => {
        if (String(dados).includes('rodando')) {
          clearTimeout(prazo);
          ok();
        }
      });
      filho.once('exit', () => falha(new Error('o servidor saiu antes da hora')));
    });

    const saiu = new Promise(ok => filho.once('exit', codigo => ok(codigo)));
    filho.stdin.end();
    assert.equal(await saiu, 0);

    // Banco fechado de forma limpa: o WAL foi descarregado
    assert.equal(fs.existsSync(path.join(dir, 'dados', 'contagem.db-wal')), false);
  } finally {
    filho.kill();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('server.js --parar-com-stdin: porta ocupada → sai com código 1 em poucos segundos', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'contagem-ocupada-'));
  const ocupante = await new Promise(ok => {
    const s = net.createServer().listen(0, '0.0.0.0', () => ok(s));
  });
  const filho = spawn(
    process.execPath,
    [
      '--disable-warning=ExperimentalWarning',
      path.join(RAIZ, 'server.js'),
      `--porta=${ocupante.address().port}`,
      `--banco=${path.join(dir, 'dados', 'contagem.db')}`,
      '--parar-com-stdin',
    ],
    { stdio: ['pipe', 'ignore', 'ignore'] },
  );

  try {
    const codigo = await new Promise((ok, falha) => {
      const prazo = setTimeout(() => falha(new Error('o servidor não saiu')), 10000);
      filho.once('exit', c => {
        clearTimeout(prazo);
        ok(c);
      });
    });
    assert.equal(codigo, 1);
  } finally {
    filho.kill();
    await new Promise(ok => ocupante.close(ok));
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
