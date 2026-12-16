// Horários, trechos assistidos e faixas de contagem.
// Arquivo usado pelo navegador e pelo servidor (mesmas regras nos dois lados).
//
// Convenção de horário: os horários "de relógio" do local são guardados em
// milissegundos cujos campos UTC (getUTCHours etc.) mostram a hora local.
// Assim nada depende do fuso configurado no computador de quem conta.

export const HORA = 3600000;

const dois = n => String(n).padStart(2, '0');
export const fmtHM = t => {
  const d = new Date(t);
  return dois(d.getUTCHours()) + ':' + dois(d.getUTCMinutes());
};
export const fmtHMS = t => {
  const d = new Date(t);
  return fmtHM(t) + ':' + dois(d.getUTCSeconds());
};
export const fmtData = t => {
  const d = new Date(t);
  return dois(d.getUTCDate()) + '/' + dois(d.getUTCMonth() + 1) + '/' + d.getUTCFullYear();
};
export function fmtDur(seg) {
  seg = Math.round(seg);
  const h = Math.floor(seg / 3600),
    m = Math.floor((seg % 3600) / 60),
    s = seg % 60;
  if (h) return h + ' h ' + dois(m) + ' min';
  if (m) return m + ' min ' + dois(s) + ' s';
  return s + ' s';
}
export const minutos = seg => Math.round((seg / 60) * 100) / 100;

// Início do vídeo no horário do local (ms "de relógio"), ou null
// Ordem: ajuste à mão → horário no nome do arquivo → horário gravado no arquivo.
// O nome vem antes porque celulares põem nele o INÍCIO em hora local, enquanto o horário gravado
// no arquivo pode ser o do FIM da gravação (Samsung) ou estar marcado como UTC sem ser (DJI).
export function inicioVideo(v, p) {
  if (!v) return null;
  if (v.inicio_manual != null) return v.inicio_manual;
  if (v.inicio_nome != null) return v.inicio_nome;
  if (v.inicio_meta != null) return v.inicio_meta + (metaEmUtc(v, p) ? p.fuso * HORA : 0);
  return null;
}

// O horário gravado no arquivo está em UTC? (cada vídeo pode ter o seu; senão vale o do projeto)
export const metaEmUtc = (v, p) => !!(v.meta_utc != null ? v.meta_utc : p.meta_utc);

// Compara o horário do arquivo com o do nome (celulares põem a hora local no nome) e
// descobre se o do arquivo está em UTC (1) ou já em hora local (0). Nulo = não dá para saber.
// Alguns celulares (Samsung) gravam o horário do FIM da gravação: confere também meta − duração.
export function detectarMetaUtc(inicioMeta, inicioNome, fuso, duracao = 0) {
  if (inicioMeta == null || inicioNome == null) return null;
  for (const desloc of [0, (duracao || 0) * 1000]) {
    const local = Math.abs(inicioMeta - desloc - inicioNome);
    const utc = Math.abs(inicioMeta - desloc + fuso * HORA - inicioNome);
    if (utc <= 120000 && utc < local) return 1;
    if (local <= 120000) return 0;
  }
  return null;
}

export function origemInicio(v, p) {
  if (v.inicio_manual != null) return 'ajustado à mão';
  if (v.inicio_nome != null) return 'nome do arquivo';
  if (v.inicio_meta != null)
    return metaEmUtc(v, p)
      ? 'arquivo, em UTC (convertido para UTC ' + (p.fuso >= 0 ? '+' : '') + p.fuso + ')'
      : 'arquivo, já em hora local';
  if (v.inicio_nome != null) return 'nome do arquivo';
  return 'sem horário';
}

// Celulares e drones novos põem data e hora local no nome: 20261016_163831.mp4, DJI_20261016163737_0001.MP4
export function horaDoNome(nome) {
  const m = String(nome).match(/(20\d\d)(\d\d)(\d\d)[_-]?(\d\d)(\d\d)(\d\d)/);
  if (!m) return null;
  const [a, me, d, h, mi, s] = m.slice(1).map(Number);
  if (me < 1 || me > 12 || d < 1 || d > 31 || h > 23 || mi > 59 || s > 59) return null;
  return Date.UTC(a, me - 1, d, h, mi, s);
}

// ---------- Trechos [ini, fim] ----------

// Junta trechos que se encostam (com tolerância) — devolve lista nova e ordenada
export function juntar(lista, tol = 0) {
  const ord = lista.map(([a, b]) => [a, b]).sort((x, y) => x[0] - y[0]);
  const out = [];
  for (const [a, b] of ord) {
    const u = out[out.length - 1];
    if (u && a <= u[1] + tol) u[1] = Math.max(u[1], b);
    else out.push([a, b]);
  }
  return out;
}

// Tira de "lista" tudo o que já está em "outros"
export function subtrair(lista, outros) {
  const tirar = juntar(outros);
  const out = [];
  for (const [a0, b] of juntar(lista)) {
    // ponto isolado (contagem feita com o vídeo parado): fica se não estiver em "outros"
    if (a0 === b) {
      if (!dentro(tirar, a0)) out.push([a0, b]);
      continue;
    }
    let a = a0;
    for (const [x, y] of tirar) {
      if (y <= a || x >= b) continue;
      if (x > a) out.push([a, x]);
      a = Math.max(a, y);
      if (a >= b) break;
    }
    if (a < b) out.push([a, b]);
  }
  return out;
}

