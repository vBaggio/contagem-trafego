// Ambiente de teste da API: banco temporário, relógio falso, app real (createApp) numa porta livre
// e vídeos MP4 sintéticos numa pasta temporária.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDatabase } from '../../src/database/connection.js';
import { runMigrations } from '../../migrations/index.js';
import { createApp } from '../../src/app.js';
import { gravarMp4 } from './mp4.js';

// Horário "de relógio" do local (campos UTC mostram a hora local), como o programa usa
export const H = (h, m = 0, s = 0) => Date.UTC(2026, 9, 16, h, m, s);
export const seg = (h, m = 0, s = 0) => h * 3600 + m * 60 + s; // segundos do dia

export const PORTA_FALSA = 4321;

export async function criarAmbiente({ inicioRelogio = Date.UTC(2026, 9, 17, 12, 0, 0) } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'contagem-teste-'));
  const db = openDatabase(
    process.env.TESTE_BANCO_ARQUIVO ? path.join(dir, 'teste.db') : ':memory:',
  ); // em memória: o fsync do disco deixava a suíte lenta;
  runMigrations(db);
  const relogio = {
    t: inicioRelogio,
    avancar(ms) {
      this.t += ms;
    },
    now() {
      return this.t;
    },
  };
  const pastaCopias = path.join(dir, 'copias');
  const app = createApp({ db, now: () => relogio.t, port: PORTA_FALSA, pastaCopias });
  const servidor = await new Promise(ok => {
    const s = app.listen(0, '127.0.0.1', () => ok(s));
  });
  const base = 'http://127.0.0.1:' + servidor.address().port;
  const pessoaId = p => (p && typeof p === 'object' ? p.id : p);

  // Chamada à API: devolve { status, corpo (JSON ou null), texto, headers }
  async function chamar(metodo, caminho, { pessoa, corpo, headers = {} } = {}) {
    const h = { ...headers };
    if (pessoa != null) h['X-Pessoa'] = String(pessoaId(pessoa));
    const init = { method: metodo, headers: h };
    if (corpo !== undefined) {
      h['Content-Type'] = 'application/json';
      init.body = JSON.stringify(corpo);
    }
    const r = await fetch(base + caminho, init);
    const texto = await r.text();
    let json = null;
    try {
      json = JSON.parse(texto);
    } catch {
      /* não é JSON */
    }
    return { status: r.status, corpo: json, texto, headers: r.headers };
  }
  const amb = {
    dir,
    pastaCopias,
    db,
    relogio,
    app,
    servidor,
    base,
    chamar,
    get: (c, pessoa) => chamar('GET', c, { pessoa }),
    post: (c, pessoa, corpo = {}) => chamar('POST', c, { pessoa, corpo }),
    put: (c, pessoa, corpo = {}) => chamar('PUT', c, { pessoa, corpo }),
    del: (c, pessoa, corpo) => chamar('DELETE', c, { pessoa, corpo }),
    // Cria (ou acha) uma pessoa e devolve { id, nome }
    async pessoa(nome) {
      const r = await amb.post('/api/pessoas', null, { nome });
      if (r.status !== 200) throw new Error('pessoa: ' + r.texto);
      return r.corpo;
    },
    // Pasta nova dentro do diretório temporário
    pasta(nome) {
      const p = path.join(dir, nome);
      fs.mkdirSync(p, { recursive: true });
      return p;
    },
    async fechar() {
      await new Promise(ok => {
        servidor.closeAllConnections?.();
        servidor.close(ok);
      });
      db.close();
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
  return amb;
}

// Vídeos do cenário padrão (drone DJI e celular), numa pasta própria
export function gravarVideosPadrao(pasta) {
  // Drone: sem hora no nome; o horário gravado no arquivo é a hora local 16:37:26 (como a DJI grava)
  gravarMp4(pasta, 'DJI_0001.MOV', {
    duracao: 546,
    criacao: H(16, 37, 26),
    formato: 'hvc1',
    largura: 3840,
    altura: 2160,
  });
  // Celular: o nome traz o início (16:38:31); o horário do arquivo coincide
  gravarMp4(pasta, '20261016_163831.mp4', {
    duracao: 600,
    criacao: H(16, 38, 31),
    formato: 'avc1',
    largura: 1280,
    altura: 720,
  });
}

// Monta o cenário comum: pessoas Ana e Beto, projeto com os dois vídeos lidos da pasta,
// origem 1 (veículos) com destinos A e B, origem 2 (pedestres) com destino A.
//   drone   16:37:26–16:46:32 (546 s)
//   celular 16:38:31–16:48:31 (600 s)
export async function montarCenario(amb, { videos = true, nomeProjeto = 'Cruzamento Teste' } = {}) {
  const ana = await amb.pessoa('Ana');
  const beto = await amb.pessoa('Beto');
  const r = await amb.post('/api/projetos', ana, { nome: nomeProjeto, local: 'Av. Principal' });
  const projetoId = r.corpo.id;
  const c = { ana, beto, projetoId, pasta: null, videos: {}, origens: {}, movs: {} };
  if (videos) {
    c.pasta = amb.pasta('videos-' + projetoId);
    gravarVideosPadrao(c.pasta);
    const lp = await amb.post(`/api/projetos/${projetoId}/videos/ler-pasta`, ana, {
      pasta: c.pasta,
    });
    if (lp.status !== 200) throw new Error('ler-pasta: ' + lp.texto);
    const dados = await amb.get(`/api/projetos/${projetoId}`, ana);
    for (const v of dados.corpo.videos)
      c.videos[v.nome === 'DJI_0001.MOV' ? 'drone' : 'celular'] = v.id;
  }
  const o1 = await amb.post(`/api/projetos/${projetoId}/origens`, ana, {
    codigo: '1',
    nome: 'Av. Norte',
    tipo: 'veic',
  });
  const o2 = await amb.post(`/api/projetos/${projetoId}/origens`, ana, {
    codigo: '2',
    nome: 'Calçada Leste',
    tipo: 'ped',
  });
  c.origens = { o1: o1.corpo.id, o2: o2.corpo.id };
  const mA = await amb.post(`/api/origens/${o1.corpo.id}/movimentos`, ana, {
    destino: 'a',
    nome: 'Posto',
  });
  const mB = await amb.post(`/api/origens/${o1.corpo.id}/movimentos`, ana, { destino: 'B' });
  const pA = await amb.post(`/api/origens/${o2.corpo.id}/movimentos`, ana, { destino: 'A' });
  c.movs = { m1A: mA.corpo.id, m1B: mB.corpo.id, m2A: pA.corpo.id };
  return c;
}

// Começa uma contagem e abre a janela. Devolve { id, janela }.
let contadorJanela = 0;
export async function iniciarSessao(
  amb,
  c,
  { pessoa = c.ana, mov = 'm1A', video = 'drone', ini = 0, fim, substitui = false, janela } = {},
) {
  const corpo = { movimento_id: c.movs[mov], video_id: c.videos[video], ini, substitui };
  if (fim !== undefined) corpo.fim = fim;
  const r = await amb.post('/api/sessoes', pessoa, corpo);
  if (r.status !== 200) throw new Error('iniciarSessao: ' + r.status + ' ' + r.texto);
  const j = janela || 'janela-' + ++contadorJanela;
  const a = await amb.post(`/api/sessoes/${r.corpo.id}/abrir`, pessoa, { janela: j });
  if (a.status !== 200) throw new Error('abrir: ' + a.status + ' ' + a.texto);
  return { id: r.corpo.id, janela: j, pessoa };
}

let contadorItem = 0;
// Conta um item (id gerado no "cliente")
export function contar(amb, sessao, t, categoria = 'leves', extra = {}) {
  return amb.post(
    `/api/sessoes/${sessao.id}/contagens`,
    'pessoa' in extra ? extra.pessoa : sessao.pessoa,
    {
      id: extra.id || 'item-' + ++contadorItem,
      t,
      categoria,
      janela: extra.janela || sessao.janela,
      ...('estimado' in extra ? { estimado: extra.estimado } : {}),
    },
  );
}

export const cobrir = (amb, sessao, trechos) =>
  amb.post(`/api/sessoes/${sessao.id}/coberturas`, sessao.pessoa, {
    trechos,
    janela: sessao.janela,
  });
export const salvar = (amb, sessao, pessoa, corpo = {}) =>
  amb.post(`/api/sessoes/${sessao.id}/salvar`, pessoa || sessao.pessoa, corpo);
export const estado = async (amb, sessao, pessoa) =>
  (
    await amb.get(
      `/api/sessoes/${sessao.id}/estado?janela=${sessao.janela}`,
      pessoa || sessao.pessoa,
    )
  ).corpo;
