import { Router } from 'express';
import { exigePessoa } from '../../shared/http/middlewares.js';
import { corpoDe } from '../../shared/http/validar.js';

export function criarProjetosRouter({ projetos }) {
  const r = Router();

  r.post('/projetos', (req, res) => res.json(projetos.criar(exigePessoa(req), corpoDe(req))));
  r.get('/projetos/:id', (req, res) => res.json(projetos.detalhe(req.params.id)));
  r.put('/projetos/:id', (req, res) => {
    const pessoa = exigePessoa(req);
    res.json(projetos.atualizar(pessoa, req.params.id, corpoDe(req)));
  });
  r.delete('/projetos/:id', (req, res) => {
    exigePessoa(req);
    res.json(projetos.excluir(req.params.id, corpoDe(req).confirmar));
  });

  return r;
}
