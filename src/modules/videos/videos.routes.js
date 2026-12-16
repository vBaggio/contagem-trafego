import path from 'node:path';
import { Router } from 'express';
import { exigePessoa } from '../../shared/http/middlewares.js';
import { corpoDe } from '../../shared/http/validar.js';
import { doProprioPc, ipDe } from '../../shared/rede.js';

export function criarVideosRouter({ videos }) {
  const r = Router();

  r.post('/escolher-pasta', async (req, res) => {
    exigePessoa(req);
    res.json(await videos.escolherPastaNoServidor({ local: doProprioPc(ipDe(req)), inicial: corpoDe(req).inicial }));
  });

  r.post('/pasta/previa', async (req, res) => {
    exigePessoa(req);
    res.json(await videos.previaPasta(corpoDe(req).pasta));
  });

  r.post('/projetos/:id/videos/ler-pasta', async (req, res) => {
    const pessoa = exigePessoa(req);
    res.json(await videos.lerPasta(pessoa, req.params.id, corpoDe(req).pasta));
  });

  r.put('/videos/:id', (req, res) => {
    const pessoa = exigePessoa(req);
    res.json(videos.atualizar(pessoa, req.params.id, corpoDe(req)));
  });

  r.delete('/videos/:id', (req, res) => {
    const pessoa = exigePessoa(req);
    res.json(videos.excluir(pessoa, req.params.id));
  });

  // Transmite o vídeo (com suporte a pular para qualquer ponto)
  r.get('/videos/:id/arquivo', (req, res) => {
    const caminho = videos.caminhoDoArquivo(req.params.id);
    res.type('video/mp4');
    res.sendFile(path.resolve(caminho), { acceptRanges: true, dotfiles: 'allow' }, err => {
      if (err && !res.headersSent) res.status(err.status || 500).end();
    });
  });

  return r;
}
