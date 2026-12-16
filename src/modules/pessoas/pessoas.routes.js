import { Router } from 'express';

import { requirePerson } from '../../http/middlewares.js';
import { bodyOf } from '../../http/validation.js';
import { requestIp } from '../../lib/network.js';

export function criarPessoasRouter({ pessoasService }) {
  const router = Router();

  router.post('/pessoas', (req, res) =>
    res.json(pessoasService.entrar(bodyOf(req).nome, requestIp(req))),
  );
  router.get('/pessoas/eu', (req, res) => res.json(requirePerson(req)));
  router.get('/pessoas/cores', (req, res) => res.json(pessoasService.cores()));

  return router;
}
