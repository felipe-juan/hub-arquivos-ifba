/* HUB Acadêmico BSI — Montador de Grade: núcleo puro de cálculo e validação NAES */
(function (root, factory) {
  let rules = root && root.HUB_ACADEMIC_RULES ? root.HUB_ACADEMIC_RULES : null;
  if (!rules && typeof require === 'function') {
    try { rules = require('../../data/academic-rules.json'); } catch (_) {}
  }
  const api = factory(rules);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.HUB_GRADE_CORE = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (RULES) {
  'use strict';

  const ATTENDANCE = (RULES && RULES.attendance) || { minFrequencyPct: 75, maxAbsencePct: 25, lessonsPerClockHour: 1.2 };
  const ENROLLMENT = (RULES && RULES.enrollment) || { minDisciplines: 3 };
  const GRADING = (RULES && RULES.grading) || {
    directApprovalMin: 7,
    finalExamMinMp: 2.5,
    finalApprovalMinMf: 5,
    finalWeightMp: 2,
    finalWeightPf: 1,
    finalDivisor: 3,
    pfTargetSum: 15,
  };

  const DAYS = Object.freeze([
    { key: 'segunda-feira', short: 'Seg', label: 'Segunda', ics: 'MO', index: 0 },
    { key: 'terca-feira', short: 'Ter', label: 'Terça', ics: 'TU', index: 1 },
    { key: 'quarta-feira', short: 'Qua', label: 'Quarta', ics: 'WE', index: 2 },
    { key: 'quinta-feira', short: 'Qui', label: 'Quinta', ics: 'TH', index: 3 },
    { key: 'sexta-feira', short: 'Sex', label: 'Sexta', ics: 'FR', index: 4 },
    { key: 'sabado', short: 'Sáb', label: 'Sábado', ics: 'SA', index: 5 },
  ]);

  const BANDS = Object.freeze([
    { id: 'sat_afternoon', label: '13h50–17h30', caption: 'Sábado' },
    { id: 'late_afternoon', label: '16h40–18h20', caption: 'Vespertino' },
    { id: 'night_1', label: '18h30–20h10', caption: '1º–2º Noturno' },
    { id: 'night_2', label: '20h20–22h00', caption: '5º–6º Noturno' },
  ]);

  const CANONICAL_EQUIVALENTS = Object.freeze(
    (RULES && RULES.canonicalEquivalents) || {
      'algoritmo e programacao': 'algoritmos e programacao',
      'ingles instrumental': 'ingles aplicado a computacao',
      'organizacoes sistemas e metodos': 'organizacao sistemas e metodos',
      'direito e legislacao em informatica': 'direito cibernetico',
      'programacao web': 'programacao web i',
      'seguranca e auditoria de sistemas': 'seguranca da informacao',
      'acex i': 'atividades curriculares de extensao i',
      'acex ii': 'atividades curriculares de extensao ii',
      'acex iii': 'atividades curriculares de extensao iii',
      'acex iv': 'atividades curriculares de extensao iv',
    }
  );

  function stripAccents(value) {
    return String(value || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
  }

  function normalizeCourseName(name) {
    const clean = stripAccents(name)
      .replace(/\(\s*t\d+\s*\)/g, ' ')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
    return CANONICAL_EQUIVALENTS[clean] || clean;
  }

  function normalizeDayKey(day) {
    const clean = stripAccents(day).replace(/[^a-z-]+/g, '').trim();
    if (clean.startsWith('seg')) return 'segunda-feira';
    if (clean.startsWith('ter')) return 'terca-feira';
    if (clean.startsWith('qua')) return 'quarta-feira';
    if (clean.startsWith('qui')) return 'quinta-feira';
    if (clean.startsWith('sex')) return 'sexta-feira';
    if (clean.startsWith('sab')) return 'sabado';
    return clean;
  }

  function parseMinutes(hhmm) {
    const m = String(hhmm || '').match(/(\d{1,2})[:h](\d{2})?/i);
    if (!m) return null;
    return Number(m[1]) * 60 + Number(m[2] || 0);
  }

  function bandForRange(dayKey, startMin) {
    if (dayKey === 'sabado' || startMin < 16 * 60) return 'sat_afternoon';
    if (startMin < 18 * 60 + 25) return 'late_afternoon';
    if (startMin < 20 * 60 + 15) return 'night_1';
    return 'night_2';
  }

  function parseIntervalsFromOffering(offering) {
    const intervals = [];
    const timeSlots = String(offering.timeSlots || '');
    const slotRe = /\((\d{1,2}:\d{2})\s*[-–]\s*(\d{1,2}:\d{2})\)/g;
    let match;
    while ((match = slotRe.exec(timeSlots)) !== null) {
      const startMin = parseMinutes(match[1]);
      const endMin = parseMinutes(match[2]);
      if (startMin !== null && endMin !== null && endMin > startMin) {
        intervals.push({ startMin, endMin });
      }
    }
    if (!intervals.length) {
      const hours = String(offering.hours || '');
      const hourRe = /(\d{1,2}h(?:\d{2})?)\s*[-–]\s*(\d{1,2}h(?:\d{2})?)/g;
      while ((match = hourRe.exec(hours)) !== null) {
        const startMin = parseMinutes(match[1]);
        const endMin = parseMinutes(match[2]);
        if (startMin !== null && endMin !== null && endMin > startMin) {
          intervals.push({ startMin, endMin });
        }
      }
    }
    // Merge contiguous or 10-min-break blocks within the same visual band
    const groupedByBand = new Map();
    return { intervals, groupedByBand };
  }

  function parseOfferingSlots(offering) {
    const rawDays = Array.isArray(offering.days) && offering.days.length
      ? offering.days
      : (offering.day ? [offering.day] : []);
    const dayKeys = [...new Set(rawDays.map(normalizeDayKey).filter(Boolean))];
    const { intervals } = parseIntervalsFromOffering(offering);

    const slots = [];
    for (const dayKey of dayKeys) {
      const dayMeta = DAYS.find(d => d.key === dayKey);
      if (!dayMeta) continue;
      const byBand = new Map();
      for (const iv of intervals) {
        const band = bandForRange(dayKey, iv.startMin);
        const cur = byBand.get(band);
        if (!cur) {
          byBand.set(band, {
            day: dayKey,
            dayIndex: dayMeta.index,
            dayShort: dayMeta.short,
            dayLabel: dayMeta.label,
            dayIcs: dayMeta.ics,
            band,
            startMin: iv.startMin,
            endMin: iv.endMin,
          });
        } else {
          cur.startMin = Math.min(cur.startMin, iv.startMin);
          cur.endMin = Math.max(cur.endMin, iv.endMin);
        }
      }
      for (const slot of byBand.values()) {
        slots.push(slot);
      }
    }
    return slots;
  }

  function buildPrerequisiteMap(fluxData, matrixId) {
    const map = new Map();
    const matrix = fluxData && fluxData[matrixId];
    if (!matrix || !Array.isArray(matrix.semesters)) return map;
    matrix.semesters.forEach((sem, semIdx) => {
      sem.forEach(course => {
        const key = normalizeCourseName(course.name);
        map.set(key, {
          name: course.name,
          hours: Number(course.h) || 60,
          type: course.type || 'OBR',
          semester: semIdx + 1,
          prereqs: Array.isArray(course.pr) ? course.pr.slice() : [],
        });
      });
    });
    return map;
  }

  function fluxDiscId(matrixId, semIdx, discIdx, name) {
    return `${matrixId}:s${semIdx}:d${discIdx}:${stripAccents(name).replace(/[^a-z0-9]+/g, '-').slice(0, 40)}`;
  }

  function listMatrixSemesters(fluxData, matrixId) {
    const matrix = fluxData && fluxData[matrixId];
    if (!matrix || !Array.isArray(matrix.semesters)) return [];
    return matrix.semesters.map((sem, idx) => ({
      semester: idx + 1,
      semIdx: idx,
      courses: (Array.isArray(sem) ? sem : []).map((course, discIdx) => ({
        id: fluxDiscId(matrixId, idx, discIdx, course.name),
        name: course.name,
        normName: normalizeCourseName(course.name),
        hours: Number(course.h) || 60,
        type: course.type || 'OBR',
        prereqs: Array.isArray(course.pr) ? course.pr.slice() : [],
      })),
    }));
  }

  function classifyMatrixCourses(fluxData, matrixId, options = {}) {
    const semesters = listMatrixSemesters(fluxData, matrixId);
    const completedNorm = new Set([...(options.completedSet || [])].map(normalizeCourseName));
    const offerings = Array.isArray(options.offerings) ? options.offerings : [];
    const selectedCodes = new Set(options.selectedCodes || []);

    const offeredNorms = new Set(offerings.map(o => normalizeCourseName(o.discipline)));
    const scheduledNorms = new Set(
      offerings.filter(o => selectedCodes.has(o.offerCode)).map(o => normalizeCourseName(o.discipline))
    );

    return semesters.map(sem => ({
      ...sem,
      courses: sem.courses.map(course => {
        const isDone = completedNorm.has(course.normName);
        const missing = course.prereqs.filter(pr => !completedNorm.has(normalizeCourseName(pr)));
        const offeredNow = offeredNorms.has(course.normName);
        const inSchedule = scheduledNorms.has(course.normName);
        let status = 'available';
        if (isDone) status = 'done';
        else if (missing.length > 0) status = 'locked';
        else if (offeredNow) status = 'available';
        else status = 'eligible';
        return {
          ...course,
          isDone,
          missing,
          offeredNow,
          inSchedule,
          status,
        };
      }),
    }));
  }

  function filterOfferingsByMode(offerings, options = {}) {
    const list = Array.isArray(offerings) ? offerings : [];
    const mode = options.mode === 'prereq' ? 'prereq' : 'free';
    const completedRaw = options.completedSet || new Set();
    const completedNorm = new Set([...completedRaw].map(normalizeCourseName));
    const prereqMap = options.prereqMap || new Map();

    const available = [];
    const hiddenCompleted = [];
    const hiddenPrereq = [];

    for (const offering of list) {
      const normName = normalizeCourseName(offering.discipline);
      if (completedNorm.has(normName)) {
        hiddenCompleted.push(offering);
        continue;
      }
      const check = checkPrerequisites(offering, completedNorm, prereqMap);
      if (!check.ok) {
        hiddenPrereq.push({ offering, missing: check.missing });
        continue;
      }
      available.push(offering);
    }

    return {
      mode,
      visible: mode === 'prereq' ? available : list.slice(),
      available,
      hiddenCompleted,
      hiddenPrereq,
    };
  }

  function checkPrerequisites(offering, completedNormalizedSet, prereqMap) {
    const key = normalizeCourseName(offering.discipline);
    const meta = prereqMap && prereqMap.get(key);
    if (!meta) return { ok: true, missing: [], known: false, meta: null };
    const missing = meta.prereqs.filter(pr => !completedNormalizedSet.has(normalizeCourseName(pr)));
    return { ok: missing.length === 0, missing, known: true, meta };
  }

  function detectClashes(selectedOfferings) {
    const parsed = selectedOfferings.map(o => ({ offering: o, slots: parseOfferingSlots(o) }));
    const clashes = [];
    const clashedCodes = new Set();

    for (let i = 0; i < parsed.length; i++) {
      for (let j = i + 1; j < parsed.length; j++) {
        const a = parsed[i];
        const b = parsed[j];
        const overlaps = [];
        for (const sa of a.slots) {
          for (const sb of b.slots) {
            if (sa.day === sb.day && sa.startMin < sb.endMin && sb.startMin < sa.endMin) {
              overlaps.push(`${sa.dayShort} (${formatTime(Math.max(sa.startMin, sb.startMin))}–${formatTime(Math.min(sa.endMin, sb.endMin))})`);
            }
          }
        }
        if (overlaps.length) {
          clashedCodes.add(a.offering.offerCode);
          clashedCodes.add(b.offering.offerCode);
          clashes.push({
            a: a.offering,
            b: b.offering,
            overlaps: [...new Set(overlaps)],
          });
        }
      }
    }
    return { clashes, clashedCodes };
  }

  function inferLessonsPerMeeting(offering, credits) {
    if (offering && typeof offering === 'object') {
      const slotsStr = String(offering.timeSlots || '');
      const slotCount = (slotsStr.match(/\(\d{1,2}:\d{2}\s*[-–]\s*\d{1,2}:\d{2}\)/g) || []).length;
      const days = Array.isArray(offering.days) && offering.days.length
        ? offering.days
        : (offering.day ? [offering.day] : []);
      if (days.length >= 2 && slotCount <= 4) return 2;
      if (slotCount > 0 && slotCount <= 2) return 2;
      if (slotCount >= 3) return 4;
    }
    return (Number(credits) || 4) >= 4 ? 4 : 2;
  }

  function computeAbsenceBudget(hours, credits, offering = null) {
    const ch = Number(hours) || ((Number(credits) || 4) * 15);
    const ratio = Number(ATTENDANCE.lessonsPerClockHour) || 1.2;
    const maxPct = (Number(ATTENDANCE.maxAbsencePct) || 25) / 100;
    const totalLessons = Math.round(ch * ratio);
    const maxAbsenceLessons = Math.floor(totalLessons * maxPct);
    const lessonsPerMeeting = typeof offering === 'number' && offering > 0
      ? offering
      : inferLessonsPerMeeting(offering, credits);
    const maxAbsenceMeetings = Math.floor(maxAbsenceLessons / lessonsPerMeeting);
    return {
      ch,
      totalLessons,
      maxAbsenceLessons,
      lessonsPerMeeting,
      maxAbsenceMeetings,
    };
  }

  function evaluateSchedule(selectedOfferings, options = {}) {
    const list = Array.isArray(selectedOfferings) ? selectedOfferings : [];
    const completedRaw = options.completedSet || new Set();
    const completedNorm = new Set([...completedRaw].map(normalizeCourseName));
    const prereqMap = options.prereqMap || new Map();

    const { clashes, clashedCodes } = detectClashes(list);

    // Detect duplicate discipline selections (e.g., two turmas of Probabilidade or two TCC I codes)
    const byDisc = new Map();
    const duplicateDisciplines = [];
    for (const o of list) {
      const k = normalizeCourseName(o.discipline);
      if (byDisc.has(k)) {
        duplicateDisciplines.push({ discipline: o.discipline, codes: [byDisc.get(k).offerCode, o.offerCode] });
      } else {
        byDisc.set(k, o);
      }
    }

    const prereqWarnings = [];
    const absenceBudgets = [];
    let totalCredits = 0;
    let totalWorkloadHours = 0;

    for (const o of list) {
      const check = checkPrerequisites(o, completedNorm, prereqMap);
      if (!check.ok) {
        prereqWarnings.push({ offering: o, missing: check.missing });
      }
      const credits = Number(o.credits) || 4;
      const ch = check.meta ? check.meta.hours : (credits * 15);
      totalCredits += credits;
      totalWorkloadHours += ch;
      absenceBudgets.push({
        offerCode: o.offerCode,
        discipline: o.discipline,
        credits,
        ...computeAbsenceBudget(ch, credits, o),
      });
    }

    const totalDisciplines = list.length;
    const minDisc = Number(ENROLLMENT.minDisciplines) || 3;
    const minDisciplinesWarning = totalDisciplines > 0 && totalDisciplines < minDisc;

    return {
      totalDisciplines,
      totalCredits,
      weeklyClassHours: totalCredits,
      totalWorkloadHours,
      clashes,
      clashedCodes,
      duplicateDisciplines,
      prereqWarnings,
      minDisciplinesWarning,
      absenceBudgets,
      isValidForEnrollment: clashes.length === 0 && duplicateDisciplines.length === 0 && prereqWarnings.length === 0 && !minDisciplinesWarning,
    };
  }

  function computeGradeSituation(partialGrades, pfGrade = null) {
    const vals = (Array.isArray(partialGrades) ? partialGrades : [])
      .map(Number)
      .filter(v => Number.isFinite(v) && v >= 0 && v <= 10);
    if (!vals.length) return null;
    const mp = Number((vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(2));
    const directMin = Number(GRADING.directApprovalMin) || 7;
    const finalMinMp = Number(GRADING.finalExamMinMp) || 2.5;
    const finalMinMf = Number(GRADING.finalApprovalMinMf) || 5;
    const wMp = Number(GRADING.finalWeightMp) || 2;
    const wPf = Number(GRADING.finalWeightPf) || 1;
    const div = Number(GRADING.finalDivisor) || 3;
    const pfTarget = Number(GRADING.pfTargetSum) || 15;

    if (mp >= directMin) {
      return { status: 'approved', mp, neededPf: 0, mf: mp };
    }
    if (mp < finalMinMp) {
      return { status: 'failed_direct', mp, neededPf: null, mf: mp };
    }
    const neededPf = Number(Math.max(0, Math.min(10, (pfTarget - wMp * mp) / wPf)).toFixed(2));
    const pfNum = pfGrade !== null && pfGrade !== '' ? Number(pfGrade) : null;
    if (pfNum !== null && Number.isFinite(pfNum) && pfNum >= 0 && pfNum <= 10) {
      const mf = Number(((wMp * mp + wPf * pfNum) / div).toFixed(2));
      return {
        status: mf >= finalMinMf ? 'approved_final' : 'failed_final',
        mp,
        neededPf,
        pf: pfNum,
        mf,
      };
    }
    return { status: 'final_exam', mp, neededPf, mf: null };
  }

  function computeCAP({ cre, nd, rpf, ns }) {
    const parseNum = v => {
      if (v === '' || v === null || v === undefined) return NaN;
      return Number(String(v).trim().replace(',', '.'));
    };
    const c = parseNum(cre);
    const d = parseNum(nd);
    const r = (rpf === '' || rpf === null || rpf === undefined) ? 0 : parseNum(rpf);
    const s = parseNum(ns);
    if (![c, d, r, s].every(Number.isFinite) || c < 0 || c > 10 || d < 0 || r < 0 || s < 0) {
      return null;
    }
    const positive = c * d;
    const penalty = r * s;
    const cap = Number((positive - penalty).toFixed(2));
    return {
      cre: c,
      nd: d,
      rpf: r,
      ns: s,
      positive: Number(positive.toFixed(2)),
      penalty: Number(penalty.toFixed(2)),
      cap,
    };
  }

  function formatTime(mins) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return `${String(h).padStart(2, '0')}h${String(m).padStart(2, '0')}`;
  }

  function formatScheduleText(selectedOfferings, period = '2027.1') {
    if (!selectedOfferings.length) return `Nenhuma disciplina selecionada na grade BSI ${period}.`;
    const lines = [`Grade BSI IFBA VCA — ${period}`, ''];
    for (const day of DAYS) {
      const dayItems = [];
      for (const o of selectedOfferings) {
        const slots = parseOfferingSlots(o).filter(s => s.day === day.key);
        if (slots.length) {
          const start = Math.min(...slots.map(s => s.startMin));
          const end = Math.max(...slots.map(s => s.endMin));
          dayItems.push({ start, text: `• ${formatTime(start)}–${formatTime(end)} · ${o.discipline} (${o.code}) — Prof. ${o.professor || 'A definir'}` });
        }
      }
      if (dayItems.length) {
        dayItems.sort((a, b) => a.start - b.start);
        lines.push(`${day.label.toUpperCase()}:`);
        dayItems.forEach(item => lines.push(item.text));
        lines.push('');
      }
    }
    lines.push('Gerado no HUB Acadêmico BSI — IFBA Campus Vitória da Conquista');
    return lines.join('\n').trim();
  }

  function icsEscape(str) {
    return String(str || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
  }

  function firstDateForWeekday(isoStart, targetDayIndex) {
    // targetDayIndex: 0=Mon..5=Sat; JS getUTCDay(): 0=Sun, 1=Mon..6=Sat
    const [y, m, d] = String(isoStart || '2027-02-15').split('-').map(Number);
    const dt = new Date(Date.UTC(y, (m || 2) - 1, d || 15));
    const targetJs = targetDayIndex + 1;
    const diff = (targetJs - dt.getUTCDay() + 7) % 7;
    dt.setUTCDate(dt.getUTCDate() + diff);
    return `${dt.getUTCFullYear()}${String(dt.getUTCMonth() + 1).padStart(2, '0')}${String(dt.getUTCDate()).padStart(2, '0')}`;
  }

  function formatIcsTime(mins) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return `${String(h).padStart(2, '0')}${String(m).padStart(2, '0')}00`;
  }

  function formatUtcStamp(date = new Date()) {
    const d = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
    const pad = n => String(n).padStart(2, '0');
    return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
  }

  function bahiaEndOfDayUtc(isoDate) {
    // America/Bahia is fixed UTC-03:00 (no DST): local 23:59:59 == next UTC day 02:59:59Z
    const [y, m, d] = String(isoDate || '2027-07-14').split('-').map(Number);
    const dt = new Date(Date.UTC(y || 2027, (m || 7) - 1, (d || 14) + 1, 2, 59, 59));
    return formatUtcStamp(dt);
  }

  function nextIsoDateBasic(isoDate) {
    const [y, m, d] = String(isoDate || '2027-03-01').split('-').map(Number);
    const dt = new Date(Date.UTC(y || 2027, (m || 3) - 1, (d || 1) + 1));
    return `${dt.getUTCFullYear()}${String(dt.getUTCMonth() + 1).padStart(2, '0')}${String(dt.getUTCDate()).padStart(2, '0')}`;
  }

  function isoDateBasic(isoDate) {
    return String(isoDate || '').replace(/-/g, '');
  }

  function bahiaVTimezoneLines() {
    return [
      'BEGIN:VTIMEZONE',
      'TZID:America/Bahia',
      'X-LIC-LOCATION:America/Bahia',
      'BEGIN:STANDARD',
      'TZOFFSETFROM:-0300',
      'TZOFFSETTO:-0300',
      'TZNAME:-03',
      'DTSTART:19700101T000000',
      'END:STANDARD',
      'END:VTIMEZONE',
    ];
  }

  function parseBrDatesToRange(raw, fallbackStart, fallbackEnd = null) {
    const str = String(raw || '');
    const explicitYears = [...str.matchAll(/\/\s*(\d{4})\b/g)].map(m => m[1]);
    const fallbackYear = explicitYears[explicitYears.length - 1] || String(fallbackStart || '2027-01-01').slice(0, 4);
    const hits = [...str.matchAll(/\b(\d{2})\/(\d{2})(?:\/(\d{4}))?\b/g)]
      .map(m => `${m[3] || fallbackYear}-${m[2]}-${m[1]}`);
    if (hits.length >= 2) return { start: hits[0], end: hits[hits.length - 1] };
    if (hits.length === 1) return { start: hits[0], end: hits[0] };
    return { start: fallbackStart, end: fallbackEnd || fallbackStart };
  }

  function buildClassEventLines(selectedOfferings, { semesterStart, semesterEnd, dtstamp }) {
    const untilUtc = bahiaEndOfDayUtc(semesterEnd);
    const lines = [];
    for (const o of selectedOfferings || []) {
      const slots = parseOfferingSlots(o);
      // Merge same-day slots into one evening/afternoon meeting per weekday
      const byDay = new Map();
      for (const s of slots) {
        const cur = byDay.get(s.day);
        if (!cur) byDay.set(s.day, { ...s });
        else {
          cur.startMin = Math.min(cur.startMin, s.startMin);
          cur.endMin = Math.max(cur.endMin, s.endMin);
        }
      }
      for (const s of byDay.values()) {
        const startDate = firstDateForWeekday(semesterStart, s.dayIndex);
        const uid = `${String(o.offerCode || o.code).replace(/[^a-zA-Z0-9]/g, '')}-${s.dayIcs}@hub-bsi-ifba`;
        lines.push(
          'BEGIN:VEVENT',
          `UID:${uid}`,
          `DTSTAMP:${dtstamp}`,
          `DTSTART;TZID=America/Bahia:${startDate}T${formatIcsTime(s.startMin)}`,
          `DTEND;TZID=America/Bahia:${startDate}T${formatIcsTime(s.endMin)}`,
          `RRULE:FREQ=WEEKLY;BYDAY=${s.dayIcs};UNTIL=${untilUtc}`,
          `SUMMARY:${icsEscape(`${o.discipline} (${o.code})`)}`,
          `DESCRIPTION:${icsEscape(`Professor(a): ${o.professor || 'A definir'} | Semestre: ${o.semester || ''} | Turma: ${o.offerCode || ''}`)}`,
          `LOCATION:${icsEscape(o.room || 'IFBA Campus Vitória da Conquista')}`,
          'END:VEVENT'
        );
      }
    }
    return lines;
  }

  function buildSemesterDeadlines(period = '2027.1', calendar2027 = null) {
    const sem = calendar2027?.semesters?.[period] || {};
    if (period === '2027.2') {
      const renov = parseBrDatesToRange(sem.renovacaoMatricula, '2027-07-26', '2027-07-29');
      const reaj = parseBrDatesToRange(sem.reajustesMatricula, '2027-08-02', '2027-08-03');
      const ini = parseBrDatesToRange(sem.inicio, '2027-08-09');
      const guarda = parseBrDatesToRange(sem.limiteGuardaReligiosa, '2027-08-16');
      const tranc = parseBrDatesToRange(sem.limiteTrancamento25, '2027-09-08');
      const term = parseBrDatesToRange(sem.termino, '2027-12-15');
      const finais = parseBrDatesToRange(sem.provasFinais, '2027-12-16', '2027-12-22');
      const res = parseBrDatesToRange(sem.resultadosFinais, '2027-12-23');
      return [
        { id: 'renovacao-2027-2', ...renov, summary: 'IFBA BSI · Renovação de Matrícula 2027.2 (SUAP)', desc: 'Período oficial de renovação de matrícula online no SUAP.' },
        { id: 'reajuste-2027-2', ...reaj, summary: 'IFBA BSI · Reajuste de Matrícula 2027.2', desc: 'Inclusão/exclusão de componentes no SUAP.' },
        { id: 'inicio-2027-2', ...ini, summary: 'IFBA BSI · Início das Aulas 2027.2', desc: 'Primeiro dia letivo do semestre 2027.2.' },
        { id: 'guarda-2027-2', ...guarda, summary: 'IFBA BSI · Prazo Guarda Religiosa 2027.2', desc: 'Prazo limite para protocolar pedido de guarda religiosa (IN PROEN 003/2025).' },
        { id: 'trancamento-acp-2027-2', ...tranc, summary: 'IFBA BSI · Limite Trancamento (25%) e ACP 2027.2', desc: 'Último dia para trancamento (parcial/total) e inscrição em ACP.' },
        { id: 'termino-2027-2', ...term, summary: 'IFBA BSI · Término das Aulas e Resultados Parciais 2027.2', desc: 'Encerramento das aulas regulares e divulgação das médias parciais antes da final.' },
        { id: 'provas-finais-2027-2', ...finais, summary: 'IFBA BSI · Período de Provas Finais 2027.2', desc: 'Aplicação das avaliações finais (NAES/IFBA).' },
        { id: 'resultados-finais-2027-2', ...res, summary: 'IFBA BSI · Divulgação de Resultados Finais 2027.2', desc: 'Prazo para publicação das notas finais (revisão em até 2 dias úteis).' },
      ];
    }
    const renov = parseBrDatesToRange(sem.renovacaoMatricula, '2027-02-15', '2027-02-18');
    const reaj = parseBrDatesToRange(sem.reajustesMatricula, '2027-02-22', '2027-02-23');
    const ini = parseBrDatesToRange(sem.inicio, '2027-03-01');
    const guarda = parseBrDatesToRange(sem.limiteGuardaReligiosa, '2027-03-08');
    const tranc = parseBrDatesToRange(sem.limiteTrancamento25, '2027-03-31');
    const term = parseBrDatesToRange(sem.termino, '2027-07-14');
    const finais = parseBrDatesToRange(sem.provasFinais, '2027-07-15', '2027-07-21');
    const res = parseBrDatesToRange(sem.resultadosFinais, '2027-07-22');
    return [
      { id: 'renovacao-2027-1', ...renov, summary: 'IFBA BSI · Renovação de Matrícula 2027.1 (SUAP)', desc: 'Período oficial de renovação de matrícula online no SUAP.' },
      { id: 'reajuste-2027-1', ...reaj, summary: 'IFBA BSI · Reajuste de Matrícula 2027.1', desc: 'Inclusão/exclusão de componentes no SUAP (22/02 e 23/02/2027).' },
      { id: 'inicio-2027-1', ...ini, summary: 'IFBA BSI · Início das Aulas 2027.1', desc: 'Primeiro dia letivo do semestre 2027.1 no IFBA Campus Vitória da Conquista.' },
      { id: 'guarda-2027-1', ...guarda, summary: 'IFBA BSI · Prazo Guarda Religiosa 2027.1', desc: 'Prazo limite para protocolar pedido de guarda religiosa (IN PROEN 003/2025).' },
      { id: 'trancamento-acp-2027-1', ...tranc, summary: 'IFBA BSI · Limite Trancamento (25%) e ACP 2027.1', desc: 'Último dia para trancamento parcial/total (25%) e aproveitamento/ACP.' },
      { id: 'termino-2027-1', ...term, summary: 'IFBA BSI · Término das Aulas e Resultados Parciais 2027.1', desc: 'Encerramento das aulas regulares e divulgação das notas parciais antes da final.' },
      { id: 'provas-finais-2027-1', ...finais, summary: 'IFBA BSI · Período de Provas Finais 2027.1', desc: 'Aplicação das provas finais do semestre 2027.1 (NAES/IFBA).' },
      { id: 'resultados-finais-2027-1', ...res, summary: 'IFBA BSI · Divulgação de Resultados Finais 2027.1', desc: 'Publicação oficial dos resultados finais (revisão em até 2 dias úteis).' },
    ];
  }

  function generateScheduleICS(selectedOfferings, options = {}) {
    const period = options.period || '2027.1';
    const semesterStart = options.semesterStart || '2027-03-01';
    const semesterEnd = options.semesterEnd || '2027-07-14';
    const dtstamp = options.dtstamp || formatUtcStamp(new Date());
    const lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//HUB Academico BSI IFBA VCA//Montador de Grade//PT-BR',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
      'X-WR-CALNAME:' + icsEscape(`Grade BSI ${period} — IFBA VCA`),
      'X-WR-TIMEZONE:America/Bahia',
      ...bahiaVTimezoneLines(),
      ...buildClassEventLines(selectedOfferings, { semesterStart, semesterEnd, dtstamp }),
      'END:VCALENDAR',
    ];
    return lines.join('\r\n') + '\r\n';
  }

  function generateUnifiedSemesterICS(selectedOfferings, options = {}) {
    const period = options.period || '2027.1';
    const semesterStart = options.semesterStart || '2027-03-01';
    const semesterEnd = options.semesterEnd || '2027-07-14';
    const dtstamp = options.dtstamp || formatUtcStamp(new Date());
    const lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//HUB Academico BSI IFBA VCA//Meu Semestre//PT-BR',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
      'X-WR-CALNAME:' + icsEscape(`Meu Semestre BSI ${period} — IFBA VCA`),
      'X-WR-TIMEZONE:America/Bahia',
      ...bahiaVTimezoneLines(),
      ...buildClassEventLines(selectedOfferings, { semesterStart, semesterEnd, dtstamp }),
    ];

    const deadlines = buildSemesterDeadlines(period, options.calendar2027 || null);
    for (const dl of deadlines) {
      lines.push(
        'BEGIN:VEVENT',
        `UID:${dl.id}@hub-bsi-ifba`,
        `DTSTAMP:${dtstamp}`,
        `DTSTART;VALUE=DATE:${isoDateBasic(dl.start)}`,
        `DTEND;VALUE=DATE:${nextIsoDateBasic(dl.end || dl.start)}`,
        `SUMMARY:${icsEscape(dl.summary)}`,
        `DESCRIPTION:${icsEscape(`${dl.desc} Fonte: Calendário Acadêmico 2027 — IFBA Campus Vitória da Conquista.`)}`,
        'LOCATION:IFBA Campus Vitória da Conquista',
        'BEGIN:VALARM',
        'ACTION:DISPLAY',
        'TRIGGER:-P2D',
        `DESCRIPTION:${icsEscape(`Lembrete (48h): ${dl.summary}`)}`,
        'END:VALARM',
        'END:VEVENT'
      );
    }

    lines.push('END:VCALENDAR');
    return lines.join('\r\n') + '\r\n';
  }

  /* ── Fecho transitivo de pré-requisitos e organização do catálogo ───────── */
  function matrixGraph(fluxData, matrixId) {
    const sems = listMatrixSemesters(fluxData, matrixId);
    const byNorm = new Map();
    const byId = new Map();
    sems.forEach(sem => sem.courses.forEach(course => {
      if (!byNorm.has(course.normName)) byNorm.set(course.normName, course);
      byId.set(course.id, { ...course, semIdx: sem.semIdx });
    }));
    const resolve = name => {
      const n = normalizeCourseName(name);
      if (byNorm.has(n)) return byNorm.get(n);
      for (const [key, course] of byNorm) if (key.includes(n) || n.includes(key)) return course;
      return null;
    };
    return { sems, byNorm, byId, resolve };
  }

  function transitivePrereqIds(graph, id) {
    const out = new Set();
    const walk = currentId => {
      const node = graph.byId.get(currentId);
      if (!node) return;
      node.prereqs.forEach(name => {
        const pre = graph.resolve(name);
        if (!pre || pre.id === id || out.has(pre.id)) return;
        out.add(pre.id);
        walk(pre.id);
      });
    };
    walk(id);
    return out;
  }

  /** Marca `targetIds` + todos os pré-requisitos diretos/transitivos.
   *  `targetIds` passam a ser explícitas; pré-requisitos recém-adicionados são marcados em `nextAuto`. */
  function markWithPrereqs(fluxData, matrixId, doneIds, targetIds, autoIds) {
    const graph = matrixGraph(fluxData, matrixId);
    const next = new Set(doneIds || []);
    const nextAuto = new Set([...(autoIds || [])].filter(id => next.has(id)));
    const targetSet = new Set(targetIds || []);
    const added = [];
    const autoAdded = [];
    (targetIds || []).forEach(target => {
      if (graph.byId.has(target)) {
        nextAuto.delete(target);
        if (!next.has(target)) { next.add(target); added.push(target); }
      }
      transitivePrereqIds(graph, target).forEach(id => {
        if (graph.byId.has(id) && !next.has(id)) {
          next.add(id);
          added.push(id);
          if (!targetSet.has(id)) {
            nextAuto.add(id);
            autoAdded.push(id);
          }
        }
      });
    });
    return { next, added, nextAuto, autoAdded };
  }

  /** Desmarca `targetIds` e remove automaticamente pré-requisitos que só estavam marcados
   *  em `autoIds` por causa delas e não são mais exigidos por nenhuma disciplina explícita restante. */
  function unmarkWithAutoPrereqs(fluxData, matrixId, doneIds, targetIds, autoIds) {
    const graph = matrixGraph(fluxData, matrixId);
    const next = new Set(doneIds || []);
    const nextAuto = new Set([...(autoIds || [])].filter(id => next.has(id)));
    const removed = [];
    const autoRemoved = [];

    (targetIds || []).forEach(id => {
      if (next.has(id)) {
        next.delete(id);
        nextAuto.delete(id);
        removed.push(id);
      }
    });

    const keepRequired = new Set();
    next.forEach(id => {
      if (nextAuto.has(id)) return;
      transitivePrereqIds(graph, id).forEach(preId => keepRequired.add(preId));
    });

    [...nextAuto].forEach(id => {
      if (!keepRequired.has(id)) {
        next.delete(id);
        nextAuto.delete(id);
        removed.push(id);
        autoRemoved.push(id);
      }
    });

    return { next, nextAuto, removed, autoRemoved };
  }

  /** Ids do semestre `semIdx` (0-based) ou de todos os semestres até ele (`upTo`). */
  function semesterTargetIds(fluxData, matrixId, semIdx, upTo = false) {
    return listMatrixSemesters(fluxData, matrixId)
      .filter(sem => (upTo ? sem.semIdx <= semIdx : sem.semIdx === semIdx))
      .flatMap(sem => sem.courses.map(c => c.id));
  }

  /** Ancestrais (por nome normalizado) de disciplinas concluídas que ainda não estão marcados. */
  function missingAncestorNames(fluxData, matrixId, completedSet) {
    const graph = matrixGraph(fluxData, matrixId);
    const done = new Set([...(completedSet || [])].map(normalizeCourseName));
    const missing = new Set();
    graph.byId.forEach((node, id) => {
      if (!done.has(node.normName)) return;
      transitivePrereqIds(graph, id).forEach(preId => {
        const pre = graph.byId.get(preId);
        if (pre && !done.has(pre.normName)) missing.add(pre.normName);
      });
    });
    return [...missing];
  }

  /**
   * Separa o catálogo disponível em `main` (próximas / recém-desbloqueadas) e `pending`
   * (pendências de semestres anteriores). Nunca descarta ofertas: main + pending === available.
   */
  function partitionCatalog(available, options = {}) {
    const prereqMap = options.prereqMap || new Map();
    const completedNorm = new Set([...(options.completedSet || [])].map(normalizeCourseName));
    const selected = Array.isArray(options.selectedOfferings) ? options.selectedOfferings : [];
    const list = Array.isArray(available) ? available.slice() : [];
    const semOf = o => {
      const meta = prereqMap.get(normalizeCourseName(o.discipline));
      if (meta) return meta.semester;
      const n = Number(o.semesterNumber);
      return n > 0 ? n : null;
    };
    const rank = o => { const s = semOf(o); return s == null ? 99 : s; };
    const byOrder = (a, b) => rank(a) - rank(b) || String(a.discipline).localeCompare(String(b.discipline), 'pt-BR');
    const completedCount = completedNorm.size;
    let maxDone = 0;
    completedNorm.forEach(n => { const meta = prereqMap.get(n); if (meta && meta.semester > maxDone) maxDone = meta.semester; });

    if (completedCount === 0 || options.flatten) {
      return { main: list.sort(byOrder), pending: [], completedCount, maxDone };
    }

    const redundant = new Set();
    if (options.fluxData && options.matrixId) {
      missingAncestorNames(options.fluxData, options.matrixId, completedNorm).forEach(n => redundant.add(n));
      const graph = matrixGraph(options.fluxData, options.matrixId);
      selected.forEach(o => {
        const node = graph.byNorm.get(normalizeCourseName(o.discipline));
        if (node) transitivePrereqIds(graph, node.id).forEach(id => {
          const pre = graph.byId.get(id);
          if (pre && !completedNorm.has(pre.normName)) redundant.add(pre.normName);
        });
      });
    }

    const main = [];
    const pending = [];
    list.forEach(o => {
      const sem = semOf(o);
      const isPending = redundant.has(normalizeCourseName(o.discipline)) || (sem != null && sem < maxDone);
      (isPending ? pending : main).push(o);
    });
    return { main: main.sort(byOrder), pending: pending.sort(byOrder), completedCount, maxDone };
  }

  return Object.freeze({
    matrixGraph,
    transitivePrereqIds,
    markWithPrereqs,
    unmarkWithAutoPrereqs,
    semesterTargetIds,
    missingAncestorNames,
    partitionCatalog,
    DAYS,
    BANDS,
    normalizeCourseName,
    normalizeDayKey,
    parseOfferingSlots,
    buildPrerequisiteMap,
    fluxDiscId,
    listMatrixSemesters,
    classifyMatrixCourses,
    filterOfferingsByMode,
    checkPrerequisites,
    detectClashes,
    computeAbsenceBudget,
    evaluateSchedule,
    computeGradeSituation,
    computeCAP,
    formatTime,
    formatScheduleText,
    generateScheduleICS,
    generateUnifiedSemesterICS,
  });
});
