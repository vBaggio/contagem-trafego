// Contas da tela de contagem (funções puras, sem DOM): trechos bloqueados, faixas, totais,
// janela visível da barra e para onde ir depois desta contagem.
//
// `dados` é a resposta de /api/sessoes/:id/estado: { sessao, video, videos, projeto, movimento,
// salvas, rascunhos, coberturas, contagens, ... }. Tempos em segundos do vídeo, salvo `i`/`f` (relógio).
import { zeros } from '/domain/categorias.js';
import {
  subtrair,
  preencherPulos,
  montarFaixas,
  faixaMaisPerto,
  faixaExata,
} from '/domain/faixas.js';
import { recortar } from './trechos.js';

// A barra e o vídeo ficam só no trecho desta contagem, com 10 s de margem de cada lado
// (para ver quem está chegando na borda; na margem não se conta)
export const MARGEM_VISTA = 10;

// Trechos que outras contagens já cobrem (salvas, se esta não substitui) ou estão contando agora
// (rascunhos), em segundos do vídeo desta contagem
export function bloqueados(dados) {
  const { sessao, salvas, rascunhos, video } = dados;
  const lista = [...(sessao.substitui ? [] : salvas), ...rascunhos];
  return lista
    .map(trecho => ({
      a: (trecho.i - video.inicio) / 1000,
      b: (trecho.f - video.inicio) / 1000,
      pessoa: trecho.pessoa,
      video: trecho.video,
      sid: trecho.sessao_id,
      rascunho: !salvas.includes(trecho),
    }))
    .filter(trecho => trecho.b > 0 && trecho.a < (video.duracao || Infinity));
}

// O que esta pessoa já assistiu (enviado ao servidor + ainda pendente), sem os trechos bloqueados
export const minhaCobertura = (dados, coberturaPendente) =>
  preencherPulos(
    [...dados.coberturas, ...coberturaPendente],
    bloqueados(dados).map(zona => [zona.a, zona.b]),
  );

// Como está o instante t: fora do trecho, bloqueado por outra contagem ou livre para contar
/**
 * @returns {{ tipo: string, a?: number, b?: number, pessoa?: string, video?: string, sid?: number, rascunho?: boolean }}
 */
export function estadoEm(dados, t) {
  const { sessao } = dados;
  if (t < sessao.ini - 0.2 || t > sessao.fim + 0.2) return { tipo: 'fora' };
  const zona = bloqueados(dados).find(z => t > z.a + 0.3 && t < z.b - 0.3);
  if (zona) return { tipo: 'bloq', ...zona };
  return { tipo: 'livre' };
}

// Contagens do servidor + as enviadas ainda sem resposta, menos as marcadas para desfazer
export function contagensAtuais(dados, pendentes, desfazerDepois) {
  const ids = new Set(dados.contagens.map(c => c.id));
  return [...dados.contagens, ...pendentes.filter(p => !ids.has(p.id))].filter(
    c => !desfazerDepois.has(c.id),
  );
}

// Faixas de horário assistidas e os totais por categoria: em cada faixa e no geral
export function calcularFaixas({ dados, tipoId, coberturaPendente, contagens }) {
  const { video, sessao, projeto } = dados;
  const videosPorId = new Map([[video.id, { nome: video.nome, inicio_manual: video.inicio }]]);
  const cobertura = minhaCobertura(dados, coberturaPendente).map(([a, b]) => ({
    video_id: video.id,
    ini: a,
    fim: b,
    pessoa: sessao.pessoa,
  }));
  const faixas = montarFaixas(cobertura, videosPorId, projeto);
  const porFaixa = faixas.map(() => zeros(tipoId));
  const total = zeros(tipoId);
  for (const contagem of contagens) {
    const indice = faixaMaisPerto(faixas, video.inicio + contagem.t * 1000);
    if (indice >= 0) porFaixa[indice][contagem.categoria]++;
    total[contagem.categoria]++;
  }
  return { fx: faixas, porFaixa, total };
}

// Faixa que contém o ponto t do vídeo e o valor de cada categoria nela
export function faixaDoPonto(calculo, dados, t) {
  const indice = faixaExata(calculo.fx, dados.video.inicio + t * 1000);
  return {
    fx: calculo.fx,
    k: indice,
    valor: categoria => (indice >= 0 ? calculo.porFaixa[indice][categoria] : 0),
  };
}

// Última contagem feita (a de maior criado_em), ou null
export const ultimaContagem = lista =>
  lista.length ? lista.reduce((a, b) => (a.criado_em > b.criado_em ? a : b)) : null;

// Contagens da categoria (ou de todas, se vazia) dentro do trecho [a, b] em segundos
export const itensNoIntervalo = (contagens, [a, b], categoria) =>
  contagens.filter(
    c => c.t >= a - 0.05 && c.t <= b + 0.05 && (!categoria || c.categoria === categoria),
  );

