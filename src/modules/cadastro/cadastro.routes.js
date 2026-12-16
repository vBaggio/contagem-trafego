import { Router } from 'express';

import { requirePerson } from '../../http/middlewares.js';
import { bodyOf } from '../../http/validation.js';

export function criarCadastroRouter({ cadastroService }) {
  const router = Router();

  // ?forcar=1 confirma a exclusão mesmo com contagens
  const forcar = req => req.query.forcar === '1';

  router.post('/projetos/:id/origens', (req, res) => {
    const pessoa = requirePerson(req);
    res.json(cadastroService.criarOrigem(pessoa, req.params.id, bodyOf(req)));
  });

  router.put('/origens/:id', (req, res) => {
    const pessoa = requirePerson(req);
    res.json(cadastroService.atualizarOrigem(pessoa, req.params.id, bodyOf(req)));
  });

  router.delete('/origens/:id', (req, res) => {
    const pessoa = requirePerson(req);
    res.json(cadastroService.excluirOrigem(pessoa, req.params.id, forcar(req)));
  });

  router.post('/origens/:id/movimentos', (req, res) => {
    const pessoa = requirePerson(req);
    res.json(cadastroService.criarMovimento(pessoa, req.params.id, bodyOf(req)));
  });

  router.put('/movimentos/:id', (req, res) => {
    const pessoa = requirePerson(req);
    res.json(cadastroService.atualizarMovimento(pessoa, req.params.id, bodyOf(req)));
  });

  router.delete('/movimentos/:id', (req, res) => {
    const pessoa = requirePerson(req);
    res.json(cadastroService.excluirMovimento(pessoa, req.params.id, forcar(req)));
  });

  return router;
}
