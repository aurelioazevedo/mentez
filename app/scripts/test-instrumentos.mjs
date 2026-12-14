// Valida conteudo/instrumentos/*.json e testa a pontuação do motor (lib/instruments.js).
// Uso: node scripts/test-instrumentos.mjs   (sai com código 1 se algo falhar)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as E from '../lib/instruments.js';

let fails = 0;
const t = (name, fn) => { try { fn(); console.log('ok  ', name); } catch (e) { fails++; console.log('FALHA', name, '—', e.message); } };

// 1) todos os arquivos válidos (inclusive rascunhos)
for (const f of fs.readdirSync(E.DIR).filter((x) => x.endsWith('.json'))) {
  t(`valida ${f}`, () => { const d = JSON.parse(fs.readFileSync(path.join(E.DIR, f), 'utf8')); assert.deepEqual(E.validate(d, f), []); assert.equal(`${d.key}.json`, f, 'nome do arquivo = key'); });
}
const { list, errors } = E.load();
t('carga sem erros', () => assert.deepEqual(errors, []));
const L = list;

// 2) PHQ-9: soma, faixas e alerta do item 9 (compatível com o histórico antigo)
t('PHQ-9 soma/faixa/alerta', () => {
  const r = E.score(L.phq9, [0, 1, 2, 3, 0, 1, 2, 3, 0]);
  assert.equal(r.score, 12); assert.equal(L.phq9.bands[r.band][2], 'Moderados'); assert.equal(r.alert, false);
  const r2 = E.score(L.phq9, [0, 0, 0, 0, 0, 0, 0, 0, 1]);
  assert.equal(r2.alert, true); assert.equal(L.phq9.alertItem, 8);
  assert.equal(E.score(L.phq9, [3, 3, 3, 3, 3, 3, 3, 3, 3]).score, 27); assert.equal(L.phq9.max, 27);
  assert.equal(E.bandIdx(L.phq9.bands, 4), 0); assert.equal(E.bandIdx(L.phq9.bands, 5), 1); assert.equal(E.bandIdx(L.phq9.bands, 20), 4);
});
t('PHQ-9 recusa resposta incompleta ou fora da escala', () => {
  assert.equal(E.score(L.phq9, [0, 1, 2]), null); assert.equal(E.score(L.phq9, [0, 1, 2, 3, 0, 1, 2, 3, 4]), null); assert.equal(E.score(L.phq9, Array(9).fill('x')), null);
});
t('GAD-7 soma/faixas', () => { const r = E.score(L.gad7, [3, 3, 3, 3, 3, 0, 0]); assert.equal(r.score, 15); assert.equal(L.gad7.bands[r.band][2], 'Graves'); assert.equal(L.gad7.max, 21); });

// 3) DASS-21: subescalas × 2
t('DASS-21 subescalas', () => {
  const a = Array(21).fill(0); [3, 5, 10, 13, 16, 17, 21].forEach((i) => { a[i - 1] = 3; }); a[1] = 1; a[0] = 2;
  const r = E.score(L.dass21, a);
  assert.equal(r.sub.dep.score, 42); assert.equal(r.sub.ans.score, 2); assert.equal(r.sub.est.score, 4);
  assert.equal(r.score, 42); assert.equal(L.dass21.scales.every((s) => s.max === 42), true);
  const all = new Set(L.dass21.scales.flatMap((s) => s.idx)); assert.equal(all.size, 21, 'cada item em uma subescala');
});

// 4) PCL-5: total 0–80, ponto de corte 31, agrupamentos B–E
t('PCL-5 total e agrupamentos', () => {
  const r = E.score(L.pcl5, Array(20).fill(2));
  assert.equal(r.score, 40); assert.equal(L.pcl5.max, 80); assert.equal(r.band, 1);
  assert.equal(r.sub.b.score, 10); assert.equal(r.sub.c.score, 4); assert.equal(r.sub.d.score, 14); assert.equal(r.sub.e.score, 12);
  assert.equal(E.score(L.pcl5, Array(20).fill(0).map((_, i) => (i < 15 ? 2 : 0))).band, 0); // 30 → abaixo
});

// 5) motor: itens invertidos, média, contagem, opções por item
t('motor: invertido, média, contagem', () => {
  const d = E.normalize({ key: 'x', short: 'X', title: 'X', domain: 'x', intro: 'x', source: 's', license: 'l', options: [['a', 1], ['b', 2], ['c', 3], ['d', 4]],
    items: ['1', { t: '2', rev: true }, '3', { t: '4', opts: 'sn' }], optionSets: { sn: [['Não', 0], ['Sim', 1]] },
    scales: [{ key: 's', label: 'S', items: [1, 2, 3] }, { key: 'm', label: 'M', items: [1, 2, 3], rule: 'mean' }, { key: 'c', label: 'C', items: [1, 2, 3], rule: 'count', atLeast: 3 }, { key: 'y', label: 'Y', items: [4] }],
    alerts: [{ item: 4, min: 1, msg: 'sim' }] });
  const r = E.score(d, [4, 4, 3, 1]); // item 2 invertido: 4 → 1
  assert.equal(r.sub.s.score, 8); assert.equal(r.sub.m.score, 2.67); assert.equal(r.sub.c.score, 2); assert.equal(r.sub.y.score, 1); assert.equal(r.alert, true);
  assert.equal(d.scales.find((s) => s.key === 's').max, 12); assert.equal(E.score(d, [4, 4, 3, 2]), null);
});
t('validador pega erros', () => {
  const e = E.validate({ key: 'Bad Key', items: ['a'], options: [['x', 0], ['y', 0]], scales: [{ key: 'a', label: 'A', items: [2] }] });
  assert.ok(e.length >= 4, e.join('; '));
});

console.log(fails ? `\n${fails} falha(s)` : '\nTudo certo.');
process.exit(fails ? 1 : 0);
