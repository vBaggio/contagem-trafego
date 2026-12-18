// Contar um item (tecla ou clique), desfazer e corrigir à mão o valor de uma categoria na faixa.
import { $, alvo, ancestral } from '../../lib/dom.js';
import { api } from '../../lib/api.js';
import { novoId } from '../../lib/ids.js';
import { plural } from '../../lib/format.js';
import { aviso, avisarErro } from '../../components/toast.js';
import { nomeCategoria } from '/domain/categorias.js';
import { fmtHMS, juntar } from '/domain/faixas.js';
import {
  calcularAgora,
  estado,
  video,
  inicioDoVideo,
  podeContar,
  estadoNoTempo,
  contagensAgora,
} from './state.js';
import { faixaDoPonto, itensParaTirar, ultimaContagem } from './calculos.js';
import { render, piscar } from './render.js';
import { enviarContagem, marcarSync, atualizarEstado, marcarMudancaLocal } from './sync-queue.js';

function avisarSemPermissao() {
  aviso(
    estado.dados.pode_editar ? 'Esta contagem não está aberta nesta janela' : 'Somente leitura',
    'erro',
  );
}

export function contar(categoria) {
  const { eu } = estado;
  if (!podeContar()) {
    avisarSemPermissao();
    return;
  }
  if (!video.src) return;
  const t = video.currentTime;
  const situacao = estadoNoTempo(t);
  if (situacao.tipo === 'fora') {
    piscar(categoria.id, 'recusa');
    aviso('Fora do trecho desta contagem', 'erro');
    return;
  }
  if (situacao.tipo === 'bloq') {
    piscar(categoria.id, 'recusa');
    aviso(
      'Este horário já foi contado na contagem #' +
        situacao.sid +
        ' (' +
        situacao.pessoa +
        ', ' +
        situacao.video +
        ')',
      'erro',
    );
    return;
  }
  const item = {
    id: novoId(),
    t,
    categoria: categoria.id,
    criado_em: Date.now(),
    pessoa_id: eu.id,
    pessoa: eu.nome,
  };
  estado.pendentes.push(item);
  estado.coberturaPendente = juntar([...estado.coberturaPendente, [t, t]]);
  piscar(categoria.id, 'pisca');
  render();
  marcarSync();
  enviarContagem(item);
}

// Tira um item da contagem: some da fila (ou, se já foi enviado, apaga no servidor)
function tirarItem(contagem) {
  const pendente = estado.pendentes.find(p => p.id === contagem.id);
  if (pendente) {
    if (pendente.enviando) estado.desfazerDepois.add(contagem.id);
    else estado.pendentes = estado.pendentes.filter(p => p.id !== contagem.id);
    return;
  }
  marcarMudancaLocal();
  estado.dados.contagens = estado.dados.contagens.filter(x => x.id !== contagem.id);
  api('DELETE', '/api/contagens/' + contagem.id + '?motivo=ajuste').catch(err => {
    avisarErro(err);
    atualizarEstado();
  });
}

// ---------- corrigir à mão o valor de uma categoria na faixa atual (estimativa) ----------
// Clique no número da coluna "Faixa", digite o valor certo e Enter. A diferença para mais vira itens
// "estimados" no ponto atual do vídeo; para menos, saem itens da faixa (primeiro os estimados).
const faixaAtual = () => faixaDoPonto(calcularAgora(), estado.dados, video.currentTime);

