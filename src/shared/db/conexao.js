// Banco de dados SQLite (módulo node:sqlite, já incluso no Node 22.13+).
//
// Estrutura:
//   projeto ─┬─ vídeos (arquivos numa pasta do computador servidor)
//            ├─ origens ── movimentos (origem → destino)
//            └─ sessões de contagem (um movimento, um vídeo, um trecho, uma pessoa)
//                 ├─ contagens (cada item contado, no segundo do vídeo)
//                 └─ coberturas (trechos do vídeo já assistidos/contados)
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

const ESQUEMA = `
CREATE TABLE IF NOT EXISTS pessoas (
  id          INTEGER PRIMARY KEY,
  nome        TEXT NOT NULL UNIQUE COLLATE NOCASE,
  criado_em   INTEGER NOT NULL,
  visto_em    INTEGER,
  ultimo_ip   TEXT
);

CREATE TABLE IF NOT EXISTS projetos (
  id            INTEGER PRIMARY KEY,
  nome          TEXT NOT NULL,
  local         TEXT,
  obs           TEXT,
  pasta_videos  TEXT,
  fuso          REAL    NOT NULL DEFAULT -3,
  meta_utc      INTEGER NOT NULL DEFAULT 0,   -- padrão: horário gravado nos arquivos já é hora local (DJI grava assim, mesmo marcando UTC)
  bloco_min     INTEGER NOT NULL DEFAULT 15,
  -- Período da contagem: data (AAAA-MM-DD; nulo = dia do primeiro vídeo), início e fim em segundos do dia
  -- (nulo = início do primeiro vídeo / fim do último), ou fim = início + duracao_min
  data          TEXT,
  hora_ini      INTEGER,
  hora_fim      INTEGER,
  duracao_min   INTEGER,
  faixa_base    TEXT NOT NULL DEFAULT 'periodo',   -- faixas a partir do início do período ou das horas cheias ('relogio')
  encerrado     INTEGER NOT NULL DEFAULT 0,
  criado_em     INTEGER NOT NULL,
  criado_por    INTEGER REFERENCES pessoas(id)
);

CREATE TABLE IF NOT EXISTS videos (
  id             INTEGER PRIMARY KEY,
  projeto_id     INTEGER NOT NULL REFERENCES projetos(id) ON DELETE CASCADE,
  nome           TEXT NOT NULL,
  caminho        TEXT NOT NULL,
  tamanho        INTEGER,
  duracao        REAL,
  codec          TEXT,
  largura        INTEGER,
  altura         INTEGER,
  inicio_meta    INTEGER,   -- horário de criação gravado no arquivo (ms)
  inicio_nome    INTEGER,   -- horário tirado do nome do arquivo (ms, relógio local)
  inicio_manual  INTEGER,   -- horário ajustado à mão (ms, relógio local)
  meta_utc       INTEGER,   -- horário do arquivo em UTC? 1 sim, 0 já é hora local, nulo = padrão do projeto
  problema       TEXT,      -- vídeo com problema (não dá para assistir direito): o que foi contado nele merece recontagem
  UNIQUE (projeto_id, caminho)
);

-- Origem: ponto de partida (aproximação, acesso, calçada), identificada por um número.
-- "nome" é a descrição opcional. Define o tipo da contagem.
CREATE TABLE IF NOT EXISTS origens (
  id          INTEGER PRIMARY KEY,
  projeto_id  INTEGER NOT NULL REFERENCES projetos(id) ON DELETE CASCADE,
  codigo      TEXT NOT NULL,
  nome        TEXT NOT NULL DEFAULT '',
  tipo        TEXT NOT NULL CHECK (tipo IN ('veic', 'ped')),
  ordem       INTEGER NOT NULL DEFAULT 0,
  criado_em   INTEGER NOT NULL,
  UNIQUE (projeto_id, codigo)
);

-- Movimento: origem → destino. Origem é um número, destino uma letra; o código do
-- movimento é o par (ex.: 1A). "nome" é a descrição opcional do destino.
-- "tipo" acompanha a origem.
CREATE TABLE IF NOT EXISTS movimentos (
  id          INTEGER PRIMARY KEY,
  projeto_id  INTEGER NOT NULL REFERENCES projetos(id) ON DELETE CASCADE,
  origem_id   INTEGER NOT NULL REFERENCES origens(id) ON DELETE CASCADE,
  codigo      TEXT NOT NULL,
  destino     TEXT,
  nome        TEXT NOT NULL DEFAULT '',
  tipo        TEXT NOT NULL CHECK (tipo IN ('veic', 'ped')),
  ordem       INTEGER NOT NULL DEFAULT 0,
  criado_em   INTEGER NOT NULL,
  UNIQUE (projeto_id, codigo)
);

-- Sessão de contagem: uma pessoa contando um movimento num trecho [ini, fim] de um vídeo
-- (segundos no vídeo). Começa como rascunho ("andamento"); só as "salva" valem nos totais.
-- "substitui" = ao salvar, o que outras sessões salvas tinham contado no mesmo horário
-- (deste movimento, em qualquer vídeo) é descartado.
CREATE TABLE IF NOT EXISTS sessoes (
  id              INTEGER PRIMARY KEY,
  projeto_id      INTEGER NOT NULL REFERENCES projetos(id) ON DELETE CASCADE,
  movimento_id    INTEGER NOT NULL REFERENCES movimentos(id) ON DELETE CASCADE,
  video_id        INTEGER NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
  pessoa_id       INTEGER NOT NULL REFERENCES pessoas(id),
  ini             REAL NOT NULL,
  fim             REAL NOT NULL,
  substitui       INTEGER NOT NULL DEFAULT 0,
  status          TEXT NOT NULL DEFAULT 'andamento' CHECK (status IN ('andamento', 'salva', 'descartada')),
  criado_em       INTEGER NOT NULL,
  atualizado_em   INTEGER NOT NULL,
  salvo_em        INTEGER,
  descartado_em   INTEGER,
  descartado_por  INTEGER REFERENCES pessoas(id)
);
CREATE INDEX IF NOT EXISTS ix_sessoes_mov ON sessoes (movimento_id, status);
CREATE INDEX IF NOT EXISTS ix_sessoes_proj ON sessoes (projeto_id, status);

-- Cada item contado, no segundo "t" do vídeo da sessão. O horário real é calculado a partir
-- do início do vídeo; corrigir o início corrige todas as contagens.
CREATE TABLE IF NOT EXISTS contagens (
  id              TEXT PRIMARY KEY,
  sessao_id       INTEGER NOT NULL REFERENCES sessoes(id) ON DELETE CASCADE,
  t               REAL NOT NULL,
  categoria       TEXT NOT NULL,
  pessoa_id       INTEGER NOT NULL REFERENCES pessoas(id),
  ip              TEXT,
  criado_em       INTEGER NOT NULL,
  estimado        INTEGER NOT NULL DEFAULT 0,   -- 1 = lançado ao corrigir o valor da faixa à mão (estimativa)
  apagado_em      INTEGER,      -- desfeita, descartada ou substituída (fica guardada para conferência)
  apagado_por     INTEGER REFERENCES pessoas(id),
  apagado_motivo  TEXT
);
CREATE INDEX IF NOT EXISTS ix_contagens_sessao ON contagens (sessao_id);

-- Trechos do vídeo da sessão já assistidos/contados (segundos no vídeo).
CREATE TABLE IF NOT EXISTS coberturas (
  id         INTEGER PRIMARY KEY,
  sessao_id  INTEGER NOT NULL REFERENCES sessoes(id) ON DELETE CASCADE,
  ini        REAL NOT NULL,
  fim        REAL NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_coberturas_sessao ON coberturas (sessao_id);

-- Janela de navegador com uma sessão aberta (impede a mesma sessão em duas janelas
-- e mostra quem está contando agora). Renovada a cada poucos segundos.
CREATE TABLE IF NOT EXISTS presencas (
  janela     TEXT PRIMARY KEY,
  sessao_id  INTEGER NOT NULL REFERENCES sessoes(id) ON DELETE CASCADE,
  pessoa_id  INTEGER NOT NULL REFERENCES pessoas(id),
  desde      INTEGER NOT NULL,
  sinal_em   INTEGER NOT NULL,
  posicao    REAL
);

CREATE TABLE IF NOT EXISTS eventos (
  id          INTEGER PRIMARY KEY,
  projeto_id  INTEGER REFERENCES projetos(id) ON DELETE CASCADE,
  pessoa_id   INTEGER REFERENCES pessoas(id),
  texto       TEXT NOT NULL,
  criado_em   INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_eventos ON eventos (criado_em);
`;

