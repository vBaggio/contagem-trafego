import { Router } from 'express';

import { exigePessoa } from '../../shared/http/middlewares.js';
import { corpoDe } from '../../shared/http/validar.js';

export function criarProjetosRouter({ projetosService }) {
  const router = Router();

  router.post('/projetos', (req, res) => {
    res.json(projetosService.criar(exigePessoa(req), corpoDe(req)));
  });

  router.get('/projetos/:id', (req, res) => {
    res.json(projetosService.detalhe(req.params.id));
  });

  router.put('/projetos/:id', (req, res) => {
    const pessoa = exigePessoa(req);
    res.json(projetosService.atualizar(pessoa, req.params.id, corpoDe(req)));
  });

  router.delete('/projetos/:id', (req, res) => {
    exigePessoa(req);
    res.json(projetosService.excluir(req.params.id, corpoDe(req).confirmar));
  });

  return router;
}