function aplicarValor(categoria, novo) {
  const { eu, tipo } = estado;
  const { fx, k, valor } = faixaAtual();
  const atual = valor(categoria),
    diferenca = novo - atual;
  const nome = nomeCategoria(tipo.id, estado.categoriaPorId[categoria]);
  if (!diferenca) return;
  const t = video.currentTime;
  if (diferenca > 0) {
    const situacao = estadoNoTempo(t);
    if (situacao.tipo === 'fora') {
      aviso('Leve o vídeo para dentro do trecho desta contagem', 'erro');
      return;
    }
    if (situacao.tipo === 'bloq') {
      aviso(
        'Este ponto já foi contado na contagem #' + situacao.sid + ' (' + situacao.pessoa + ')',
        'erro',
      );
      return;
    }
    if (diferenca > 300 && !confirm(`Lançar ${diferenca} itens de ${nome} de uma vez?`)) return;
    const agora = Date.now();
    for (let i = 0; i < diferenca; i++) {
      const item = {
        id: novoId(),
        t,
        categoria,
        criado_em: agora + i,
        pessoa_id: eu.id,
        pessoa: eu.nome,
        estimado: 1,
      };
      estado.pendentes.push(item);
      enviarContagem(item);
    }
    estado.coberturaPendente = juntar([...estado.coberturaPendente, [t, t]]);
    aviso(
      `${nome} nesta faixa: ${atual} → ${novo} (+${diferenca} estimado${diferenca > 1 ? 's' : ''} às ${fmtHMS(inicioDoVideo() + t * 1000)})`,
      'ok',
    );
  } else {
    const tirados = itensParaTirar({
      contagens: contagensAgora(),
      categoria,
      faixas: fx,
      indiceDaFaixa: k,
      inicio: inicioDoVideo(),
      quantidade: -diferenca,
    });
    tirados.forEach(tirarItem);
    aviso(
      `${nome} nesta faixa: ${atual} → ${atual - tirados.length} (${plural(tirados.length, 'item tirado', 'itens tirados')})`,
      'ok',
    );
  }
  piscar(categoria, 'pisca');
  marcarSync();
  render();
}

function editarValor(categoria) {
  if (!podeContar()) {
    avisarSemPermissao();
    return;
  }
  const linha = estado.linhasDasCategorias[categoria];
  if (!linha || linha.classList.contains('editando')) return;
  video.pause();
  const celula = linha.querySelector('.nf');
  const campo = document.createElement('input');
  Object.assign(campo, {
    type: 'number',
    min: '0',
    step: '1',
    className: 'nf-edit',
    value: String(faixaAtual().valor(categoria)),
    title: 'Valor certo desta categoria na faixa atual · Enter aplica · Esc cancela',
  });
  linha.classList.add('editando');
  celula.textContent = '';
  celula.appendChild(campo);
  let feito = false;
  const fechar = () => {
    if (feito) return;
    feito = true;
    linha.classList.remove('editando');
    render();
  };
  campo.addEventListener('keydown', e => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const valor = parseInt(campo.value, 10);
      fechar();
      if (Number.isFinite(valor) && valor >= 0) aplicarValor(categoria, valor);
      else aviso('Digite um número inteiro', 'erro');
    } else if (e.key === 'Escape') {
      e.preventDefault();
      fechar();
    }
  });
  // o clique que abriu o campo ainda tira o foco de campos; foca logo depois
  setTimeout(() => {
    campo.focus();
    campo.select();
    campo.addEventListener('blur', fechar);
  }, 0);
}

// Desfaz a última contagem desta pessoa (Backspace)
export function desfazer() {
  const { eu, tipo } = estado;
  if (!podeContar()) return;
  const minhas = contagensAgora().filter(c => c.pessoa_id === eu.id);
  if (!minhas.length) {
    aviso('Não há nada para desfazer');
    return;
  }
  const ultima = ultimaContagem(minhas);
  const pendente = estado.pendentes.find(p => p.id === ultima.id);
  if (pendente) {
    if (pendente.enviando) estado.desfazerDepois.add(ultima.id);
    else estado.pendentes = estado.pendentes.filter(p => p.id !== ultima.id);
  } else {
    marcarMudancaLocal();
    estado.dados.contagens = estado.dados.contagens.filter(c => c.id !== ultima.id);
    api('DELETE', '/api/contagens/' + ultima.id).catch(err => {
      avisarErro(err);
      atualizarEstado();
    });
  }
  piscar(ultima.categoria, 'desfeito');
  aviso(
    'Desfeito: ' +
      nomeCategoria(tipo.id, estado.categoriaPorId[ultima.categoria]) +
      ' às ' +
      fmtHMS(inicioDoVideo() + ultima.t * 1000),
  );
  render();
}

export function iniciarEdicao() {
  $('#quadro').addEventListener('click', e => {
    const celula = alvo(e, '.nf');
    if (celula && !alvo(e, '.nf-edit')) editarValor(ancestral(celula, '[data-cat]').dataset.cat);
  });
}
