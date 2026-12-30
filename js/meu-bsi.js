/* HUB Acadêmico BSI — Camada unificada "Meu BSI", Parser SUAP 100% local, URL compartilhável e Checklist "Rumo à Colação" */
(function (root, factory) {
  let rules = root && root.HUB_ACADEMIC_RULES ? root.HUB_ACADEMIC_RULES : null;
  if (!rules && typeof require === 'function') {
    try { rules = require('../data/academic-rules.json'); } catch (_) {}
  }
  const api = factory(rules, root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.HUB_MEU_BSI = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (RULES, ROOT) {
  'use strict';

  const KEYS = Object.freeze({
    PROFILE: 'hubMeuBsiProfileV1',
    COMPLETED: 'hubBsiCompletedV1',
    PROGRESS_META: 'hubBsiProgressMetaV1',
    GRADE_DRAFT: 'hubBsiGradeDraftV1',
    BAREMA_SELECTIONS: 'hubBarema:selections:v3',
    BAREMA_VERSION: 'hubBarema:lastVersion',
    BAREMA_SUMMARY: 'hubBsiBaremaSummaryV1',
    FLUX_PREFIX: 'fluxapp:',
    FLUX_AUTO_PREFIX: 'fluxapp:auto:',
  });

  const EQUIVALENTS = Object.freeze(
    (RULES && RULES.canonicalEquivalents) || {
      'algoritmo e programacao': 'algoritmos e programacao',
      'introducao a programacao': 'algoritmos e programacao',
      'ingles instrumental': 'ingles aplicado a computacao',
      'ingles tecnico instrumental': 'ingles aplicado a computacao',
      'organizacoes sistemas e metodos': 'organizacao sistemas e metodos',
      'direito e legislacao em informatica': 'direito cibernetico',
      'programacao web': 'programacao web i',
      'seguranca e auditoria de sistemas': 'seguranca da informacao',
      'gestao e avaliacao de sistemas': 'gestao e governanca de ti',
      'analise e modelagem de sistemas i': 'analise e modelagem de sistemas',
      'analise e modelagem de sistemas ii': 'processo de desenvolvimento de software',
      'acex i': 'atividades curriculares de extensao i',
      'acex ii': 'atividades curriculares de extensao ii',
      'acex iii': 'atividades curriculares de extensao iii',
      'acex iv': 'atividades curriculares de extensao iv',
      'tcc i': 'trabalho de conclusao de curso i',
      'tcc ii': 'trabalho de conclusao de curso ii',
      'pfc i': 'trabalho de conclusao de curso i',
      'pfc ii': 'trabalho de conclusao de curso ii',
      'leitura e producao de textos': 'leitura e producao de generos academicos',
      'calculo i': 'calculo diferencial aplicado a computacao',
      'calculo diferencial e integral i': 'calculo diferencial aplicado a computacao',
    }
  );

  function norm(value) {
    const clean = String(value || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/\(\s*t\d+\s*\)/g, ' ')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
    return EQUIVALENTS[clean] || clean;
  }

  const _mem = new Map();
  function _store() {
    if (ROOT && ROOT.HUB_STORAGE) return ROOT.HUB_STORAGE;
    if (typeof require === 'function') {
      try { return require('./storage.js'); } catch (_) {}
    }
    return null;
  }

  function safeReadJson(key, fallback) {
    const st = _store();
    if (st) return st.getJson(key, fallback);
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
      return raw ? JSON.parse(raw) : (_mem.has(key) ? _mem.get(key) : fallback);
    } catch { return _mem.has(key) ? _mem.get(key) : fallback; }
  }

  function safeWriteJson(key, value) {
    const st = _store();
    if (st) { st.setJson(key, value); return; }
    _mem.set(key, value);
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(key, JSON.stringify(value));
    } catch {}
  }

  function safeReadVersioned(key, version, fallback) {
    const st = _store();
    if (st && typeof st.getVersioned === 'function') return st.getVersioned(key, version, fallback);
    const val = safeReadJson(key, null);
    if (val && typeof val === 'object' && !Array.isArray(val) && typeof val.v === 'number' && Object.prototype.hasOwnProperty.call(val, 'data')) {
      return val.data;
    }
    return val === null ? fallback : val;
  }

  function safeWriteVersioned(key, version, data) {
    const st = _store();
    if (st && typeof st.setVersioned === 'function') { st.setVersioned(key, version, data); return; }
    safeWriteJson(key, { v: version, data });
  }

  function b64UrlEncode(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    const b64 = typeof btoa === 'function' ? btoa(bin) : Buffer.from(bytes).toString('base64');
    return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  }

  function b64UrlDecode(token) {
    const clean = String(token || '').trim().replace(/-/g, '+').replace(/_/g, '/');
    const padded = clean + '==='.slice((clean.length + 3) % 4);
    if (typeof atob === 'function') {
      const bin = atob(padded);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return new TextDecoder().decode(bytes);
    }
    return Buffer.from(padded, 'base64').toString('utf8');
  }

  function readProfile() {
    const p = safeReadVersioned(KEYS.PROFILE, 1, {});
    return p && typeof p === 'object' ? p : {};
  }

  function saveProfile(patch) {
    const next = { ...readProfile(), ...(patch || {}), updatedAt: Date.now() };
    safeWriteVersioned(KEYS.PROFILE, 1, next);
    return next;
  }

  function readBaremaSummary(matrixId) {
    const stored = safeReadVersioned(KEYS.BAREMA_SUMMARY, 1, null);
    const key = matrixId === 'bsi2017' ? '2017' : '2024';
    if (stored && stored[key]) return stored[key];
    // Fallback: estimate directly from hubBarema:selections:v3 if user already populated Barema
    const sels = safeReadJson(KEYS.BAREMA_SELECTIONS, {});
    const verSel = sels && sels[key];
    if (verSel && typeof verSel === 'object') {
      let total = 0;
      const cats = new Set();
      Object.entries(verSel).forEach(([id, entry]) => {
        const hrs = Number(entry?.hours || entry?.totalHours || 0);
        if (hrs > 0) {
          total += hrs;
          const catPart = String(id).split('-')[1] || 'geral';
          cats.add(catPart);
        }
      });
      if (total > 0) return { hours: total, categories: cats.size, required: key === '2017' ? 200 : 110 };
    }
    return { hours: 0, categories: 0, required: key === '2017' ? 200 : 110 };
  }

  function saveBaremaSummary(versionKey, summary) {
    const cur = safeReadVersioned(KEYS.BAREMA_SUMMARY, 1, {});
    const next = cur && typeof cur === 'object' ? { ...cur } : {};
    next[String(versionKey)] = {
      hours: Number(summary?.hours || 0),
      rawHours: Number(summary?.rawHours || 0),
      categories: Number(summary?.categories || 0),
      required: Number(summary?.required || (versionKey === '2017' ? 200 : 110)),
      minCategories: Number(summary?.minCategories || 3),
      updatedAt: Date.now(),
    };
    safeWriteVersioned(KEYS.BAREMA_SUMMARY, 1, next);
    return next;
  }

  function exportSnapshot(matrixId = 'bsi2024') {
    const m = matrixId === 'bsi2017' ? 'bsi2017' : 'bsi2024';
    const doneIds = safeReadJson(KEYS.FLUX_PREFIX + m, []);
    const draft = safeReadJson(KEYS.GRADE_DRAFT, {});
    const profile = readProfile();
    const barema = readBaremaSummary(m);
    // Compact representation: extract only sX:dY indices from doneIds for ultra-short QR/URL tokens
    const compactDone = (Array.isArray(doneIds) ? doneIds : []).map(id => {
      const hit = String(id).match(/:s(\d+):d(\d+):/);
      return hit ? `${hit[1]}.${hit[2]}` : String(id);
    });
    return {
      v: 1,
      m: m === 'bsi2017' ? '17' : '24',
      d: compactDone,
      g: Array.isArray(draft?.selectedCodes) ? draft.selectedCodes : [],
      b: barema?.hours ? [Math.round(barema.hours), Number(barema.categories || 0)] : undefined,
      p: profile?.cre != null ? [Number(profile.cre), Number(profile.rpf || 0), Number(profile.ns || 0)] : undefined,
    };
  }

  function encodeState(snapshot) {
    return b64UrlEncode(JSON.stringify(snapshot));
  }

  function decodeState(token) {
    try {
      const clean = String(token || '').replace(/^#?(?:meubsi=)?/i, '').trim();
      if (!clean) return null;
      const obj = JSON.parse(b64UrlDecode(clean));
      if (!obj || typeof obj !== 'object' || obj.v !== 1) return null;
      return obj;
    } catch { return null; }
  }

  function applySnapshot(snapshot, fluxData) {
    if (!snapshot || typeof snapshot !== 'object') return null;
    const matrixId = snapshot.m === '17' ? 'bsi2017' : 'bsi2024';
    const matrix = fluxData && fluxData[matrixId];
    const resolvedIds = [];
    const resolvedNames = [];
    if (matrix && Array.isArray(matrix.semesters)) {
      const byCoord = new Map();
      matrix.semesters.forEach((sem, si) => {
        sem.forEach((d, di) => {
          const slug = String(d.name || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40);
          const id = `${matrixId}:s${si}:d${di}:${slug}`;
          byCoord.set(`${si}.${di}`, { id, name: d.name });
        });
      });
      (Array.isArray(snapshot.d) ? snapshot.d : []).forEach(entry => {
        const hit = byCoord.get(String(entry));
        if (hit) {
          resolvedIds.push(hit.id);
          resolvedNames.push(hit.name);
        } else if (String(entry).startsWith(`${matrixId}:`)) {
          resolvedIds.push(String(entry));
        }
      });
    }
    safeWriteJson(KEYS.FLUX_PREFIX + matrixId, resolvedIds);
    safeWriteJson(KEYS.FLUX_AUTO_PREFIX + matrixId, []);
    const shared = safeReadJson(KEYS.COMPLETED, {});
    shared[matrixId] = resolvedNames;
    safeWriteJson(KEYS.COMPLETED, shared);
    if (Array.isArray(snapshot.g)) {
      safeWriteJson(KEYS.GRADE_DRAFT, { matrix: matrixId, selectedCodes: snapshot.g });
    }
    if (Array.isArray(snapshot.b)) {
      saveBaremaSummary(matrixId === 'bsi2017' ? '2017' : '2024', {
        hours: Number(snapshot.b[0] || 0),
        categories: Number(snapshot.b[1] || 0),
        required: matrixId === 'bsi2017' ? 200 : 110,
      });
    }
    if (Array.isArray(snapshot.p)) {
      const [cre, rpf, ns] = snapshot.p.map(Number);
      const nd = resolvedIds.length;
      const cap = Number((cre * nd - rpf * ns).toFixed(2));
      saveProfile({ cre, rpf, ns, nd, cap });
    }
    return { matrixId, count: resolvedIds.length, scheduleCount: (snapshot.g || []).length };
  }

  /** Compact, WhatsApp-resilient schedule URL hash (#g=271.24.0-3-7...) with full legacy base64 compatibility */
  const SCHEDULE_VERSION_CODE = '271';

  function encodeScheduleHash(matrixId, selectedCodes, offerings = [], versionCode = SCHEDULE_VERSION_CODE) {
    const m = matrixId === 'bsi2017' ? '17' : '24';
    const indexByCode = new Map(offerings.map((o, idx) => [o.offerCode, idx]));
    const idxList = [];
    const fallbackCodes = [];
    for (const code of selectedCodes || []) {
      if (indexByCode.has(code)) idxList.push(indexByCode.get(code));
      else if (code) fallbackCodes.push(String(code));
    }
    const sortedUnique = [...new Set(idxList)].sort((a, b) => a - b);
    const tokens = sortedUnique.map(n => n.toString(36));
    for (const raw of [...new Set(fallbackCodes)]) {
      tokens.push(`x${b64UrlEncode(raw)}`);
    }
    const ver = String(versionCode || SCHEDULE_VERSION_CODE).replace(/[^a-z0-9]/gi, '') || SCHEDULE_VERSION_CODE;
    return `#g=${ver}.${m}.${tokens.join('-')}`;
  }

  function decodeScheduleHash(hash, offerings = []) {
    const rawMatch = String(hash || '').match(/(?:^|[#&])g=([A-Za-z0-9._~-]+)/);
    if (!rawMatch) return null;
    // Strip accidental trailing punctuation from WhatsApp/chat auto-linking
    const payload = rawMatch[1].replace(/[.,;:!?)]+$/, '');
    if (!payload) return null;

    // 1. New compact versioned format: <ver>.<17|24>.<base36-tokens>
    const compactMatch = payload.match(/^([a-z0-9]{2,6})\.(17|24)\.([a-z0-9_-]*)$/i);
    if (compactMatch) {
      const version = compactMatch[1];
      const matrix = compactMatch[2] === '17' ? 'bsi2017' : 'bsi2024';
      const listPart = compactMatch[3];
      const tokens = listPart ? listPart.split('-').filter(Boolean) : [];
      const selectedCodes = [];
      for (const tok of tokens) {
        if (/^x[A-Za-z0-9_-]+$/.test(tok)) {
          try {
            const code = b64UrlDecode(tok.slice(1));
            if (offerings.some(o => o.offerCode === code)) selectedCodes.push(code);
          } catch {}
        } else if (/^[a-z0-9]+$/i.test(tok)) {
          const idx = parseInt(tok, 36);
          if (Number.isInteger(idx) && idx >= 0 && idx < offerings.length && offerings[idx]?.offerCode) {
            selectedCodes.push(offerings[idx].offerCode);
          }
        }
      }
      return { version, matrix, selectedCodes: [...new Set(selectedCodes)], format: 'compact' };
    }

    // 2. Legacy base64url format: #g=<b64Url("24:0,3,7")>
    try {
      const decoded = b64UrlDecode(payload);
      if (!decoded.includes(':')) return null;
      const [mPart, listPart = ''] = decoded.split(':');
      if (mPart !== '17' && mPart !== '24') return null;
      const matrix = mPart === '17' ? 'bsi2017' : 'bsi2024';
      const tokens = listPart ? listPart.split(',').filter(Boolean) : [];
      const selectedCodes = [];
      for (const tok of tokens) {
        if (/^\d+$/.test(tok)) {
          const item = offerings[Number(tok)];
          if (item?.offerCode) selectedCodes.push(item.offerCode);
        } else {
          try {
            const code = decodeURIComponent(tok);
            if (offerings.some(o => o.offerCode === code)) selectedCodes.push(code);
          } catch {}
        }
      }
      return { version: 'legacy', matrix, selectedCodes: [...new Set(selectedCodes)], format: 'legacy' };
    } catch { return null; }
  }

  /** Real-meeting attendance margin helper (NAES 75% frequency / 25% absence ceiling) */
  function computeAttendanceMargin({ ch = 60, absences = 0, blockHours = 4, lessonsRatio = 1.2, maxAbsencePct = 0.25 } = {}) {
    const validCh = [30, 45, 60, 75, 90].includes(Number(ch)) ? Number(ch) : 60;
    const block = Number(blockHours) === 2 ? 2 : 4;
    const totalLessons = Math.round(validCh * lessonsRatio);
    const maxAbsenceLessons = Math.floor(totalLessons * maxAbsencePct);
    const usedLessons = Math.max(0, Math.floor(Number(absences) || 0));
    const remainingLessons = maxAbsenceLessons - usedLessons;
    const remainingMeetings = remainingLessons < 0 ? 0 : Math.floor(remainingLessons / block);
    const maxMeetings = Math.floor(maxAbsenceLessons / block);
    const attendancePct = Math.max(0, Math.min(100, ((totalLessons - usedLessons) / totalLessons) * 100));

    let stateKey = 'safe';
    let stateLabel = 'Seguro';
    let marginText = `Ainda pode faltar ${remainingMeetings} encontro${remainingMeetings === 1 ? '' : 's'}`;
    if (remainingLessons < 0) {
      stateKey = 'danger';
      stateLabel = 'Reprovado por falta';
      marginText = `Limite de 25% excedido (${usedLessons}/${maxAbsenceLessons} aulas)`;
    } else if (remainingMeetings === 0) {
      stateKey = 'limit';
      stateLabel = 'No limite';
      marginText = remainingLessons === 0
        ? 'Não pode mais faltar (0 encontros)'
        : `0 encontros inteiros (${remainingLessons} aula${remainingLessons === 1 ? '' : 's'} de folga)`;
    } else if (remainingMeetings === 1 || (maxAbsenceLessons > 0 && usedLessons / maxAbsenceLessons >= 0.6)) {
      stateKey = 'warn';
      stateLabel = 'Atenção';
      marginText = `Ainda pode faltar ${remainingMeetings} encontro${remainingMeetings === 1 ? '' : 's'}`;
    }

    return {
      ch: validCh,
      blockHours: block,
      totalLessons,
      maxAbsenceLessons,
      usedLessons,
      remainingLessons,
      remainingMeetings,
      maxMeetings,
      attendancePct,
      stateKey,
      stateLabel,
      marginText,
    };
  }

  /** 100% Client-side SUAP Transcript Parser (supports pasted text or extracted PDF text) */
  function parseSuapTranscript(rawText, fluxData, matrixId = 'bsi2024') {
    const text = String(rawText || '').replace(/\r/g, '\n');
    const matrix = fluxData && fluxData[matrixId];
    const catalog = [];
    if (matrix && Array.isArray(matrix.semesters)) {
      matrix.semesters.forEach((sem, si) => {
        sem.forEach((d, di) => {
          const slug = String(d.name || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40);
          catalog.push({
            id: `${matrixId}:s${si}:d${di}:${slug}`,
            name: d.name,
            normName: norm(d.name),
            hours: Number(d.h) || 60,
            semester: si + 1,
          });
        });
      });
    }

    const lines = text.split(/\n+/).map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
    const matchedMap = new Map();
    const inProgressMap = new Map();
    const unmatchedApproved = [];
    const unrecognizedItems = [];
    const semestersSeen = new Set();
    let rpfCount = 0;
    let weightedSum = 0;
    let weightedHours = 0;
    let gradeSum = 0;
    let gradeCount = 0;

    let explicitCre = null;
    const creMatch = text.match(/(?:cre|coeficiente\s+de\s+rendimento(?:\s+escolar)?|ira)\s*[:=\-]?\s*(\d{1,2}[.,]\d{1,2})/i);
    if (creMatch) {
      const val = Number(creMatch[1].replace(',', '.'));
      if (Number.isFinite(val) && val >= 0 && val <= 10) explicitCre = val;
    }

    const approvedRe = /\b(?:APR|APROVAD[OA]|APROV\.?|DISP(?:ENS(?:A|AD[OA]))?|APROVEIT(?:AMENTO)?|CUMPRID[OA]|EQUIV(?:ALENTE)?|INTEGRALIZAD[OA]|ISENT[OA])\b/i;
    const equivRe = /\b(?:DISP(?:ENS(?:A|AD[OA]))?|APROVEIT(?:AMENTO)?|EQUIV(?:ALENTE)?|ISENT[OA])\b/i;
    const inProgressRe = /\b(?:MATR(?:ICULAD[OA])?|CURSANDO|EM\s+CURSO)\b/i;
    const repFaltaRe = /\b(?:REPF|RF|REPROVAD[OA]\s+POR\s+FALTA|REP\.?\s*FALTA)\b/i;
    const repRe = /\b(?:REP|REPROVAD[OA]|TRANC(?:ADO|AMENTO)?|CANCELAD[OA])\b/i;

    function matchCatalogCourse(line) {
      const normLine = norm(line);
      let bestCourse = null;
      let viaAlias = false;
      for (const c of catalog) {
        if (!c.normName || c.normName.length < 4) continue;
        if (` ${normLine} `.includes(` ${c.normName} `)) {
          if (!bestCourse || c.normName.length > bestCourse.normName.length) bestCourse = c;
        }
      }
      if (!bestCourse) {
        const rawNorm = String(line).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
        for (const [alias, canonical] of Object.entries(EQUIVALENTS)) {
          if (` ${rawNorm} `.includes(` ${alias} `)) {
            const found = catalog.find(c => c.normName === canonical);
            if (found && (!bestCourse || alias.length > bestCourse.normName.length)) {
              bestCourse = found;
              viaAlias = true;
            }
          }
        }
      }
      return { course: bestCourse, viaAlias };
    }

    for (const line of lines) {
      const semHits = line.match(/\b(20[12]\d\.[12])\b/g);
      if (semHits) semHits.forEach(s => semestersSeen.add(s));

      if (repFaltaRe.test(line)) {
        rpfCount += 1;
        continue;
      }

      const isInProgress = inProgressRe.test(line) && !approvedRe.test(line) && !repRe.test(line);
      if (isInProgress) {
        const { course, viaAlias } = matchCatalogCourse(line);
        if (course && !matchedMap.has(course.id) && !inProgressMap.has(course.id)) {
          inProgressMap.set(course.id, {
            ...course,
            status: 'in_progress',
            matchNote: viaAlias ? 'Equivalência (em curso)' : 'Em curso',
            raw: line.slice(0, 110),
          });
        } else if (!course && line.length > 10) {
          unrecognizedItems.push({
            raw: line.slice(0, 110),
            suggestedStatus: 'in_progress',
            note: 'Em curso / optativa ou código antigo',
          });
        }
        continue;
      }

      const isApproved = approvedRe.test(line) && !repRe.test(line);
      if (!isApproved) continue;

      const chMatch = line.match(/\b(30|45|60|75|90|110|120|200|330)\s*h?\b/i);
      const chVal = chMatch ? Number(chMatch[1]) : 60;
      let grade = null;
      const numTokens = [...line.matchAll(/\b(\d{1,3}(?:[.,]\d{1,2})?)\b/g)].map(m => m[1]);
      for (let i = numTokens.length - 1; i >= 0; i--) {
        const rawTok = numTokens[i];
        if (/^20[12]\d\.[12]$/.test(rawTok)) continue;
        const n = Number(rawTok.replace(',', '.'));
        if (!Number.isFinite(n)) continue;
        if (n >= 5 && n <= 10 && /[.,]/.test(rawTok)) { grade = n; break; }
        if (n >= 50 && n <= 100 && !/[.,]/.test(rawTok) && n !== chVal) { grade = n / 10; break; }
        if (n >= 5 && n <= 10 && n !== chVal && n !== 6 && n !== 7 && n !== 8) { grade = n; break; }
      }
      if (grade === null) {
        const decMatch = line.match(/\b([5-9][.,]\d|10[.,]0)\b/);
        if (decMatch) grade = Number(decMatch[1].replace(',', '.'));
      }

      const { course: bestCourse, viaAlias } = matchCatalogCourse(line);
      const isEquivLine = equivRe.test(line);

      if (bestCourse) {
        if (!matchedMap.has(bestCourse.id)) {
          inProgressMap.delete(bestCourse.id);
          const matchNote = isEquivLine ? 'Aproveitamento / Dispensa' : (viaAlias ? 'Equivalência de matriz' : 'Aprovada');
          matchedMap.set(bestCourse.id, {
            ...bestCourse,
            grade,
            ch: bestCourse.hours,
            status: 'completed',
            matchNote,
            isException: isEquivLine || viaAlias,
            raw: line.slice(0, 110),
          });
          if (grade !== null) {
            weightedSum += grade * bestCourse.hours;
            weightedHours += bestCourse.hours;
            gradeSum += grade;
            gradeCount += 1;
          }
        }
      } else if (line.length > 10) {
        const snippet = line.slice(0, 110);
        unmatchedApproved.push(snippet.slice(0, 90));
        unrecognizedItems.push({
          raw: snippet,
          suggestedStatus: 'completed',
          note: isEquivLine ? 'Aproveitamento/dispensa não mapeado' : 'Optativa ou código de matriz antiga',
        });
      }
    }

    const matchedCourses = [...matchedMap.values()].sort((a, b) => a.semester - b.semester || a.name.localeCompare(b.name, 'pt-BR'));
    const inProgressCourses = [...inProgressMap.values()].sort((a, b) => a.semester - b.semester || a.name.localeCompare(b.name, 'pt-BR'));
    const nd = matchedCourses.length;
    const computedCre = weightedHours > 0
      ? Number((weightedSum / weightedHours).toFixed(2))
      : (gradeCount > 0 ? Number((gradeSum / gradeCount).toFixed(2)) : null);
    const cre = explicitCre !== null ? explicitCre : computedCre;
    const ns = semestersSeen.size || (nd > 0 ? Math.max(1, Math.ceil(nd / 5)) : 0);
    const cap = cre !== null ? Number((cre * nd - rpfCount * ns).toFixed(2)) : null;

    return {
      matrixId,
      catalog,
      matchedCourses,
      inProgressCourses,
      unrecognizedItems: unrecognizedItems.slice(0, 20),
      unmatchedApproved: unmatchedApproved.slice(0, 12),
      nd,
      cre,
      rpf: rpfCount,
      ns,
      cap,
    };
  }

  /** Lazy-load PDF.js strictly on demand to extract text from a local SUAP PDF file (0 bytes upload!) */
  let pdfJsLoadPromise = null;
  async function extractTextFromPdfFile(file) {
    if (!file) throw new Error('Nenhum arquivo selecionado.');
    if (!window.pdfjsLib) {
      if (!pdfJsLoadPromise) {
        pdfJsLoadPromise = new Promise((resolve, reject) => {
          const s = document.createElement('script');
          s.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
          s.referrerPolicy = 'no-referrer';
          s.onload = () => {
            if (window.pdfjsLib) resolve();
            else { s.remove(); pdfJsLoadPromise = null; reject(new Error('Leitor PDF indisponível.')); }
          };
          s.onerror = () => {
            s.remove();
            pdfJsLoadPromise = null;
            reject(new Error('Não foi possível carregar o leitor PDF offline. Cole o texto do histórico abaixo.'));
          };
          document.head.appendChild(s);
        });
      }
      await pdfJsLoadPromise;
    }
    const lib = window.pdfjsLib;
    if (!lib) throw new Error('Leitor PDF indisponível.');
    if (lib.GlobalWorkerOptions && !lib.GlobalWorkerOptions.workerSrc) {
      lib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
    }
    const buf = await file.arrayBuffer();
    const pdf = await lib.getDocument({ data: new Uint8Array(buf) }).promise;
    try {
      const pageTexts = [];
      for (let p = 1; p <= pdf.numPages; p++) {
        const page = await pdf.getPage(p);
        const content = await page.getTextContent();
        // Group text items by approximate Y coordinate to preserve SUAP table rows
        const rows = new Map();
        for (const item of content.items || []) {
          const y = Math.round((item.transform?.[5] || 0) / 4) * 4;
          if (!rows.has(y)) rows.set(y, []);
          rows.get(y).push({ x: item.transform?.[4] || 0, str: item.str || '' });
        }
        const sortedYs = [...rows.keys()].sort((a, b) => b - a);
        for (const y of sortedYs) {
          const rowText = rows.get(y).sort((a, b) => a.x - b.x).map(i => i.str).join(' ').replace(/\s+/g, ' ').trim();
          if (rowText) pageTexts.push(rowText);
        }
      }
      return pageTexts.join('\n');
    } finally {
      try { await pdf.destroy(); } catch {}
    }
  }

  /** Lazy-load tiny offline QR canvas renderer on demand */
  let qrMiniLoadPromise = null;
  async function renderQrToCanvas(canvas, text, scriptUrl) {
    if (!window.HUB_QR_MINI) {
      if (!qrMiniLoadPromise) {
        qrMiniLoadPromise = new Promise((resolve, reject) => {
          const s = document.createElement('script');
          s.src = scriptUrl || '../../js/qr-mini.js';
          s.onload = () => {
            if (window.HUB_QR_MINI) resolve();
            else { s.remove(); qrMiniLoadPromise = null; reject(new Error('Falha ao carregar gerador de QR Code.')); }
          };
          s.onerror = () => {
            s.remove();
            qrMiniLoadPromise = null;
            reject(new Error('Falha ao carregar gerador de QR Code.'));
          };
          document.head.appendChild(s);
        });
      }
      await qrMiniLoadPromise;
    }
    return window.HUB_QR_MINI.drawToCanvas(canvas, text);
  }

  /** Phase 5 — Consolidated Graduation Checklist ("Rumo à Colação") without double-counting ACEX */
  function computeColacaoProgress(fluxData, matrixId = 'bsi2024', doneIds = new Set(), baremaOverride = null) {
    const is2024 = matrixId !== 'bsi2017';
    const done = doneIds instanceof Set ? doneIds : new Set(doneIds || []);
    const matrix = fluxData && fluxData[is2024 ? 'bsi2024' : 'bsi2017'];
    const barema = baremaOverride || readBaremaSummary(is2024 ? 'bsi2024' : 'bsi2017');

    let compDone = 0;
    let compTotal = 0;
    let acexDone = 0;
    let acexTotal = 0;
    let tcc1Done = false;
    let tcc2Done = false;
    let tccDone = 0;
    let tccTotal = 0;
    let estagioDone = 0;
    let estagioTotal = 0;

    if (matrix && Array.isArray(matrix.semesters)) {
      matrix.semesters.forEach((sem, si) => {
        sem.forEach((d, di) => {
          const slug = String(d.name || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40);
          const id = `${is2024 ? 'bsi2024' : 'bsi2017'}:s${si}:d${di}:${slug}`;
          const h = Number(d.h) || 0;
          const n = norm(d.name);
          const t = String(d.type || '').toUpperCase();
          const isAccRow = t === 'ACC' || n.includes('atividades complementares');
          const isEstRow = t === 'EST' || n.includes('estagio supervisionado');
          const isAcexRow = t === 'ACEX' || t === 'EXT' || n.includes('atividades curriculares de extensao') || n.startsWith('acex');
          const isTcc1 = n === 'trabalho de conclusao de curso i' || n === 'projeto final de curso i';
          const isTcc2 = n === 'trabalho de conclusao de curso ii' || n === 'projeto final de curso ii';
          const isChecked = done.has(id);

          if (isAccRow) return; // ACC comes from Barema, never double-counted
          if (isEstRow) {
            estagioTotal += h;
            if (isChecked) estagioDone += h;
            return;
          }
          compTotal += h;
          if (isChecked) compDone += h;
          if (isAcexRow) {
            acexTotal += h;
            if (isChecked) acexDone += h;
          }
          if (isTcc1 || isTcc2) {
            tccTotal += h;
            if (isChecked) tccDone += h;
            if (isTcc1 && isChecked) tcc1Done = true;
            if (isTcc2 && isChecked) tcc2Done = true;
          }
        });
      });
    }

    // Official canonical targets from data/academic-rules.json (PPC 2024: 3090h components incl. 330h ACEX + 110h ACC = 3200h)
    const matRule = RULES && RULES.matrices && RULES.matrices[is2024 ? 'bsi2024' : 'bsi2017'];
    const componentsTarget = (matRule && matRule.componentsHours) || (is2024 ? 3090 : (compTotal || 2820));
    const acexTarget = matRule ? Number(matRule.acexHours || 0) : (is2024 ? 330 : 0);
    const accTarget = (matRule && matRule.accHours) || (is2024 ? 110 : 200);
    const minCats = (matRule && matRule.accMinCategories) || 3;
    const tccTarget = tccTotal || (matRule && matRule.tccHours) || 60;
    const estagioTarget = matRule ? Number(matRule.estagioHours || 0) : (is2024 ? 0 : (estagioTotal || 330));
    const rule60Target = (matRule && matRule.rule60Hours) || Math.ceil(componentsTarget * 0.6); // 1854h in PPC 2024
    const accHours = Math.min(accTarget, Math.max(0, Number(barema?.hours || 0)));
    const accCategories = Number(barema?.categories || 0);

    // Total graduation progress WITHOUT double-counting ACEX (ACEX is inside components!)
    const totalTarget = (matRule && matRule.totalHours) || (is2024 ? 3200 : (componentsTarget + accTarget + estagioTarget));
    const totalDone = Math.min(componentsTarget, compDone) + accHours + (is2024 ? 0 : Math.min(estagioTarget, estagioDone));
    const totalPct = totalTarget ? Math.min(100, Number(((totalDone / totalTarget) * 100).toFixed(1))) : 0;
    const rule60Pct = componentsTarget ? Math.min(100, Number(((compDone / componentsTarget) * 100).toFixed(1))) : 0;
    const rule60Met = compDone >= rule60Target;

    const remaining = [];
    const compRem = Math.max(0, componentsTarget - compDone);
    if (compRem > 0) remaining.push(`${compRem}h de componentes curriculares${is2024 && acexDone < acexTarget ? ` (incluindo ${acexTarget - acexDone}h de ACEX)` : ''}`);
    if (is2024 && acexDone < acexTarget && compRem === 0) remaining.push(`${acexTarget - acexDone}h de ACEX`);
    const accRem = Math.max(0, accTarget - accHours);
    if (accRem > 0) remaining.push(`${accRem}h de Atividades Complementares (Barema)`);
    else if (accCategories > 0 && accCategories < minCats) remaining.push(`distribuir Barema em pelo menos ${minCats} categorias (atual: ${accCategories})`);
    if (!tcc1Done && !tcc2Done) remaining.push('TCC I e TCC II (60h)');
    else if (!tcc1Done) remaining.push('TCC I (30h)');
    else if (!tcc2Done) remaining.push('TCC II (30h)');
    if (!is2024 && estagioDone < estagioTarget) remaining.push(`Estágio Supervisionado (${estagioTarget - estagioDone}h)`);

    return {
      matrixId: is2024 ? 'bsi2024' : 'bsi2017',
      is2024,
      components: { done: compDone, target: componentsTarget, pct: Math.min(100, Math.round((compDone / componentsTarget) * 100)), includesAcex: is2024 },
      acex: { done: acexDone, target: acexTarget, pct: acexTarget ? Math.min(100, Math.round((acexDone / acexTarget) * 100)) : 100 },
      acc: { done: accHours, raw: Number(barema?.hours || 0), target: accTarget, categories: accCategories, minCategories: 3, pct: Math.min(100, Math.round((accHours / accTarget) * 100)) },
      tcc: { done: tccDone, target: tccTarget, tcc1Done, tcc2Done, pct: Math.min(100, Math.round((tccDone / tccTarget) * 100)) },
      estagio: { done: estagioDone, target: estagioTarget, required: !is2024 },
      rule60: { done: compDone, target: rule60Target, base: componentsTarget, pct: rule60Pct, met: rule60Met, remaining: Math.max(0, rule60Target - compDone) },
      total: { done: totalDone, target: totalTarget, pct: totalPct, remainingHours: Math.max(0, totalTarget - totalDone) },
      remaining,
      readyToGraduate: remaining.length === 0,
    };
  }

  return Object.freeze({
    KEYS,
    norm,
    readProfile,
    saveProfile,
    readBaremaSummary,
    saveBaremaSummary,
    exportSnapshot,
    encodeState,
    decodeState,
    applySnapshot,
    encodeScheduleHash,
    decodeScheduleHash,
    computeAttendanceMargin,
    parseSuapTranscript,
    extractTextFromPdfFile,
    renderQrToCanvas,
    computeColacaoProgress,
  });
});
