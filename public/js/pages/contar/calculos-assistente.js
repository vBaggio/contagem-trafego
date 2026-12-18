// Contas do assistente "Nova contagem" (funções puras, sem DOM): o que já foi contado de cada
// vídeo e qual trecho sugerir.
import { juntar, subtrair, paraVideo } from '/domain/faixas.js';
import { recortar, somaTrechos, maiorLivre } from './trechos.js';

// Sobras de menos de 5 s não valem uma contagem
export const FALTA_MIN = 5;

// Situação de um movimento na lista: cobertura, quem conta agora e a classe do botão
export function estadoDoMovimento(painel, movimento) {
  const doPainel = painel.movimentos.find(x => x.id === movimento.id) || { cobertura: 0 };
  const quem = painel.sessoes
    .filter(s => s.movimento_id === movimento.id && s.status === 'andamento')
    .map(s => s.pessoa);
  const cobertura = doPainel.cobertura || 0;
  return {
    c: cobertura,
    quem,
    classe: cobertura >= 0.995 ? 'feito' : cobertura > 0.005 ? 'parcial' : 'nada',
  };
}

// Parte do vídeo dentro do período da contagem, em segundos do vídeo: [a, b] (ou null se ficar fora)
export function dentroDoPeriodo(video, periodo) {
  const de = periodo ? Math.max(0, (periodo.i - video.inicio) / 1000) : 0;
  const ate = periodo ? Math.min(video.duracao, (periodo.f - video.inicio) / 1000) : video.duracao;
  return ate - de >= 1 ? [de, ate] : null;
}

// O que já foi contado (salvo) e o que está sendo contado (rascunho) deste vídeo, dentro de `limites`
export function contadoNoVideo(video, ocupacao, limites) {
  const [de, ate] = limites;
  return {
    salvos: recortar(paraVideo(ocupacao.salvas, video.inicio), de, ate),
    rascunhos: recortar(paraVideo(ocupacao.rascunhos, video.inicio), de, ate),
  };
}

// Dados do cartão de um vídeo na lista: sem horário, fora do período ou com o que falta contar
export function resumirVideo(video, ocupacao) {
  if (video.inicio == null || !video.duracao) return { situacao: 'sem-horario' };
  const duracao = video.duracao;
  const limites = dentroDoPeriodo(video, ocupacao.projeto.periodo);
  if (!limites) return { situacao: 'fora-do-periodo' };
  const [de, ate] = limites;
  const util = ate - de;
  const { salvos, rascunhos } = contadoNoVideo(video, ocupacao, limites);
  const livre = Math.max(0, util - somaTrechos(juntar([...salvos, ...rascunhos])));
  const corte = de > 1 || ate < duracao - 1;
  return { situacao: 'ok', limites, util, salvos, rascunhos, livre, corte };
}

/**
 * Prepara o trecho de um vídeo escolhido.
 * - faltam: pedaços do vídeo que ninguém contou nem está contando.
 * - recontar: pedaços contados só em vídeos marcados com problema, que este vídeo também cobre.
 * - sugestao: vídeo sem nada contado → o vídeo todo (ou o maior pedaço sem ninguém contando);
 *   vídeo que sobrepõe o que já foi contado → o primeiro buraco (cada buraco é uma contagem).
 */
export function analisarVideo(video, ocupacao) {
  const limites = dentroDoPeriodo(video, ocupacao.projeto.periodo) || [0, video.duracao];
  const [de, ate] = limites;
  const { salvos, rascunhos } = contadoNoVideo(video, ocupacao, limites);
  const faltam = subtrair([[de, ate]], juntar([...salvos, ...rascunhos])).filter(
    ([inicio, fim]) => fim - inicio >= FALTA_MIN,
  );
  const comProblema = new Set(ocupacao.videos.filter(v => v.problema).map(v => v.id));
  const salvosDe = comProblemaOuNao =>
    recortar(
      paraVideo(
        ocupacao.salvas.filter(s => comProblema.has(s.video_id) === comProblemaOuNao),
        video.inicio,
      ),
      de,
      ate,
    );
  const recontar = video.problema
    ? []
    : subtrair(salvosDe(true), [...salvosDe(false), ...rascunhos]).filter(
        ([inicio, fim]) => fim - inicio >= FALTA_MIN,
      );
  const sugestao = (salvos.length && faltam[0]) || maiorLivre(rascunhos, de, ate) || [de, ate];
  return { limites, salvos, rascunhos, faltam, recontar, sugestao };
}

// Limita o trecho digitado ao período do vídeo e põe início e fim na ordem
export function limitarTrecho(a, b, limites) {
  let ini = Math.max(limites[0], Math.min(a, limites[1]));
  let fim = Math.max(limites[0], Math.min(b, limites[1]));
  if (fim < ini) [ini, fim] = [fim, ini];
  return [ini, fim];
}

// Números do trecho escolhido: o que já está salvo nele, quem está contando e quantos itens há
export function resumirTrecho({ video, ocupacao, salvos, ini, fim }) {
  const relogioIni = video.inicio + ini * 1000,
    relogioFim = video.inicio + fim * 1000;
  return {
    relogioIni,
    relogioFim,
    salvoNoTrecho: recortar(salvos, ini, fim),
    rascunhosNoTrecho: ocupacao.rascunhos.filter(r => r.i < relogioFim && r.f > relogioIni),
    itensNoTrecho: ocupacao.contagens_salvas.filter(t => t >= relogioIni && t <= relogioFim).length,
    quemContou: [
      ...new Set(
        ocupacao.salvas
          .filter(s => s.i < relogioFim && s.f > relogioIni)
          .map(s => s.pessoa + ' (' + s.video + ')'),
      ),
    ],
  };
}
