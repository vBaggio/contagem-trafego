// Desenho da tela de contagem: topo, coluna de teclas e totais, tabela de faixas, barra do trecho.
import { $, esc } from '../../lib/dom.js';
import { plural } from '../../lib/format.js';
import { STATUS_SESSAO } from '../../lib/status.js';
import { zeros, somar, nomeCategoria } from '/domain/categorias.js';
import { descricaoMov } from '/domain/rotulos.js';
import { fmtHMS, fmtDur, faixaExata } from '/domain/faixas.js';
import { somaTrechos } from './trechos.js';
import { larguraNaBarra, posicaoNaBarra, proximos, ultimaContagem } from './calculos.js';
import {
  estado,
  video,
  sessao,
  inicioDoVideo,
  podeContar,
  projetoId,
  bloqueadosAgora,
  minhaCoberturaAgora,
  estadoNoTempo,
  contagensAgora,
  calcularAgora,
  janelaAgora,
} from './state.js';

// ---------- cabeçalho ----------

// Botões do aviso; "salvarAntes" = a contagem ainda está em andamento
function botoesProximos(salvarAntes) {
  const { dados } = estado;
  const { buraco, prox } = proximos(dados);
  const prefixo = salvarAntes ? 'Salvar e ' : '';
  const nova = `/contar?projeto=${projetoId}&movimento=${dados.movimento.id}`;
  return (
    '<span class="acoes-aviso">' +
    (salvarAntes
      ? '<button class="mini sucesso" data-prox="salvar">Salvar contagem</button>'
      : '') +
    (buraco
      ? `<button class="mini primario" data-prox="buraco" data-salvar="${salvarAntes ? 1 : ''}">${prefixo}${salvarAntes ? 'contar' : 'Contar'} o próximo buraco <small>${fmtHMS(inicioDoVideo() + buraco[0] * 1000)}–${fmtHMS(inicioDoVideo() + buraco[1] * 1000)}</small></button>`
      : '') +
    (prox
      ? `<button class="mini primario" data-prox="video" data-salvar="${salvarAntes ? 1 : ''}">${prefixo}${salvarAntes ? 'continuar' : 'Continuar'} em ${esc(prox.nome)}</button>`
      : '') +
    (!salvarAntes
      ? `<a class="botao mini${buraco || prox ? '' : ' primario'}" href="${nova}">▶ Nova contagem do ${esc(dados.movimento.codigo)}</a>
        <a class="botao mini" href="/contar?projeto=${projetoId}">Outro movimento</a>
        <a class="botao mini fantasma" href="/projeto?id=${projetoId}#contagens">Voltar ao projeto</a>`
      : '') +
    '</span>'
  );
}

// Aviso de fim do trecho (ainda não salva)
function avisoFim(aviso) {
  aviso.hidden = false;
  aviso.className = 'aviso-caixa verde';
  aviso.innerHTML = '<b>Fim do trecho.</b> Confira os números e salve. ' + botoesProximos(true);
}

// Aviso fixo sob o player conforme a situação da contagem (texto em HTML e a cor da caixa)
function avisoDaSessao(sessaoAtual, dados) {
  if (sessaoAtual.status === 'descartada') {
    return { texto: 'Esta contagem foi descartada e não vale nos totais.', classe: 'amarelo' };
  }
  if (dados.projeto.encerrado) {
    return { texto: 'O projeto está encerrado: só consulta.', classe: 'amarelo' };
  }
  if (!dados.pode_editar) {
    return {
      texto: `Você está vendo a contagem de <b>${esc(sessaoAtual.pessoa)}</b> (somente leitura).`,
      classe: 'azul',
    };
  }
  if (!estado.presencaOk && estado.abertaPor) {
    return {
      texto: `<b>${esc(estado.abertaPor)}</b> está com esta contagem aberta agora. Você pode assistir, mas só uma pessoa conta por vez.`,
      classe: 'vermelho',
    };
  }
  if (!estado.presencaOk) {
    return {
      texto:
        'Esta contagem está aberta em outra janela sua. <button class="mini" id="btnAssumir">Contar nesta janela</button>',
      classe: 'vermelho',
    };
  }
  if (sessaoAtual.status === 'salva') {
    return {
      texto:
        '<b>Contagem salva.</b> Ainda dá para corrigir: o que fizer agora já vale nos totais. ' +
        botoesProximos(false),
      classe: 'verde',
    };
  }

  return { texto: '', classe: '' };
}

