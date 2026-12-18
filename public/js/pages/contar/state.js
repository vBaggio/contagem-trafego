// Estado da tela de contagem num objeto só, mais atalhos que ligam as contas puras (calculos.js)
// ao estado atual. Os outros módulos leem e escrevem aqui, nunca em variáveis soltas.
import { params } from '../../lib/url.js';
import {
  bloqueados,
  minhaCobertura,
  estadoEm,
  contagensAtuais,
  calcularFaixas,
  janelaVisivel,
} from './calculos.js';

export const projetoId = Number(params.get('projeto'));
export const sessaoId = Number(params.get('sessao'));

// O elemento <video> da tela de contagem
export const video = /** @type {HTMLVideoElement} */ (document.querySelector('#video'));

export const estado = {
  eu: null, // pessoa que está contando
  janela: null, // identificador desta aba do navegador
  dados: null, // resposta de /api/sessoes/:id/estado (sessão, vídeo, trechos, contagens…)
  tipo: null, // tipo de contagem do movimento (categorias, grupos, teclas)
  categoriaPorTecla: {}, // code da tecla → categoria
  categoriaPorId: {},
  linhasDasCategorias: {}, // id da categoria → linha da coluna lateral

  pendentes: [], // contagens enviadas ainda sem resposta (ou à espera de reenvio)
  desfazerDepois: new Set(), // ids desfeitos enquanto ainda estavam sendo enviados
  coberturaPendente: [], // trechos assistidos ainda não enviados
  ultimoTempo: null, // último ponto assistido (para somar o que foi visto)
  presencaOk: false, // esta janela é a que está contando
  falhas: 0, // falhas seguidas de comunicação com o servidor
  mostrarFim: false, // chegou ao fim do trecho: mostra "Salvar"
  abertaPor: null, // outra pessoa com esta contagem aberta agora
  selecaoApagar: null, // [a, b] em segundos: trecho escolhido para apagar itens
  arrastouLupa: false, // o último clique no vídeo foi o fim de um arraste da lupa
};

export const sessao = () => estado.dados.sessao;
export const inicioDoVideo = () => estado.dados.video.inicio;
export const podeContar = () =>
  estado.dados.pode_editar && estado.presencaOk && sessao().status !== 'descartada';

export const bloqueadosAgora = () => bloqueados(estado.dados);
export const minhaCoberturaAgora = () => minhaCobertura(estado.dados, estado.coberturaPendente);
export const estadoNoTempo = t => estadoEm(estado.dados, t);
export const contagensAgora = () =>
  contagensAtuais(estado.dados, estado.pendentes, estado.desfazerDepois);
export const calcularAgora = () =>
  calcularFaixas({
    dados: estado.dados,
    tipoId: estado.tipo.id,
    coberturaPendente: estado.coberturaPendente,
    contagens: contagensAgora(),
  });
export const janelaAgora = () => janelaVisivel(estado.dados, video.duration);
