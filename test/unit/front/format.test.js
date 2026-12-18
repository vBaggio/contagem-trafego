import { test } from 'node:test';
import assert from 'node:assert/strict';
import { importarFront } from './helpers.js';

const { quando, diaRelativo, dataBr, pct, largura, plural, horaDoDia, segundosDoDia } =
  await importarFront('lib/format.js');

test('quando: sem horário, agora, segundos, minutos e horas', () => {
  const agora = new Date(2026, 9, 16, 12, 0, 0).getTime();
  assert.equal(quando(0, agora), '—');
  assert.equal(quando(agora - 3000, agora), 'agora');
  assert.equal(quando(agora - 30000, agora), 'há 30 s');
  assert.equal(quando(agora - 5 * 60000, agora), 'há 5 min');
  assert.equal(quando(agora - 3 * 3600000, agora), 'há 3 h');
});

test('quando: depois de um dia mostra dd/mm', () => {
  const agora = new Date(2026, 9, 16, 12, 0, 0).getTime();
  assert.equal(quando(new Date(2026, 9, 10, 8, 0, 0).getTime(), agora), '10/10');
});

test('diaRelativo: Hoje, Ontem e dd/mm', () => {
  const hoje = new Date(2026, 9, 16, 12, 0, 0);
  assert.equal(diaRelativo(new Date(2026, 9, 16, 1, 0, 0).getTime(), hoje), 'Hoje');
  assert.equal(diaRelativo(new Date(2026, 9, 15, 23, 0, 0).getTime(), hoje), 'Ontem');
  assert.equal(diaRelativo(new Date(2026, 8, 3, 9, 0, 0).getTime(), hoje), '03/09');
});

test('dataBr: horário de relógio do local (campos UTC) como dd/mm/aaaa', () => {
  assert.equal(dataBr(Date.UTC(2026, 9, 16, 16, 37)), '16/10/2026');
});

test('pct: valores pequenos mantêm uma casa, sem virar 0% à toa', () => {
  assert.equal(pct(0), '0%');
  assert.equal(pct(undefined), '0%');
  assert.equal(pct(0.0004), '<0,1%');
  assert.equal(pct(0.002), '0,2%');
  assert.equal(pct(0.05), '5%');
  assert.equal(pct(0.056), '5,6%');
  assert.equal(pct(0.5), '50%');
  assert.equal(pct(1), '100%');
});

test('largura: limita a 0–100% com duas casas', () => {
  assert.equal(largura(0.5), '50.00%');
  assert.equal(largura(2), '100.00%');
  assert.equal(largura(-1), '0.00%');
  assert.equal(largura(null), '0.00%');
});

test('plural: singular só para 1', () => {
  assert.equal(plural(1, 'pessoa', 'pessoas'), '1 pessoa');
  assert.equal(plural(0, 'pessoa', 'pessoas'), '0 pessoas');
  assert.equal(plural(3, 'pessoa', 'pessoas'), '3 pessoas');
});

test('horaDoDia e segundosDoDia: ida e volta entre segundos e hh:mm:ss', () => {
  assert.equal(horaDoDia(null), '');
  assert.equal(horaDoDia(16 * 3600 + 37 * 60 + 5), '16:37:05');
  assert.equal(segundosDoDia('16:37:05'), 16 * 3600 + 37 * 60 + 5);
  assert.equal(segundosDoDia('16:37'), 16 * 3600 + 37 * 60);
  assert.equal(segundosDoDia(''), null);
});
