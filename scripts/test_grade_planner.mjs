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

// 2. Multi-day offerings (Probabilidade e Estatística, ACEX I..IV) produce multiple weekday slots
const probT3 = offerings.find(o => o.code === 'MATV06' && o.discipline.includes('T3'));
const probSlots = core.parseOfferingSlots(probT3);
assert.ok(probSlots.some(s => s.day === 'segunda-feira'), 'Probabilidade deve ter aula segunda');
assert.ok(probSlots.some(s => s.day === 'quinta-feira'), 'Probabilidade deve ter aula quinta');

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

const probT4 = offerings.find(o => o.code === 'MATV06' && o.discipline.includes('T4'));
const evalDup = core.evaluateSchedule([probT3, probT4], { prereqMap: prereq2024, completedSet: new Set() });
assert.equal(evalDup.duplicateDisciplines.length, 1);

// 6. Absence budget (75% frequency => 25% max absences on 50-min hours-aula)
const b60 = core.computeAbsenceBudget(60, 4);
assert.equal(b60.totalLessons, 72);
assert.equal(b60.maxAbsenceLessons, 18);
const b30 = core.computeAbsenceBudget(30, 2);
assert.equal(b30.totalLessons, 36);
assert.equal(b30.maxAbsenceLessons, 9);

// 7. CAP calculation (Art. 120: CRE * ND - RPF * NS)
const cap = core.computeCAP({ cre: 8.5, nd: 12, rpf: 1, ns: 3 });
assert.equal(cap.cap, 99);

// 8. Export text & RFC 5545 .ics
const ics = core.generateScheduleICS([acex1, lp2], { period: '2027.1', semesterStart: '2027-02-15', semesterEnd: '2027-07-07' });
assert.ok(ics.includes('BEGIN:VCALENDAR') && ics.includes('END:VCALENDAR'));
assert.ok(ics.includes('RRULE:FREQ=WEEKLY;BYDAY=WE;UNTIL=20270707T235959'));
assert.ok(ics.includes('TZID=America/Bahia'));

const txt = core.formatScheduleText([acex1], '2027.1');
assert.ok(txt.includes('QUARTA') && txt.includes('QUINTA') && txt.includes('EXT25'));

console.log(`Montador de Grade: ${offerings.length} ofertas 2027.1 validadas, choques, pré-requisitos, faltas, CAP e .ics OK.`);
