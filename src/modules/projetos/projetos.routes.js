import { Router } from 'express';

import { requirePerson } from '../../http/middlewares.js';
import { bodyOf } from '../../http/validation.js';

export function criarProjetosRouter({ projetosService }) {
  const router = Router();

  router.post('/projetos', (req, res) => {
    res.json(projetosService.criar(requirePerson(req), bodyOf(req)));
  });

  router.get('/projetos/:id', (req, res) => {
    res.json(projetosService.detalhe(req.params.id));
  });

  router.put('/projetos/:id', (req, res) => {
    const pessoa = requirePerson(req);
    res.json(projetosService.atualizar(pessoa, req.params.id, bodyOf(req)));
  });

  router.delete('/projetos/:id', (req, res) => {
    requirePerson(req);
    res.json(projetosService.excluir(req.params.id, bodyOf(req).confirmar));
  });

  return router;
}