export function renderTopo() {
  const { dados } = estado;
  const sessaoAtual = sessao(),
    movimento = dados.movimento;
  const relogioIni = inicioDoVideo() + sessaoAtual.ini * 1000,
    relogioFim = inicioDoVideo() + sessaoAtual.fim * 1000;
  document.title = movimento.codigo + ' · Contagem #' + sessaoAtual.id;
  $('#sTitulo').innerHTML =
    `<span class="mov-cod">${esc(movimento.codigo)}</span> ${descricaoMov(movimento) ? `<span class="mov-desc">${esc(descricaoMov(movimento))}</span>` : ''}`;
  $('#sDet').innerHTML =
    `Contagem #${sessaoAtual.id} de ${esc(sessaoAtual.pessoa)} · ${esc(dados.video.nome)} · trecho <b>${fmtHMS(relogioIni)}–${fmtHMS(relogioFim)}</b>` +
    (sessaoAtual.substitui
      ? ' · <span class="selo andamento">recontagem: substitui o que já existia ao salvar</span>'
      : '');
  const status = STATUS_SESSAO[sessaoAtual.status];
  $('#sStatus').className = 'selo ' + status.classe;
  $('#sStatus').textContent = status.rotulo;
  $('#btnSalvar').hidden = !dados.pode_editar || sessaoAtual.status !== 'andamento';
  $('#btnReiniciar').hidden = !dados.pode_editar || sessaoAtual.status === 'descartada';
  $('#btnDescartar').hidden = sessaoAtual.status === 'descartada' || dados.projeto.encerrado;
  const janela = janelaAgora();
  $('#bIni').textContent = fmtHMS(inicioDoVideo() + janela[0] * 1000);
  $('#bFim').textContent = fmtHMS(inicioDoVideo() + janela[1] * 1000);
  const aviso = $('#avisoSessao');
  $('#painelContagem').classList.toggle('somente-leitura', !podeContar());
  if (estado.mostrarFim && podeContar() && sessaoAtual.status === 'andamento') {
    avisoFim(aviso);
    ajustarAltura();
    return;
  }
  const { texto, classe } = avisoDaSessao(sessaoAtual, dados);
  aviso.hidden = !texto;
  aviso.className = 'aviso-caixa ' + classe;
  aviso.innerHTML = texto;
  ajustarAltura();
}

// ---------- teclas e totais (coluna lateral compacta) ----------
export function montarQuadro() {
  const { tipo } = estado;
  const quadro = $('#quadro');
  let html =
    '<div class="cab-teclas"><span>Tecla</span><span>Categoria</span><span>Faixa</span><span>Total</span></div>';
  for (const grupo of tipo.grupos) {
    html += `<h4>${grupo.nome}</h4>`;
    for (const categoria of tipo.categorias.filter(c => c.grupo === grupo.id)) {
      html += `<div class="tecla-linha" data-cat="${categoria.id}" style="--c:${categoria.cor || grupo.cor}">
          <kbd>${categoria.tecla}</kbd><span class="nome-cat">${categoria.nome}</span><span class="nf">0</span><span class="nt">0</span></div>`;
    }
  }
  quadro.innerHTML = html;
  for (const categoria of tipo.categorias)
    estado.linhasDasCategorias[categoria.id] = quadro.querySelector(`[data-cat="${categoria.id}"]`);
  $('#totais').innerHTML = tipo.cartoesTotais
    .map(
      ([chave, rotulo]) =>
        `<div class="t" title="${rotulo}: nesta faixa / no total"><span class="rot">${rotulo}</span><span class="val" data-tp="${chave}">0</span><span class="sub" data-tt="${chave}">/ 0</span></div>`,
    )
    .join('');
}

