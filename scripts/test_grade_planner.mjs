#!/usr/bin/env node
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const core = require(path.join(ROOT, 'apps/grade/planner-core.js'));
const academic = JSON.parse(fs.readFileSync(path.join(ROOT, 'apps/assistente/offline-academic.json'), 'utf8'));

// Load fluxogramas-data.js in a clean VM context
const fluxSandbox = { window: {} };
vm.createContext(fluxSandbox);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'apps/fluxogramas/data/fluxogramas-data.js'), 'utf8'), fluxSandbox);
const fluxData = fluxSandbox.window.FLUXOGRAMA_DATA.DATA;

const offerings = academic.offerings;
assert.ok(offerings.length >= 50, 'Esperava >= 50 ofertas em 2027.1');

// 1. Every offering in 2027.1 parses at least 1 valid weekly slot
for (const o of offerings) {
  const slots = core.parseOfferingSlots(o);
  assert.ok(slots.length >= 1, `Falha ao extrair horários de ${o.offerCode}: ${o.discipline}`);
}

// 2. PE turmas separated: T3 only on Monday, T4 only on Thursday; ACEX I..IV multi-day
const probT3 = offerings.find(o => o.code === 'MATV06' && o.discipline.includes('T3'));
const probT4 = offerings.find(o => o.code === 'MATV06' && o.discipline.includes('T4'));
const probT3Slots = core.parseOfferingSlots(probT3);
const probT4Slots = core.parseOfferingSlots(probT4);
assert.ok(probT3Slots.length > 0 && probT3Slots.every(s => s.day === 'segunda-feira'), 'Probabilidade T3 deve ter aula apenas segunda');
assert.ok(probT4Slots.length > 0 && probT4Slots.every(s => s.day === 'quinta-feira'), 'Probabilidade T4 deve ter aula apenas quinta');

// PE T3 (segunda) + Direito Cibernético (quinta) must NOT clash; PE T4 (quinta) + Direito Cibernético MUST clash
const dirCib = offerings.find(o => o.code === 'HUM17');
assert.ok(dirCib, 'Direito Cibernético (HUM17) precisa existir em 2027.1');
assert.equal(core.detectClashes([probT3, dirCib]).clashes.length, 0, 'PE T3 (segunda) não pode chocar com Direito Cibernético (quinta)');
assert.equal(core.detectClashes([probT4, dirCib]).clashes.length, 1, 'PE T4 (quinta) deve chocar com Direito Cibernético (quinta)');

const acex1 = offerings.find(o => o.code === 'EXT25');
const acex1Slots = core.parseOfferingSlots(acex1);
assert.equal(acex1Slots.length, 2, 'ACEX I deve ocupar 2 faixas vespertinas (qua e qui)');
assert.ok(acex1Slots.every(s => s.band === 'late_afternoon'));

// 3. Hard time clash detection (two offerings on same evening)
const monNightOfferings = offerings.filter(o =>
  core.parseOfferingSlots(o).some(s => s.day === 'segunda-feira' && s.band === 'night_1')
);
assert.ok(monNightOfferings.length >= 2, 'Precisa de >= 2 ofertas segunda à noite');
const clashRes = core.detectClashes([monNightOfferings[0], monNightOfferings[1]]);
assert.equal(clashRes.clashes.length, 1, 'Deve detectar choque entre duas disciplinas no mesmo horário de segunda');
assert.ok(clashRes.clashedCodes.has(monNightOfferings[0].offerCode));
assert.ok(clashRes.clashedCodes.has(monNightOfferings[1].offerCode));

// 4. Prerequisite validation against PPC 2024 fluxograma
const prereq2024 = core.buildPrerequisiteMap(fluxData, 'bsi2024');
const lp2 = offerings.find(o => core.normalizeCourseName(o.discipline) === 'linguagem de programacao ii');
assert.ok(lp2, 'LP II precisa existir nas ofertas 2027.1');
const checkMissing = core.checkPrerequisites(lp2, new Set(), prereq2024);
assert.equal(checkMissing.ok, false);
assert.ok(checkMissing.missing.includes('Linguagem de Programação I'));

