import { Router } from 'express';

import { needsPerson } from '../../http/middlewares.js';
import { validate } from '../../http/validate.js';
import { cadastroSchemas } from './cadastro.schemas.js';

export function createCadastroRouter({ cadastroService }) {
  const router = Router();

  router.post(
    '/projetos/:id/origens',
    needsPerson,
    validate(cadastroSchemas.criarOrigem),
    (req, res) => {
      const { params, body } = req.validated;
      res.json(cadastroService.criarOrigem(req.pessoa, params.id, body));
    },
  );

  router.put('/origens/:id', needsPerson, validate(cadastroSchemas.atualizarOrigem), (req, res) => {
    const { params, body } = req.validated;
    res.json(cadastroService.atualizarOrigem(req.pessoa, params.id, body));
  });

  router.delete(
    '/origens/:id',
    needsPerson,
    validate(cadastroSchemas.excluirOrigem),
    (req, res) => {
      const { params, query } = req.validated;
      res.json(cadastroService.excluirOrigem(req.pessoa, params.id, query.forcar));
    },
  );

  router.post(
    '/origens/:id/movimentos',
    needsPerson,
    validate(cadastroSchemas.criarMovimento),
    (req, res) => {
      const { params, body } = req.validated;
      res.json(cadastroService.criarMovimento(req.pessoa, params.id, body));
    },
  );

  router.put(
    '/movimentos/:id',
    needsPerson,
    validate(cadastroSchemas.atualizarMovimento),
    (req, res) => {
      const { params, body } = req.validated;
      res.json(cadastroService.atualizarMovimento(req.pessoa, params.id, body));
    },
  );

  router.delete(
    '/movimentos/:id',
    needsPerson,
    validate(cadastroSchemas.excluirMovimento),
    (req, res) => {
      const { params, query } = req.validated;
      res.json(cadastroService.excluirMovimento(req.pessoa, params.id, query.forcar));
    },
  );

  return router;
}
