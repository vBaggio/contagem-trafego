// Importa módulos do navegador (public/js) no Node. No navegador, "/domain/x.js" é servido de
// src/domain; aqui um hook de resolução faz o mesmo para os testes.
import { register } from 'node:module';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const raiz = path.resolve(import.meta.dirname, '../../..');

const hook = `
export async function resolve(especificador, contexto, proximo) {
  if (especificador.startsWith('/domain/')) {
    return proximo(${JSON.stringify(pathToFileURL(path.join(raiz, 'src/domain/')).href)} + especificador.slice('/domain/'.length), contexto);
  }
  return proximo(especificador, contexto);
}`;

register('data:text/javascript,' + encodeURIComponent(hook));

// Importa um módulo de public/js pelo caminho relativo a essa pasta (ex.: 'lib/format.js')
export const importarFront = caminho =>
  import(pathToFileURL(path.join(raiz, 'public/js', caminho)).href);