export function dentro(lista, t, folga = 0) {
  return lista.some(([a, b]) => t >= a - folga && t <= b + folga);
}

// ---------- Faixas ----------

// coberturas: [{ video_id, ini, fim, pessoa }] (segundos dentro do vídeo)
// Devolve os trechos em horário de relógio, já juntos: [{ i, f }]
export function trechosRelogio(coberturas, videosPorId, p) {
  const lista = [];
  for (const c of coberturas) {
    const ini = inicioVideo(videosPorId.get(c.video_id), p);
    if (ini == null) continue;
    lista.push([ini + c.ini * 1000, ini + c.fim * 1000]);
  }
  return juntar(lista, 1000).map(([i, f]) => ({ i, f }));
}

// Período da contagem do projeto, em horário de relógio: { i, f } (ms) ou null sem vídeos.
// Sem nada definido, vai do início do primeiro vídeo ao fim do último.
export function periodoContagem(p, videos) {
  const vs = (videos || []).filter(v => v.inicio != null && (v.fim != null || v.duracao));
  const fimDe = v => (v.fim != null ? v.fim : v.inicio + v.duracao * 1000);
  const vi = vs.length ? Math.min(...vs.map(v => v.inicio)) : null;
  const vf = vs.length ? Math.max(...vs.map(fimDe)) : null;
  let dia = null;
  if (p.data && /^\d{4}-\d{2}-\d{2}$/.test(p.data)) {
    const [a, m, d] = p.data.split('-').map(Number);
    dia = Date.UTC(a, m - 1, d);
  } else if (vi != null) dia = Math.floor(vi / 86400000) * 86400000;
  const i = p.hora_ini != null && dia != null ? dia + p.hora_ini * 1000 : vi;
  let f = vf;
  if (p.duracao_min && i != null) f = i + p.duracao_min * 60000;
  else if (p.hora_fim != null && dia != null) f = dia + p.hora_fim * 1000;
  if (i == null || f == null || f <= i)
    return i != null && vf != null && vf > i ? { i, f: vf } : null;
  return { i, f };
}

// Corta trechos nos limites dos blocos. origem = de onde as faixas partem (0 = horas cheias do relógio,
// ex.: 16:37:37–16:45:00, 16:45:00–17:00:00; ou o início do período, ex.: 16:37:26–16:52:26)
export function cortarEmBlocos(trechos, blocoMin, origem = 0) {
  const B = blocoMin * 60000;
  if (!B) return trechos.map(t => ({ i: t.i, f: t.f }));
  const out = [];
  for (const t of trechos) {
    let i = t.i;
    for (;;) {
      const corte = origem + Math.floor((i - origem) / B) * B + B;
      if (corte >= t.f) {
        out.push({ i, f: t.f });
        break;
      }
      out.push({ i, f: corte });
      i = corte;
    }
  }
  return out;
}

// Faixas de um conjunto de coberturas, com os vídeos e as pessoas de cada faixa
export function montarFaixas(coberturas, videosPorId, p) {
  const fx = cortarEmBlocos(
    trechosRelogio(coberturas, videosPorId, p),
    p.bloco_min,
    p.origem_faixas || 0,
  );
  const pedacos = [];
  for (const c of coberturas) {
    const v = videosPorId.get(c.video_id);
    const ini = inicioVideo(v, p);
    if (ini == null) continue;
    pedacos.push({ i: ini + c.ini * 1000, f: ini + c.fim * 1000, video: v.nome, pessoa: c.pessoa });
  }
  for (const f of fx) {
    const vids = new Set(),
      pes = new Set();
    for (const q of pedacos) {
      const toca = q.f > q.i ? q.i < f.f && q.f > f.i : q.i >= f.i && q.i <= f.f;
      if (toca) {
        vids.add(q.video);
        if (q.pessoa) pes.add(q.pessoa);
      }
    }
    f.videos = [...vids];
    f.pessoas = [...pes];
  }
  return fx;
}

export function faixaExata(fx, t) {
  for (let k = fx.length - 1; k >= 0; k--) if (t >= fx[k].i && t <= fx[k].f) return k;
  return -1;
}

export function faixaMaisPerto(fx, t) {
  const k = faixaExata(fx, t);
  if (k >= 0 || !fx.length) return k;
  let melhor = 0,
    dist = Infinity;
  fx.forEach((f, n) => {
    const d = t < f.i ? f.i - t : t - f.f;
    if (d < dist) {
      dist = d;
      melhor = n;
    }
  });
  return melhor;
}

// Avanços no vídeo (ex.: pular o semáforo parado) contam como assistidos: preenche os
// buracos entre os pedaços assistidos, até "maxPulo" segundos, sem invadir "bloqueados"
// (trechos que outras contagens já cobrem). O que sobra antes do primeiro e depois do
// último pedaço continua como não assistido.
export const PULO_MAX = 60; // buracos de até 1 min entre trechos assistidos contam como assistidos
export function preencherPulos(trechos, bloqueados = [], maxPulo = PULO_MAX) {
  const j = juntar(trechos, 0.6);
  const out = [];
  for (let i = 0; i < j.length; i++) {
    out.push(j[i]);
    if (i < j.length - 1) {
      const buraco = j[i + 1][0] - j[i][1];
      if (buraco > 0 && buraco <= maxPulo)
        out.push(...subtrair([[j[i][1], j[i + 1][0]]], bloqueados));
    }
  }
  return juntar(out, 0.6);
}
