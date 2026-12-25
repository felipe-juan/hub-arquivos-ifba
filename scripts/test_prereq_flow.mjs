#!/usr/bin/env node
// Fluxogramas ↔ Montador de Grade: fecho transitivo de pré-requisitos, atalhos por semestre,
// quebra de pré-requisito, ordenação/pendências e reconciliação de histórico antigo.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const core = require(path.join(ROOT, 'apps/grade/planner-core.js'));
const academic = JSON.parse(fs.readFileSync(path.join(ROOT, 'apps/assistente/offline-academic.json'), 'utf8'));
const sandbox = { window: {} };
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'apps/fluxogramas/data/fluxogramas-data.js'), 'utf8'), sandbox);
const flux = sandbox.window.FLUXOGRAMA_DATA.DATA;
const M = 'bsi2024';
const N = core.normalizeCourseName;
const offerings = academic.offerings;
const semesters = core.listMatrixSemesters(flux, M);
const idOf = name => semesters.flatMap(s => s.courses).find(c => c.normName === N(name)).id;
const normsOf = ids => new Set([...ids].map(id => core.matrixGraph(flux, M).byId.get(id).normName));
const catalog = (doneIds, extra = {}) => {
  const completed = normsOf(doneIds);
  const prereqMap = core.buildPrerequisiteMap(flux, M);
  const mode = core.filterOfferingsByMode(offerings, { mode: 'prereq', completedSet: completed, prereqMap });
  return {
    completed, mode,
    part: core.partitionCatalog(mode.available, { completedSet: completed, prereqMap, fluxData: flux, matrixId: M, ...extra }),
  };
};
const discNames = list => list.map(o => N(o.discipline));

// 1) LP II → LP I + Algoritmos; Desfazer reverte exatamente o lote
const lp2 = idOf('Linguagem de Programação II');
const first = core.markWithPrereqs(flux, M, new Set(), [lp2]);
assert.deepEqual(new Set(normsOf(first.next)), new Set([N('Linguagem de Programação II'), N('Linguagem de Programação I'), N('Algoritmos e Programação')]));
assert.equal(first.added.length, 3);
const undone = new Set(first.next); first.added.forEach(i => undone.delete(i));
assert.equal(undone.size, 0, 'Desfazer deve reverter exatamente o lote');
// lote parcial: só o que era novo é desfeito
const pre = new Set([idOf('Algoritmos e Programação')]);
const partial = core.markWithPrereqs(flux, M, pre, [lp2]);
assert.equal(partial.added.length, 2);
partial.added.forEach(i => partial.next.delete(i));
assert.deepEqual([...partial.next], [...pre]);

{
  const { part, mode } = catalog(first.next);
  const shown = new Set(discNames([...part.main, ...part.pending]));
  for (const n of ['Linguagem de Programação II', 'Linguagem de Programação I', 'Algoritmo e Programação']) assert.ok(!shown.has(N(n)), `${n} não deve aparecer em Escolher disciplinas`);
  assert.ok(mode.hiddenCompleted.length >= 2);
  // dependentes diretas de LP II (ex.: Estrutura de Dados / Programação Web) ficam no topo
  const dependents = [...core.buildPrerequisiteMap(flux, M).values()].filter(m => m.prereqs.some(p => N(p) === N('Linguagem de Programação II'))).map(m => N(m.name));
  const availNames = discNames(mode.available);
  const offeredDeps = dependents.filter(n => availNames.includes(n));
  assert.ok(offeredDeps.length >= 1, 'deve existir dependente de LP II ofertada em 2027.1');
  offeredDeps.forEach(n => assert.ok(discNames(part.main).includes(n), `${n} deve ficar na lista principal`));
  assert.ok(discNames(part.pending).every(n => !offeredDeps.includes(n)), 'dependentes nunca vão para pendências');
}

// 2) Quebra de pré-requisito: desmarcar LP I remove só LP I (LP II permanece, sem remarcar)
const afterBreak = new Set(first.next);
afterBreak.delete(idOf('Linguagem de Programação I'));
assert.ok(afterBreak.has(lp2));
assert.ok(!afterBreak.has(idOf('Linguagem de Programação I')));
assert.ok(afterBreak.has(idOf('Algoritmos e Programação')));
assert.deepEqual(core.missingAncestorNames(flux, M, normsOf(afterBreak)), [N('Linguagem de Programação I')]);

