// Página de contagem: assistente para começar uma contagem (movimento → vídeo → trecho)
// ou, com ?sessao=, a tela de contar com o vídeo embutido.
import { api } from '../../lib/api.js';
import { garantirPessoa } from '../../lib/login.js';
import { montarTopo } from '../../components/topbar.js';
import { estado, projetoId, sessaoId } from './state.js';
import { assistente } from './assistente.js';
import { telaContagem } from './tela.js';
import { iniciarPagina } from '../../components/falha-carregamento.js';

await iniciarPagina(async () => {
  estado.eu = await garantirPessoa();
  if (!projetoId) {
    location.href = '/';
    return;
  }

  const base = await api('GET', '/api/projetos/' + projetoId);
  montarTopo([
    { texto: 'Visão geral', href: '/' },
    { texto: base.projeto.nome, href: '/projeto?id=' + projetoId + '#contagens' },
    { texto: sessaoId ? 'Contagem #' + sessaoId : 'Nova contagem' },
  ]);

  if (sessaoId) await telaContagem();
  else await assistente(base);
});
