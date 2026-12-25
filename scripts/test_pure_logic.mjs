#!/usr/bin/env node
/**
 * Fast pure-logic Node.js unit tests (zero browser/DOM shims required).
 * Covers:
 *  - Canonical rules SSOT (data/academic-rules.json & data/curriculum.json)
 *  - PE T3/T4 schedule separation & real clash detection (apps/grade/planner-core.js)
 *  - Smart prerequisite cascade + deselection + undo (apps/grade/planner-core.js)
 *  - CAP & Média/Final math (apps/grade/planner-core.js)
 *  - SUAP transcript parser, #g= schedule sharing, Rumo à Colação (js/meu-bsi.js)
 *  - Versioned localStorage envelope, legacy migration, corrupt JSON & quota fallback (js/storage.js)
 *  - Assistant normalization, word-boundary guardrails & disambiguation (apps/assistente/assistant-core.js)
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');

// Verify zero window/document dependency when importing pure modules in Node.js
assert.equal(typeof globalThis.window, 'undefined', 'Pure test must run without window shim');
assert.equal(typeof globalThis.document, 'undefined', 'Pure test must run without document shim');

const rules = require(path.join(ROOT, 'data/academic-rules.json'));
const curriculum = require(path.join(ROOT, 'data/curriculum.json'));
const storage = require(path.join(ROOT, 'js/storage.js'));
const planner = require(path.join(ROOT, 'apps/grade/planner-core.js'));
const meuBsi = require(path.join(ROOT, 'js/meu-bsi.js'));
const assistantCore = require(path.join(ROOT, 'apps/assistente/assistant-core.js'));
const academic = JSON.parse(fs.readFileSync(path.join(ROOT, 'apps/assistente/offline-academic.json'), 'utf8'));

// Build fluxData shape from canonical curriculum.json (no DOM needed)
function toFluxData(curr) {
  const out = {};
  for (const [matId, mat] of Object.entries(curr.matrices)) {
    const maxSem = Math.max(...mat.courses.map(c => c.semester));
    const semesters = Array.from({ length: maxSem }, () => []);
    for (const c of mat.courses) {
      semesters[c.semester - 1].push({ name: c.name, h: c.hours, type: c.type, pr: c.prereqs });
    }
    out[matId] = { semesters };
  }
  return out;
}
const fluxData = toFluxData(curriculum);

// 1. Canonical SSOT checks
assert.equal(rules.attendance.minFrequencyPct, 75);
assert.equal(rules.enrollment.minDisciplines, 3);
assert.equal(rules.matrices.bsi2024.rule60Hours, 1854);
assert.equal(rules.matrices.bsi2024.accHours, 110);
assert.equal(rules.matrices.bsi2017.accHours, 200);

// 2. PE T3/T4 separation & real time-slot collision detection
const peT3 = academic.offerings.find(o => o.offerCode === 'MATV06 - 1288 - T3 - 2027.1');
const peT4 = academic.offerings.find(o => o.offerCode === 'MATV06 - 1288 - T4 - 2027.1');
assert.ok(peT3 && peT4, 'PE T3 e T4 devem existir em offline-academic.json');
assert.deepEqual(planner.parseOfferingSlots(peT3).map(s => s.day), ['segunda-feira', 'segunda-feira']);
assert.deepEqual(planner.parseOfferingSlots(peT4).map(s => s.day), ['quinta-feira', 'quinta-feira']);
assert.equal(planner.detectClashes([peT3, peT4]).clashes.length, 0, 'T3 (seg) e T4 (qui) não colidem em horário');
assert.equal(planner.evaluateSchedule([peT3, peT4]).duplicateDisciplines.length, 1, 'Mesma disciplina duplicada deve alertar');

// Real Monday conflict with PE T3
const mondayOverlap = {
  offerCode: 'TEST-SEG-2027.1',
  code: 'TEST01',
  discipline: 'Disciplina Teste Segunda',
  days: ['segunda-feira'],
  timeSlots: '1º (18:30-19:20) / 2º (19:20-20:10)',
  credits: 4,
};
assert.equal(planner.detectClashes([peT3, mondayOverlap]).clashes.length, 1, 'Conflito real na segunda deve ser detectado');
assert.equal(planner.detectClashes([peT4, mondayOverlap]).clashes.length, 0, 'PE T4 (quinta) não deve conflitar com segunda');

// 3. Smart prerequisite cascade + deselection + undo integrity
const g24 = planner.matrixGraph(fluxData, 'bsi2024');
const govCourse = [...g24.byId.values()].find(c => c.normName === 'gestao e governanca de ti');
assert.ok(govCourse, 'Gestão e Governança de TI deve existir na matriz 2024');
const beforeDone = new Set();
const beforeAuto = new Set();
const afterMark = planner.markWithPrereqs(fluxData, 'bsi2024', beforeDone, [govCourse.id], beforeAuto);
assert.ok(afterMark.next.has(govCourse.id));
assert.ok(afterMark.autoAdded.length >= 1, 'Pré-requisitos devem ser auto-marcados');
const afterUnmark = planner.unmarkWithAutoPrereqs(fluxData, 'bsi2024', afterMark.next, [govCourse.id], afterMark.nextAuto);
assert.equal(afterUnmark.next.size, 0, 'Desmarcar curso deve limpar pré-requisitos auto-marcados exclusivos');

// Explicit prerequisite stays checked when dependent course is unchecked
const firstAuto = afterMark.autoAdded[0];
const explicitBase = new Set([firstAuto]);
const markedWithExplicit = planner.markWithPrereqs(fluxData, 'bsi2024', explicitBase, [govCourse.id], new Set());
const unmarkedKeepExplicit = planner.unmarkWithAutoPrereqs(fluxData, 'bsi2024', markedWithExplicit.next, [govCourse.id], markedWithExplicit.nextAuto);
assert.ok(unmarkedKeepExplicit.next.has(firstAuto), 'Pré-requisito selecionado explicitamente pelo aluno deve permanecer marcado');

// 4. CAP & Média/Final math (canonical rules + IEEE-754 boundaries)
const cap = planner.computeCAP({ cre: 8.5, nd: 12, rpf: 1, ns: 3 });
assert.equal(cap.cap, 99);
assert.equal(planner.computeCAP({ cre: 0, nd: 0, rpf: 0, ns: 0 }).cap, 0);
assert.equal(planner.computeCAP({ cre: -1, nd: 10, rpf: 0, ns: 2 }), null);
assert.equal(planner.computeGradeSituation([7.5, 7.0]).status, 'approved');
assert.equal(planner.computeGradeSituation([6.6, 7.1, 7.3]).status, 'approved', 'IEEE-754 7.0 boundary must approve directly');
assert.equal(planner.computeGradeSituation([2.3, 2.3, 2.9]).status, 'final_exam', 'IEEE-754 2.5 boundary must allow final exam');
assert.equal(planner.computeGradeSituation([0, 0]).status, 'failed_direct');
assert.equal(planner.computeGradeSituation([10, 10]).status, 'approved');
assert.equal(planner.computeGradeSituation([2.0, 2.4]).status, 'failed_direct');
const needFinal = planner.computeGradeSituation([5.0, 6.0]); // MP = 5.5 -> PF = 15 - 11 = 4.0
assert.equal(needFinal.status, 'final_exam');
assert.equal(needFinal.neededPf, 4);
const passFinal = planner.computeGradeSituation([5.0, 6.0], 4.5); // (2*5.5 + 4.5)/3 = 5.17
assert.equal(passFinal.status, 'approved_final');
assert.equal(passFinal.mf, 5.17);
const absBudget = planner.computeAbsenceBudget(60, 4); // 72 aulas, max 18 faltas = 4 encontros
assert.equal(absBudget.totalLessons, 72);
assert.equal(absBudget.maxAbsenceLessons, 18);

// 5. SUAP transcript parser, #g= schedule hash, Rumo à Colação (no ACEX double-counting)
const sampleSuap = `
  2025.1 INF001 Algoritmos e Programação 60h 8,5 APR
  2025.1 INF002 Organização e Arquitetura de Computadores 60h 7,5 APROVADO
  2025.2 INF003 Atividades Curriculares de Extensão I 90h 9,0 APR
  2025.2 MAT001 Cálculo I 60h 3,0 REPF
`;
const parsed = meuBsi.parseSuapTranscript(sampleSuap, fluxData, 'bsi2024');
assert.equal(parsed.nd, 3);
assert.equal(parsed.rpf, 1);
assert.ok(parsed.cre >= 8 && parsed.cre <= 9);
assert.ok(parsed.cap > 20);
const colacao = meuBsi.computeColacaoProgress(
  fluxData,
  'bsi2024',
  new Set(parsed.matchedCourses.map(c => c.id)),
  { hours: 50, categories: 2 }
);
assert.equal(colacao.components.done, 210);
assert.equal(colacao.acex.done, 90);
assert.equal(colacao.total.done, 260, 'ACEX (90h) não pode ser contado em duplicidade fora dos componentes');
assert.equal(colacao.rule60.target, 1854);

const hash = meuBsi.encodeScheduleHash('bsi2024', [peT3.offerCode], academic.offerings);
assert.ok(hash.startsWith('#g=271.24.'));
const decodedHash = meuBsi.decodeScheduleHash(hash, academic.offerings);
assert.equal(decodedHash.matrix, 'bsi2024');
assert.equal(decodedHash.format, 'compact');
assert.deepEqual(decodedHash.selectedCodes, [peT3.offerCode]);
assert.equal(meuBsi.decodeScheduleHash('#g=', academic.offerings), null, 'Empty #g= hash must return null safely');
assert.equal(meuBsi.decodeScheduleHash('#g=%%%invalid%%%', academic.offerings), null, 'Malformed #g= hash must not throw');
const outOfRangeHash = meuBsi.decodeScheduleHash('#g=' + Buffer.from('24:99999').toString('base64url'), academic.offerings);
assert.equal(outOfRangeHash.matrix, 'bsi2024');
assert.equal(outOfRangeHash.format, 'legacy');
assert.deepEqual(outOfRangeHash.selectedCodes, [], 'Out-of-range indices must be safely ignored');

// 6. Versioned storage envelope, legacy migration, corrupt JSON & fallback without localStorage
storage.clearMemory();
storage.set('legacyKey', JSON.stringify({ theme: 'dark', items: [1, 2] }));
const migrated = storage.getVersioned('legacyKey', 2, {}, { migrate: (d, v) => ({ ...d, migratedFrom: v }) });
assert.deepEqual(migrated, { theme: 'dark', items: [1, 2], migratedFrom: 0 });
assert.equal(storage.getJson('legacyKey').v, 2);
storage.set('corruptKey', '{not-valid-json');
assert.deepEqual(storage.getVersioned('corruptKey', 1, { safe: true }), { safe: true });

// 7. Assistant normalization, false-positive guardrails & disambiguation (DOM-free)
assert.equal(assistantCore.normalizeQuery('2ª chamada de estajio no bandejão'), '2a chamada de estagio no refeitorio');
assert.equal(assistantCore.hasWord('preciso de atendimento no capne', 'cap'), false, 'cap não deve casar dentro de capne');
assert.equal(assistantCore.hasWord('qual meu cap atual', 'cap'), true);
assert.equal(assistantCore.hasWord('estrutura do curso', 'ru'), false, 'ru não deve casar dentro de estrutura/curso');
assert.equal(assistantCore.hasWord('horario do ru', 'ru'), true);
assert.equal(assistantCore.hasWord('qual periodo estou', 'pe'), false, 'pe não deve casar dentro de periodo');
assert.equal(assistantCore.hasWord('horario de pe', 'pe'), true);
const ambEstagio = assistantCore.detectAmbiguousTopic('estágio');
assert.ok(ambEstagio && ambEstagio.options.length >= 2, 'Consulta ampla "estágio" deve acionar desambiguação');
const ambBolsa = assistantCore.detectAmbiguousTopic('auxílio');
assert.ok(ambBolsa && ambBolsa.options.length >= 2, 'Consulta ampla "auxílio" deve acionar desambiguação');
assert.equal(assistantCore.detectAmbiguousTopic('quanto preciso tirar na prova final'), null);
assert.equal(assistantCore.validateWorkerResponse({ replies: [{ text: 'ok' }] }).ok, true);
assert.equal(assistantCore.validateWorkerResponse(null).ok, false);
assert.equal(assistantCore.validateWorkerResponse({}).ok, false);

console.log('Pure logic unit tests: OK (100% DOM-free in Node.js)');
