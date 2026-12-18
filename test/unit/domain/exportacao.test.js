import test from 'node:test';
import assert from 'node:assert/strict';

import { nomeDoArquivoExcel } from '../../../src/domain/exportacao.js';

const hoje = new Date(2026, 9, 17, 12, 0, 0); // 17/10/2026, hora do computador

test('nomeDoArquivoExcel: junta nome do projeto e data de hoje', () => {
  assert.equal(nomeDoArquivoExcel('Cruzamento', hoje), 'Cruzamento_contagem_2026-10-17.xlsx');
});

test('nomeDoArquivoExcel: tira acentos e troca o que não é letra, número, _ ou -', () => {
  assert.equal(
    nomeDoArquivoExcel('Av. São João × Rua Açaí #3', hoje),
    'Av_Sao_Joao_Rua_Acai_3_contagem_2026-10-17.xlsx',
  );
  assert.equal(
    nomeDoArquivoExcel('  Praça-Central  ', hoje),
    'Praca-Central_contagem_2026-10-17.xlsx',
  );
});

test('nomeDoArquivoExcel: mês e dia com dois dígitos; sem nome aproveitável vira "projeto"', () => {
  const janeiro = new Date(2027, 0, 5, 8, 0, 0);

  assert.equal(nomeDoArquivoExcel('A', janeiro), 'A_contagem_2027-01-05.xlsx');
  assert.equal(nomeDoArquivoExcel('???', janeiro), 'projeto_contagem_2027-01-05.xlsx');
  assert.equal(nomeDoArquivoExcel('', janeiro), 'projeto_contagem_2027-01-05.xlsx');
});

test('nomeDoArquivoExcel: planilha com filtros leva "filtrada" no nome', () => {
  assert.equal(
    nomeDoArquivoExcel('Cruzamento', hoje, true),
    'Cruzamento_contagem_filtrada_2026-10-17.xlsx',
  );
});
