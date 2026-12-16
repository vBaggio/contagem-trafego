// Middlewares HTTP compartilhados: log de acessos, identificação, 404 da /api e tratamento de erros.
import { ErroDominio, NaoIdentificado, STATUS_POR_CLASSE } from './erros.js';
import { LOG_REPETIDO_MS } from '../config.js';
import { doProprioPc, horaLog, ipDe } from '../rede.js';

// Registro de acessos vindos da rede (aparece na janela do servidor).
// Acessos do próprio computador não aparecem. Pedidos repetidos que deram certo
// (ex.: atualização automática a cada 5 s) aparecem no máximo a cada 30 s.
export function registrarAcessos({ agora, logUmaVez }) {
  return (req, res, next) => {
    const ip = ipDe(req);
    if (doProprioPc(ip)) return next();

    const inicio = agora();
    res.on('finish', () => {
      const linha = `${horaLog()}  ${ip.padEnd(15)} ${req.method.padEnd(6)} ${req.originalUrl.slice(0, 80)} → ${res.statusCode} (${agora() - inicio} ms)${req.pessoa ? '  ' + req.pessoa.nome : ''}`;

      if (res.statusCode >= 400 || req.method !== 'GET') console.log(linha);
      else logUmaVez(`${ip} ${req.path}`, LOG_REPETIDO_MS, linha);
    });

    next();
  };
}

// Cada navegador manda o id da pessoa no cabeçalho X-Pessoa (ou pessoa_id no corpo, p.ex. no sendBeacon)
export function identificarPessoa({ identificar }) {
  return (req, res, next) => {
    const id = Number(req.get('X-Pessoa') || (req.body && req.body.pessoa_id));
    if (id) {
      const pessoa = identificar(id, ipDe(req));
      if (pessoa) req.pessoa = pessoa;
    }

    next();
  };
}

export function exigePessoa(req) {
  if (!req.pessoa) throw new NaoIdentificado('Identifique-se com seu nome antes de continuar');

  return req.pessoa;
}

export const rotaNaoEncontrada = (req, res) =>
  res.status(404).json({ erro: 'Rota não encontrada' });

// Erros de domínio mapeiam classe → status; os do próprio Express/body-parser/sendFile trazem `status`
// (JSON malformado = 400); o resto é 500.
function statusDe(err) {
  if (err instanceof ErroDominio) {
    for (const [Classe, status] of STATUS_POR_CLASSE) {
      if (err instanceof Classe) return status;
    }
    return 500;
  }

  return err.status || (err.type === 'entity.parse.failed' ? 400 : 500);
}

// Formato único de erro: { erro, ...extra }
// eslint-disable-next-line no-unused-vars
export function tratarErros(err, req, res, next) {
  const status = statusDe(err);
  if (status >= 500) console.error(err);

  res.status(status).json({
    erro: status >= 500 ? 'Erro interno no servidor: ' + err.message : err.message,
    ...(err.extra || {}),
  });
}
