// Middleware de validação das rotas com Zod: confere (e converte) params, query e corpo antes do
// handler. Em falha, responde 400 com a primeira mensagem (em português) que os schemas definem.
// O resultado fica em `req.validated` ({ params, query, body }): no Express 5 `req.query` é só leitura.
import { BadRequestError } from './errors.js';

const MENSAGEM_PADRAO = 'Dados inválidos';

/** Express 5 deixa req.body indefinido quando ninguém leu um corpo; só objeto simples vale. */
const corpoDe = req =>
  req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};

/**
 * @param {{ body?: import('zod').ZodType, params?: import('zod').ZodType, query?: import('zod').ZodType }} schemas
 * @returns {import('express').RequestHandler}
 */
export function validate({ body, params, query }) {
  return (req, res, next) => {
    const validado = { ...req.validated };
    const partes = [
      ['params', params, req.params],
      ['query', query, req.query],
      ['body', body, corpoDe(req)],
    ];

    for (const [parte, schema, entrada] of partes) {
      if (!schema) continue;

      const resultado = schema.safeParse(entrada);
      if (!resultado.success) {
        throw new BadRequestError(resultado.error.issues[0]?.message || MENSAGEM_PADRAO);
      }

      validado[parte] = resultado.data;
    }

    req.validated = validado;
    next();
  };
}