// 3) Atalhos por semestre
const sem3 = core.semesterTargetIds(flux, M, 2, false);
assert.equal(new Set(sem3).size, semesters[2].courses.length);
const upTo3 = core.markWithPrereqs(flux, M, new Set(), core.semesterTargetIds(flux, M, 2, true));
const expectedUpTo3 = semesters.slice(0, 3).reduce((a, s) => a + s.courses.length, 0);
assert.ok(upTo3.next.size >= expectedUpTo3);
semesters.slice(0, 3).forEach(s => s.courses.forEach(c => assert.ok(upTo3.next.has(c.id))));
assert.ok(![...upTo3.next].some(id => core.matrixGraph(flux, M).byId.get(id).semIdx > 2));
// Fecho sobre um semestre avançado puxa pré-requisitos de semestres anteriores
const only6 = core.markWithPrereqs(flux, M, new Set(), core.semesterTargetIds(flux, M, 5, false));
assert.ok(only6.next.size > semesters[5].courses.length, 'semestre isolado puxa ancestrais');
assert.equal(core.missingAncestorNames(flux, M, normsOf(only6.next)).length, 0, 'sem estado fantasma / lacunas');
// contadores (X/N) fiéis às caixinhas
const total = semesters.reduce((a, s) => a + s.courses.length, 0);
assert.equal(upTo3.next.size <= total, true);

// 4) Veterano: 6º semestre marcado
const veteran = core.markWithPrereqs(flux, M, new Set(), core.semesterTargetIds(flux, M, 5, true)).next;
{
  const { part, completed } = catalog(veteran);
  assert.equal(part.maxDone, 6);
  assert.ok(part.main.length > 0, 'veterano deve ver próximas disponíveis');
  const prereqMap = core.buildPrerequisiteMap(flux, M);
  const semOf = o => (prereqMap.get(N(o.discipline)) || {}).semester;
  part.main.filter(o => semOf(o)).forEach(o => assert.ok(semOf(o) >= 6, `${o.discipline} no topo deve ser do 6º em diante`));
  const topSem = part.main.filter(o => semOf(o)).map(semOf);
  assert.deepEqual(topSem, [...topSem].sort((a, b) => a - b), 'ordenado por semestre crescente');
  assert.ok(topSem.some(s => s >= 7), '7º/8º liberadas no topo');
  // ofertas não marcadas de semestres anteriores (ex.: Inglês, Leitura) vão para pendências
  const partial6 = new Set(veteran);
  [idOf('Leitura e Produção de Gêneros Acadêmicos'), idOf('Inglês Instrumental')].forEach(i => partial6.delete(i));
  const c2 = catalog(partial6);
  const pend = discNames(c2.part.pending);
  const pendOffered = ['Leitura e Produção de Gêneros Acadêmicos', 'Inglês Instrumental'].filter(n => offerings.some(o => N(o.discipline) === N(n)));
  assert.ok(pendOffered.length >= 1, 'precisa existir ao menos uma pendência ofertada');
  pendOffered.forEach(n => { assert.ok(pend.includes(N(n)), `${n} deve ir para Pendências`); assert.ok(!discNames(c2.part.main).includes(N(n))); });
  assert.equal(c2.part.main.length + c2.part.pending.length, c2.mode.available.length, 'nada desaparece silenciosamente');
  // filtro por semestre / busca exibe imediatamente (flatten)
  const flat = catalog(partial6, { flatten: true }).part;
  assert.equal(flat.pending.length, 0);
  pendOffered.forEach(n => assert.ok(discNames(flat.main).includes(N(n))));
}

// 5) Calouro: 0 concluídas → 1º semestre no topo
{
  const { part, completed } = catalog(new Set());
  assert.equal(completed.size, 0);
  assert.equal(part.pending.length, 0);
  const prereqMap = core.buildPrerequisiteMap(flux, M);
  const firstSem = prereqMap.get(N(part.main[0].discipline));
  assert.equal(firstSem.semester, 1, 'calouro vê 1º semestre no topo');
}

// 6) Histórico antigo (LP II sem LP I) → ancestrais soltos nunca no topo + reconciliação
{
  const legacy = new Set([lp2]);
  const missing = core.missingAncestorNames(flux, M, normsOf(legacy));
  assert.deepEqual(new Set(missing), new Set([N('Linguagem de Programação I'), N('Algoritmos e Programação')]));
  const { part } = catalog(legacy);
  assert.ok(!discNames(part.main).includes(N('Linguagem de Programação I')));
  // disciplina posterior adicionada à grade: seus ancestrais não aparecem como sugestão no topo
  const web = offerings.find(o => core.buildPrerequisiteMap(flux, M).get(N(o.discipline))?.prereqs.some(p => N(p) === N('Linguagem de Programação II')));
  if (web) {
    const c = catalog(legacy, { selectedOfferings: [web] });
    assert.ok(!discNames(c.part.main).includes(N('Linguagem de Programação I')));
  }
  const reconciled = core.markWithPrereqs(flux, M, new Set(legacy), [lp2]);
  assert.equal(reconciled.next.size, 3);
}

