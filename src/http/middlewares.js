// Middlewares HTTP compartilhados: log de acessos, identificação, 404 da /api e tratamento de erros.
import { AppError, InternalError, UnauthorizedError, STATUS_BY_CLASS } from './errors.js';
import { LOG_REPETIDO_MS } from '../config.js';
import { isLocalAddress, logTime, requestIp } from '../lib/network.js';

const MENSAGEM_ERRO_INTERNO =
  'Erro interno no servidor. Tente de novo; se continuar, avise quem cuida do programa.';

// Registro de acessos vindos da rede (aparece na janela do servidor).
// Acessos do próprio computador não aparecem. Pedidos repetidos que deram certo
// (ex.: atualização automática a cada 5 s) aparecem no máximo a cada 30 s.
export function logRequests({ now, logOnce }) {
  return (req, res, next) => {
    const ip = requestIp(req);
    if (isLocalAddress(ip)) return next();

    const inicio = now();
    res.on('finish', () => {
      const linha = `${logTime()}  ${ip.padEnd(15)} ${req.method.padEnd(6)} ${req.originalUrl.slice(0, 80)} → ${res.statusCode} (${now() - inicio} ms)${req.pessoa ? '  ' + req.pessoa.nome : ''}`;

      if (res.statusCode >= 400 || req.method !== 'GET') console.log(linha);
      else logOnce(`${ip} ${req.path}`, LOG_REPETIDO_MS, linha);
    });

    next();
  };
}

// Cada navegador manda o id da pessoa no cabeçalho X-Pessoa (ou pessoa_id no corpo, p.ex. no sendBeacon)
export function identifyPerson({ identify }) {
  return (req, res, next) => {
    const id = Number(req.get('X-Pessoa') || (req.body && req.body.pessoa_id));
    if (id) {
      const pessoa = identify(id, requestIp(req));
      if (pessoa) req.pessoa = pessoa;
    }

    next();
  };
}

export function requirePerson(req) {
  if (!req.pessoa) throw new UnauthorizedError('Identifique-se com seu nome antes de continuar');

  return req.pessoa;
}

// A mesma conferência, como middleware: vem antes do validate (sem pessoa, 401 antes de qualquer 400)
export function needsPerson(req, res, next) {
  requirePerson(req);
  next();
}

export const apiNotFound = (req, res) => res.status(404).json({ erro: 'Rota não encontrada' });

// Erros de domínio mapeiam classe → status; os do próprio Express/body-parser/sendFile trazem `status`
// (JSON malformado = 400); o resto é 500.
function statusDe(err) {
  if (err instanceof AppError) {
    for (const [Classe, status] of STATUS_BY_CLASS) {
      if (err instanceof Classe) return status;
    }
    return 500;
  }

  return err.status || (err.type === 'entity.parse.failed' ? 400 : 500);
}

// Formato único de erro: { erro, ...extra }
// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  const status = statusDe(err);
  if (status >= 500) console.error(err);

  // O detalhe de um erro inesperado (SQL, caminho de arquivo…) fica só no log do servidor; o
  // cliente recebe a mensagem de um InternalError (escrita para ser mostrada) ou uma genérica
  const mensagemInterna = err instanceof InternalError ? err.message : MENSAGEM_ERRO_INTERNO;

  res.status(status).json({
    erro: status >= 500 ? mensagemInterna : err.message,
    ...(err.extra || {}),
  });
}
