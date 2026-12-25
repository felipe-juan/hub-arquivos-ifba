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

// 1. Shareable Schedule URL (#g=...) round-trip
{
  const picks = [academic.offerings[0].offerCode, academic.offerings[3].offerCode, academic.offerings[7].offerCode];
  const hash = meuBsi.encodeScheduleHash('bsi2024', picks, academic.offerings);
  assert.ok(hash.startsWith('#g='), 'Schedule hash must start with #g=');
  const decoded = meuBsi.decodeScheduleHash(hash, academic.offerings);
  assert.equal(decoded.matrix, 'bsi2024');
  assert.deepEqual(decoded.selectedCodes, picks);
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
}

// 3. 100% Client-side SUAP Transcript Parser (approved courses, ignores REPF/TRANC/MATR, computes CRE & CAP)
{
  const sampleTranscript = `
    IFBA - Campus Vitória da Conquista - Histórico Escolar
    2024.1  SISV01  Algoritmos e Programação             60h   8,5   APR
    2024.1  MATV01  Matemática Discreta I                60h   7,5   APROVADO
    2024.1  ADMV01  Administração                        60h   9,0   APR
    2024.1  HUM01   Inglês Instrumental                  60h   8,0   DISPENSA
    2024.2  SISV02  Linguagem de Programação I           60h   9,5   APR
    2024.2  MATV02  Matemática Discreta II               60h   4,0   REPF
    2024.2  SISV05  Linguagem de Programação II          60h   0,0   MATR
    2024.2  SISV06  Estruturas de Dados                  60h   0,0   TRANC
  `;
  const parsed = meuBsi.parseSuapTranscript(sampleTranscript, fluxData, 'bsi2024');
  assert.equal(parsed.matchedCourses.length, 5, 'Should recognize 5 approved courses (including alias Inglês Instrumental)');
  assert.equal(parsed.rpf, 1, 'Should count 1 REPF');
  assert.equal(parsed.ns, 2, 'Should detect 2 semesters (2024.1, 2024.2)');
  assert.equal(parsed.cre, 8.5, 'Weighted CRE of [8.5, 7.5, 9.0, 8.0, 9.5] must equal 8.5');
  assert.equal(parsed.cap, 40.5, 'CAP = 8.5 * 5 - 1 * 2 = 40.5');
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

  // PPC 2017 adaptation (200h ACC, Estágio required)
  const empty17 = meuBsi.computeColacaoProgress(fluxData, 'bsi2017', new Set(), { hours: 0, categories: 0 });
  assert.equal(empty17.acc.target, 200);
  assert.equal(empty17.estagio.required, true);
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
    body: JSON.stringify({ item: 'Sala de SO', description: 'A sala mudou para o Laboratório 2.', page: '/apps/grade/' }),
  }), env);
  assert.equal(okRep.status, 201);
  assert.ok(inserts.some(i => i.sql.includes('update_reports') && i.args[0] === 'Sala de SO'));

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

  // Frontend <-> Worker canonical KB & manifest parity
  const feAcad = fs.readFileSync(path.join(ROOT, 'apps/assistente/offline-academic.json'), 'utf8');
  const wkAcad = fs.readFileSync(path.join(path.dirname(workerPath), 'data/offline-academic.json'), 'utf8');
  assert.equal(wkAcad, feAcad, 'Worker src/data/offline-academic.json must stay in exact parity with frontend');
  const feMan = fs.readFileSync(path.join(ROOT, 'documents/manifest-summary.json'), 'utf8');
  const wkMan = fs.readFileSync(path.join(path.dirname(workerPath), 'data/manifest-summary.json'), 'utf8');
  assert.equal(wkMan, feMan, 'Worker src/data/manifest-summary.json must stay in exact parity with frontend');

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
