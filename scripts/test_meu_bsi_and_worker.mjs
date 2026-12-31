#!/usr/bin/env node
/**
 * Unit tests for:
 * - Phase 4 & 5: js/meu-bsi.js (shared state, SUAP transcript parser, #g= schedule URL, Rumo à Colação) & js/qr-mini.js
 * - Phase 7: Cloudflare Worker D1 Feedback Radar (/api/assistant/feedback, /api/feedback/radar, fallback logging) & /api/reports
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const meuBsi = require(path.join(ROOT, 'js/meu-bsi.js'));
const academic = JSON.parse(fs.readFileSync(path.join(ROOT, 'apps/assistente/offline-academic.json'), 'utf8'));

// Load fluxogramas-data.js
const fluxSandbox = { window: {} };
vm.createContext(fluxSandbox);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'apps/fluxogramas/data/fluxogramas-data.js'), 'utf8'), fluxSandbox);
const fluxData = fluxSandbox.window.FLUXOGRAMA_DATA.DATA;

// 1. Compact WhatsApp-resilient Schedule URL (#g=271.<matrix>.<base36>), legacy compatibility & malformed safety
{
  const picks = [academic.offerings[0].offerCode, academic.offerings[3].offerCode, academic.offerings[7].offerCode];
  const hash = meuBsi.encodeScheduleHash('bsi2024', picks, academic.offerings);
  assert.ok(hash.startsWith('#g=271.24.'), `Schedule hash must use compact versioned format, got ${hash}`);
  assert.ok(hash.length <= 24, `Compact hash must stay short for WhatsApp, got ${hash.length} chars: ${hash}`);
  const decoded = meuBsi.decodeScheduleHash(hash, academic.offerings);
  assert.equal(decoded.matrix, 'bsi2024');
  assert.equal(decoded.format, 'compact');
  assert.deepEqual(decoded.selectedCodes, picks);

  // WhatsApp trailing punctuation tolerance
  const decodedPunct = meuBsi.decodeScheduleHash(`${hash}.`, academic.offerings);
  assert.deepEqual(decodedPunct.selectedCodes, picks, 'Decoder must ignore accidental trailing punctuation');

  // Legacy base64url hash backward compatibility ("24:0,3,7")
  const legacyB64 = Buffer.from('24:0,3,7', 'utf8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const decodedLegacy = meuBsi.decodeScheduleHash(`#g=${legacyB64}`, academic.offerings);
  assert.equal(decodedLegacy.matrix, 'bsi2024');
  assert.equal(decodedLegacy.format, 'legacy');
  assert.deepEqual(decodedLegacy.selectedCodes, picks);

  // Malformed hash safety (never throws)
  assert.equal(meuBsi.decodeScheduleHash('#g=!!!invalid@@@', academic.offerings), null);
  assert.equal(meuBsi.decodeScheduleHash('#other=123', academic.offerings), null);

  // B14: Fallback offerCodes whose base64url contains '-' (e.g. '>>>') must round-trip cleanly without '-' delimiter collision
  const customCodes = [academic.offerings[0].offerCode, 'CUSTOM>>>T1-2027.1', 'OPT>>>99-2027.1'];
  assert.ok(Buffer.from('CUSTOM>>>T1-2027.1').toString('base64url').includes('-'), 'Test code base64url must contain hyphen to exercise delimiter collision fix');
  const customHash = meuBsi.encodeScheduleHash('bsi2024', customCodes, academic.offerings);
  const extendedOfferings = [
    ...academic.offerings,
    { offerCode: 'CUSTOM>>>T1-2027.1' },
    { offerCode: 'OPT>>>99-2027.1' },
  ];
  const customDecoded = meuBsi.decodeScheduleHash(customHash, extendedOfferings);
  assert.deepEqual(customDecoded.selectedCodes, customCodes, 'Custom hyphenated/base64url-hyphen offerCodes must round-trip cleanly without delimiter collision');
}

// 1b. Real-meeting attendance margin math (2h & 4h blocks, 25% boundary, traffic-light states)
{
  // 60h = 72 aulas -> max 18 faltas. With 4h block: 18/4 = 4 full meetings.
  const safe4 = meuBsi.computeAttendanceMargin({ ch: 60, absences: 0, blockHours: 4 });
  assert.equal(safe4.totalLessons, 72);
  assert.equal(safe4.maxAbsenceLessons, 18);
  assert.equal(safe4.remainingMeetings, 4);
  assert.equal(safe4.stateKey, 'safe');
  assert.equal(safe4.stateLabel, 'Seguro');

  // 12 aulas missed (3 meetings of 4h) -> 6 aulas left = 1 meeting left -> Atenção
  const warn4 = meuBsi.computeAttendanceMargin({ ch: 60, absences: 12, blockHours: 4 });
  assert.equal(warn4.remainingMeetings, 1);
  assert.equal(warn4.stateKey, 'warn');
  assert.equal(warn4.stateLabel, 'Atenção');

  // 16 aulas missed (4 meetings of 4h) -> 2 aulas left (< 1 full 4h meeting) -> No limite
  const limit4 = meuBsi.computeAttendanceMargin({ ch: 60, absences: 16, blockHours: 4 });
  assert.equal(limit4.remainingMeetings, 0);
  assert.equal(limit4.stateKey, 'limit');
  assert.equal(limit4.stateLabel, 'No limite');

  // Exact 25% boundary (18/18) -> still not failed, 0 meetings -> No limite
  const exact25 = meuBsi.computeAttendanceMargin({ ch: 60, absences: 18, blockHours: 4 });
  assert.equal(exact25.remainingLessons, 0);
  assert.equal(exact25.stateKey, 'limit');

  // 19 aulas missed -> Reprovado por falta
  const fail4 = meuBsi.computeAttendanceMargin({ ch: 60, absences: 19, blockHours: 4 });
  assert.equal(fail4.stateKey, 'danger');
  assert.equal(fail4.stateLabel, 'Reprovado por falta');

  // 30h with 2h block: 36 aulas -> max 9 faltas -> 4 full 2h meetings
  const safe2 = meuBsi.computeAttendanceMargin({ ch: 30, absences: 2, blockHours: 2 });
  assert.equal(safe2.maxAbsenceLessons, 9);
  assert.equal(safe2.remainingMeetings, 3);
  assert.equal(safe2.stateKey, 'safe');
}

// 2. Unified state encode/decode round-trip + QR encoder
{
  const snap = { v: 1, m: '24', d: ['0.0', '0.1', '1.0'], g: [academic.offerings[0].offerCode], b: [60, 2], p: [8.4, 0, 2] };
  const token = meuBsi.encodeState(snap);
  const back = meuBsi.decodeState(`#meubsi=${token}`);
  assert.deepEqual(back, snap);

  const qrSandbox = { globalThis: {}, TextEncoder, Uint8Array, Int8Array };
  vm.createContext(qrSandbox);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/qr-mini.js'), 'utf8'), qrSandbox);
  const qr = qrSandbox.globalThis.HUB_QR_MINI.encodeQr(`https://felipe-juan.github.io/hub-arquivos-ifba/apps/fluxogramas/#meubsi=${token}`);
  assert.ok(qr.size >= 21 && qr.grid.length === qr.size, 'QR encoder must output valid square matrix');

  // B14: Compact v2 #meubsi= payload with 35 courses + 6 turmas must stay strictly < 458 B (QR cap) & reject NaN
  const mockStore = new Map();
  const prevLs = globalThis.localStorage;
  globalThis.localStorage = {
    getItem: k => (mockStore.has(k) ? mockStore.get(k) : null),
    setItem: (k, v) => mockStore.set(k, String(v)),
    removeItem: k => mockStore.delete(k),
  };
  try {
    const all24Ids = [];
    fluxData.bsi2024.semesters.forEach((sem, si) => {
      sem.forEach((d, di) => {
        const slug = String(d.name).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40);
        all24Ids.push(`bsi2024:s${si}:d${di}:${slug}`);
      });
    });
    const done35 = all24Ids.slice(0, 35);
    const turmas6 = academic.offerings.slice(0, 6).map(o => o.offerCode);
    mockStore.set('fluxapp:bsi2024', JSON.stringify(done35));
    mockStore.set('hubBsiGradeDraftV1', JSON.stringify({ matrix: 'bsi2024', selectedCodes: turmas6 }));
    mockStore.set('hubBsiBaremaSummaryV1', JSON.stringify({ bsi2024: { hours: 90, categories: 3 } }));
    mockStore.set('hubMeuBsiProfileV1', JSON.stringify({ v: 1, data: { cre: 8.65, rpf: 0, ns: 6 } }));

    const compactSnap = meuBsi.exportSnapshot('bsi2024', fluxData, academic.offerings);
    assert.equal(compactSnap.v, 2, 'Compact snapshot must use v2 format');
    assert.ok(typeof compactSnap.d === 'string' && compactSnap.d.startsWith('~'), 'v2 courses must encode as bitmask');
    assert.ok(typeof compactSnap.g === 'string' && compactSnap.g.startsWith('~'), 'v2 schedule must encode as base36 indices');
    assert.equal(meuBsi.countSnapshotCourses(compactSnap), 35, 'countSnapshotCourses must decode bitmask popcount');

    const compactToken = meuBsi.encodeState(compactSnap);
    const fullUrl = `https://felipe-juan.github.io/hub-arquivos-ifba/apps/fluxogramas/#meubsi=${compactToken}`;
    const utf8Bytes = Buffer.byteLength(fullUrl, 'utf8');
    assert.ok(utf8Bytes < 458, `Compact #meubsi= URL with 35 courses + 6 turmas must fit QR cap (<458 B), got ${utf8Bytes} B`);
    const bigQr = qrSandbox.globalThis.HUB_QR_MINI.encodeQr(fullUrl);
    assert.ok(bigQr.size >= 21 && bigQr.grid.length === bigQr.size, '35-course + 6-turma URL must encode cleanly into QR');

    // Apply compact snapshot + verify round-trip restoration and NaN/out-of-range rejection
    mockStore.clear();
    const decodedCompact = meuBsi.decodeState(`#meubsi=${compactToken}`);
    const applied = meuBsi.applySnapshot(decodedCompact, fluxData, academic.offerings);
    assert.equal(applied.completedCount, 35, 'applySnapshot must restore all 35 completed courses');
    assert.equal(applied.scheduleCount, 6, 'applySnapshot must restore all 6 schedule turmas');
    const metaAfter = JSON.parse(mockStore.get('hubBsiProgressMetaV1') || 'null');
    assert.ok(metaAfter && metaAfter.bsi2024 && metaAfter.bsi2024.hours60 > 0, 'B11: applySnapshot must sync hubBsiProgressMetaV1');

    // Poisoned NaN / out-of-range snapshot values must be rejected safely
    mockStore.clear();
    meuBsi.applySnapshot({ v: 2, m: '24', d: '~1', b: ['NaN', -5], p: [15.5, -2, 'abc'] }, fluxData, academic.offerings);
    assert.equal(mockStore.has('hubBsiBaremaSummaryV1'), false, 'NaN/negative Barema summary must be rejected');
    assert.equal(mockStore.has('hubMeuBsiProfileV1'), false, 'Out-of-range/NaN profile values must be rejected');

    // B11: readBaremaSummary must read '2010-2017' key and compute capped quantity math
    mockStore.clear();
    mockStore.set('hubBarema:selections:v3', JSON.stringify({
      '2010-2017': { 'act-1': 5, 'act-2': 3 },
    }));
    const mockBaremaData = {
      versions: [{
        key: '2010-2017',
        totalRequired: 200,
        minCategories: 3,
        caps: { 'cat-a': 30, 'cat-b': 40 },
        activities: [
          { id: 'act-1', category: 'cat-a', hoursPerUnit: 10, maxUnits: 4 },
          { id: 'act-2', category: 'cat-b', hoursPerUnit: 8, maxUnits: 2 },
        ],
      }],
    };
    const baremaSum = meuBsi.readBaremaSummary('bsi2017', mockBaremaData);
    assert.equal(baremaSum.hours, 46, 'readBaremaSummary must apply maxUnits & category cap (min(40,30) + min(16,40) = 46)');
    assert.equal(baremaSum.categories, 2, 'readBaremaSummary must count active categories for 2010-2017');
  } finally {
    if (prevLs === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = prevLs;
  }
}

// 3. 100% Client-side SUAP Transcript Parser (concluídas / em curso / não reconhecidas + equivalências, computes CRE & CAP)
{
  const sampleTranscript = `
    IFBA - Campus Vitória da Conquista - Histórico Escolar
    2024.1  SISV01  Algoritmos e Programação             60h   8,5   APR
    2024.1  MATV01  Matemática Discreta I                60h   7,5   APROVADO
    2024.1  ADMV01  Administração                        60h   9,0   APR
    2024.1  HUM01   Inglês Instrumental                  60h   8,0   DISPENSA
    2024.2  SISV02  Linguagem de Programação I           60h   9,5   APR
    2024.2  OPT99   Tópicos Especiais em Robótica        60h   8,0   APR
    2024.2  MATV02  Matemática Discreta II               60h   4,0   REPF
    2024.2  SISV05  Linguagem de Programação II          60h   0,0   MATR
    2024.2  SISV06  Estruturas de Dados                  60h   0,0   TRANC
  `;
  const parsed = meuBsi.parseSuapTranscript(sampleTranscript, fluxData, 'bsi2024');
  assert.equal(parsed.matchedCourses.length, 5, 'Should recognize 5 approved courses (including alias Inglês Instrumental)');
  assert.equal(parsed.inProgressCourses.length, 1, 'Should classify MATR course (LP II) as in_progress');
  assert.equal(parsed.inProgressCourses[0].name, 'Linguagem de Programação II');
  assert.ok(parsed.unrecognizedItems.length >= 1, 'Should surface unrecognized elective/old-matrix line for manual review');
  const dispItem = parsed.matchedCourses.find(c => /Ingl[êe]s/i.test(c.name));
  assert.equal(dispItem?.isException, true, 'DISPENSA / alias course must be flagged for review');
  assert.equal(parsed.rpf, 1, 'Should count 1 REPF');
  assert.equal(parsed.ns, 2, 'Should detect 2 semesters (2024.1, 2024.2)');
  assert.equal(parsed.cre, 8.5, 'Weighted CRE of [8.5, 7.5, 9.0, 8.0, 9.5] must equal 8.5');
  assert.equal(parsed.cap, 40.5, 'CAP = 8.5 * 5 - 1 * 2 = 40.5');

  // B5: SUAP transcript with % attendance columns, integer grades (6/7/8), and footer legend containing REPF/RF
  const suapWithPctAndLegend = `
    IFBA - Campus Vitória da Conquista - Histórico Escolar
    2025.1  SISV01  Algoritmos e Programação         60h   100%    8   APR
    2025.1  MATV01  Matemática Discreta I            60h   95,0%   7   APR
    2025.1  ADMV01  Administração                    60h   87.5%   6   APR
    2025.2  SISV02  Linguagem de Programação I       60h   100,0%  10  APROVADO
    Legenda: APR = Aprovado | REP = Reprovado por Nota | REPF = Reprovado por Falta | RF = Reprovado por Falta
    Observação: RF e REPF impactam negativamente o índice CAP.
  `;
  const parsedB5 = meuBsi.parseSuapTranscript(suapWithPctAndLegend, fluxData, 'bsi2024');
  assert.equal(parsedB5.matchedCourses.length, 4, 'Must recognize all 4 courses with % attendance and integer grades');
  const gradesByName = Object.fromEntries(parsedB5.matchedCourses.map(c => [c.name, c.grade]));
  assert.equal(gradesByName['Algoritmos e Programação'], 8, 'Integer grade 8 must be extracted (not 100%)');
  assert.equal(gradesByName['Matemática Discreta I'], 7, 'Integer grade 7 must be extracted (not 95,0%)');
  assert.equal(gradesByName['Administração'], 6, 'Integer grade 6 must be extracted (not 87.5%)');
  assert.equal(gradesByName['Linguagem de Programação I'], 10, 'Integer grade 10 must be extracted (not 100,0%)');
  assert.equal(parsedB5.rpf, 0, 'Footer/legend lines mentioning REPF/RF must NOT increment rpfCount');
  assert.equal(parsedB5.cre, 7.75, 'CRE of [8, 7, 6, 10] must be 7.75');
}

// 4. Consolidated Graduation Checklist ("Rumo à Colação") without double-counting ACEX
{
  const all24 = [];
  fluxData.bsi2024.semesters.forEach((sem, si) => {
    sem.forEach((d, di) => {
      const slug = String(d.name).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40);
      all24.push({ id: `bsi2024:s${si}:d${di}:${slug}`, name: d.name, type: d.type, h: d.h });
    });
  });

  // Check ONLY ACEX I–IV (330h): components.done === 330 AND total.done === 330 (NOT 660!)
  const acexIds = all24.filter(c => /acex|extensao/i.test(c.type + ' ' + c.name)).map(c => c.id);
  const onlyAcex = meuBsi.computeColacaoProgress(fluxData, 'bsi2024', new Set(acexIds), { hours: 0, categories: 0 });
  assert.equal(onlyAcex.acex.done, 330, 'ACEX I–IV sum must be 330h');
  assert.equal(onlyAcex.components.done, 330, 'Components must include ACEX once');
  assert.equal(onlyAcex.total.done, 330, 'Total must NOT double-count ACEX hours');
  assert.equal(onlyAcex.rule60.target, 1854, 'PPC 2024 60% rule target must be 1854h');
  assert.equal(onlyAcex.total.target, 3200, 'PPC 2024 total graduation target must be 3200h');
  assert.equal(onlyAcex.readyToGraduate, false);

  // Full completion in PPC 2024 + 110h ACC in 3 categories -> readyToGraduate === true
  const full24 = meuBsi.computeColacaoProgress(fluxData, 'bsi2024', new Set(all24.map(c => c.id)), { hours: 110, categories: 3 });
  assert.equal(full24.total.done, 3200);
  assert.equal(full24.rule60.met, true);
  assert.equal(full24.tcc.tcc1Done && full24.tcc.tcc2Done, true);
  assert.equal(full24.readyToGraduate, true);

  // PPC 2017 adaptation (200h ACC, Estágio required, official PPC 2017 120h TCC / 2820h non-Estágio / 3350h total / 1692h 60%)
  const empty17 = meuBsi.computeColacaoProgress(fluxData, 'bsi2017', new Set(), { hours: 0, categories: 0 });
  assert.equal(empty17.acc.target, 200);
  assert.equal(empty17.estagio.required, true);
  assert.equal(empty17.components.target, 2820);
  assert.equal(empty17.tcc.target, 120);
  assert.equal(empty17.rule60.target, 1692);
  assert.equal(empty17.total.target, 3350);
}

// 5. Phase 7 Worker D1 Feedback Radar & Reports endpoint tests
const workerPath = path.resolve(ROOT, '..', 'hub-assistente-ifba', 'src', 'index.js');
if (fs.existsSync(workerPath)) {
  const rawSrc = fs.readFileSync(workerPath, 'utf8');
  const rewritten = `import __fs from 'node:fs';\n` + rawSrc.replace(
    /^import\s+([A-Za-z_$][\w$]*)\s+from\s+['"](\.[^'"]+\.json)['"];?/gm,
    (_, ident, rel) => `const ${ident} = JSON.parse(__fs.readFileSync(${JSON.stringify(path.resolve(path.dirname(workerPath), rel))}, 'utf8'));`
  );
  const tmpFile = path.join(os.tmpdir(), `hub-worker-test-${process.pid}-${Date.now()}.mjs`);
  fs.writeFileSync(tmpFile, rewritten, 'utf8');
  let worker;
  try {
    worker = (await import(pathToFileURL(tmpFile).href)).default;
  } finally {
    try { fs.unlinkSync(tmpFile); } catch {}
  }
  const inserts = [];
  const mockDb = {
    prepare(sql) {
      return {
        bind(...args) {
          return {
            async run() {
              inserts.push({ sql, args });
              return { meta: { last_row_id: inserts.length } };
            },
            async all() { return { results: [] }; },
          };
        },
      };
    },
  };
  const env = { DB: mockDb };

  // CORS preflight
  const optRes = await worker.fetch(new Request('https://hub-assistente-ifba.felipejuan.workers.dev/api/reports', {
    method: 'OPTIONS',
    headers: { origin: 'https://felipe-juan.github.io' },
  }), env);
  assert.equal(optRes.status, 204);
  assert.equal(optRes.headers.get('access-control-allow-origin'), 'https://felipe-juan.github.io');

  // Fallback message records anonymously in feedback_radar AND logs full Q&A in query_logs via waitUntil
  const waitPromises = [];
  const fbMsgRes = await worker.fetch(new Request('https://hub-assistente-ifba.felipejuan.workers.dev/api/assistant/message', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'cf-connecting-ip': '10.0.0.1' },
    body: JSON.stringify({ message: 'zzzzzxxyyzz desconhecido 999' }),
  }), env, { waitUntil(p) { waitPromises.push(p); } });
  assert.equal(fbMsgRes.status, 200);
  const fbJson = await fbMsgRes.json();
  await Promise.all(waitPromises);
  assert.ok(inserts.some(i => i.sql.includes('feedback_radar') && i.args[2] === 'fallback'), 'Fallback query must record in feedback_radar');
  const qaLog = inserts.find(i => i.sql.includes('INSERT INTO query_logs') && i.sql.includes('response_text'));
  assert.ok(qaLog, 'Worker must log full Q&A pair (response_text, is_fallback, disambiguated) into query_logs');
  assert.equal(qaLog.args[6], 1, 'Fallback query must set is_fallback = 1');
  assert.ok(typeof qaLog.args[5] === 'string' && qaLog.args[5].length > 0 && qaLog.args[5].length <= 3000, 'Logged response_text must be non-empty and <= 3000 chars');

  // Ambiguous query must set disambiguated = 1 in query_logs
  const ambigWaits = [];
  const ambigRes = await worker.fetch(new Request('https://hub-assistente-ifba.felipejuan.workers.dev/api/assistant/message', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'cf-connecting-ip': '10.0.0.1' },
    body: JSON.stringify({ message: 'estagio' }),
  }), env, { waitUntil(p) { ambigWaits.push(p); } });
  assert.equal(ambigRes.status, 200);
  await Promise.all(ambigWaits);
  assert.ok(
    inserts.some(i => i.sql.includes('INSERT INTO query_logs') && i.sql.includes('disambiguated') && i.args[7] === 1),
    'Ambiguous query must set disambiguated = 1 in query_logs'
  );

  // Helpful (👍) MUST NOT write to feedback_radar, but updates query_logs.feedback when messageId is supplied
  const beforeUp = inserts.filter(i => i.sql.includes('feedback_radar')).length;
  const upWaits = [];
  const fbMsgId = fbJson.replies?.[0]?.id;
  assert.ok(fbMsgId, 'Worker reply must carry an id for feedback linking');
  const upRes = await worker.fetch(new Request('https://hub-assistente-ifba.felipejuan.workers.dev/api/assistant/feedback', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'cf-connecting-ip': '10.0.0.2' },
    body: JSON.stringify({ value: 'helpful', query: 'calendario 2027', messageId: fbMsgId }),
  }), env, { waitUntil(p) { upWaits.push(p); } });
  assert.equal(upRes.status, 200);
  await Promise.all(upWaits);
  assert.equal(inserts.filter(i => i.sql.includes('feedback_radar')).length, beforeUp, 'Upvote must NOT write to feedback_radar');
  assert.ok(
    inserts.some(i => i.sql.includes('UPDATE query_logs SET feedback = ? WHERE message_id = ?') && i.args[0] === 'helpful' && i.args[1] === fbMsgId),
    'Helpful feedback must update query_logs.feedback by message_id'
  );

  // Not-helpful (👎) MUST write anonymously to feedback_radar AND update query_logs.feedback
  const downWaits = [];
  const downRes = await worker.fetch(new Request('https://hub-assistente-ifba.felipejuan.workers.dev/api/assistant/feedback', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'cf-connecting-ip': '10.0.0.2' },
    body: JSON.stringify({ value: 'not-helpful', query: 'sala de SO', messageId: 'msg-test-down', matched: true, reasonCode: 'outdated', comment: 'Mudou para Lab 2' }),
  }), env, { waitUntil(p) { downWaits.push(p); } });
  assert.equal(downRes.status, 200);
  await Promise.all(downWaits);
  assert.ok(inserts.some(i => i.sql.includes('feedback_radar') && i.args[2] === 'downvote' && i.args[0] === 'sala de SO'));
  assert.ok(
    inserts.some(i => i.sql.includes('UPDATE query_logs SET feedback = ? WHERE message_id = ?') && i.args[0] === 'not-helpful' && i.args[1] === 'msg-test-down'),
    'Downvote feedback must update query_logs.feedback by message_id'
  );

  // /api/reports validation & insert
  const badRep = await worker.fetch(new Request('https://hub-assistente-ifba.felipejuan.workers.dev/api/reports', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'cf-connecting-ip': '10.0.0.3' },
    body: JSON.stringify({ item: 'A', description: 'ok' }),
  }), env);
  assert.equal(badRep.status, 400, 'Short report must be rejected with 400');

  const okRep = await worker.fetch(new Request('https://hub-assistente-ifba.felipejuan.workers.dev/api/reports', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'cf-connecting-ip': '10.0.0.3' },
    body: JSON.stringify({
      item: 'Sala de SO',
      description: 'A sala mudou para o Laboratório 2.',
      page: '/apps/grade/',
      route: '/hub-arquivos-ifba/apps/grade/',
      item_ref: 'SISV20',
      data_version: '0.5.0-test',
      reason_chip: 'schedule_outdated',
    }),
  }), env);
  assert.equal(okRep.status, 201);
  assert.ok(
    inserts.some(i => i.sql.includes('update_reports') && i.args[0] === 'Sala de SO' && i.args[4] === 'SISV20' && i.args[6] === 'schedule_outdated'),
    'Report insert must persist auto-captured context (route, item_ref, data_version, reason_chip)'
  );

  // 1-tap chip-only report submission (no manual description required when reason_chip is set)
  const chipOnlyRep = await worker.fetch(new Request('https://hub-assistente-ifba.felipejuan.workers.dev/api/reports', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'cf-connecting-ip': '10.0.0.4' },
    body: JSON.stringify({
      item: 'Link do SUAP',
      reason_chip: 'broken_link',
      route: '/hub-arquivos-ifba/',
      item_ref: 'suap',
      data_version: '0.5.0-test',
    }),
  }), env);
  assert.equal(chipOnlyRep.status, 201, '1-tap reason_chip report must succeed without manual text');

  // Strict CORS rejection on untrusted third-party Origin for write routes
  const evilOriginRes = await worker.fetch(new Request('https://hub-assistente-ifba.felipejuan.workers.dev/api/reports', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: 'https://evil.example', 'cf-connecting-ip': '10.0.0.50' },
    body: JSON.stringify({ item: 'Teste', description: 'Origem maliciosa deve ser bloqueada.' }),
  }), env);
  assert.equal(evilOriginRes.status, 403, 'Untrusted origin must be rejected on write endpoints');
  assert.notEqual(evilOriginRes.headers.get('access-control-allow-origin'), 'https://evil.example');

  // Message payload size limit (> 16 KB -> 413)
  const hugeMsgRes = await worker.fetch(new Request('https://hub-assistente-ifba.felipejuan.workers.dev/api/assistant/message', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'cf-connecting-ip': '10.0.0.51' },
    body: JSON.stringify({ message: 'x'.repeat(20000) }),
  }), env);
  assert.equal(hugeMsgRes.status, 413, 'Oversized chat payload must return 413');

  // D1 logging error must NEVER crash /api/assistant/message (non-blocking via ctx.waitUntil)
  const failingDb = {
    prepare() {
      return { bind() { return { async run() { throw new Error('D1 transient outage'); } }; } };
    },
  };
  let waited = [];
  const resilientRes = await worker.fetch(new Request('https://hub-assistente-ifba.felipejuan.workers.dev/api/assistant/message', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'cf-connecting-ip': '10.0.0.52' },
    body: JSON.stringify({ message: 'calendario 2027' }),
  }), { DB: failingDb }, { waitUntil(p) { waited.push(p); } });
  assert.equal(resilientRes.status, 200, 'Transient D1 error must not crash chat answers');
  await Promise.all(waited);

  // /api/assistant/popular CORS reflection for localhost dev + D1 outage resilience
  const popRes = await worker.fetch(new Request('https://hub-assistente-ifba.felipejuan.workers.dev/api/assistant/popular?period=today', {
    method: 'GET',
    headers: { origin: 'http://localhost:8000' },
  }), { DB: failingDb });
  assert.equal(popRes.status, 200, 'Popular endpoint must degrade gracefully on D1 outage');
  assert.equal(popRes.headers.get('access-control-allow-origin'), 'http://localhost:8000', 'Popular endpoint must reflect allowed Origin');
  const popFailBody = await popRes.json();
  assert.equal(popFailBody.mode, 'rolling', 'Popular fallback must still report rolling mode');
  assert.deepEqual(popFailBody.windows, { '24h': [], '7d': [], '30d': [] }, 'Popular fallback must return empty rolling windows');

  // /api/assistant/popular rolling windows (-24 hours, -7 days, -30 days) SQL & filtering invariants
  const capturedPopularSql = [];
  const rollingDb = {
    prepare(sql) {
      capturedPopularSql.push(sql);
      return {
        bind() { return this; },
        async all() {
          return {
            results: [
              { subject: 'Horários 2027.1', prompt_24h: 'horarios', prompt_7d: 'horarios', prompt_30d: 'horarios', count_24h: 2, count_7d: 5, count_30d: 11 },
              { subject: 'Calendário 2027', prompt_24h: null, prompt_7d: 'calendario 2027', prompt_30d: 'calendario 2027', count_24h: 0, count_7d: 3, count_30d: 8 },
              { subject: 'Estágio BSI', prompt_24h: null, prompt_7d: null, prompt_30d: 'regras de estagio', count_24h: 0, count_7d: 0, count_30d: 6 },
              { subject: 'x', prompt_24h: 'x', prompt_7d: 'x', prompt_30d: 'x', count_24h: 99, count_7d: 99, count_30d: 99 },
            ],
          };
        },
      };
    },
  };
  const popAllRes = await worker.fetch(new Request('https://hub-assistente-ifba.felipejuan.workers.dev/api/assistant/popular?window=all', {
    method: 'GET',
    headers: { origin: 'http://localhost:8003' },
  }), { DB: rollingDb });
  assert.equal(popAllRes.status, 200);
  const popAllBody = await popAllRes.json();
  assert.equal(popAllBody.mode, 'rolling');
  assert.equal(popAllBody.window, 'all');
  assert.equal(popAllBody.windows['24h'].length, 1, '24h rolling window must only include topics with count_24h > 0 and length >= 3');
  assert.equal(popAllBody.windows['24h'][0].subject, 'Horários 2027.1');
  assert.equal(popAllBody.windows['7d'].length, 2, '7d rolling window must include 24h + 7d topics');
  assert.equal(popAllBody.windows['30d'].length, 3, '30d rolling window must include all 3 valid topics');
  const popSql = capturedPopularSql.join('\n');
  assert.ok(popSql.includes("datetime('now', '-24 hours')"), 'Worker SQL must use rolling -24 hours interval');
  assert.ok(popSql.includes("datetime('now', '-7 days')"), 'Worker SQL must use rolling -7 days interval');
  assert.ok(popSql.includes("datetime('now', '-30 days')"), 'Worker SQL must use rolling -30 days interval');
  assert.ok(!popSql.includes("date('now')"), 'Worker SQL must NEVER reset on fixed calendar date(now)');
  assert.ok(popSql.includes("'humor'") && popSql.includes("'fallback'") && popSql.includes("'greeting'"), 'Worker SQL must exclude fallback, greeting, and humor intents');
  assert.ok(popSql.includes('golden-live-smoke') && popSql.includes('live-smoke-check') && popSql.includes('verify-live-2027'), 'Worker SQL must exclude automated test sessions');

  // Backward-compatible single-window query (?period=week)
  const popWeekRes = await worker.fetch(new Request('https://hub-assistente-ifba.felipejuan.workers.dev/api/assistant/popular?period=week', {
    method: 'GET',
  }), { DB: rollingDb });
  const popWeekBody = await popWeekRes.json();
  assert.equal(popWeekBody.window, '7d');
  assert.equal(popWeekBody.period, 'week');
  assert.equal(popWeekBody.items.length, 2, 'Single-window ?period=week must populate backward-compatible items array');

  // Frontend <-> Worker canonical KB & manifest parity
  const feAcad = fs.readFileSync(path.join(ROOT, 'apps/assistente/offline-academic.json'), 'utf8');
  const wkAcad = fs.readFileSync(path.join(path.dirname(workerPath), 'data/offline-academic.json'), 'utf8');
  assert.equal(wkAcad, feAcad, 'Worker src/data/offline-academic.json must stay in exact parity with frontend');
  const feData = fs.readFileSync(path.join(ROOT, 'apps/assistente/offline-data.json'), 'utf8');
  const wkData = fs.readFileSync(path.join(path.dirname(workerPath), 'data/offline-data.json'), 'utf8');
  assert.equal(wkData, feData, 'Worker src/data/offline-data.json must stay in exact parity with frontend');
  const feMan = fs.readFileSync(path.join(ROOT, 'documents/manifest-summary.json'), 'utf8');
  const wkMan = fs.readFileSync(path.join(path.dirname(workerPath), 'data/manifest-summary.json'), 'utf8');
  assert.equal(wkMan, feMan, 'Worker src/data/manifest-summary.json must stay in exact parity with frontend');

  // B9: Anonymous mode (telemetryMode === 'anonymous') MUST NOT write to query_logs or feedback_radar
  const beforeAnonCount = inserts.length;
  const anonWaits = [];
  const anonRes = await worker.fetch(new Request('https://hub-assistente-ifba.felipejuan.workers.dev/api/assistant/message', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'cf-connecting-ip': '10.0.0.70' },
    body: JSON.stringify({ message: 'zzzzzxxyyzz anonimo sem log', telemetryMode: 'anonymous' }),
  }), env, { waitUntil(p) { anonWaits.push(p); } });
  assert.equal(anonRes.status, 200);
  await Promise.all(anonWaits);
  assert.equal(inserts.length, beforeAnonCount, 'Anonymous mode must NOT insert into query_logs or feedback_radar');

  // B9: Feedback deduplication by message_id + sessionId persistence + value validation
  const badFbVal = await worker.fetch(new Request('https://hub-assistente-ifba.felipejuan.workers.dev/api/assistant/feedback', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'cf-connecting-ip': '10.0.0.71' },
    body: JSON.stringify({ value: 'invalid-val', messageId: 'msg-bad-val' }),
  }), env);
  assert.equal(badFbVal.status, 400, 'Invalid feedback value must return 400');

  const dedupWaits = [];
  const dedupRes = await worker.fetch(new Request('https://hub-assistente-ifba.felipejuan.workers.dev/api/assistant/feedback', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'cf-connecting-ip': '10.0.0.71' },
    body: JSON.stringify({ sessionId: 'sess-dedup-1', messageId: 'msg-dedup-1', value: 'not-helpful', reasonCode: 'outdated', comment: 'Desatualizada', query: 'sala de SO' }),
  }), env, { waitUntil(p) { dedupWaits.push(p); } });
  assert.equal(dedupRes.status, 200);
  await Promise.all(dedupWaits);
  assert.ok(
    inserts.some(i => i.sql.includes('DELETE FROM feedback_logs WHERE message_id = ?') && i.args[0] === 'msg-dedup-1'),
    'Feedback endpoint must deduplicate feedback_logs by message_id'
  );
  assert.ok(
    inserts.some(i => i.sql.includes('INSERT INTO feedback_logs') && i.args[0] === 'sess-dedup-1' && i.args[1] === 'msg-dedup-1'),
    'Feedback insert must persist sessionId and messageId'
  );

  // B1/B9: localhost:8003 CORS allowed + untrusted origin rejected on /api/assistant/message + message rate limit
  const cors8003 = await worker.fetch(new Request('https://hub-assistente-ifba.felipejuan.workers.dev/api/reports', {
    method: 'OPTIONS',
    headers: { origin: 'http://localhost:8003' },
  }), env);
  assert.equal(cors8003.status, 204);
  assert.equal(cors8003.headers.get('access-control-allow-origin'), 'http://localhost:8003', 'localhost:8003 must be allowed in CORS');

  const evilMsg = await worker.fetch(new Request('https://hub-assistente-ifba.felipejuan.workers.dev/api/assistant/message', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: 'https://evil.example', 'cf-connecting-ip': '10.0.0.72' },
    body: JSON.stringify({ message: 'calendario 2027' }),
  }), env);
  assert.equal(evilMsg.status, 403, 'Untrusted origin must be rejected on /api/assistant/message');

  // B1: query_logs persists route and data_version
  const ctxWaits = [];
  const ctxMsgRes = await worker.fetch(new Request('https://hub-assistente-ifba.felipejuan.workers.dev/api/assistant/message', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'cf-connecting-ip': '10.0.0.73' },
    body: JSON.stringify({ message: 'calendario 2027', route: '/hub-arquivos-ifba/apps/assistente/', data_version: '0.6.2' }),
  }), env, { waitUntil(p) { ctxWaits.push(p); } });
  assert.equal(ctxMsgRes.status, 200);
  await Promise.all(ctxWaits);
  assert.ok(
    inserts.some(i => i.sql.includes('INSERT INTO query_logs') && i.sql.includes('route') && i.sql.includes('data_version') && i.args[8] === '/hub-arquivos-ifba/apps/assistente/' && i.args[9] === '0.6.2'),
    'query_logs insert must persist route and data_version'
  );

  // Rate limit check (> 12 writes/min from same IP -> 429)
  let got429 = false;
  for (let k = 0; k < 15; k++) {
    const r = await worker.fetch(new Request('https://hub-assistente-ifba.felipejuan.workers.dev/api/reports', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'cf-connecting-ip': '10.0.0.99' },
      body: JSON.stringify({ item: 'Teste', description: 'Teste de limite de taxa.' }),
    }), env);
    if (r.status === 429) { got429 = true; break; }
  }
  assert.equal(got429, true, 'Write endpoint must enforce per-IP rate limit (429)');
  console.log('Meu BSI, SUAP Importer, Rumo à Colação, QR, and Worker D1 Radar/Reports tests: OK.');
} else {
  console.log('Meu BSI, SUAP Importer, Rumo à Colação, and QR tests: OK (worker sibling repo not present).');
}
