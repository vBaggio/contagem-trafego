import { EntradaInvalida } from '../../shared/http/erros.js';
import { texto } from '../../shared/http/validar.js';
import { ONLINE_MS } from '../../shared/config.js';

export function criarPessoasService({ repo, agora }) {
  return {
    // Chamada em todo pedido da /api que traz uma pessoa: confirma que existe e marca que foi vista agora
    identificar(id, ip) {
      const p = repo.porId(id);
      if (p) repo.tocar(id, agora(), ip);
      return p;
    },

    entrar(nomeInformado, ip) {
      const nome = texto(nomeInformado, 40);
      if (!nome || nome.length < 2) throw new EntradaInvalida('Digite seu nome');
      let p = repo.porNome(nome);
      if (!p) p = { id: repo.inserir(nome, agora(), ip), nome };
      return p;
    },

    // Ordem de cadastro de cada pessoa: define a cor dela (as primeiras nunca repetem cor)
    cores: () => Object.fromEntries(repo.nomesPorId().map((nome, k) => [nome, k])),

    online: () => repo.vistasDesde(agora() - ONLINE_MS),
  };
}
