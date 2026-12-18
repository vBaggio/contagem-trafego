// Rota /resultados (filtros, conferência, listas) e Excel com filtros, a partir de um cenário pequeno.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import {
  criarAmbiente,
  montarCenario,
  iniciarSessao,
  contar,
  cobrir,
  salvar,
} from '../helpers/ambiente.js';

// Cenário (projeto "Resultados Teste"):
//  1A (veículos) Ana  drone   0–300 s    : leves 10/20/30 s (o de 30 s estimado), caminhão 40 s
//                Beto celular 300–500 s  : leves 310 s
//  O vídeo do drone está marcado com problema ("tremido").
let amb, c;
before(async () => {
  amb = await criarAmbiente();
  c = await montarCenario(amb, { nomeProjeto: 'Resultados Teste' });

  const a = await iniciarSessao(amb, c, { mov: 'm1A', video: 'drone', ini: 0, fim: 300 });
  for (const [id, t, cat, estimado] of [
    ['a1', 10, 'leves', false],
    ['a2', 20, 'leves', false],
    ['a3', 30, 'leves', true],
    ['a4', 40, 'cam', false],
  ]) {
    amb.relogio.avancar(1000);
    await contar(amb, a, t, cat, { id, estimado });
  }
  await cobrir(amb, a, [[0, 300]]);
  await salvar(amb, a);

  const b = await iniciarSessao(amb, c, {
    pessoa: c.beto,
    mov: 'm1A',
    video: 'celular',
    ini: 300,
    fim: 500,
  });
  amb.relogio.avancar(1000);
  await contar(amb, b, 310, 'leves', { id: 'b1' });
  await cobrir(amb, b, [[300, 500]]);
  await salvar(amb, b);

  await amb.put('/api/videos/' + c.videos.drone, c.ana, { problema: 'tremido' });
  amb.relogio.avancar(60_000);
});
after(async () => {
  await amb.fechar();
});

const url = q => `/api/projetos/${c.projetoId}/resultados${q}`;
const res = async q => (await amb.get(url(q), c.ana)).corpo;

test('resultados: resumo, listas dos filtros e conferência', async () => {
  const r = await res('?tipo=veic');
  assert.equal(r.total, 5); // leves 4 + caminhão 1
  assert.equal(r.estimados, 1);
  assert.equal(r.filtros.pessoa, null);
  assert.equal(r.filtros.estimados, true);
  assert.deepEqual(
    r.listas.pessoas.map(p => p.nome),
    ['Ana', 'Beto'],
  );
  assert.equal(r.listas.videos.length, 2);
  assert.equal(r.listas.faixas.veic.length, 2);
  assert.equal(r.listas.faixas.ped.length, 0);
  assert.equal(r.listas.movimentos.length, 3);
  assert.deepEqual(
    r.conferencia.porPessoa.map(p => [p.nome, p.itens]),
    [
      ['Ana', 4],
      ['Beto', 1],
    ],
  );
  assert.equal(r.conferencia.porVideo.find(v => v.problema).itens, 4);
  const video = r.conferencia.avisos.find(a => a.tipo === 'video');
  assert.equal(video.problema, 'tremido');
  assert.equal(video.recontado.sessoes, 0);
  assert.equal(r.pico, null); // menos de 1 h
});

test('resultados: pessoa, vídeo e estimados filtram os dados antes de montar o relatório', async () => {
  const beto = await res(`?pessoa=${c.beto.id}`);
  assert.equal(beto.total, 1);
  assert.deepEqual(
    beto.conferencia.porPessoa.map(p => p.nome),
    ['Beto'],
  );
  assert.equal(beto.listas.pessoas.length, 2); // as opções não encolhem

  const video = await res(`?video=${c.videos.drone}`);
  assert.equal(video.total, 4);
  assert.equal(video.filtros.video, c.videos.drone);

  const sem = await res('?estimados=0');
  assert.equal(sem.total, 4);
  assert.equal(sem.estimados, 0);
  assert.equal(sem.filtros.estimados, false);

  // id que não existe vale como "todos"
  assert.equal((await res('?pessoa=9999&video=9999&mov=o:999')).total, 5);
});

