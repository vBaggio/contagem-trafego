import { Router } from 'express';

import { requirePerson } from '../../http/middlewares.js';
import { validate } from '../../http/validate.js';
import { requestIp } from '../../lib/network.js';
import { pessoasSchemas } from './pessoas.schemas.js';

export function createPessoasRouter({ pessoasService }) {
  const router = Router();

  router.post('/pessoas', validate(pessoasSchemas.entrar), (req, res) =>
    res.json(pessoasService.entrar(req.validated.body.nome, requestIp(req))),
  );
  router.get('/pessoas/eu', (req, res) => res.json(requirePerson(req)));
  router.get('/pessoas/cores', (req, res) => res.json(pessoasService.cores()));

  return router;
}