// Quais itens tirar da faixa para baixar a categoria: primeiro os estimados, depois os mais recentes
export function itensParaTirar({
  contagens,
  categoria,
  faixas,
  indiceDaFaixa,
  inicio,
  quantidade,
}) {
  return contagens
    .filter(
      c =>
        c.categoria === categoria && faixaMaisPerto(faixas, inicio + c.t * 1000) === indiceDaFaixa,
    )
    .sort((a, b) => (b.estimado ? 1 : 0) - (a.estimado ? 1 : 0) || b.criado_em - a.criado_em)
    .slice(0, quantidade);
}

// ---------- janela visível da barra ----------

// Trecho da contagem com a margem, limitado à duração do vídeo
export const janelaVisivel = (dados, duracaoDoPlayer) => [
  Math.max(0, dados.sessao.ini - MARGEM_VISTA),
  Math.min(
    dados.video.duracao || duracaoDoPlayer || dados.sessao.fim,
    dados.sessao.fim + MARGEM_VISTA,
  ),
];

// Mantém t dentro da janela visível
export const prender = (janela, t) => Math.max(janela[0], Math.min(janela[1], t));

// Posição (esquerda) de t na barra, em %
export const posicaoNaBarra = (janela, t) =>
  (((prender(janela, t) - janela[0]) / Math.max(1, janela[1] - janela[0])) * 100).toFixed(3) + '%';

// Largura de um trecho [a, b] na barra, em %
export const larguraNaBarra = (janela, a, b) =>
  (
    ((Math.min(janela[1], b) - Math.max(janela[0], a)) / Math.max(1, janela[1] - janela[0])) *
    100
  ).toFixed(3) + '%';

// ---------- o que foi assistido ----------

// Parte nova assistida ao ir de `de` até `ate` (reprodução normal): só dentro do trecho desta
// contagem e fora do que já está bloqueado. Saltos grandes (arrastar a barra) não contam.
export function trechoAssistido(dados, de, ate, velocidade) {
  const passo = ate - de;
  if (!(passo > 0 && passo <= 2 * Math.max(1, velocidade) + 1)) return [];
  const novo = recortar([[de, ate]], dados.sessao.ini, dados.sessao.fim);
  return subtrair(
    novo,
    bloqueados(dados).map(zona => [zona.a, zona.b]),
  );
}

// O que ficou sem assistir dentro do trecho (fora o que outras contagens já cobrem)
export function faltando(dados, coberturaPendente) {
  const livre = subtrair(
    [[dados.sessao.ini, dados.sessao.fim]],
    bloqueados(dados).map(zona => [zona.a, zona.b]),
  );
  return subtrair(livre, minhaCobertura(dados, coberturaPendente)).filter(([a, b]) => b - a >= 1);
}

// ---------- para onde ir depois desta contagem ----------

// Próximo buraco deste vídeo depois deste trecho (sem contagem salva nem ninguém contando)
export function proximoBuraco(dados) {
  const { projeto, video, salvas, rascunhos, sessao } = dados;
  const periodo = projeto.periodo;
  const duracao = Math.min(
    video.duracao || 0,
    periodo ? (periodo.f - video.inicio) / 1000 : Infinity,
  );
  const ocupado = [...salvas, ...rascunhos].map(t => [
    (t.i - video.inicio) / 1000,
    (t.f - video.inicio) / 1000,
  ]);
  return subtrair([[sessao.fim + 0.5, duracao]], ocupado).find(([a, b]) => b - a >= 5) || null;
}

// O próximo buraco deste vídeo ou o vídeo que continua este (ex.: DJI_0001 → DJI_0002)
export function proximos(dados) {
  const { video, videos, sessao, salvas, rascunhos, projeto } = dados;
  const buraco = proximoBuraco(dados);
  const fimDoVideo = video.inicio + (video.duracao || 0) * 1000;
  const seguinte =
    !buraco && sessao.fim >= (video.duracao || 0) - 1
      ? videos.find(
          v =>
            v.id !== video.id &&
            v.inicio != null &&
            v.duracao &&
            Math.abs(v.inicio - fimDoVideo) <= 5000,
        )
      : null;
  let proximo = null;
  if (seguinte) {
    // recontagem: o vídeo seguinte inteiro; senão, o primeiro buraco dele (se tiver)
    const ocupado = [...salvas, ...rascunhos].map(t => [
      (t.i - seguinte.inicio) / 1000,
      (t.f - seguinte.inicio) / 1000,
    ]);
    const periodo = projeto.periodo;
    const ate = Math.min(
      seguinte.duracao,
      periodo ? (periodo.f - seguinte.inicio) / 1000 : Infinity,
    );
    const livre =
      ate < 5
        ? null
        : sessao.substitui
          ? [0, ate]
          : subtrair([[0, ate]], ocupado).find(([a, b]) => b - a >= 5);
    if (livre) proximo = { ...seguinte, ini: livre[0], fim: livre[1] };
  }
  return { buraco, prox: proximo };
}
