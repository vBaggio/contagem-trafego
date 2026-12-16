import { Router } from 'express';
import { exigePessoa } from '../../shared/http/middlewares.js';
import { corpoDe } from '../../shared/http/validar.js';
import { ipDe } from '../../shared/rede.js';

export function criarPessoasRouter({ pessoas }) {
  const r = Router();

  r.post('/pessoas', (req, res) => res.json(pessoas.entrar(corpoDe(req).nome, ipDe(req))));
  r.get('/pessoas/eu', (req, res) => res.json(exigePessoa(req)));
  r.get('/pessoas/cores', (req, res) => res.json(pessoas.cores()));

  return r;
}
