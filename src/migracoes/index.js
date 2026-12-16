// Migrações de dados: rodam depois de abrir o banco (o esquema fica em shared/db/conexao.js).
// Ficam fora de shared/ porque usam repositórios e regras dos módulos.
import { preencherPulosAntigos } from './preencher-pulos-antigos.js';

/**
 * Chamada pelo server.js depois de abrirBanco (e pelos testes).
 * Cada migração usa PRAGMA user_version para rodar uma única vez.
 */
export function migrarDados(db) {
  preencherPulosAntigos(db);
}