// O vídeo ocupa toda a altura que sobra na janela, deixando os controles visíveis
export function ajustarAltura() {
  const player = $('.player'),
    lateral = $('#painelContagem');
  if (window.matchMedia('(max-width: 900px)').matches) {
    player.style.height = '';
    lateral.style.maxHeight = '';
    return;
  }
  const topo = player.getBoundingClientRect().top + window.scrollY;
  const abaixo = $('#barra').offsetHeight + $('.player-barra').offsetHeight + 16;
  player.style.height = Math.max(300, window.innerHeight - topo - abaixo) + 'px';
  lateral.style.maxHeight =
    Math.max(300, window.innerHeight - lateral.getBoundingClientRect().top - window.scrollY - 8) +
    'px';
}

// Pisca a linha da categoria: 'pisca' (contou), 'desfeito' ou 'recusa'
export function piscar(categoriaId, classe) {
  const linha = estado.linhasDasCategorias[categoriaId];
  if (!linha) return;
  linha.classList.remove('pisca', 'desfeito', 'recusa');
  void linha.offsetWidth;
  linha.classList.add(classe);
  setTimeout(() => linha.classList.remove(classe), 200);
}

// ---------- faixas e totais ----------
function htmlTabelaFaixas({ fx, porFaixa, total }, indiceAtual, segundosAssistidos) {
  const { tipo } = estado;
  const somaTotal = somar(tipo.id, total);
  return `<table><thead><tr><th>Faixa</th><th class="n">Duração</th>${tipo.categorias.map(c => `<th class="n">${nomeCategoria(tipo.id, c)}</th>`).join('')}${tipo.colunasResumo.map(([, rotulo]) => `<th class="n">${rotulo}</th>`).join('')}</tr></thead><tbody>
      ${fx
        .map((faixa, i) => {
          const resumo = somar(tipo.id, porFaixa[i]);
          return `<tr${i === indiceAtual ? ' class="atual"' : ''}><td class="num">${fmtHMS(faixa.i)} – ${fmtHMS(faixa.f)}</td><td class="n">${fmtDur((faixa.f - faixa.i) / 1000)}</td>${tipo.categorias.map(c => `<td class="n">${porFaixa[i][c.id]}</td>`).join('')}${tipo.colunasResumo.map(([chave]) => `<td class="n"><b>${resumo[chave]}</b></td>`).join('')}</tr>`;
        })
        .join('')}
      <tr class="soma"><td>Total</td><td class="n">${fmtDur(segundosAssistidos)}</td>${tipo.categorias.map(c => `<td class="n">${total[c.id]}</td>`).join('')}${tipo.colunasResumo.map(([chave]) => `<td class="n">${somaTotal[chave]}</td>`).join('')}</tr></tbody></table>`;
}

export function render() {
  const { tipo, linhasDasCategorias } = estado;
  const calculo = calcularAgora();
  const { fx, porFaixa, total } = calculo;
  const agora = inicioDoVideo() + video.currentTime * 1000;
  const indiceAtual = faixaExata(fx, agora);
  const naFaixa = indiceAtual >= 0 ? porFaixa[indiceAtual] : zeros(tipo.id);
  for (const categoria of tipo.categorias) {
    if (!linhasDasCategorias[categoria.id].classList.contains('editando'))
      linhasDasCategorias[categoria.id].querySelector('.nf').textContent = naFaixa[categoria.id];
    linhasDasCategorias[categoria.id].querySelector('.nt').textContent = total[categoria.id];
  }
  const somaTotal = somar(tipo.id, total),
    somaFaixa = somar(tipo.id, naFaixa);
  for (const [chave] of tipo.cartoesTotais) {
    $(`[data-tp="${chave}"]`).textContent = somaFaixa[chave];
    $(`[data-tt="${chave}"]`).textContent = '/ ' + somaTotal[chave];
  }
  const lista = contagensAgora();
  const ultima = ultimaContagem(lista);
  $('#ultimo').textContent = ultima
    ? 'Último: ' +
      nomeCategoria(tipo.id, estado.categoriaPorId[ultima.categoria]) +
      ' às ' +
      fmtHMS(inicioDoVideo() + ultima.t * 1000)
    : 'Nenhum item contado ainda.';
  $('#blocoAtual').innerHTML =
    indiceAtual >= 0
      ? `Faixa atual <b>${fmtHMS(fx[indiceAtual].i)} – ${fmtHMS(fx[indiceAtual].f)}</b>`
      : 'Faixa atual <b>—</b>';

  const segundos = somaTrechos(minhaCoberturaAgora());
  $('#resumoSessao').textContent =
    `${plural(lista.length, 'item', 'itens')} · ${fmtDur(segundos)} assistidos de ${fmtDur(sessao().fim - sessao().ini)}`;
  $('#tabelaFaixas').innerHTML = fx.length
    ? htmlTabelaFaixas(calculo, indiceAtual, segundos)
    : '<div class="vazio">As faixas aparecem conforme você assiste o vídeo.</div>';
  renderBarra();
}

