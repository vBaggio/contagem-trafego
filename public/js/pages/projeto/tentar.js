import { aviso } from '../../components/toast.js';

// Executa uma chamada; mostra o aviso de sucesso (se houver) ou o erro, e repassa o erro
export async function tentar(fn, mensagemOk) {
  try {
    const resultado = await fn();
    if (mensagemOk) aviso(mensagemOk, 'ok');
    return resultado;
  } catch (e) {
    aviso(e.message, 'erro');
    throw e;
  }
}
