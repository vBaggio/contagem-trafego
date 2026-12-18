import { Router } from 'express';

import { needsPerson } from '../../http/middlewares.js';
import { validate } from '../../http/validate.js';
import { projetosSchemas } from './projetos.schemas.js';

export function createProjetosRouter({ projetosService }) {
  const router = Router();

  router.post('/projetos', needsPerson, validate(projetosSchemas.criar), (req, res) => {
    res.json(projetosService.criar(req.pessoa, req.validated.body));
  });

  router.get('/projetos/:id', validate(projetosSchemas.porId), (req, res) => {
    res.json(projetosService.detalhe(req.validated.params.id));
  });

  router.put('/projetos/:id', needsPerson, validate(projetosSchemas.atualizar), (req, res) => {
    const { params, body } = req.validated;
    res.json(projetosService.atualizar(req.pessoa, params.id, body));
  });

  router.delete('/projetos/:id', needsPerson, validate(projetosSchemas.excluir), (req, res) => {
    const { params, body } = req.validated;
    res.json(projetosService.excluir(req.pessoa, params.id, body.confirmar));
  });

  return router;
}
