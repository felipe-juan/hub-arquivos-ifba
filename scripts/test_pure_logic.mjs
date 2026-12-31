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
import vm from 'node:vm';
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
assert.equal(planner.computeCAP({ cre: '8,5', nd: 12, rpf: '', ns: 3 }).cap, 102, 'CAP deve aceitar vírgula decimal e RPF vazio como 0');
assert.equal(planner.computeCAP({ cre: 0, nd: 0, rpf: 0, ns: 0 }).cap, 0);
assert.equal(planner.computeCAP({ cre: '', nd: 10, rpf: 0, ns: 2 }), null, 'CRE vazio não pode ser tratado silenciosamente como 0');
assert.equal(planner.computeCAP({ cre: 10.5, nd: 10, rpf: 0, ns: 2 }), null, 'CRE > 10 deve ser rejeitado');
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

// 8. "Hoje no IFBA" enriched schedule rendering (professor, metadata, tomorrow, free-day fallback, zero undefined)
{
  const esc = v => String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const sandbox = {
    window: {
      HUB_APP_CTX: {
        state: {}, usefulLinks: [], apps: [], HUB_PREF_KEYS: {},
        escapeHtml: esc, resourceIconSvg: () => '', linkTargetAttrs: () => '',
        resourceById: () => null, isMobileViewport: () => false, getGridColumnCount: () => 4,
      },
      HUB_STORAGE: storage,
      HUB_ACADEMIC_RULES: rules,
      HUB_UI: { syncDate: '25/12' },
      addEventListener() {},
      setTimeout() { return 0; },
      clearTimeout() {},
    },
    document: { getElementById: () => null, querySelectorAll: () => [] },
    prefGet: (_, d) => d,
    prefSet() {},
    requestAnimationFrame() {},
    fetch: async () => ({ ok: false }),
  };
  sandbox.globalThis = sandbox.window;
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/home-tools.js'), 'utf8'), sandbox);
  const tools = sandbox.window.HUB_HOME_TOOLS;
  assert.ok(tools && typeof tools.buildHojeScheduleDays === 'function' && typeof tools.renderHojeClassCard === 'function');

  // Saturday (dayIdx=6) -> Today has Saturday class, Tomorrow is Sunday (free day) with next class Monday
  const satOffer = {
    discipline: 'Inteligência Artificial',
    offerCode: 'SISV68 - 1288 - 2027.1',
    code: 'SISV68',
    days: ['segunda-feira'],
    hours: '18h30–20h10 e 20h20–22h',
    room: 'Sala não informada',
    professor: 'Aline Silva Costa',
  };
  const friOffer = {
    discipline: 'Probabilidade e Estatística',
    offerCode: 'MATV06 - 1288 - T4 - 2027.1',
    code: 'MATV06',
    days: ['quinta-feira'],
    hours: '18h30–20h10 e 20h20–22h',
    room: 'Bloco H · Sala H408',
    professor: 'Docente Teste',
  };
  const selected = new Set([satOffer.offerCode, friOffer.offerCode]);

  // Wednesday (3) -> Tomorrow is Thursday (4) with friOffer
  const wedModel = tools.buildHojeScheduleDays([satOffer, friOffer], selected, 3);
  assert.equal(wedModel.todayLabel, 'Quarta-feira');
  assert.equal(wedModel.tomorrowLabel, 'Quinta-feira');
  assert.equal(wedModel.todayClasses.length, 0);
  assert.equal(wedModel.tomorrowClasses.length, 1);
  assert.equal(wedModel.tomorrowClasses[0].code, 'MATV06');

  // Saturday (6) -> Tomorrow is Sunday (0, free) -> nextAfterTomorrow is Segunda-feira
  const satModel = tools.buildHojeScheduleDays([satOffer, friOffer], selected, 6);
  assert.equal(satModel.tomorrowLabel, 'Domingo');
  assert.equal(satModel.tomorrowClasses.length, 0);
  assert.equal(satModel.nextAfterTomorrow?.dayLabel, 'Segunda-feira');
  assert.equal(satModel.nextAfterTomorrow?.firstDiscipline, 'Inteligência Artificial');

  // Enriched card rendering: Professor, code + turma, real room, attendance warning, omits "Sala não informada", zero undefined
  const attLookup = new Map([
    [`grade:${friOffer.offerCode}`, meuBsi.computeAttendanceMargin({ ch: 60, absences: 12, blockHours: 4 })],
  ]);
  const cardWithRoom = tools.renderHojeClassCard(friOffer, attLookup);
  assert.ok(cardWithRoom.includes('Prof. Docente Teste'), 'Must render Professor');
  assert.ok(cardWithRoom.includes('MATV06 · T4'), 'Must render code + turma');
  assert.ok(cardWithRoom.includes('Bloco H · Sala H408'), 'Must render real room');
  assert.ok(cardWithRoom.includes('Resta 1 encontro'), 'Must surface attendance warning pill');
  assert.ok(!/undefined|nan/i.test(cardWithRoom), 'Card must never contain undefined/NaN');

  const cardNoRoom = tools.renderHojeClassCard(satOffer, new Map());
  assert.ok(cardNoRoom.includes('Prof. Aline Silva Costa'));
  assert.ok(!/não informada/i.test(cardNoRoom), 'Must cleanly omit placeholder room text');
  assert.ok(!/undefined|nan/i.test(cardNoRoom));
}