export function abrirBanco(arquivo) {
  fs.mkdirSync(path.dirname(arquivo), { recursive: true });

  const db = new DatabaseSync(arquivo);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  db.exec(ESQUEMA);
  migrar(db);

  return db;
}

// Ajustes em bancos criados por versões anteriores
function migrar(db) {
  if (
    !db
      .prepare('PRAGMA table_info(contagens)')
      .all()
      .some(c => c.name === 'estimado')
  ) {
    db.exec('ALTER TABLE contagens ADD COLUMN estimado INTEGER NOT NULL DEFAULT 0');
  }

  const colsProj = db
    .prepare('PRAGMA table_info(projetos)')
    .all()
    .map(c => c.name);

  for (const [c, def] of [
    ['data', 'TEXT'],
    ['hora_ini', 'INTEGER'],
    ['hora_fim', 'INTEGER'],
    ['duracao_min', 'INTEGER'],
    ['faixa_base', "TEXT NOT NULL DEFAULT 'periodo'"],
  ]) {
    if (!colsProj.includes(c)) db.exec(`ALTER TABLE projetos ADD COLUMN ${c} ${def}`);
  }

  if (
    !db
      .prepare('PRAGMA table_info(videos)')
      .all()
      .some(c => c.name === 'problema')
  ) {
    db.exec('ALTER TABLE videos ADD COLUMN problema TEXT');
  }

  const colunas = db
    .prepare('PRAGMA table_info(movimentos)')
    .all()
    .map(c => c.name);

  if (!colunas.includes('destino')) {
    // Antes o movimento tinha só um código livre; o destino passa a ser separado (ex.: 1A → origem 1, destino A)
    db.exec('ALTER TABLE movimentos ADD COLUMN destino TEXT');

    const movs = db
      .prepare(
        'SELECT m.id, m.codigo, o.codigo AS oc FROM movimentos m JOIN origens o ON o.id = m.origem_id',
      )
      .all();

    for (const m of movs) {
      const codigo = String(m.codigo).toUpperCase();
      const origem = String(m.oc).toUpperCase();
      const destino =
        codigo.startsWith(origem) && codigo.length > origem.length
          ? codigo.slice(origem.length)
          : codigo;
      db.prepare('UPDATE movimentos SET destino = ? WHERE id = ?').run(destino, m.id);
    }
  }
}

// Executa a função dentro de uma transação (tudo ou nada). BEGIN IMMEDIATE trava a escrita já no
// início: a checagem e a gravação de uma regra (ex.: reservar um trecho) não se intercalam com
// as de outro pedido. Não é reentrante: não abra uma transação dentro de outra.
export function transacao(db, funcao) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const resultado = funcao();
    db.exec('COMMIT');
    return resultado;
  } catch (erro) {
    db.exec('ROLLBACK');
    throw erro;
  }
}

// node:sqlite não aceita undefined nem boolean como parâmetro
export function v(valor) {
  if (valor === undefined) return null;
  if (typeof valor === 'boolean') return valor ? 1 : 0;

  return valor;
}

// Violação de UNIQUE (ex.: código de origem repetido): os serviços a traduzem em Conflito
export const violouUnicidade = e => !!e && /UNIQUE constraint failed/i.test(e.message);
