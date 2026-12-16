import { Router } from 'express';
import { exigePessoa } from '../../shared/http/middlewares.js';
import { corpoDe } from '../../shared/http/validar.js';

export function criarCadastroRouter({ cadastro }) {
  const r = Router();
  // ?forcar=1 confirma a exclusão mesmo com contagens
  const forcar = req => req.query.forcar === '1';

  r.post('/projetos/:id/origens', (req, res) => {
    const pessoa = exigePessoa(req);
    res.json(cadastro.criarOrigem(pessoa, req.params.id, corpoDe(req)));
  });
  r.put('/origens/:id', (req, res) => {
    const pessoa = exigePessoa(req);
    res.json(cadastro.atualizarOrigem(pessoa, req.params.id, corpoDe(req)));
  });
  r.delete('/origens/:id', (req, res) => {
    const pessoa = exigePessoa(req);
    res.json(cadastro.excluirOrigem(pessoa, req.params.id, forcar(req)));
  });

  r.post('/origens/:id/movimentos', (req, res) => {
    const pessoa = exigePessoa(req);
    res.json(cadastro.criarMovimento(pessoa, req.params.id, corpoDe(req)));
  });
  r.put('/movimentos/:id', (req, res) => {
    const pessoa = exigePessoa(req);
    res.json(cadastro.atualizarMovimento(pessoa, req.params.id, corpoDe(req)));
  });
  r.delete('/movimentos/:id', (req, res) => {
    const pessoa = exigePessoa(req);
    res.json(cadastro.excluirMovimento(pessoa, req.params.id, forcar(req)));
  });

  return r;
}