// 7) Smart deselection: auto-selected prerequisites uncheck cleanly; explicit & shared remain
{
  // PPC 2024: Gestão e Governança de TI -> auto-selects chain; unchecking clears all auto-selected
  const govId = idOf('Gestão e Governança de TI');
  const markGov = core.markWithPrereqs(flux, M, new Set(), [govId], new Set());
  assert.ok(markGov.autoAdded.length >= 1, 'Gestão e Governança de TI deve auto-marcar pré-requisitos');
  assert.ok(!markGov.nextAuto.has(govId), 'Disciplina clicada deve ser explícita');
  markGov.autoAdded.forEach(preId => assert.ok(markGov.nextAuto.has(preId), 'Pré-requisito recém-adicionado deve ser auto'));

  const unmarkGov = core.unmarkWithAutoPrereqs(flux, M, markGov.next, [govId], markGov.nextAuto);
  assert.equal(unmarkGov.next.size, 0, 'Desmarcar disciplina deve remover seus pré-requisitos auto-selecionados exclusivos');
  assert.equal(unmarkGov.autoRemoved.length, markGov.autoAdded.length);

  // Explicit course (or legacy localStorage selection with empty autoIds) stays checked
  const admId = idOf('Administração');
  const markWithExplicit = core.markWithPrereqs(flux, M, new Set([admId]), [govId], new Set());
  assert.ok(!markWithExplicit.nextAuto.has(admId), 'Curso explícito/legado nunca vira auto');
  const unmarkKeepExplicit = core.unmarkWithAutoPrereqs(flux, M, markWithExplicit.next, [govId], markWithExplicit.nextAuto);
  assert.ok(unmarkKeepExplicit.next.has(admId), 'Curso explicitamente selecionado deve permanecer marcado');
  assert.ok(!unmarkKeepExplicit.next.has(govId));

  // Shared prerequisite stays checked when another explicit course still requires it
  const edId = idOf('Estruturas de Dados');
  const m1 = core.markWithPrereqs(flux, M, new Set(), [lp2], new Set());
  const m2 = core.markWithPrereqs(flux, M, m1.next, [edId], m1.nextAuto);
  // Both LP II and Estruturas de Dados depend on LP I -> Algoritmos
  const u1 = core.unmarkWithAutoPrereqs(flux, M, m2.next, [lp2], m2.nextAuto);
  assert.ok(!u1.next.has(lp2));
  assert.ok(u1.next.has(edId));
  assert.ok(u1.next.has(idOf('Linguagem de Programação I')), 'Pré-requisito compartilhado com outra disciplina explícita deve permanecer');
  assert.ok(u1.next.has(idOf('Algoritmos e Programação')));
  const u2 = core.unmarkWithAutoPrereqs(flux, M, u1.next, [edId], u1.nextAuto);
  assert.equal(u2.next.size, 0, 'Ao desmarcar a última dependente, os pré-requisitos auto-selecionados são limpos');

  // PPC 2017 parity
  const sems17 = core.listMatrixSemesters(flux, 'bsi2017');
  const lp2_17 = sems17.flatMap(s => s.courses).find(c => c.normName === N('Linguagem de Programação II')).id;
  const m17 = core.markWithPrereqs(flux, 'bsi2017', new Set(), [lp2_17], new Set());
  assert.equal(m17.autoAdded.length, 2, 'PPC 2017 LP II auto-marca LP I e Algoritmos');
  const u17 = core.unmarkWithAutoPrereqs(flux, 'bsi2017', m17.next, [lp2_17], m17.nextAuto);
  assert.equal(u17.next.size, 0, 'PPC 2017 desmarca pré-requisitos auto-selecionados');
}

// 8) Wiring de UI (Fluxograma: atalho/Desfazer/unmarkWithAutoPrereqs; Montador: bloco de pendências e reconciliação)
const fluxHtml = fs.readFileSync(path.join(ROOT, 'apps/fluxogramas/index.html'), 'utf8');
for (const marker of ['planner-core', 'markWithPrereqs', 'unmarkWithAutoPrereqs', 'sem-mark-btn', 'Desfazer', 'Marcar até o']) assert.ok(fluxHtml.includes(marker), `fluxograma sem ${marker}`);
const gradeJs = fs.readFileSync(path.join(ROOT, 'apps/grade/app.js'), 'utf8');
for (const marker of ['Pendências de semestres anteriores', 'partitionCatalog', 'Completar pré-requisitos automaticamente', 'próximas disponíveis', 'pendências anteriores']) assert.ok(gradeJs.includes(marker), `montador sem ${marker}`);
const tokens = fs.readFileSync(path.join(ROOT, 'css/hub-tokens.css'), 'utf8');
for (const hex of ['#0c0f0d', '#131715', '#1a201d', '#0a0d0b', '#262f2a', '#333f39', '#eff3f1', '#bfc8c3', '#8e9b94']) assert.ok(tokens.includes(hex), `token Barely Green ausente: ${hex}`);

console.log('Fluxograma ↔ Montador: fecho transitivo, desfazer, quebra de pré-requisito, atalhos de semestre, veterano/calouro e pendências OK.');