const checkSatisfied = core.checkPrerequisites(lp2, new Set([core.normalizeCourseName('Linguagem de Programação I')]), prereq2024);
assert.equal(checkSatisfied.ok, true);

// 5. Evaluate schedule: < 3 disciplines warning (Art. 73) & duplicate detection
const evalUnderMin = core.evaluateSchedule([acex1], { prereqMap: prereq2024, completedSet: new Set() });
assert.equal(evalUnderMin.minDisciplinesWarning, true);
assert.equal(evalUnderMin.isValidForEnrollment, false);

const evalDup = core.evaluateSchedule([probT3, probT4], { prereqMap: prereq2024, completedSet: new Set() });
assert.equal(evalDup.duplicateDisciplines.length, 1);
assert.equal(evalDup.clashes.length, 0, 'PE T3 (segunda) e PE T4 (quinta) são duplicadas, mas não chocam em horário');

// 6. Absence budget (75% frequency => 25% max absences on 50-min hours-aula)
const b60 = core.computeAbsenceBudget(60, 4);
assert.equal(b60.totalLessons, 72);
assert.equal(b60.maxAbsenceLessons, 18);
assert.equal(b60.lessonsPerMeeting, 4);
assert.equal(b60.maxAbsenceMeetings, 4);
const b30 = core.computeAbsenceBudget(30, 2);
assert.equal(b30.totalLessons, 36);
assert.equal(b30.maxAbsenceLessons, 9);
assert.equal(b30.lessonsPerMeeting, 2);
assert.equal(b30.maxAbsenceMeetings, 4);

// B13: ACEX I–IV (multi-day 2h blocks) must compute 13 meetings for 90h and 11 meetings for 75h
const acex3 = offerings.find(o => o.code === 'EXT39');
assert.ok(acex3, 'ACEX III (EXT39) precisa existir em 2027.1');
const evalAcex = core.evaluateSchedule([acex1, acex3], { prereqMap: prereq2024, completedSet: new Set() });
const budAcex1 = evalAcex.absenceBudgets.find(b => b.offerCode === acex1.offerCode);
const budAcex3 = evalAcex.absenceBudgets.find(b => b.offerCode === acex3.offerCode);
assert.equal(budAcex1.ch, 90);
assert.equal(budAcex1.maxAbsenceLessons, 27);
assert.equal(budAcex1.lessonsPerMeeting, 2);
assert.equal(budAcex1.maxAbsenceMeetings, 13, 'ACEX I (90h em blocos de 2h) deve permitir 13 encontros');
assert.equal(budAcex3.ch, 75);
assert.equal(budAcex3.maxAbsenceLessons, 22);
assert.equal(budAcex3.lessonsPerMeeting, 2);
assert.equal(budAcex3.maxAbsenceMeetings, 11, 'ACEX III (75h em blocos de 2h) deve permitir 11 encontros');

// 7. CAP calculation (Art. 120: CRE * ND - RPF * NS)
const cap = core.computeCAP({ cre: 8.5, nd: 12, rpf: 1, ns: 3 });
assert.equal(cap.cap, 99);

// 8. Export text, RFC 5545 .ics (DTSTAMP, VTIMEZONE, UTC Z UNTIL) & F4 Unified Semester 2027.1 .ics (48h VALARM)
const ics = core.generateScheduleICS([acex1, lp2], { period: '2027.1', semesterStart: '2027-02-15', semesterEnd: '2027-07-07', dtstamp: '20270201T120000Z' });
assert.ok(ics.includes('BEGIN:VCALENDAR') && ics.includes('END:VCALENDAR'));
assert.ok(ics.includes('BEGIN:VTIMEZONE') && ics.includes('TZID:America/Bahia') && ics.includes('END:VTIMEZONE'), 'ICS must include VTIMEZONE for America/Bahia');
assert.ok(ics.includes('DTSTAMP:20270201T120000Z'), 'Every VEVENT must carry RFC 5545 DTSTAMP');
assert.ok(ics.includes('RRULE:FREQ=WEEKLY;BYDAY=WE;UNTIL=20270708T025959Z'), 'UNTIL must be UTC Z format for RFC 5545 compliance');
assert.ok(ics.includes('TZID=America/Bahia'));

