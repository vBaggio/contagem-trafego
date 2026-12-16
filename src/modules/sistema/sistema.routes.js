import express, { Router } from 'express';
import { LIMITE_TEXTO_LOG } from '../../shared/config.js';
import { podeEscolherPasta } from '../../shared/windows/seletor-pasta.js';
import { doProprioPc, enderecosRede, horaLog, ipDe } from '../../shared/rede.js';

// Erros que acontecem no navegador de quem acessa (a página manda para cá). Fica antes da identificação:
// o navegador manda no sendBeacon, sem cabeçalhos próprios.
export function criarLogErroRouter() {
  const r = Router();

  r.post('/api/log-erro', express.text({ type: '*/*', limit: LIMITE_TEXTO_LOG }), (req, res) => {
    let d = req.body;
    if (typeof d === 'string') {
      try {
        d = JSON.parse(d);
      } catch {
        d = { msg: d };
      }
    }
    d = d || {};
    console.log(
      `${horaLog()}  ${ipDe(req).padEnd(15)} ERRO NO NAVEGADOR: ${String(d.msg || '').slice(0, 300)}${d.arquivo ? ' [' + String(d.arquivo).slice(0, 120) + (d.linha ? ':' + d.linha : '') + ']' : ''}  página: ${String(d.pagina || '').slice(0, 120)}`,
    );
    res.status(204).end();
  });

  return r;
}

export function criarSistemaRouter({ porta }) {
  const r = Router();

  // Sobre o servidor: se quem pede está no próprio computador (pode abrir a janela de pasta) e os endereços na rede
  r.get('/servidor', (req, res) => {
    const local = doProprioPc(ipDe(req));
    res.json({
      local,
      escolher_pasta: local && podeEscolherPasta(),
      enderecos: enderecosRede().map(ip => 'http://' + ip + ':' + porta),
    });
  });

  return r;
}
