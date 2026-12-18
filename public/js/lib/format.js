// Formatação de números, datas e textos para mostrar na tela (funções puras).

const doisDigitos = numero => String(numero).padStart(2, '0');

// "dd/mm" de uma data (no fuso do navegador)
const diaMes = data => `${doisDigitos(data.getDate())}/${doisDigitos(data.getMonth() + 1)}`;

// "há 5 min", "agora"... ou "dd/mm" quando passou de um dia
export function quando(ms, agora = Date.now()) {
  if (!ms) return '—';
  const segundos = Math.round((agora - ms) / 1000);
  if (segundos < 10) return 'agora';
  if (segundos < 60) return 'há ' + segundos + ' s';
  if (segundos < 3600) return 'há ' + Math.round(segundos / 60) + ' min';
  if (segundos < 86400) return 'há ' + Math.round(segundos / 3600) + ' h';
  return diaMes(new Date(ms));
}

// Dia de um horário: "Hoje", "Ontem" ou "16/10"
export function diaRelativo(ms, agora = new Date()) {
  const data = new Date(ms);
  const inicioDoDia = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diferenca = Math.round((inicioDoDia(agora) - inicioDoDia(data)) / 86400000);
  if (diferenca === 0) return 'Hoje';
  if (diferenca === 1) return 'Ontem';
  return diaMes(data);
}

// Data de um horário de relógio do local (campos UTC) como "16/10/2026"
export const dataBr = ms => new Date(ms).toISOString().slice(0, 10).split('-').reverse().join('/');

// Porcentagem para mostrar: valores pequenos com uma casa ("0,2%"), sem virar "0%" à toa
export function pct(fracao) {
  const valor = Math.max(0, (fracao || 0) * 100);
  if (valor === 0) return '0%';
  if (valor < 0.1) return '<0,1%';
  if (valor < 10) return valor.toFixed(1).replace('.', ',').replace(',0', '') + '%';
  return Math.round(valor) + '%';
}

// Largura de barra (CSS)
export const largura = fracao => (Math.min(1, Math.max(0, fracao || 0)) * 100).toFixed(2) + '%';

// "1 pessoa", "3 pessoas"
export const plural = (n, um, varios) => n + ' ' + (n === 1 ? um : varios);

// Segundos do dia como "hh:mm:ss" (vazio se não houver)
export const horaDoDia = segundos =>
  segundos == null
    ? ''
    : [Math.floor(segundos / 3600), Math.floor(segundos / 60) % 60, segundos % 60]
        .map(doisDigitos)
        .join(':');

// "hh:mm" ou "hh:mm:ss" digitado num campo de hora, em segundos do dia (null se vazio)
export function segundosDoDia(texto) {
  if (!texto) return null;
  const [horas, minutos, segundos] = texto.split(':').map(Number);
  return horas * 3600 + minutos * 60 + (segundos || 0);
}
