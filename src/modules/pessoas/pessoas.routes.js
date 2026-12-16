import { Router } from 'express';

import { exigePessoa } from '../../shared/http/middlewares.js';
import { corpoDe } from '../../shared/http/validar.js';
import { ipDe } from '../../shared/rede.js';

export function criarPessoasRouter({ pessoasService }) {
  const router = Router();

  router.post('/pessoas', (req, res) =>
    res.json(pessoasService.entrar(corpoDe(req).nome, ipDe(req))),
  );
  router.get('/pessoas/eu', (req, res) => res.json(exigePessoa(req)));
  router.get('/pessoas/cores', (req, res) => res.json(pessoasService.cores()));

  return router;
}