test('resultados: horário (de/ate) recorta o relatório nas faixas escolhidas', async () => {
  const base = await res('');
  const [f1] = base.listas.faixas.veic;
  const r = await res(`?de=${f1.i}&ate=${f1.f}`);
  assert.equal(r.porFaixa.length, 1);
  assert.equal(r.total, 4);
  assert.equal(r.filtros.de, f1.i);
  assert.equal(r.filtros.ate, f1.f);
});

test('resultados: valores inválidos respondem 400 em português; projeto inexistente, 404', async () => {
  for (const [q, msg] of [
    ['?tipo=xx', /Tipo inválido/],
    ['?mov=abc', /Movimento inválido/],
    ['?cat=nada', /Categoria inválida/],
    ['?de=abc', /Horário inicial inválido/],
    ['?ate=-5', /Horário final inválido/],
    ['?pessoa=1.5', /Pessoa inválida/],
    ['?video=x', /Vídeo inválido/],
    ['?estimados=talvez', /Estimados inválido/],
    ['?motos=2', /Motos inválido/],
  ]) {
    const r = await amb.get(url(q), c.ana);
    assert.equal(r.status, 400, q);
    assert.match(r.corpo.erro ?? r.texto, msg, q);
  }
  assert.equal((await amb.get('/api/projetos/99999/resultados', c.ana)).status, 404);
  assert.equal((await amb.get(url('?tipo=ped'), c.ana)).status, 200);
});

async function lerExcel(query) {
  const r = await fetch(`${amb.base}/api/projetos/${c.projetoId}/exportar${query}`);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(Buffer.from(await r.arrayBuffer()));
  return { r, wb };
}
const textos = aba => {
  const linhas = [];
  aba.eachRow(row => linhas.push(row.values.slice(1)));
  return linhas;
};

test('exportar sem filtros: aba Hora pico com os dois tipos, sem bloco de filtros', async () => {
  const { r, wb } = await lerExcel('');
  assert.match(r.headers.get('content-disposition'), /Resultados_Teste_contagem_2026/);
  assert.equal(wb.worksheets[1].name, 'Hora pico');
  const linhas = textos(wb.getWorksheet('Hora pico'));
  assert.ok(linhas.some(l => String(l[0]).startsWith('Veículos')));
  assert.ok(linhas.some(l => String(l[0]).startsWith('Pedestres')));
  assert.ok(linhas.some(l => l[0] === 'Hora pico' && l[1] === 'não calculada'));
  assert.ok(!textos(wb.getWorksheet('Resumo')).some(l => l[0] === 'Filtros aplicados'));
});

test('exportar com filtros: bloco "Filtros aplicados", nome filtrado e dados filtrados', async () => {
  const { r, wb } = await lerExcel(`?tipo=veic&pessoa=${c.beto.id}&estimados=0`);
  assert.match(r.headers.get('content-disposition'), /Resultados_Teste_contagem_filtrada_2026/);
  const resumo = textos(wb.getWorksheet('Resumo'));
  const k = resumo.findIndex(l => l[0] === 'Filtros aplicados');
  assert.ok(k > 0 && k < 10);
  const bloco = resumo.slice(k + 1, k + 9);
  assert.deepEqual(
    bloco.find(l => l[0] === 'Quem contou'),
    ['Quem contou', 'Beto'],
  );
  assert.deepEqual(
    bloco.find(l => l[0] === 'Itens estimados'),
    ['Itens estimados', 'Não incluídos'],
  );
  const linha1A = resumo.find(l => l[0] === '1A');
  assert.equal(linha1A[9], 1); // só o item do Beto
  const hora = textos(wb.getWorksheet('Hora pico'));
  assert.ok(hora.some(l => String(l[0]).startsWith('Veículos')));
  assert.ok(!hora.some(l => String(l[0]).startsWith('Pedestres')));
  assert.equal(
    (await fetch(`${amb.base}/api/projetos/${c.projetoId}/exportar?tipo=zz`)).status,
    400,
  );
});