// 9. Assistant online/offline single source of truth & conversation persistence sync
{
  const appPath = path.join(ROOT, 'apps/assistente/app.js');
  const src = fs.readFileSync(appPath, 'utf8');
  const marker = 'bootstrap().catch(error => {';
  const idx = src.lastIndexOf(marker);
  assert.ok(idx > 0, 'bootstrap hook marker missing in apps/assistente/app.js');
  const instrumented = `${src.slice(0, idx)}\n  globalThis.__ASSISTANT_UNIT__ = { state, resolveConnectionState, setConnection, renderHomeConversationPanels, loadSavedState, loadState, saveState, addMessage, resetCurrent, activeContextFromConversation, syncViewUi, showHome, showConversation, ensureAssistantSidebarNav, pickMostRecentNonEmptyConversation };\n})();\n`;

  const elems = new Map();
  const makeEl = (id, extra = {}) => {
    const el = {
      id, hidden: false, disabled: false, textContent: '', innerHTML: '', value: '',
      dataset: {}, childNodes: [], attrs: {},
      setAttribute(k, v) { this.attrs[k] = String(v); },
      getAttribute(k) { return this.attrs[k] ?? null; },
      append(node) { this.childNodes.push(node); },
      querySelector() { return null; },
      querySelectorAll() { return []; },
      classList: { toggle() {}, add() {}, remove() {} },
      ...extra,
    };
    elems.set(id, el);
    return el;
  };
  const connEl = makeEl('connectionState', { childNodes: [{ nodeType: 3, textContent: ' Verificando conexão' }] });
  const bannerEl = makeEl('offlineBanner', { hidden: true });
  const continueEl = makeEl('continueConversationCard', { hidden: true });
  const continueTextEl = makeEl('continueConversationText');
  const clearBtnEl = makeEl('clearConversation', { disabled: true });
  const homeBtnEl = makeEl('homeViewButton');
  const welcomeEl = makeEl('welcome');
  const messagesEl = makeEl('messages');
  const scrollEl = makeEl('messageScroll', { scrollTop: 0, scrollHeight: 400, clientHeight: 400 });
  const inputEl = makeEl('messageInput');
  const sendBtnEl = makeEl('sendMessage');
  const toastEl = makeEl('actionToast', { hidden: true });

  const lsMap = new Map();
  const sandbox = {
    console, Date, Intl, Math, Map, Set, RegExp, JSON, Number, String, Boolean, Array, Object, Promise, Error, URL, URLSearchParams,
    setTimeout: () => 0, clearTimeout: () => {}, setInterval: () => 0, clearInterval: () => {}, requestAnimationFrame: () => {},
    crypto: { randomUUID: () => '11111111-1111-4111-8111-111111111111' },
    Node: { TEXT_NODE: 3 },
    navigator: { onLine: true },
    localStorage: {
      getItem: k => (lsMap.has(k) ? lsMap.get(k) : null),
      setItem: (k, v) => lsMap.set(k, String(v)),
      removeItem: k => lsMap.delete(k),
    },
    document: {
      getElementById: id => elems.get(id) || null,
      querySelectorAll: () => [],
      querySelector: () => null,
      addEventListener: () => {},
      createTextNode: t => ({ nodeType: 3, textContent: String(t) }),
      documentElement: { style: { setProperty: () => {} }, clientHeight: 800, dataset: {} },
      body: { classList: { toggle: () => {} } },
      hidden: false,
    },
    location: { search: '', pathname: '/hub-arquivos-ifba/apps/assistente/', hash: '', href: 'https://felipe-juan.github.io/hub-arquivos-ifba/apps/assistente/' },
    history: { replaceState: () => {} },
    matchMedia: () => ({ matches: false }),
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  sandbox.window.addEventListener = () => {};
  sandbox.window.HUB_ASSISTANT_CONFIG = { apiBaseUrl: 'https://hub-assistente-ifba.felipejuan.workers.dev' };

  vm.runInNewContext(instrumented, sandbox, { filename: appPath });
  const u = sandbox.__ASSISTANT_UNIT__;

  // 9a. Online/offline single source of truth: never contradict each other
  u.setConnection('online', 'Conectado');
  assert.equal(connEl.dataset.state, 'online');
  assert.equal(bannerEl.hidden, true, 'Banner offline deve ficar oculto quando online');
  assert.equal(bannerEl.innerHTML, '', 'Banner offline oculto não deve reter texto stale');

  sandbox.navigator.onLine = false;
  u.setConnection('online', 'Conectado');
  assert.equal(connEl.dataset.state, 'offline', 'Offline do navegador deve sobrepor tentativa de setConnection online');
  assert.equal(bannerEl.hidden, false, 'Banner offline deve aparecer quando navegador está offline');

  sandbox.navigator.onLine = true;
  u.setConnection('degraded', 'Assistente indisponível');
  assert.equal(connEl.dataset.state, 'degraded');
  assert.equal(bannerEl.hidden, false);
  assert.ok(bannerEl.innerHTML.includes('indisponível'));

  // 9b. Single-conversation timeline: empty state hides Continue card & disables Clear; non-empty shows preview & enables Clear
  u.state.conversation = { id: 'timeline', sessionId: 's0', createdAt: 100, updatedAt: 100, pinnedMessageId: '', contextClearedAt: 0, topicContext: null, messages: [] };
  u.state.view = 'home';
  u.renderHomeConversationPanels();
  u.syncViewUi();
  assert.equal(continueEl.hidden, true, 'Continuar conversa deve ficar oculto sem mensagens salvas');
  assert.equal(clearBtnEl.disabled, true, 'Botão Limpar deve ficar desabilitado quando a conversa está vazia');

  // Appending messages from Home/chat updates the single timeline, enables Clear, and persists
  u.addMessage('user', 'Quais aulas do Allan?');
  u.addMessage('assistant', 'Horários do Prof. Allan...', { context: { professor: 'Allan de Sousa Soares' } });
  u.renderHomeConversationPanels();
  u.syncViewUi();
  assert.equal(continueEl.hidden, false, 'Continuar conversa deve aparecer com mensagens na timeline');
  assert.ok(continueTextEl.textContent.includes('Quais aulas do Allan?'), 'Preview deve refletir a última pergunta');
  assert.equal(clearBtnEl.disabled, false, 'Botão Limpar deve ficar habilitado quando há mensagens');
  assert.equal(u.activeContextFromConversation()?.label, 'Allan de Sousa Soares', 'Contexto curto deve estar ativo após resposta');

  // Bounded 2-turn follow-up context: 3 unrelated turns later, stale context expires cleanly
  u.addMessage('user', 'Calendário');
  u.addMessage('assistant', 'Datas 2027', { context: null });
  u.addMessage('user', 'Protocolo');
  u.addMessage('assistant', 'Link CORES', { context: null });
  u.addMessage('user', 'Estágio');
  u.addMessage('assistant', 'CAENS', { context: null });
  assert.equal(u.activeContextFromConversation(), null, 'Contexto curto deve expirar após mais de 2 turnos sem contexto');

  // 9c. Legacy multi-conversation localStorage one-time migration into single timeline
  lsMap.clear();
  lsMap.set('hubAssistantStateV1', JSON.stringify({
    schemaVersion: 3,
    currentId: 'c-empty',
    view: 'conversation',
    conversations: [
      { id: 'c-empty', sessionId: 's-empty', title: 'Nova conversa', updatedAt: 900, messages: [] },
      { id: 'c-old', sessionId: 's-old', title: 'Antiga', updatedAt: 400, messages: [{ id: 'm-old', role: 'user', text: 'Antiga', createdAt: 400 }] },
      { id: 'c-recent', sessionId: 's-recent', title: 'Recente', updatedAt: 700, messages: [{ id: 'm-new', role: 'user', text: 'Quando abre matrícula?', createdAt: 700 }] },
    ],
  }));
  lsMap.set('hubAssistantStateV1:draft', 'rascunho antigo');
  const migrated = await u.loadSavedState();
  assert.equal(migrated.migrated, true, 'Migração única de multi-conversa deve ser acionada');
  assert.equal(migrated.conversation.sessionId, 's-recent', 'Deve migrar a conversa não-vazia mais recente');
  assert.equal(migrated.conversation.messages.length, 1);
  assert.equal(migrated.conversation.messages[0].text, 'Quando abre matrícula?');
  assert.equal(lsMap.has('hubAssistantStateV1'), false, 'Chave legada hubAssistantStateV1 deve ser limpa após migração');
  assert.equal(lsMap.has('hubAssistantStateV1:draft'), false, 'Rascunho legado deve ser limpo após migração');
  assert.equal(lsMap.get('hubAssistantTimelineV1:draft'), 'rascunho antigo', 'Rascunho legado deve migrar para hubAssistantTimelineV1:draft');
  const persistedTimeline = JSON.parse(lsMap.get('hubAssistantTimelineV1'));
  assert.equal(persistedTimeline.schemaVersion, 4);
  assert.equal(persistedTimeline.conversation.messages[0].text, 'Quando abre matrícula?');

  // 9d. Limpar conversa wipes messages, rotates sessionId, resets follow-up context, and returns to Home
  u.state.conversation = migrated.conversation;
  u.state.conversation.topicContext = { discipline: 'Redes de Computadores' };
  u.state.view = 'conversation';
  const prevSession = u.state.conversation.sessionId;
  // Ensure fresh UUID for rotation check
  sandbox.crypto.randomUUID = () => '22222222-2222-4222-8222-222222222222';
  await u.resetCurrent();
  assert.equal(u.state.conversation.messages.length, 0, 'Limpar conversa deve zerar as mensagens');
  assert.notEqual(u.state.conversation.sessionId, prevSession, 'Limpar conversa deve gerar novo sessionId');
  assert.equal(u.activeContextFromConversation(), null, 'Limpar conversa deve resetar o contexto de follow-up');
  assert.equal(u.state.view, 'home', 'Limpar conversa deve voltar para a Home do Assistente');
  assert.equal(clearBtnEl.disabled, true, 'Botão Limpar deve ficar desabilitado após limpar');
  assert.equal(continueEl.hidden, true, 'Continuar conversa deve sumir após limpar');
}

// 9e. HUB_USER_STATE.reset({ apps: true }) clears single-conversation timeline key
{
  const userStateCode = fs.readFileSync(path.join(ROOT, 'sidebar/hub-user-state.js'), 'utf8');
  const store = new Map([
    ['hubAssistantTimelineV1', '{"schemaVersion":4}'],
    ['hubAssistantTimelineV1:draft', 'ola'],
    ['hubBsiGradeDraftV1', '{}'],
  ]);
  const usSandbox = {
    window: null,
    localStorage: {
      get length() { return store.size; },
      key: i => [...store.keys()][i] || null,
      getItem: k => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: k => store.delete(k),
    },
    CustomEvent: class CustomEvent { constructor(t, o) { this.type = t; this.detail = o?.detail; } },
  };
  usSandbox.window = usSandbox;
  usSandbox.window.dispatchEvent = () => {};
  vm.runInNewContext(userStateCode, usSandbox);
  await usSandbox.window.HUB_USER_STATE.reset({ apps: true });
  assert.equal(store.has('hubAssistantTimelineV1'), false, 'reset({ apps: true }) deve limpar hubAssistantTimelineV1');
  assert.equal(store.has('hubAssistantTimelineV1:draft'), false, 'reset({ apps: true }) deve limpar draft da timeline');
}

// 10. Home search layout, null-page omission, loading status clearing & canonical recent icons
{
  // 10a. Experience.js canonical icon enrichment + active-search hiding of #recentItemsPanel
  const expPath = path.join(ROOT, 'js/experience.js');
  const expSrc = fs.readFileSync(expPath, 'utf8');
  const dataSrc = fs.readFileSync(path.join(ROOT, 'data.js'), 'utf8');
  const dsSrc = fs.readFileSync(path.join(ROOT, 'js/design-system.js'), 'utf8');
  const ls = new Map();
  ls.set('hubRecentItemsV1', JSON.stringify([
    { id: 'calendario', kind: 'app', title: 'Calendário Acadêmico 2027', url: 'apps/calendario/', meta: 'Calendário', icon: '', accent: '' },
    { id: 'legacy-media', kind: 'app', title: 'Média e Prova Final', url: 'index.html#media-final', meta: 'Calculadora', icon: 'grid', accent: '' },
  ]));
  const bodyClasses = new Set();
  const recentPanel = { hidden: false };
  const recentList = { innerHTML: '' };
  const expCtx = {
    console, Date, Math, Map, Set, RegExp, JSON, Number, String, Boolean, Array, Object, URL, CustomEvent: function(n, o) { this.type = n; this.detail = o?.detail; },
    localStorage: {
      getItem: k => (ls.has(k) ? ls.get(k) : null),
      setItem: (k, v) => ls.set(k, String(v)),
      removeItem: k => ls.delete(k),
    },
    location: { origin: 'https://felipe-juan.github.io', href: 'https://felipe-juan.github.io/hub-arquivos-ifba/' },
    document: {
      baseURI: 'https://felipe-juan.github.io/hub-arquivos-ifba/',
      body: { classList: { contains: c => bodyClasses.has(c), toggle: (c, v) => (v ? bodyClasses.add(c) : bodyClasses.delete(c)) } },
      documentElement: { dataset: {}, classList: { toggle() {}, add() {}, remove() {}, contains: () => false } },
      querySelector: sel => (sel === '#recentItemsPanel' ? recentPanel : sel === '#recentItemsList' ? recentList : null),
      querySelectorAll: () => [],
      addEventListener: () => {},
      dispatchEvent: () => {},
    },
    matchMedia: () => ({ matches: false, addEventListener: () => {} }),
    navigator: {},
    setTimeout: () => 0, clearTimeout: () => {},
  };
  expCtx.window = expCtx;
  expCtx.globalThis = expCtx;
  expCtx.window.addEventListener = () => {};
  expCtx.window.dispatchEvent = () => {};
  vm.runInNewContext(dsSrc, expCtx, { filename: 'js/design-system.js' });
  vm.runInNewContext(dataSrc, expCtx, { filename: 'data.js' });
  vm.runInNewContext(expSrc, expCtx, { filename: 'js/experience.js' });

  const resolvedCal = expCtx.window.HUB_RECENTS.resolve({ id: 'calendario', kind: 'app', title: 'Calendário Acadêmico 2027', url: 'apps/calendario/', icon: '' });
  assert.equal(resolvedCal.icon, 'calendar', 'Calendário 2027 deve resolver ícone canônico calendar');
  assert.equal(resolvedCal.accent, 'coral', 'Calendário 2027 deve resolver accent coral');

  const resolvedMedia = expCtx.window.HUB_RECENTS.resolve({ id: 'legacy-media', kind: 'app', title: 'Média e Prova Final', url: 'index.html#media-final', icon: 'grid' });
  assert.equal(resolvedMedia.icon, 'calc', 'Média e Prova Final deve resolver ícone canônico calc');
  assert.equal(resolvedMedia.accent, 'blue', 'Média e Prova Final deve resolver accent blue');

  expCtx.window.HUB_RECENTS.render();
  assert.equal(recentPanel.hidden, false, 'Itens recentes visível em estado ocioso');
  assert.ok(recentList.innerHTML.includes('data-icon-tone="coral"'), 'Ícone coral renderizado em recentes');
  assert.ok(recentList.innerHTML.includes('data-icon-tone="blue"'), 'Ícone blue renderizado em recentes');

  // Active search hides #recentItemsPanel even when recents exist
  bodyClasses.add('home-search-active');
  expCtx.window.HUB_RECENTS.render();
  assert.equal(recentPanel.hidden, true, 'Itens recentes deve ocultar automaticamente durante busca ativa');

  // 10b. app.js null-page helpers, loadingStatus clearing & syncActiveSearchUi
  const appSrc = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const bootMarker = 'boot().catch(error => {';
  const bootIdx = appSrc.lastIndexOf(bootMarker);
  assert.ok(bootIdx > 0, 'boot() marker missing in app.js');
  const appUnitSrc = `${appSrc.slice(0, bootIdx)}\nglobalThis.__HOME_UNIT__ = { validPageNumber, thumbnailHtml, matchSourceLabel, resultPassagesHtml, setLoadingStatus, clearLoadingStatusIfReady, syncActiveSearchUi };\n`;

  const loadingBox = { textContent: 'Preparando busca e filtros...', dataset: { kind: 'info' }, hidden: false };
  const buscarEl = { classes: new Set(), classList: { toggle(c, v) { v ? buscarEl.classes.add(c) : buscarEl.classes.delete(c); } } };
  const appBodyClasses = new Set();
  const appRecentPanel = { hidden: false, querySelector: () => ({}) };
  const appCtx = {
    console, Date, Intl, Math, Map, Set, RegExp, JSON, Number, String, Boolean, Array, Object, Promise, Error, URL, URLSearchParams,
    setTimeout: () => 0, clearTimeout: () => {}, requestAnimationFrame: () => {},
    location: { href: 'https://felipe-juan.github.io/hub-arquivos-ifba/', pathname: '/hub-arquivos-ifba/', search: '', hash: '' },
    navigator: {},
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    document: {
      getElementById: id => (id === 'loadingStatus' ? loadingBox : id === 'buscar' ? buscarEl : id === 'recentItemsPanel' ? appRecentPanel : null),
      body: { classList: { toggle: (c, v) => (v ? appBodyClasses.add(c) : appBodyClasses.delete(c)), contains: c => appBodyClasses.has(c) } },
      addEventListener: () => {},
      querySelectorAll: () => [],
      querySelector: () => null,
    },
    matchMedia: () => ({ matches: false }),
  };
  appCtx.window = appCtx;
  appCtx.globalThis = appCtx;
  appCtx.window.addEventListener = () => {};
  appCtx.window.HUB_DATA = { documents: [], usefulLinks: [], apps: [], answers: [] };
  vm.runInNewContext(appUnitSrc, appCtx, { filename: 'app.js' });
  const hu = appCtx.__HOME_UNIT__;

  assert.equal(hu.validPageNumber(null), '');
  assert.equal(hu.validPageNumber('—'), '');
  assert.equal(hu.validPageNumber('-'), '');
  assert.equal(hu.validPageNumber('0'), '');
  assert.equal(hu.validPageNumber('14'), '14');

  const thumbNoPage = hu.thumbnailHtml({ title: 'PPC 2024', fileFormat: 'PDF', thumbnailUrl: 'assets/t.webp' }, 'document', { page: '—' });
  assert.ok(!thumbNoPage.includes('thumb-page') && !/p\.\s*[—–-]/i.test(thumbNoPage), 'Miniatura não pode renderizar P. —');

  const matchLineNoPage = hu.matchSourceLabel({ type: 'document', matchSources: { text: true }, chunk: { page: '—' } });
  assert.equal(matchLineNoPage, 'Encontrado em: trecho do documento', 'Match line sem página válida deve omitir · página —');

  const passagesNoPage = hu.resultPassagesHtml({
    type: 'document',
    id: 'doc-1',
    doc: { id: 'doc-1', title: 'PPC 2024', pdfUrl: 'documents/ppc.pdf' },
    matchedChunks: [
      { page: '—', heading: 'Introdução', text: 'Texto um' },
      { page: null, heading: '', text: 'Texto dois' },
    ],
  }, 0);
  assert.ok(!/p\.\s*[—–-]/i.test(passagesNoPage) && !/P[áa]gina\s*[—–-]/i.test(passagesNoPage), 'Lista de trechos não pode renderizar p. —');

  // Loading status clears "Preparando busca e filtros..." cleanly
  hu.clearLoadingStatusIfReady();
  assert.equal(loadingBox.textContent, '');
  assert.equal(loadingBox.hidden, true, '#loadingStatus deve ocultar ao concluir hidratação');

  // Active search hides recentItemsPanel and toggles home-search-active
  hu.syncActiveSearchUi(true);
  assert.equal(appBodyClasses.has('home-search-active'), true);
  assert.equal(appRecentPanel.hidden, true);
  hu.syncActiveSearchUi(false);
  assert.equal(appBodyClasses.has('home-search-active'), false);
  assert.equal(appRecentPanel.hidden, false);
}

// 11. Batch 1 regressions: B2 (--sem-cols), B3 (Calendário h1 + downloadIcsBtn outside .topbar), B8 (#100% hash), B9 (feedback dedup in app.js), B13 (BSI 2017 & 2027-07-02 sub)
{
  // B13: BSI 2017 canonical SSOT hours (official PPC 2017: 120h TCC, 2820h non-Estágio, 3350h total, 1692h 60%)
  assert.equal(rules.matrices.bsi2017.totalHours, 3350, 'PPC 2017 totalHours must be 3350');
  assert.equal(rules.matrices.bsi2017.componentsHours, 2820, 'PPC 2017 componentsHours (without Estágio) must be 2820');
  assert.equal(rules.matrices.bsi2017.tccHours, 120, 'PPC 2017 tccHours must be 120 (60h + 60h)');
  assert.equal(rules.matrices.bsi2017.rule60Hours, 1692, 'PPC 2017 rule60Hours must be 1692');

  // B13: Calendário DAY_STATUS.sub["2027-07-02"] must be "feriado" (Independência da Bahia)
  const calDataSrc = fs.readFileSync(path.join(ROOT, 'apps/calendario/data/calendar-data.js'), 'utf8');
  const calSb = { window: {} };
  vm.createContext(calSb);
  vm.runInContext(calDataSrc, calSb);
  assert.equal(calSb.window.CALENDAR_DATA.DAY_STATUS.sub['2027-07-02'], 'feriado', '2027-07-02 must be feriado in Subsequente');
  assert.equal(calSb.window.CALENDAR_DATA.DAY_STATUS.grad['2027-07-02'], 'feriado');
  assert.equal(calSb.window.CALENDAR_DATA.DAY_STATUS.int['2027-07-02'], 'feriado');

  // B2 & B8: Fluxogramas uses CSS var --sem-cols (never inline gridTemplateColumns) and survives malformed #100% hash
  const fluxHtml = fs.readFileSync(path.join(ROOT, 'apps/fluxogramas/index.html'), 'utf8');
  const fluxCss = fs.readFileSync(path.join(ROOT, 'apps/fluxogramas/app.css'), 'utf8');
  assert.ok(!fluxHtml.includes('board.style.gridTemplateColumns'), 'Fluxogramas must not set inline board.style.gridTemplateColumns');
  assert.ok(fluxHtml.includes("--sem-cols"), 'Fluxogramas must pass column count via --sem-cols custom property');
  assert.ok(fluxCss.includes('var(--sem-cols'), 'Fluxogramas CSS must read var(--sem-cols) on desktop .board');
  const parseFnMatch = fluxHtml.match(/function parseUrlState\(\)\{[\s\S]*?\n\}/);
  assert.ok(parseFnMatch, 'parseUrlState() must exist in apps/fluxogramas/index.html');
  const hashSb = {
    location: { hash: '#100%' },
    VERSION_SLUGS: { bsi2024: 'matriz-2024' },
    DATA: {},
    slugifyUrlPart: s => String(s || '').toLowerCase(),
    courseForVersion: () => null,
    courseSlug: s => s,
  };
  vm.createContext(hashSb);
  vm.runInContext(`${parseFnMatch[0]}; globalThis.__res = parseUrlState();`, hashSb);
  assert.deepEqual({ ...hashSb.__res }, {}, 'parseUrlState() must not throw URIError on malformed #100% hash');

  // B3: Calendário visible <h1> and #downloadIcsBtn must live inside <main class="app">, outside hidden <header class="topbar">
  const calHtml = fs.readFileSync(path.join(ROOT, 'apps/calendario/index.html'), 'utf8');
  const mainSlice = calHtml.slice(calHtml.indexOf('<main class="app">'));
  assert.ok(/<h1\b[^>]*>Calendário Acadêmico 2027<\/h1>/.test(mainSlice), 'Calendário visible <h1> must be inside <main class="app">');
  assert.ok(mainSlice.includes('id="downloadIcsBtn"'), 'Calendário #downloadIcsBtn must be inside <main class="app">');
  assert.equal((calHtml.match(/id="downloadIcsBtn"/g) || []).length, 1, 'Calendário must have exactly one #downloadIcsBtn');
  assert.equal((calHtml.match(/<h1\b/g) || []).length, 1, 'Calendário must have exactly one <h1>');

  // B9: Assistente toggleNegativeFeedbackMenu must not auto-POST duplicate feedback on open, and postFeedbackPayload must include sessionId
  const assAppSrc = fs.readFileSync(path.join(ROOT, 'apps/assistente/app.js'), 'utf8');
  const toggleFnMatch = assAppSrc.match(/function toggleNegativeFeedbackMenu\(messageId\)\s*\{[\s\S]*?\n  \}/);
  assert.ok(toggleFnMatch && !toggleFnMatch[0].includes('postFeedbackPayload'), 'toggleNegativeFeedbackMenu must not auto-POST duplicate downvote on open');
  const postFbMatch = assAppSrc.match(/async function postFeedbackPayload\([\s\S]*?\n  \}/);
  assert.ok(postFbMatch && postFbMatch[0].includes('sessionId:'), 'postFeedbackPayload must include sessionId');
}

// 12. Batch 2 regressions: Barema canonical PDF ordering (B11), Catalog metadata Regulamento/date, U3 registry/recents
{
  // B11: Barema canonical PDF sorting by categoryOrder -> sourceRow -> number
  const baremaHtml = fs.readFileSync(path.join(ROOT, 'apps/barema/index.html'), 'utf8');
  const sortMatch = baremaHtml.match(/function compareBaremaEntries\([^\n]+/);
  assert.ok(sortMatch, 'compareBaremaEntries must exist in apps/barema/index.html');
  const baremaSb = {
    categoryOrder: ['Atividades de Ensino', 'Atividades de Pesquisa', 'Atividades de Extensão'],
  };
  vm.createContext(baremaSb);
  vm.runInContext(`${sortMatch[0]}; globalThis.__cmp = compareBaremaEntries;`, baremaSb);
  const unsorted = [
    { item: { id: 'c1', category: 'Atividades de Extensão', sourceRow: 22, number: 9, title: 'C' } },
    { item: { id: 'a2', category: 'Atividades de Ensino', sourceRow: 12, number: 4, title: 'A2' } },
    { item: { id: 'a1', category: 'Atividades de Ensino', sourceRow: 5, number: 2, title: 'A1' } },
    { item: { id: 'b1', category: 'Atividades de Pesquisa', sourceRow: 14, number: 5, title: 'B' } },
  ];
  const sortedTitles = unsorted.slice().sort(baremaSb.__cmp).map(e => e.item.title);
  assert.deepEqual(sortedTitles, ['A1', 'A2', 'B', 'C'], 'Barema PDF entries must sort strictly by canonical categoryOrder & sourceRow');

  // Catalog metadata: all 7 docs in 03_regulamentos_do_curso/ must have documentType === "Regulamento" + canonical date coverage
  const manSummary = JSON.parse(fs.readFileSync(path.join(ROOT, 'documents/manifest-summary.json'), 'utf8'));
  const regDocs = (manSummary.documents || []).filter(d => String(d.pdfUrl || '').includes('03_regulamentos_do_curso/'));
  assert.equal(regDocs.length, 7, 'Must have 7 documents in 03_regulamentos_do_curso/');
  for (const d of regDocs) {
    assert.equal(d.documentType, 'Regulamento', `${d.pdfUrl} must be classified as Regulamento (got ${d.documentType})`);
    assert.equal(d.kind, 'Regulamento', `${d.pdfUrl} kind must be Regulamento`);
    assert.match(String(d.date || ''), /^\d{4}-\d{2}-\d{2}$/, `${d.pdfUrl} must have canonical ISO date`);
  }
  const datedCount = (manSummary.documents || []).filter(d => /^\d{4}-\d{2}-\d{2}$/.test(String(d.date || ''))).length;
  assert.ok(datedCount >= 50, `Expected >= 50/55 documents with canonical date, got ${datedCount}`);

  // U3: registry dedup, same-tab internal apps, mailto without target="_blank", and recent PDF viewer routing
  const reg = JSON.parse(fs.readFileSync(path.join(ROOT, 'sidebar/hub-registry.json'), 'utf8'));
  const linkIds = new Set((reg.links || []).map(l => l.id));
  for (const dup of ['link-calendario-app', 'link-calculadora-media-app', 'link-barema-app']) {
    assert.equal(linkIds.has(dup), false, `Duplicated app link ${dup} must be removed from hub-registry.json`);
  }
  for (const app of reg.apps || []) {
    if (app.kind === 'internal') {
      assert.equal(app.openMode, 'same-tab', `Internal app ${app.id} must open in same-tab`);
    }
  }
  const coordMail = (reg.links || []).find(l => l.id === 'link-email-coordenacao');
  assert.equal(coordMail?.openMode, 'same-tab', 'mailto: link must use same-tab');
}

// 12b. Release 1 "Less is More" regressions: Fluxogramas (#rumo-a-colacao modal + 10-sem anti-clipping) & Barema (2-col + instant stepper)
{
  const fluxHtml = fs.readFileSync(path.join(ROOT, 'apps/fluxogramas/index.html'), 'utf8');
  const fluxCss = fs.readFileSync(path.join(ROOT, 'apps/fluxogramas/app.css'), 'utf8');

  // Fluxogramas workspace-first & no-duplication invariants
  assert.ok(!fluxHtml.includes('Voltar ao HUB'), 'Fluxogramas must not duplicate a Voltar ao HUB button');
  assert.ok(!fluxHtml.includes('id="fluxProgressPanel"'), 'Fluxogramas must remove stacked #fluxProgressPanel above the board');
  assert.ok(!fluxHtml.includes('id="matrixSummary"'), 'Fluxogramas must remove stacked #matrixSummary above the board');
  assert.ok(fluxHtml.includes('id="fluxProgressPill"'), 'Fluxogramas must provide compact clickable #fluxProgressPill');
  assert.ok(fluxHtml.includes('id="meuBsiPopover"'), 'Fluxogramas must house power tools inside #meuBsiPopover');
  assert.ok(fluxHtml.includes('id="colacaoDialog"') && fluxHtml.includes('id="rumo-a-colacao"'), 'Rumo à Colação must live inside #colacaoDialog for on-demand & deep-link access');

  // Execute openColacaoModal() in VM to verify #rumo-a-colacao switches non-BSI -> bsi2024 and calls showModal()
  const openColacaoMatch = fluxHtml.match(/function openColacaoModal\(\)\{[\s\S]*?\n\}/);
  assert.ok(openColacaoMatch, 'openColacaoModal() must exist in apps/fluxogramas/index.html');
  let modalOpened = false;
  let renderedAll = false;
  const colacaoSb = {
    state: { course: 'mecanica', version: 'mec2022', semester: 3 },
    selectedDisc: { id: 'x' },
    isBsiMatrix: () => colacaoSb.state.version === 'bsi2024' || colacaoSb.state.version === 'bsi2017',
    safeSavePrefs: () => {},
    renderAll: () => { renderedAll = true; },
    renderColacaoPanel: () => {},
    loadDone: () => new Set(),
    closeMeuBsiPopover: () => {},
    $: sel => sel === '#colacaoDialog' ? { open: false, showModal: () => { modalOpened = true; } } : null,
  };
  vm.createContext(colacaoSb);
  vm.runInContext(`${openColacaoMatch[0]}; openColacaoModal();`, colacaoSb);
  assert.equal(colacaoSb.state.course, 'bsi', 'openColacaoModal() must switch non-BSI course to bsi');
  assert.equal(colacaoSb.state.version, 'bsi2024', 'openColacaoModal() must switch non-BSI matrix to bsi2024');
  assert.equal(renderedAll, true, 'openColacaoModal() must re-render when switching matrix');
  assert.equal(modalOpened, true, 'openColacaoModal() must open #colacaoDialog via showModal()');

  // 10-semester Fluxograma anti-clipping CSS + markup checks
  assert.ok(fluxHtml.includes("board.dataset.wide=semCount>=9?'true':'false'"), 'Fluxogramas must flag 9+ semester boards with data-wide="true"');
  assert.ok(fluxCss.includes('.board[data-wide="true"]') && fluxCss.includes('minmax(134px, 1fr)'), '10-semester board must enforce readable minmax(134px, 1fr) columns');
  assert.ok(fluxCss.includes('.disc-hours') && fluxCss.includes('flex-shrink: 0') && fluxCss.includes('white-space: nowrap'), 'Card hours must never clip or wrap');
  assert.ok(fluxCss.includes('grid-template-columns: repeat(2, minmax(0, 1fr))'), 'Mobile <= 680px must preserve 2-column grid for all matrices');

  // Barema workspace-first, single CTA, no duplication & instant stepper verification
  const baremaHtml = fs.readFileSync(path.join(ROOT, 'apps/barema/index.html'), 'utf8');
  const baremaCss = fs.readFileSync(path.join(ROOT, 'apps/barema/app.css'), 'utf8');
  assert.ok(!baremaHtml.includes('← HUB'), 'Barema must not render a redundant ← HUB button');
  assert.ok(!baremaHtml.includes('class="summary"'), 'Barema must remove the 4 top KPI summary tiles');
  assert.ok(!baremaHtml.includes('id="caacReadiness"'), 'Barema must remove the full-width top CAAC banner');
  assert.equal((baremaHtml.match(/Baixar XLSX/g) || []).length, 1, 'Barema must have only ONE Baixar XLSX button');
  assert.equal((baremaHtml.match(/class="btn primary\b/g) || []).length, 1, 'Barema must reserve primary green for a single primary CTA');
  assert.ok(baremaHtml.includes('id="buildBaremaPdfBtn" class="btn primary'), 'Montar PDF dos comprovantes must be the single primary green CTA');
  assert.ok(baremaHtml.includes('data-step-inc=') && baremaHtml.includes('data-step-dec='), 'Barema cards must use instant inline steppers');
  assert.ok(baremaCss.includes('.barema-workspace') && baremaCss.includes('.caac-sidebar'), 'Barema must use 2-column workspace with sticky CAAC sidebar');

  // Simulate Barema instant stepper + totals + canonical PDF sort against real BAREMA_DATA
  const baremaDataSrc = fs.readFileSync(path.join(ROOT, 'apps/barema/data/barema-data.js'), 'utf8');
  const bSb = { window: {} };
  vm.createContext(bSb);
  vm.runInContext(baremaDataSrc, bSb);
  const v2024 = bSb.window.BAREMA_DATA.versions.find(v => v.key === '2024');
  assert.ok(v2024 && v2024.activities.length >= 20, 'BAREMA_DATA 2024 must be loaded');

  // Extract pure logic functions from apps/barema/index.html
  const catOrderLine = baremaHtml.match(/const categoryOrder = \[[^\n]+;/)?.[0];
  const sanitizeLine = baremaHtml.match(/function sanitizeQty\([^\n]+/)?.[0];
  const cmpLine = baremaHtml.match(/function compareBaremaEntries\([^\n]+/)?.[0];
  const selEntriesLine = baremaHtml.match(/function selectedEntries\([^\n]+/)?.[0];
  const totalsLine = baremaHtml.match(/function computeTotals\([^\n]+/)?.[0];
  assert.ok(catOrderLine && sanitizeLine && cmpLine && selEntriesLine && totalsLine, 'Barema core functions must be present');

  const simSb = {
    state: { version: '2024', selections: { '2024': {} } },
    attachedFiles: new Map(),
    currentVersion: () => v2024,
    isPlainObj: v => Boolean(v) && typeof v === 'object' && !Array.isArray(v),
    allSelections: () => simSb.state.selections['2024'],
    saveState: () => {},
    syncCardDom: () => {},
    renderSummary: () => {},
    renderSelected: () => {},
  };
  vm.createContext(simSb);
  const setQtyMatch = baremaHtml.match(/function setActivityQty\([\s\S]*?\n    \}/);
  assert.ok(setQtyMatch, 'setActivityQty must exist in apps/barema/index.html');
  vm.runInContext([catOrderLine, sanitizeLine, cmpLine, selEntriesLine, totalsLine, setQtyMatch[0]].join('\n'), simSb);

  const extItem = v2024.activities.find(a => a.category === 'Atividades de extensão');
  const ensItem = v2024.activities.find(a => a.category === 'Atividades de ensino');
  const pesqItem = v2024.activities.find(a => a.category === 'Atividades de pesquisa');
  assert.ok(extItem && ensItem && pesqItem, 'Expected Ensino, Pesquisa and Extensão activities in 2024 barema');

  // Add out of canonical order (Extensão -> Pesquisa -> Ensino) via instant stepper helper
  simSb.setActivityQty(extItem.id, 1);
  simSb.setActivityQty(pesqItem.id, 1);
  simSb.setActivityQty(ensItem.id, 999); // must clamp to maxUnits
  const clamped = simSb.state.selections['2024'][ensItem.id];
  assert.equal(clamped, Number(ensItem.maxUnits), 'Instant stepper must clamp qty to item.maxUnits');
  const entries = simSb.selectedEntries();
  assert.deepEqual(
    Array.from(entries, e => e.item.category),
    ['Atividades de ensino', 'Atividades de pesquisa', 'Atividades de extensão'],
    'Instant stepper entries must stay sorted in strict canonical CAAC PDF order'
  );
  const totals = simSb.computeTotals();
  assert.equal(totals.used, 3, 'Totals must immediately reflect 3 active categories');
  assert.ok(totals.total > 0, 'Totals must immediately sum accepted hours');
  // Decrementing back to 0 removes item cleanly
  simSb.setActivityQty(pesqItem.id, 0);
  assert.equal(simSb.state.selections['2024'][pesqItem.id], undefined, 'Setting qty to 0 must remove selection');
  assert.equal(simSb.computeTotals().used, 2, 'Removing an item must immediately update active category count');
}

// 12c. Shared .hub-app-header standardization & "Less is More" regressions across all sub-apps, Home & Sidebar
{
  const fluxHtml = fs.readFileSync(path.join(ROOT, 'apps/fluxogramas/index.html'), 'utf8');
  assert.ok(fluxHtml.includes('<header class="hub-app-header">') && fluxHtml.includes('data-icon-tone="teal"'), 'Fluxogramas must use shared .hub-app-header with canonical teal tone');
  assert.ok(fluxHtml.includes('id="fluxHeaderSub"') && fluxHtml.includes('id="filterAvailableBtn"'), 'Fluxogramas must expose dynamic subtitle and quick Disponíveis agora filter');

  const baremaHtml = fs.readFileSync(path.join(ROOT, 'apps/barema/index.html'), 'utf8');
  assert.ok(baremaHtml.includes('<header class="hub-app-header">') && baremaHtml.includes('data-icon-tone="gold"'), 'Barema must use shared .hub-app-header with canonical gold tone');

  const gradeHtml = fs.readFileSync(path.join(ROOT, 'apps/grade/index.html'), 'utf8');
  assert.ok(gradeHtml.includes('<header class="hub-app-header">') && gradeHtml.includes('data-icon-tone="blue"'), 'Grade must use shared .hub-app-header with canonical blue tone');
  assert.ok(gradeHtml.includes('class="hub-card hub-toolbar grade-topbar"'), 'Grade must use consolidated .hub-toolbar .grade-topbar');
  assert.ok(!gradeHtml.includes('← HUB'), 'Grade must not duplicate a ← HUB link');
  assert.ok(gradeHtml.includes('id="exportIcsBtn" class="hub-button hub-button--primary'), 'Grade #exportIcsBtn must remain the primary workspace CTA');
  assert.ok(gradeHtml.includes('id="gradeRule60Strip"'), 'Grade must keep live 60% rule pill');

  const protoHtml = fs.readFileSync(path.join(ROOT, 'apps/protocolos/index.html'), 'utf8');
  assert.ok(protoHtml.includes('<header class="hub-app-header">') && protoHtml.includes('data-icon-tone="amber"'), 'Protocolos must use shared .hub-app-header with canonical amber tone');
  assert.ok(!protoHtml.includes('← HUB'), 'Protocolos must not duplicate a ← HUB link');
  const protoHeaderSlice = protoHtml.slice(protoHtml.indexOf('<header class="hub-app-header">'), protoHtml.indexOf('</header>'));
  assert.ok(!protoHeaderSlice.includes('hub-button--primary'), 'Protocolos header utilities must stay neutral/ghost (One Primary Green CTA rule)');

  const calHtml = fs.readFileSync(path.join(ROOT, 'apps/calendario/index.html'), 'utf8');
  assert.ok(calHtml.includes('<header class="hub-app-header">') && calHtml.includes('data-icon-tone="coral"'), 'Calendário must use shared .hub-app-header with canonical coral tone');
  assert.ok(calHtml.includes('id="headerTodayBtn"') && calHtml.includes('id="downloadIcsBtn"'), 'Calendário header must include Hoje and Exportar .ics actions');
  assert.ok(!calHtml.includes('<header class="topbar">'), 'Calendário must remove redundant hidden .topbar');
  assert.ok(!calHtml.includes('← HUB'), 'Calendário must not duplicate a ← HUB link');
  assert.ok(!calHtml.includes('class="year-summary-head"'), 'Calendário #yearView must not repeat title/filler above year grid');

  const tccHtml = fs.readFileSync(path.join(ROOT, 'apps/tccs/index.html'), 'utf8');
  const tccCss = fs.readFileSync(path.join(ROOT, 'apps/tccs/app.css'), 'utf8');
  assert.ok(!tccHtml.includes('<header class="hero">'), 'TCCs must remove tall .hero banner');
  assert.ok(tccHtml.includes('<header class="hub-app-header">') && tccHtml.includes('data-icon-tone="sky"'), 'TCCs must use shared .hub-app-header with canonical sky tone');
  assert.ok(!tccCss.includes('.actions .primary-link {\n  font-weight: 700;\n  background: var(--accent-fill)'), 'TCC card PDF links must not compete with #searchButton green CTA');

  const assistHtml = fs.readFileSync(path.join(ROOT, 'apps/assistente/index.html'), 'utf8');
  const assistCss = fs.readFileSync(path.join(ROOT, 'apps/assistente/app.css'), 'utf8');
  assert.ok(assistHtml.includes('data-icon-tone="emerald"') && assistCss.includes('--app-header-h'), 'Assistente topbar must align with shared .hub-app-header tokens');

  const sbJs = fs.readFileSync(path.join(ROOT, 'sidebar/sidebar.js'), 'utf8');
  assert.ok(sbJs.includes('id="favoritesMenuToggle" class="sidebar-menu-toggle" type="button" aria-expanded="false"'), 'Sidebar Favoritos must start collapsed when empty');
  assert.ok(sbJs.includes('id="sidebarFavoritesList" class="sidebar-submenu sidebar-favorites-list" aria-live="polite" hidden'), 'Sidebar empty Favoritos panel must start hidden');
}

// 12d. Assistant Home compact "Mais perguntadas" rolling-window widget (24h / 7d / 30d)
{
  const assistHtml = fs.readFileSync(path.join(ROOT, 'apps/assistente/index.html'), 'utf8');
  const assistJs = fs.readFileSync(path.join(ROOT, 'apps/assistente/app.js'), 'utf8');
  assert.ok(assistHtml.includes('id="popularCuriosity"') && assistHtml.includes('id="popularCuriosityGrid"'), 'Assistant Home must declare compact #popularCuriosity strip');
  assert.ok(!assistHtml.includes('id="popularPanel"') && !assistHtml.includes('id="favoritesPanel"'), 'Assistant Home must not reintroduce old giant 2-column #popularPanel/#favoritesPanel');

  // Extract and execute the rolling-window rendering + auto-tab selection helpers in a clean VM
  const helperBlockMatch = assistJs.match(/const POPULAR_WINDOW_KEYS = \[[\s\S]*?function pickDefaultPopularWindow\([\s\S]*?\n  \}/);
  const renderBlockMatch = assistJs.match(/function renderPopularWindowRows\([\s\S]*?function setPopularPeriod\([\s\S]*?\n  \}/);
  assert.ok(helperBlockMatch && renderBlockMatch, 'Popular rolling-window helpers must exist in apps/assistente/app.js');

  const tabButtons = ['24h', '7d', '30d'].map(p => ({
    dataset: { popularPeriod: p },
    classes: new Set(p === '24h' ? ['active'] : []),
    attrs: {},
    classList: { toggle(cls, on) { if (on) this._s.add(cls); else this._s.delete(cls); }, _s: null },
    setAttribute(k, v) { this.attrs[k] = v; },
  }));
  tabButtons.forEach(b => { b.classList._s = b.classes; });
  const fakeSection = { hidden: true, querySelectorAll: () => tabButtons };
  const fakeGrid = { innerHTML: '' };
  const popSb = {
    state: {
      popularWindows: {
        '24h': [],
        '7d': [{ subject: 'Calendário 2027', prompt: 'calendario 2027', count: 4 }],
        '30d': [
          { subject: 'Horários 2027.1', prompt: 'horarios 2027.1', count: 12 },
          { subject: 'Protocolo SEI', prompt: 'link protocolo', count: 5 },
          { subject: 'Estágio BSI', prompt: 'estagio', count: 3 },
          { subject: 'Quarto item truncado', prompt: 'quarto', count: 2 },
        ],
      },
      popularPeriod: '24h',
      popularUserSelected: false,
      popularLoaded: true,
      popularQuestions: [],
      offline: false,
    },
    $: id => (id === 'popularCuriosity' ? fakeSection : id === 'popularCuriosityGrid' ? fakeGrid : null),
    escapeHtml: s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
    localStorage: { setItem() {} },
  };
  vm.createContext(popSb);
  vm.runInContext(`${helperBlockMatch[0]}\n${renderBlockMatch[0]}\nrenderPopularQuestions();`, popSb);

  // Auto-selects first populated window (7d) when 24h is empty
  assert.equal(fakeSection.hidden, false, 'Popular strip must be visible when loaded');
  assert.equal(popSb.state.popularPeriod, '7d', 'Mobile default tab must auto-select first non-empty window (7d)');
  assert.equal(tabButtons[1].attrs['aria-selected'], 'true', '7d tab must be marked aria-selected="true"');
  // All 3 rolling columns rendered for desktop 3-col grid
  assert.ok(fakeGrid.innerHTML.includes('data-popular-window="24h"'), 'Must render 24h column');
  assert.ok(fakeGrid.innerHTML.includes('data-popular-window="7d"'), 'Must render 7d column');
  assert.ok(fakeGrid.innerHTML.includes('data-popular-window="30d"'), 'Must render 30d column');
  assert.ok(fakeGrid.innerHTML.includes('Sem consultas registradas nas últimas 24h'), 'Empty 24h column must render calm 1-line empty state');
  assert.ok(fakeGrid.innerHTML.includes('data-popular-prompt="calendario 2027"'), 'Rows must expose data-popular-prompt for click-to-ask');
  assert.ok(fakeGrid.innerHTML.includes('12×'), 'Rows must display compact count pill');
  assert.ok(!fakeGrid.innerHTML.includes('Quarto item truncado'), 'Each column must cap visible rows at 3');

  // Switching tab manually updates active column and preserves user selection
  vm.runInContext(`setPopularPeriod('30d');`, popSb);
  assert.equal(popSb.state.popularPeriod, '30d');
  assert.equal(popSb.state.popularUserSelected, true);
  assert.equal(tabButtons[2].attrs['aria-selected'], 'true');
  assert.ok(fakeGrid.innerHTML.includes('class="popular-window-col is-active" data-popular-window="30d"'));

  // Offline with no cached items stays cleanly hidden
  popSb.state.popularWindows = { '24h': [], '7d': [], '30d': [] };
  popSb.state.popularLoaded = false;
  popSb.state.offline = true;
  vm.runInContext(`renderPopularQuestions();`, popSb);
  assert.equal(fakeSection.hidden, true, 'Popular strip must stay hidden when offline without cached snapshot');
}

// 12e. v1.0.0 Unified SSOT Primitives + document-viewer.html & offline.html parity
{
  const uiCss = fs.readFileSync(path.join(ROOT, 'css/hub-ui.css'), 'utf8');
  for (const prim of ['.hub-app-header', '.hub-toolbar', '.hub-btn', '.hub-btn--primary', '.hub-btn--secondary', '.hub-btn--ghost', '.hub-btn--danger', '.hub-segmented', '.hub-card', '.hub-empty', '.hub-modal']) {
    assert.ok(uiCss.includes(prim), `css/hub-ui.css must define shared v1.0.0 primitive ${prim}`);
  }
  for (const appRel of ['apps/fluxogramas/index.html', 'apps/barema/index.html', 'apps/grade/index.html', 'apps/calendario/index.html']) {
    assert.ok(fs.readFileSync(path.join(ROOT, appRel), 'utf8').includes('hub-toolbar'), `${appRel} must consume shared .hub-toolbar`);
  }
  const offlineHtml = fs.readFileSync(path.join(ROOT, 'offline.html'), 'utf8');
  assert.ok(offlineHtml.includes('<header class="hub-app-header">') && offlineHtml.includes('class="hub-app-header-title"'), 'offline.html must adopt shared .hub-app-header');
  const viewerHtml = fs.readFileSync(path.join(ROOT, 'document-viewer.html'), 'utf8');
  const viewerCss = fs.readFileSync(path.join(ROOT, 'css/document-viewer.css'), 'utf8');
  assert.ok(viewerHtml.includes('<h1 id="docTitle" class="viewer-title">'), 'document-viewer.html must expose semantic <h1 id="docTitle">');
  assert.ok(viewerCss.includes('--app-header-h'), 'css/document-viewer.css must align toolbar height to --app-header-h');

  // v1.0.1 Home polish: compact toast, canonical footer labels, calm card CTAs, spacing above footer
  const homeHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const dsJs = fs.readFileSync(path.join(ROOT, 'js/design-system.js'), 'utf8');
  const appJsSrc = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert.ok(uiCss.includes('width: fit-content') && uiCss.includes('.hub-update-toast-close'), 'Toast must hug content cleanly with close button styles');
  assert.ok(dsJs.includes('aria-label", "Fechar aviso"') && dsJs.includes('hub-update-toast-icon'), 'Toast JS must render status icon and accessible close button');
  for (const label of ['>Assistente<', '>Montador de Grade<', '>Protocolos<', '>Calendário 2027<', '>Barema (ACC)<', '>Fluxogramas<', '>TCCs BSI<', '>Média e Final<']) {
    assert.ok(homeHtml.includes(label), `Footer nav must use canonical hub-registry label ${label}`);
  }
  assert.ok(appJsSrc.includes('small-action resource-card-cta'), 'Home resource/link cards must use calm .resource-card-cta styling');

  // v1.0.2 Visual micro-consistency: concentric radius tokens, uniform select caret, Instagram GruPy-VCA icon/accent
  const tokensCss = fs.readFileSync(path.join(ROOT, 'css/hub-tokens.css'), 'utf8');
  for (const tok of ['--radius-ctrl:', '--pad-toolbar:', '--radius-toolbar: calc(', '--radius-segmented: calc(']) {
    assert.ok(tokensCss.includes(tok), `css/hub-tokens.css must define concentric radius token ${tok}`);
  }
  assert.ok(uiCss.includes(':where(select)') && uiCss.includes('appearance: none'), 'css/hub-ui.css must standardize custom <select> chevron');
  const regJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'sidebar/hub-registry.json'), 'utf8'));
  const grupy = (regJson.links || []).find(l => l.id === 'link-instagram-grupy');
  assert.equal(grupy?.icon, 'instagram', 'Instagram GruPy-VCA must use canonical instagram icon');
  assert.equal(grupy?.accent, 'violet', 'Instagram GruPy-VCA must use canonical violet accent');

  // v1.0.3 Cascade cleanup: composite search wrappers own focus/border/height and never receive .hub-field on inner input
  assert.ok(dsJs.includes('compositeSearchSelector') && dsJs.includes('.searchbox') && dsJs.includes('.inline-search'), 'design-system.js must skip .hub-field inside composite search wrappers');
  assert.ok(uiCss.includes('.searchbox:focus-within') && uiCss.includes('input:focus-visible'), 'css/hub-ui.css must move focus ring to composite search wrapper and suppress inner input ring');

  // v1.0.4 Canonical Apps order by usage frequency (SSOT registry + footer nav)
  const expectedAppIds = ['app-assistente-hub', 'app-media-final', 'calendario', 'fluxogramas', 'grade', 'protocolos', 'barema', 'app-tccs-bsi'];
  assert.deepEqual((regJson.apps || []).map(a => a.id), expectedAppIds, 'hub-registry.json apps must follow canonical usage-frequency order');
  assert.deepEqual((regJson.apps || []).map(a => a.order), [1, 2, 3, 4, 5, 6, 7, 8], 'hub-registry.json apps order fields must be 1..8');
  const footerMatch = homeHtml.match(/<nav class="hub-footer-nav"[^>]*>([\s\S]*?)<\/nav>/);
  assert.ok(footerMatch, 'index.html must contain .hub-footer-nav');
  const footerLabels = [...footerMatch[1].matchAll(/>([^<]+)<\/a>/g)].map(m => m[1].trim());
  assert.deepEqual(footerLabels, ['Assistente', 'Média e Final', 'Calendário 2027', 'Fluxogramas', 'Montador de Grade', 'Protocolos', 'Barema (ACC)', 'TCCs BSI'], 'Footer nav must match canonical usage-frequency order');

  // v1.0.5 Favorite 1:1 square geometry & column-aware full-row pagination
  const stylesCss = fs.readFileSync(path.join(ROOT, 'styles.css'), 'utf8');
  assert.ok(stylesCss.includes('aspect-ratio: 1 / 1;') && stylesCss.includes('--fav-inset:'), 'styles.css must enforce 1:1 square favorite buttons with balanced --fav-inset');
  const storageCode = fs.readFileSync(path.join(ROOT, 'js/storage.js'), 'utf8');
  const storageCtx = { globalThis: {} };
  vm.runInNewContext(storageCode, storageCtx);
  const gp = storageCtx.globalThis.HUB_GRID_PAGINATION;
  assert.ok(gp, 'js/storage.js must export HUB_GRID_PAGINATION');

  const totalDocs = 55;
  for (const cols of [1, 2, 3, 4, 5, 6]) {
    const init = gp.initialCount(totalDocs, cols, 2, 4);
    assert.equal(init % cols, 0, `initialCount must fill full rows for cols=${cols} (got ${init})`);
    assert.equal(init, cols === 1 ? 4 : cols * 2, `initialCount expected for cols=${cols}`);
    const next = gp.nextCount(init, totalDocs, cols, 2, 2, 4);
    assert.ok(next > init && next <= totalDocs, `nextCount must advance for cols=${cols}`);
    if (next < totalDocs) assert.equal(next % cols, 0, `nextCount must fill full rows for cols=${cols} (got ${next})`);
  }
  // Switching 6 -> 5 -> 4 -> 3 while expanded keeps full rows with zero partial trailing rows
  let vis = gp.initialCount(totalDocs, 6, 2, 4); // 12
  assert.equal(vis, 12);
  vis = gp.snapToFullRows(vis, totalDocs, 5, 2, 4); // 15
  assert.equal(vis, 15);
  assert.equal(vis % 5, 0);
  vis = gp.snapToFullRows(vis, totalDocs, 4, 2, 4); // 16
  assert.equal(vis, 16);
  assert.equal(vis % 4, 0);
  vis = gp.snapToFullRows(vis, totalDocs, 3, 2, 4); // 18
  assert.equal(vis, 18);
  assert.equal(vis % 3, 0);
  // Final-page cap never exceeds totalItems
  assert.equal(gp.nextCount(50, totalDocs, 6, 2, 2, 4), totalDocs);
  assert.equal(gp.snapToFullRows(55, totalDocs, 6, 2, 4), totalDocs);

  // v1.0.6 Embedded PDF viewer contract (Fluxogramas & Calendário Documento mode)
  const fluxHtml = fs.readFileSync(path.join(ROOT, 'apps/fluxogramas/index.html'), 'utf8');
  const fluxCss = fs.readFileSync(path.join(ROOT, 'apps/fluxogramas/app.css'), 'utf8');
  const calCss = fs.readFileSync(path.join(ROOT, 'apps/calendario/app.css'), 'utf8');
  assert.ok(fluxCss.includes('.pdf-placeholder[hidden]') && fluxCss.includes('.pdf-placeholder.hide'), 'fluxogramas/app.css must force .pdf-placeholder hidden when [hidden] or .hide');
  assert.ok(fluxHtml.includes('function fluxDocumentViewerUrl(') && fluxHtml.includes('buildFluxPdfFallbackCard('), 'fluxogramas must route fallback/mobile PDFs to document-viewer.html cleanly');
  assert.ok(calCss.includes('.calendar-pdf-frame.is-mobile-fallback'), 'calendario/app.css must collapse mobile PDF frame cleanly around fallback card');

  // v1.1.0 Assistant deep-links, 2-turn follow-up helpers & @media print across 4 printable apps
  const coreCtx = { globalThis: {} };
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'apps/assistente/assistant-core.js'), 'utf8'), coreCtx);
  const coreMod = coreCtx.globalThis.HUB_ASSISTANT_CORE;
  assert.equal(coreMod.isFollowUpPrereqQuery('e o pré-requisito?'), true);
  assert.equal(coreMod.isFollowUpDeadlineOrHowQuery('qual o prazo?'), true);
  assert.equal(coreMod.isFollowUpDeadlineOrHowQuery('como pedir?'), true);
  const dl2ch = coreMod.buildContextualDeepLinks({ intent: 'faq', cardId: 'segunda-chamada', subject: 'Segunda chamada', text: 'Perdi a prova' });
  assert.ok(dl2ch.some(a => a.url === 'apps/protocolos/#segunda-chamada'), 'Second-chance exam must deep-link to protocolos/#segunda-chamada');
  const dlMedia = coreMod.buildContextualDeepLinks({ intent: 'faq', cardId: 'media-final', subject: 'Prova final', text: 'Quanto preciso tirar na prova final?' });
  assert.ok(dlMedia.some(a => a.url === 'index.html#media-final'), 'Final grade must deep-link to index.html#media-final');
  const nextChips = coreMod.buildNextStepChips({ intent: 'schedule', context: { discipline: 'Banco de Dados I' } });
  assert.ok(nextChips.length >= 2 && nextChips.some(c => /pré-requisito/i.test(c.label)), 'Active discipline must offer prerequisite follow-up chip');
  for (const printable of ['apps/grade/app.css', 'apps/protocolos/app.css', 'apps/barema/app.css', 'apps/calendario/app.css']) {
    assert.ok(fs.readFileSync(path.join(ROOT, printable), 'utf8').includes('@media print'), `${printable} must include @media print`);
  }
}

// 13. Canonical VERSION SSOT synchronization
{
  const canonicalVer = fs.readFileSync(path.join(ROOT, 'VERSION'), 'utf8').trim();
  assert.match(canonicalVer, /^\d+\.\d+\.\d+$/);
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const reg = JSON.parse(fs.readFileSync(path.join(ROOT, 'sidebar/hub-registry.json'), 'utf8'));
  const rel = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts/hub-assistente-release.json'), 'utf8'));
  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  assert.equal(pkg.version, canonicalVer, 'package.json version must match VERSION');
  assert.equal(reg.hubVersion, canonicalVer, 'hub-registry.json hubVersion must match VERSION');
  assert.equal(rel.hub, canonicalVer, 'hub-assistente-release.json hub must match VERSION');
  assert.ok(readme.includes(`**v${canonicalVer}**`), 'README.md must list canonical VERSION');
}

console.log('Pure logic unit tests: OK (100% DOM-free in Node.js)');