const unifiedIcs = core.generateUnifiedSemesterICS([acex1, lp2], {
  period: '2027.1',
  semesterStart: '2027-03-01',
  semesterEnd: '2027-07-14',
  calendar2027: academic.calendar2027,
  dtstamp: '20270201T120000Z',
});
assert.ok(unifiedIcs.includes('BEGIN:VTIMEZONE') && unifiedIcs.includes('DTSTAMP:20270201T120000Z'));
assert.ok(unifiedIcs.includes('RRULE:FREQ=WEEKLY;BYDAY=WE;UNTIL=20270715T025959Z'), 'Unified ICS must include weekly classes until 2027-07-14 Bahia EOD');
assert.ok(unifiedIcs.includes('Renovação de Matrícula 2027.1'), 'Unified ICS must include enrollment renewal deadline');
assert.ok(unifiedIcs.includes('DTSTART;VALUE=DATE:20270331'), 'Unified ICS must include 25% withdrawal / ACP deadline');
assert.ok(unifiedIcs.includes('DTSTART;VALUE=DATE:20270715'), 'Unified ICS must include 2027.1 final exams period');
assert.ok(unifiedIcs.includes('BEGIN:VALARM\r\nACTION:DISPLAY\r\nTRIGGER:-P2D'), 'Unified ICS deadlines must include 48h VALARM reminders');

const txt = core.formatScheduleText([acex1], '2027.1');
assert.ok(txt.includes('QUARTA') && txt.includes('QUINTA') && txt.includes('EXT25'));

// 9. Prerequisite-Filtered Mode vs. Free Mode
const semesters2024 = core.listMatrixSemesters(fluxData, 'bsi2024');
const semesters2017 = core.listMatrixSemesters(fluxData, 'bsi2017');
assert.equal(semesters2024.length, 8, 'PPC 2024 deve listar 8 semestres');
assert.equal(semesters2017.length, 8, 'PPC 2017 deve listar 8 semestres');
assert.ok(semesters2024[0].courses.length >= 4, '1º semestre PPC 2024 deve ter disciplinas');

// With 0 completed courses: only 0-prerequisite courses are available; LP II is hidden
const zeroCompleted = core.filterOfferingsByMode(offerings, {
  mode: 'prereq',
  completedSet: new Set(),
  prereqMap: prereq2024,
});
assert.ok(zeroCompleted.visible.length > 0, 'Com 0 concluídas deve haver disciplinas sem pré-requisito disponíveis');
assert.ok(zeroCompleted.visible.length < offerings.length, 'Modo pré-requisitos deve ocultar disciplinas travadas');
assert.equal(zeroCompleted.hiddenCompleted.length, 0);
assert.ok(zeroCompleted.hiddenPrereq.some(e => e.offering.offerCode === lp2.offerCode), 'LP II deve estar oculta com 0 concluídas');
assert.ok(!zeroCompleted.visible.some(o => o.offerCode === lp2.offerCode), 'LP II não pode aparecer nas disponíveis com 0 concluídas');
assert.ok(
  zeroCompleted.visible.some(o => core.normalizeCourseName(o.discipline) === core.normalizeCourseName('Algoritmo e Programação')),
  'Algoritmo e Programação (1º sem., sem pré-requisito) deve aparecer disponível com 0 concluídas'
);

// Completing Algoritmo e Programação unlocks LP I and hides Algoritmo e Programação
const afterAlg = core.filterOfferingsByMode(offerings, {
  mode: 'prereq',
  completedSet: new Set(['Algoritmos e Programação']),
  prereqMap: prereq2024,
});
assert.ok(
  afterAlg.visible.some(o => core.normalizeCourseName(o.discipline) === 'linguagem de programacao i'),
  'Concluir Algoritmos e Programação deve liberar LP I'
);
assert.ok(
  afterAlg.hiddenCompleted.some(o => core.normalizeCourseName(o.discipline) === core.normalizeCourseName('Algoritmo e Programação')),
  'Algoritmo e Programação concluída deve ficar oculta'
);

