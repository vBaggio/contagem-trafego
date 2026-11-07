// Página inicial: visão geral de todos os projetos.
import { $, esc, api, garantirPessoa, montarTopo, aviso, quando, pct, largura, plural, iniciais, corPessoa, repetir } from './comum.js';
import { fmtHMS } from './faixas.js';

await garantirPessoa();
montarTopo([{ texto: 'Visão geral' }]);

function avatar(nome, pequeno = true) {
  return `<span class="avatar${pequeno ? ' p' : ''}" style="--cor:${corPessoa(nome)}" title="${esc(nome)}">${esc(iniciais(nome))}</span>`;
}

function render(d) {
  const ativos = d.projetos.filter(p => !p.encerrado);
  const totalCont = d.projetos.reduce((s, p) => s + p.contagens, 0);
  const andamento = d.projetos.reduce((s, p) => s + p.sessoes_andamento, 0);
  $('#kpis').innerHTML = [
    ['Projetos em contagem', ativos.length, d.projetos.length - ativos.length ? plural(d.projetos.length - ativos.length, 'encerrado', 'encerrados') : 'nenhum encerrado'],
    ['Contagens salvas', totalCont.toLocaleString('pt-BR'), 'em todos os projetos'],
    ['Contando agora', d.contando.length, andamento ? plural(andamento, 'contagem em andamento', 'contagens em andamento') : 'nenhuma em andamento'],
    ['Pessoas na rede', d.online.length, 'com o sistema aberto agora'],
  ].map(([r, v, s]) => `<div class="cartao kpi"><div class="rot">${r}</div><div class="val">${v}</div><div class="sub">${s}</div></div>`).join('');

  $('#projetos').innerHTML = d.projetos.length ? d.projetos.map(p => `
    <a class="cartao proj" href="/projeto?id=${p.id}">
      <div class="linha1">
        <h2>${esc(p.nome)}</h2>
        <span class="selo ${p.encerrado ? 'encerrado' : 'ativo'}">${p.encerrado ? 'Encerrado' : 'Em contagem'}</span>
      </div>
      ${p.local ? `<div class="muted pequeno">${esc(p.local)}</div>` : ''}
      <div>
        <div class="barra-prog"><div style="width:${largura(p.progresso)}"></div></div>
        <div class="muted pequeno" style="margin-top:6px">${pct(p.progresso)} contado (média dos movimentos)</div>
      </div>
      <div class="numeros">
        <span><b>${p.contagens.toLocaleString('pt-BR')}</b> ${p.contagens === 1 ? 'contagem' : 'contagens'}</span>
        <span><b>${p.movimentos}</b> ${p.movimentos === 1 ? 'movimento' : 'movimentos'}</span>
        <span><b>${p.videos}</b> ${p.videos === 1 ? 'vídeo' : 'vídeos'}</span>
        ${p.sessoes_andamento ? `<span><b>${p.sessoes_andamento}</b> em andamento</span>` : ''}
      </div>
      <div class="pessoas">${p.pessoas.map(n => avatar(n)).join('')}<span class="muted pequeno" style="margin-left:auto">${p.ultima_contagem ? 'última contagem ' + quando(p.ultima_contagem) : 'sem contagens ainda'}</span></div>
    </a>`).join('') : '<div class="cartao vazio">Nenhum projeto ainda. Clique em <b>+ Novo projeto</b> para começar.</div>';

  $('#agora').innerHTML = d.contando.length ? d.contando.map(c => `
    <a class="item" href="/contar?projeto=${c.projeto_id}&sessao=${c.sessao_id}">
      ${avatar(c.pessoa, false)}
      <div class="det"><b>${esc(c.codigo)}</b> <span class="muted">${esc(c.descricao)}</span>
        <small>${esc(c.projeto)} · ${esc(c.video)}${c.hora ? ' · no vídeo às ' + fmtHMS(c.hora) : ''}</small></div>
      <span class="selo vivo">ao vivo</span>
    </a>`).join('') : '<div class="muted pequeno">Ninguém contando neste momento.</div>';

  $('#online').innerHTML = d.online.length ? d.online.map(p => `<span class="selo">${avatar(p.nome)} ${esc(p.nome)}</span>`).join('') : '<span class="muted pequeno">—</span>';

  $('#feed').innerHTML = d.eventos.length ? d.eventos.map(e => `
    <li><span><b>${esc(e.pessoa || '—')}</b> ${esc(e.texto)}${e.projeto ? ` <a href="/projeto?id=${e.projeto_id}" class="muted">· ${esc(e.projeto)}</a>` : ''}</span>
      <span class="q">${quando(e.criado_em)}</span></li>`).join('') : '<li class="muted">Nada por aqui ainda.</li>';
}

async function carregar() { render(await api('GET', '/api/visao-geral')); }
await carregar();
repetir(carregar, 5000);

// ---------- Novo projeto ----------
const dlg = $('#dlgNovo');
$('#btnNovo').addEventListener('click', () => { $('#formNovo').reset(); $('.erro-form', dlg).hidden = true; dlg.showModal(); });
$('#btnCancelarNovo').addEventListener('click', () => dlg.close());
$('#formNovo').addEventListener('submit', async e => {
  e.preventDefault();
  const dados = Object.fromEntries(new FormData(e.target));
  try {
    const r = await api('POST', '/api/projetos', dados);
    if (dados.pasta_videos) {
      try { await api('POST', `/api/projetos/${r.id}/videos/ler-pasta`, { pasta: dados.pasta_videos }); }
      catch (err) { aviso('Projeto criado, mas: ' + err.message, 'erro'); }
    }
    location.href = '/projeto?id=' + r.id + '#movimentos';
  } catch (err) {
    const m = $('.erro-form', dlg); m.textContent = err.message; m.hidden = false;
  }
});
