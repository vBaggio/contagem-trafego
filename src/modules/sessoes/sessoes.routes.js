import { Router } from 'express';

import { requirePerson } from '../../http/middlewares.js';
import { bodyOf } from '../../http/validation.js';
import { requestIp } from '../../lib/network.js';

// Sessões de contagem, o que se conta nelas (itens, trechos assistidos) e a presença das janelas abertas
export function criarSessoesRouter({ sessoesService, contagemService, presencaService }) {
  const router = Router();

  router.get('/projetos/:id/sessoes', (req, res) => {
    res.json(sessoesService.listarDoProjeto(req.params.id));
  });

  router.get('/movimentos/:id/ocupacao', (req, res) => {
    res.json(sessoesService.ocupacaoDoMovimento(req.params.id));
  });

  router.post('/sessoes', (req, res) => {
    const pessoa = requirePerson(req);
    res.json(sessoesService.criar(pessoa, bodyOf(req)));
  });

  router.get('/sessoes/:id/estado', (req, res) => {
    const consulta = { identificada: !!req.pessoa, janela: req.query.janela };
    res.json(sessoesService.estado(req.params.id, consulta));
  });

  router.put('/sessoes/:id', (req, res) => {
    requirePerson(req);
    res.json(sessoesService.atualizarTrecho(req.params.id, bodyOf(req)));
  });

  router.post('/sessoes/:id/salvar', (req, res) => {
    const pessoa = requirePerson(req);
    res.json(sessoesService.salvar(pessoa, req.params.id));
  });

  router.post('/sessoes/:id/descartar', (req, res) => {
    const pessoa = requirePerson(req);
    res.json(
      sessoesService.descartar(pessoa, req.params.id, bodyOf(req).confirmar_de_outra_pessoa),
    );
  });

  // Presença: uma janela por contagem
  router.post('/sessoes/:id/abrir', (req, res) => {
    const pessoa = requirePerson(req);
    res.json(presencaService.abrir(pessoa, req.params.id, bodyOf(req)));
  });

  router.post('/presencas/sinal', (req, res) => {
    res.json(presencaService.sinal(bodyOf(req)));
  });

  router.post('/presencas/liberar', (req, res) => {
    res.json(presencaService.liberar(bodyOf(req).janela));
  });

  // Itens e trechos assistidos (a sessão precisa estar aberta nesta janela)
  router.post('/sessoes/:id/contagens', (req, res) => {
    const pessoa = requirePerson(req);
    res.json(contagemService.registrar(pessoa, requestIp(req), req.params.id, bodyOf(req)));
  });

  router.delete('/contagens/:id', (req, res) => {
    const pessoa = requirePerson(req);
    res.json(
      contagemService.desfazer(pessoa, req.params.id, { ajuste: req.query.motivo === 'ajuste' }),
    );
  });

  router.post('/sessoes/:id/coberturas', (req, res) => {
    const pessoa = requirePerson(req);
    res.json(contagemService.cobrir(pessoa, req.params.id, bodyOf(req)));
  });

  router.post('/sessoes/:id/reiniciar', (req, res) => {
    const pessoa = requirePerson(req);
    res.json(contagemService.reiniciar(pessoa, req.params.id, bodyOf(req)));
  });

  router.post('/sessoes/:id/apagar-trecho', (req, res) => {
    const pessoa = requirePerson(req);
    res.json(contagemService.apagarTrecho(pessoa, req.params.id, bodyOf(req)));
  });

  return router;
}
