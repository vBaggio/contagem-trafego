import { Router } from 'express';
import { exigePessoa } from '../../shared/http/middlewares.js';
import { corpoDe } from '../../shared/http/validar.js';
import { ipDe } from '../../shared/rede.js';

// Sessões de contagem, o que se conta nelas (itens, trechos assistidos) e a presença das janelas abertas
export function criarSessoesRouter({ sessoes, contagem, presenca }) {
  const r = Router();

  r.get('/projetos/:id/sessoes', (req, res) => res.json(sessoes.listarDoProjeto(req.params.id)));
  r.get('/movimentos/:id/ocupacao', (req, res) => res.json(sessoes.ocupacaoDoMovimento(req.params.id)));

  r.post('/sessoes', (req, res) => {
    const pessoa = exigePessoa(req);
    res.json(sessoes.criar(pessoa, corpoDe(req)));
  });
  r.get('/sessoes/:id/estado', (req, res) =>
    res.json(sessoes.estado(req.params.id, { identificada: !!req.pessoa, janela: req.query.janela })),
  );
  r.put('/sessoes/:id', (req, res) => {
    exigePessoa(req);
    res.json(sessoes.atualizarTrecho(req.params.id, corpoDe(req)));
  });
  r.post('/sessoes/:id/salvar', (req, res) => {
    const pessoa = exigePessoa(req);
    res.json(sessoes.salvar(pessoa, req.params.id));
  });
  r.post('/sessoes/:id/descartar', (req, res) => {
    const pessoa = exigePessoa(req);
    res.json(sessoes.descartar(pessoa, req.params.id, corpoDe(req).confirmar_de_outra_pessoa));
  });

  // Presença: uma janela por contagem
  r.post('/sessoes/:id/abrir', (req, res) => {
    const pessoa = exigePessoa(req);
    res.json(presenca.abrir(pessoa, req.params.id, corpoDe(req)));
  });
  r.post('/presencas/sinal', (req, res) => res.json(presenca.sinal(corpoDe(req))));
  r.post('/presencas/liberar', (req, res) => res.json(presenca.liberar(corpoDe(req).janela)));

  // Itens e trechos assistidos (a sessão precisa estar aberta nesta janela)
  r.post('/sessoes/:id/contagens', (req, res) => {
    const pessoa = exigePessoa(req);
    res.json(contagem.registrar(pessoa, ipDe(req), req.params.id, corpoDe(req)));
  });
  r.delete('/contagens/:id', (req, res) => {
    const pessoa = exigePessoa(req);
    res.json(contagem.desfazer(pessoa, req.params.id, { ajuste: req.query.motivo === 'ajuste' }));
  });
  r.post('/sessoes/:id/coberturas', (req, res) => {
    const pessoa = exigePessoa(req);
    res.json(contagem.cobrir(pessoa, req.params.id, corpoDe(req)));
  });
  r.post('/sessoes/:id/reiniciar', (req, res) => {
    const pessoa = exigePessoa(req);
    res.json(contagem.reiniciar(pessoa, req.params.id, corpoDe(req)));
  });
  r.post('/sessoes/:id/apagar-trecho', (req, res) => {
    const pessoa = exigePessoa(req);
    res.json(contagem.apagarTrecho(pessoa, req.params.id, corpoDe(req)));
  });

  return r;
}