export function renderBarra() {
  const janela = janelaAgora();
  const [inicioJanela, fimJanela] = janela;
  const esquerda = t => posicaoNaBarra(janela, t);
  const largura = (a, b) => larguraNaBarra(janela, a, b);
  const dentro = (a, b) => b > inicioJanela && a < fimJanela;
  const sessaoAtual = sessao();
  $('#barra').innerHTML =
    `<div class="z fora" style="left:0;width:${largura(inicioJanela, sessaoAtual.ini)}"></div><div class="z fora" style="left:${esquerda(sessaoAtual.fim)};width:${largura(sessaoAtual.fim, fimJanela)}"></div>` +
    bloqueadosAgora()
      .filter(zona => dentro(zona.a, zona.b))
      .map(
        zona =>
          `<div class="z bloq" data-sid="${zona.sid}" style="left:${esquerda(zona.a)};width:${largura(zona.a, zona.b)}" title="${zona.rascunho ? 'Em andamento' : 'Já contado'} na contagem #${zona.sid} (${esc(zona.pessoa)} · ${esc(zona.video)}) — duplo clique abre essa contagem"></div>`,
      )
      .join('') +
    minhaCoberturaAgora()
      .filter(([a, b]) => dentro(a, b))
      .map(
        ([a, b]) => `<div class="z meu" style="left:${esquerda(a)};width:${largura(a, b)}"></div>`,
      )
      .join('') +
    contagensAgora()
      .filter(c => c.t >= sessaoAtual.ini - 0.05 && c.t <= sessaoAtual.fim + 0.05)
      .map(
        c =>
          `<div class="tick${c.estimado ? ' est' : ''}" style="left:${esquerda(c.t)}"${c.estimado ? ' title="estimado (valor corrigido à mão)"' : ''}></div>`,
      )
      .join('') +
    (estado.selecaoApagar
      ? `<div class="z sel-apagar" style="left:${esquerda(estado.selecaoApagar[0])};width:${largura(estado.selecaoApagar[0], estado.selecaoApagar[1])}"></div>`
      : '') +
    `<div class="cabeca" id="cabeca" style="left:${esquerda(video.currentTime)}"></div>`;
}

export function atualizarRelogio() {
  const t = video.currentTime;
  $('#relogio').textContent = fmtHMS(inicioDoVideo() + t * 1000);
  const situacao = estadoNoTempo(t);
  const aviso = $('#estadoTrecho');
  // só redesenha o aviso quando muda (o botão "Abrir" precisa continuar clicável)
  const texto =
    situacao.tipo === 'fora'
      ? 'Fora do trecho desta contagem'
      : situacao.tipo === 'bloq'
        ? (situacao.rascunho ? 'Em andamento na contagem #' : 'Já contado na contagem #') +
          situacao.sid +
          ' (' +
          situacao.pessoa +
          ') — bloqueado'
        : podeContar()
          ? 'Contando'
          : 'Somente leitura';
  if (aviso.dataset.txt !== texto) {
    aviso.dataset.txt = texto;
    aviso.className =
      'faixa-estado' +
      (situacao.tipo === 'fora' ? ' fora' : situacao.tipo === 'bloq' ? ' bloq' : '');
    aviso.innerHTML =
      esc(texto) +
      (situacao.tipo === 'bloq'
        ? ` <button type="button" class="ir-dona" data-ir-sessao="${situacao.sid}" title="Abrir a contagem #${situacao.sid}, dona deste trecho">Abrir #${situacao.sid} ›</button>`
        : '');
  }
  const cabeca = $('#cabeca');
  if (cabeca) cabeca.style.left = posicaoNaBarra(janelaAgora(), t);
}