// Completing LP I unlocks LP II and hides LP I
const afterLp1 = core.filterOfferingsByMode(offerings, {
  mode: 'prereq',
  completedSet: new Set(['Algoritmo e Programação', 'Linguagem de Programação I']),
  prereqMap: prereq2024,
});
assert.ok(afterLp1.visible.some(o => o.offerCode === lp2.offerCode), 'Concluir LP I deve liberar LP II');
assert.ok(afterLp1.hiddenCompleted.some(o => core.normalizeCourseName(o.discipline) === 'linguagem de programacao i'), 'LP I concluída deve ficar oculta');
assert.ok(!afterLp1.visible.some(o => core.normalizeCourseName(o.discipline) === 'linguagem de programacao i'), 'LP I concluída não deve aparecer para matrícula');

// Free mode reveals all 2027.1 offerings regardless of prerequisites
const freeView = core.filterOfferingsByMode(offerings, {
  mode: 'free',
  completedSet: new Set(),
  prereqMap: prereq2024,
});
assert.equal(freeView.visible.length, offerings.length, 'Modo livre deve mostrar todas as ofertas 2027.1');

// 10. Fluxograma completed-course classification & schedule separation
const algOffer = offerings.find(o => core.normalizeCourseName(o.discipline) === core.normalizeCourseName('Algoritmo e Programação'));
assert.ok(algOffer, 'Algoritmo e Programação deve existir nas ofertas 2027.1');
const classifiedInitial = core.classifyMatrixCourses(fluxData, 'bsi2024', {
  completedSet: new Set(),
  offerings,
  selectedCodes: new Set([algOffer.offerCode]),
});
const sem1Alg = classifiedInitial[0].courses.find(c => c.normName === core.normalizeCourseName('Algoritmos e Programação'));
const sem2Lp1 = classifiedInitial[1].courses.find(c => c.normName === 'linguagem de programacao i');
assert.equal(sem1Alg.status, 'available', 'Algoritmos e Programação sem conclusão deve aparecer disponível em 2027.1');
assert.equal(sem1Alg.isDone, false, 'Estar na grade 2027.1 não deve marcar checkbox como já cursada');
assert.equal(sem1Alg.inSchedule, true, 'Deve exibir badge secundário Na grade 2027.1');
assert.equal(sem2Lp1.status, 'locked', 'LP I deve estar travada enquanto Algoritmos não for marcada como já cursada');

const classifiedDone = core.classifyMatrixCourses(fluxData, 'bsi2024', {
  completedSet: new Set(['Algoritmos e Programação']),
  offerings,
  selectedCodes: new Set([algOffer.offerCode]),
});
const sem1AlgDone = classifiedDone[0].courses.find(c => c.normName === core.normalizeCourseName('Algoritmos e Programação'));
const sem2Lp1Unlocked = classifiedDone[1].courses.find(c => c.normName === 'linguagem de programacao i');
assert.equal(sem1AlgDone.status, 'done', 'Marcar no fluxograma deve mudar status para já cursada');
assert.equal(sem1AlgDone.inSchedule, true, 'Grade semanal não deve ser apagada silenciosamente');
assert.equal(sem2Lp1Unlocked.status, 'available', 'Marcar Algoritmos como já cursada deve liberar LP I em 2027.1');

// Unchecking re-locks dependent course
const classifiedUnchecked = core.classifyMatrixCourses(fluxData, 'bsi2024', {
  completedSet: new Set(),
  offerings,
  selectedCodes: new Set(),
});
assert.equal(classifiedUnchecked[1].courses.find(c => c.normName === 'linguagem de programacao i').status, 'locked', 'Desmarcar pré-requisito deve travar dependente novamente');

console.log(`Montador de Grade: ${offerings.length} ofertas 2027.1 validadas (0 concluídas -> ${zeroCompleted.visible.length} disponíveis, ${zeroCompleted.hiddenPrereq.length} ocultas por pré-req.), fluxograma já cursadas, choques, faltas, CAP e .ics OK.`);
