// Servidor local: recusa Host desconhecido e pedidos de outros sites; cabeçalhos de segurança.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { criarAmbiente } from '../helpers/ambiente.js';

let amb;
before(async () => {
  amb = await criarAmbiente();
});
after(async () => {
  await amb.fechar();
});

const porta = () => new URL(amb.base).port;

// O fetch não deixa trocar o Host; com node:http dá para mandar o que o navegador mandaria
const comHost = (host, caminho = '/api/servidor') =>
  new Promise((ok, falha) => {
    const req = http.get(
      { host: '127.0.0.1', port: porta(), path: caminho, headers: { Host: host } },
      res => {
        let texto = '';
        res.on('data', d => (texto += d));
        res.on('end', () => ok({ status: res.statusCode, texto }));
      },
    );
    req.on('error', falha);
  });

test('Host de fora (DNS rebinding) é recusado com 403', async () => {
  for (const host of ['evil.com', 'evil.com:8080', 'sub.exemplo.org']) {
    const r = await comHost(host);
    assert.equal(r.status, 403, host);
    assert.match(r.texto, /^Endereço não reconhecido\. Abra o programa/);
  }
});

test('localhost, IPs (v4 e v6), nome do computador e nomes .local passam', async () => {
  const hosts = [
    `localhost:${porta()}`,
    `127.0.0.1:${porta()}`,
    `[::1]:${porta()}`,
    `192.168.0.15:${porta()}`,
    `PC-DO-LAB:${porta()}`,
    `pc-do-lab.local:${porta()}`,
  ];
  for (const host of hosts) {
    const r = await comHost(host);
    assert.equal(r.status, 200, host);
  }
});

test('Origin de outro site em método que altera dados é recusado; GET e Origin do próprio site passam', async () => {
  const corpo = { nome: 'Fulano' };
  let r = await amb.chamar('POST', '/api/pessoas', {
    corpo,
    headers: { Origin: 'https://evil.com' },
  });
  assert.equal(r.status, 403);
  assert.deepEqual(r.corpo, { erro: 'Pedido de outro site recusado' });

  r = await amb.chamar('POST', '/api/pessoas', { corpo, headers: { Origin: 'null' } });
  assert.equal(r.status, 403);

  r = await amb.chamar('GET', '/api/servidor', { headers: { Origin: 'https://evil.com' } });
  assert.equal(r.status, 200);

  r = await amb.chamar('POST', '/api/pessoas', { corpo, headers: { Origin: amb.base } });
  assert.equal(r.status, 200);
});

test('pedido sem Origin (lançador, ferramentas) passa', async () => {
  const r = await amb.chamar('POST', '/api/pessoas', { corpo: { nome: 'Sem Origem' } });
  assert.equal(r.status, 200);
});

test('respostas levam nosniff, Referrer-Policy e Content-Security-Policy', async () => {
  for (const caminho of ['/api/servidor', '/']) {
    const { headers } = await amb.chamar('GET', caminho);
    assert.equal(headers.get('x-content-type-options'), 'nosniff');
    assert.equal(headers.get('referrer-policy'), 'no-referrer');
    const csp = headers.get('content-security-policy');
    assert.ok(csp.includes("default-src 'self'"), csp);
    assert.ok(csp.includes("frame-ancestors 'none'"), csp);
  }
});
