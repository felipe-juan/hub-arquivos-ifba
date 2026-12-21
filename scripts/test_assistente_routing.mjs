#!/usr/bin/env node
/**
 * Automated routing & trigger-collision regression suite for Assistente do HUB.
 * Verifies realistic and ambiguous student queries against:
 *   1. Frontend offline engine (apps/assistente/app.js + offline-academic.json)
 *   2. Cloudflare Worker bundle (when --worker-bundle <path> is supplied)
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { pathToFileURL } from 'node:url';

const args = process.argv.slice(2);
let rootDir = process.cwd();
let workerBundlePath = '';
let requireWorker = false;

for (let i = 0; i < args.length; i += 1) {
  if (args[i] === '--root' && args[i + 1]) {
    rootDir = path.resolve(args[++i]);
  } else if (args[i] === '--worker-bundle' && args[i + 1]) {
    workerBundlePath = path.resolve(args[++i]);
  } else if (args[i] === '--require-worker') {
    requireWorker = true;
  }
}

const CASES = [
  // 1. Sábado schedules vs. Sábados letivos vs. Guarda Religiosa
  {
    q: 'aula sábado',
    intent: 'schedule',
    cardId: 'schedule-day',
    mustInclude: ['sábado', 'Sala não informada'],
    mustNotInclude: ['guarda religiosa', 'IN PROEN', 'prestação alternativa']
  },
  {
    q: 'quais aulas sábado',
    intent: 'schedule',
    cardId: 'schedule-day',
    mustInclude: ['Estruturas de Dados'],
    mustNotInclude: ['guarda religiosa', 'IN PROEN']
  },
  {
    q: 'quais aulas tem sabado',
    intent: 'schedule',
    cardId: 'schedule-day',
    mustInclude: ['Computador, Ética e Sociedade'],
    mustNotInclude: ['guarda religiosa', 'IN PROEN']
  },
  {
    q: 'horário sábado',
    intent: 'schedule',
    cardId: 'schedule-day',
    mustInclude: ['sábado'],
    mustNotInclude: ['guarda religiosa', 'IN PROEN']
  },
  {
    q: 'tem aula sabado?',
    intent: 'schedule',
    cardId: 'schedule-day',
    mustInclude: ['sábado'],
    mustNotInclude: ['guarda religiosa', 'IN PROEN']
  },
  {
    q: 'sabados letivos 2027',
    intent: 'calendar',
    cardId: 'calendar-sabados',
    mustInclude: ['sábados letivos'],
    mustNotInclude: ['IN PROEN', 'prestação alternativa']
  },
  {
    q: 'posso faltar sábado por religião',
    intent: 'faq',
    cardId: 'guarda-religiosa',
    mustInclude: ['08/03/2027', '16/08/2027']
  },
  {
    q: 'guarda religiosa',
    intent: 'faq',
    cardId: 'guarda-religiosa',
    mustInclude: ['IN PROEN', '13.796/2019']
  },
  {
    q: 'sou adventista e nao posso ir sabado',
    intent: 'faq',
    cardId: 'guarda-religiosa',
    mustInclude: ['prestação alternativa']
  },
  {
    q: 'falta por motivo religioso',
    intent: 'faq',
    cardId: 'guarda-religiosa',
    mustInclude: ['08/03/2027']
  },

  // 2. Matrícula vs. Renovação vs. Reajuste vs. Quebra de pré-requisito vs. Trancamento vs. Reintegração
  {
    q: 'quando é a matrícula 2027',
    intent: 'calendar',
    cardId: 'calendar-matriculas',
    mustInclude: ['15/02']
  },
  {
    q: 'renovação de matrícula 2027',
    intent: 'calendar',
    cardId: 'calendar-matriculas',
    mustInclude: ['26/07']
  },
  {
    q: 'datas de reajuste 2027',
    intent: 'calendar',
    cardId: 'calendar-matriculas',
    mustInclude: ['22/02']
  },
  {
    q: 'Como funciona matrícula, reajuste e quebra de pré-requisito?',
    intent: 'faq',
    cardId: 'matricula-reajuste',
    mustInclude: ['csi.vdc@ifba.edu.br']
  },
  {
    q: 'como pedir quebra de pré-requisito',
    intent: 'faq',
    cardId: 'matricula-reajuste',
    mustInclude: ['pré-requisito']
  },
  {
    q: 'quero trancar materia',
    intent: 'calendar',
    cardId: 'calendar-trancamento',
    mustInclude: ['31/03/2027', '08/09/2027']
  },
  {
    q: 'quero trancar cálculo',
    intent: 'calendar',
    cardId: 'calendar-trancamento',
    mustInclude: ['31/03/2027'],
    mustNotInclude: ['MATV01']
  },
  {
    q: 'prazo de reintegração de curso',
    intent: 'calendar',
    cardId: 'calendar-trancamento',
    mustInclude: ['18/06/2027', '26/11/2027']
  },

  // 3. Prova final vs. Segunda chamada vs. Revisão vs. Média vs. Frequência vs. Atestado
  {
    q: 'quando sao as provas finais 2027',
    intent: 'calendar',
    cardId: 'calendar-provas-finais',
    mustInclude: ['15/07', '16/12']
  },
  {
    q: 'nota pra passar na final',
    intent: 'faq',
    cardId: 'notas-prova-final-frequencia',
    mustInclude: ['MP ≥ 7,0']
  },
  {
    q: 'Quanto preciso tirar na final?',
    intent: 'faq',
    cardId: 'notas-prova-final-frequencia',
    mustInclude: ['MF = (2 × MP + PF) / 3']
  },
  {
    q: 'perdi a prova posso fazer segunda chamada',
    intent: 'faq',
    cardId: 'segunda-chamada-atestado',
    mustInclude: ['2 dias úteis'],
    mustNotInclude: ['guarda religiosa']
  },
  {
    q: 'faltei a prova de calculo posso fazer segunda chamada?',
    intent: 'faq',
    cardId: 'segunda-chamada-atestado',
    mustInclude: ['Art. 114'],
    mustNotInclude: ['MATV01']
  },
  {
    q: 'como pedir revisao de prova',
    intent: 'faq',
    cardId: 'segunda-chamada-atestado',
    mustInclude: ['48 horas']
  },
  {
    q: 'limite de faltas reprovacao',
    intent: 'faq',
    cardId: 'notas-prova-final-frequencia',
    mustInclude: ['75%']
  },
  {
    q: 'atestado medico abona falta?',
    intent: 'faq',
    cardId: 'segunda-chamada-atestado',
    mustInclude: ['75%']
  },

  // 4. TCC regras/prazos vs. Buscar TCCs publicados (RI-IFBA) vs. Horário de TCC
  {
    q: 'ver tccs publicados',
    intent: 'faq',
    cardId: 'tccs-publicados-ri',
    mustInclude: ['RI-IFBA']
  },
  {
    q: 'buscar tcc sobre inteligencia artificial',
    intent: 'faq',
    cardId: 'tccs-publicados-ri',
    mustInclude: ['RI-IFBA'],
    mustNotInclude: ['SISV68']
  },
  {
    q: 'Como funciona TCC I, TCC II e prazos?',
    intent: 'faq',
    cardId: 'tcc-pfc',
    mustInclude: ['SUP42', 'SISV34', 'SISV35']
  },
  {
    q: 'regras do tcc',
    intent: 'faq',
    cardId: 'tcc-pfc',
    mustInclude: ['TCC I', 'TCC II']
  },
  {
    q: 'prazo de notas do tcc 2027',
    intent: 'calendar',
    cardId: 'calendar-provas-finais',
    mustInclude: ['12/02/2027', '23/08/2027', '04/02/2028']
  },
  {
    q: 'horário de TCC I',
    intent: 'schedule',
    cardId: 'schedule-discipline',
    mustInclude: ['SUP42', 'SISV34']
  },
  {
    q: 'horário de SUP42',
    intent: 'schedule',
    cardId: 'schedule-discipline',
    mustInclude: ['SUP42']
  },

  // 5. Estágio vs. Barema / Atividades Complementares
  {
    q: 'Como funciona o estágio supervisionado e o CAENS?',
    intent: 'faq',
    cardId: 'estagio-caens',
    mustInclude: ['60%', 'CAENS']
  },
  {
    q: 'estagio conta como hora complementar no barema?',
    intent: 'faq',
    cardId: 'barema-atividades-complementares',
    mustInclude: ['110 horas']
  },
  {
    q: 'barema de atividades complementares',
    intent: 'faq',
    cardId: 'barema-atividades-complementares',
    mustInclude: ['110 horas']
  },
  {
    q: 'quantas horas complementares preciso',
    intent: 'faq',
    cardId: 'barema-atividades-complementares',
    mustInclude: ['110 horas']
  },
  {
    q: 'horário de Estágio Supervisionado',
    intent: 'schedule',
    cardId: 'schedule-discipline',
    mustInclude: ['SISV80']
  },

  // 6. Calendário / férias / recessos / colação vs. Horários
  {
    q: 'quando volta as aulas',
    intent: 'calendar',
    cardId: 'calendar-geral',
    mustInclude: ['01/03/2027']
  },
  {
    q: 'quando comecam as ferias 2027',
    intent: 'calendar',
    cardId: 'calendar-recessos',
    mustInclude: ['04/01']
  },
  {
    q: 'quais feriados 2027',
    intent: 'calendar',
    cardId: 'calendar-feriados',
    mustInclude: ['02/07']
  },
  {
    q: 'colação de grau 2027',
    intent: 'calendar',
    cardId: 'calendar-colacao',
    mustInclude: ['23/04/2027', '01/10/2027']
  },
  {
    q: 'horario do 3o semestre',
    intent: 'schedule',
    cardId: 'schedule-semester',
    mustInclude: ['3º semestre']
  },
  {
    q: 'aulas de segunda feira',
    intent: 'schedule',
    cardId: 'schedule-day',
    mustInclude: ['segunda-feira']
  },

  // 7. Contato de professor vs. Coordenação / CORES / DASI / Secretaria / Protocolo + extras
  {
    q: 'email do prof leonardo',
    intent: 'professor',
    cardId: 'professor',
    mustInclude: ['leonardobcampos@ifba.edu.br']
  },
  {
    q: 'email da coordenacao',
    intent: 'faq',
    cardId: 'protocolo-setores',
    mustInclude: ['csi.vdc@ifba.edu.br']
  },
  {
    q: 'contato da cores',
    intent: 'faq',
    cardId: 'protocolo-setores',
    mustInclude: ['CORES']
  },
  {
    q: 'instagram do dasi',
    intent: 'faq',
    cardId: 'protocolo-setores',
    mustInclude: ['@dasi.ifba']
  },
  {
    q: 'quem e o coordenador do curso',
    intent: 'faq',
    cardId: 'protocolo-setores',
    mustInclude: ['Cláudio Rodolfo']
  },
  {
    q: 'Quero consultar salas e horários 2027.1',
    intent: 'schedule',
    cardId: 'horarios-visao-geral',
    mustInclude: ['Prévia (16/12/2026)']
  },
  {
    q: 'horário de Optativa A',
    intent: 'schedule',
    cardId: 'schedule-discipline',
    mustInclude: ['Optativa A']
  },
  {
    q: 'como funciona ACEX / extensão?',
    intent: 'faq',
    cardId: 'acex-extensao',
    mustInclude: ['comunidade externa']
  },
  {
    q: 'nao consigo entrar no suap',
    intent: 'faq',
    cardId: 'suap-acessos',
    mustInclude: ['suap.ifba.edu.br']
  },
  {
    q: 'como passar em calculo',
    intent: 'humor',
    cardId: 'calculo-humor',
    mustInclude: ['Depende da sua religião'],
    mustNotInclude: ['MATV01']
  },
  {
    q: 'auxílio',
    intent: 'assistance',
    cardId: 'auxilios-paae',
    mustInclude: ['PAAE']
  },
  {
    q: 'biblioteca pergamum',
    intent: 'faq',
    cardId: 'biblioteca-pergamum',
    mustInclude: ['Pergamum']
  },
  {
    q: 'Me mostre o calendário acadêmico',
    intent: 'calendar',
    cardId: 'calendar-geral',
    mustInclude: ['01/03/2027', '09/08/2027']
  },
  {
    q: 'Onde abrir protocolo e contatos dos setores?',
    intent: 'faq',
    cardId: 'protocolo-setores',
    mustInclude: ['CORES', 'csi.vdc@ifba.edu.br']
  },
  {
    q: 'Onde ver fluxograma, optativas, migração e equivalência?',
    intent: 'faq',
    cardId: 'matriz-optativas-migracao',
    mustInclude: ['PPC 2024']
  },
  {
    q: 'Como emitir declaração no SUAP e resolver acesso?',
    intent: 'faq',
    cardId: 'suap-acessos',
    mustInclude: ['suap.ifba.edu.br']
  },
  {
    q: 'Abra o barema',
    intent: 'faq',
    cardId: 'barema-atividades-complementares',
    mustInclude: ['Barema']
  }
];

function loadFrontendEngine(root) {
  const appPath = path.join(root, 'apps', 'assistente', 'app.js');
  const academicPath = path.join(root, 'apps', 'assistente', 'offline-academic.json');
  const catalogPath = path.join(root, 'apps', 'assistente', 'offline-data.json');
  const src = fs.readFileSync(appPath, 'utf8');
  const academic = JSON.parse(fs.readFileSync(academicPath, 'utf8'));
  const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));

  const marker = 'bootstrap().catch(error => {';
  const idx = src.lastIndexOf(marker);
  assert.ok(idx > 0, 'bootstrap() hook marker not found in apps/assistente/app.js');
  const instrumented = `${src.slice(0, idx)}\n  globalThis.__ASSISTANT_TEST__ = { state, localAcademicAnswer, offlineAnswer };\n})();\n`;

  const noop = () => {};
  const storage = new Map();
  const sandbox = {
    console,
    Date,
    Intl,
    Math,
    Map,
    Set,
    RegExp,
    JSON,
    Number,
    String,
    Boolean,
    Array,
    Object,
    Promise,
    Error,
    URL,
    URLSearchParams,
    setTimeout: () => 0,
    clearTimeout: noop,
    setInterval: () => 0,
    clearInterval: noop,
    requestAnimationFrame: noop,
    crypto: { randomUUID: () => '00000000-0000-4000-8000-000000000000' },
    navigator: { onLine: false },
    localStorage: {
      getItem: (k) => (storage.has(k) ? storage.get(k) : null),
      setItem: (k, v) => storage.set(k, String(v)),
      removeItem: (k) => storage.delete(k)
    },
    document: {
      getElementById: () => null,
      querySelectorAll: () => [],
      querySelector: () => null,
      addEventListener: noop,
      documentElement: { style: { setProperty: noop }, clientHeight: 800, dataset: {} },
      body: { classList: { toggle: noop } },
      hidden: false
    },
    location: { search: '', pathname: '/apps/assistente/', hash: '', href: 'https://example.invalid/apps/assistente/' },
    history: { replaceState: noop },
    matchMedia: () => ({ matches: false })
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  sandbox.window.addEventListener = noop;
  sandbox.window.HUB_ASSISTANT_CONFIG = { apiBaseUrl: '' };

  vm.runInNewContext(instrumented, sandbox, { filename: appPath });
  const hook = sandbox.__ASSISTANT_TEST__;
  assert.ok(hook && typeof hook.localAcademicAnswer === 'function', 'failed to initialize frontend offline hook');
  hook.state.offlineAcademic = academic;
  hook.state.offlineCatalog = catalog;
  hook.state.conversation = { id: 'test', sessionId: 'test', title: 'Teste', messages: [] };
  hook.state.conversations = [hook.state.conversation];
  hook.state.currentId = 'test';

  return (query) => {
    const res = hook.localAcademicAnswer(query, { allowShortcuts: true });
    if (res) return { intent: res.intent || 'unknown', cardId: res.cardId || null, text: String(res.text || '') };
    const off = hook.offlineAnswer(query);
    return { intent: 'catalog', cardId: null, text: String(off?.text || '') };
  };
}

function checkCase(engineName, testCase, result) {
  const errors = [];
  if (result.intent !== testCase.intent) {
    errors.push(`intent=${result.intent} (expected ${testCase.intent})`);
  }
  if (testCase.cardId && result.cardId !== testCase.cardId) {
    errors.push(`cardId=${result.cardId} (expected ${testCase.cardId})`);
  }
  const textLower = result.text.toLowerCase();
  for (const snippet of testCase.mustInclude || []) {
    if (!textLower.includes(snippet.toLowerCase())) {
      errors.push(`missing "${snippet}"`);
    }
  }
  for (const forbidden of testCase.mustNotInclude || []) {
    if (textLower.includes(forbidden.toLowerCase())) {
      errors.push(`unexpectedly contained "${forbidden}"`);
    }
  }
  if (errors.length) {
    return `[${engineName}] "${testCase.q}" -> ${errors.join('; ')} | preview="${result.text.replace(/\s+/g, ' ').slice(0, 120)}"`;
  }
  return null;
}

async function run() {
  const runFrontend = loadFrontendEngine(rootDir);
  const failures = [];

  for (const testCase of CASES) {
    const feResult = runFrontend(testCase.q);
    const feError = checkCase('frontend', testCase, feResult);
    if (feError) failures.push(feError);
  }

  let workerTested = false;
  if (workerBundlePath) {
    assert.ok(fs.existsSync(workerBundlePath), `worker bundle not found: ${workerBundlePath}`);
    const workerModule = await import(pathToFileURL(workerBundlePath).href);
    const worker = workerModule.default;
    assert.ok(worker && typeof worker.fetch === 'function', 'invalid worker bundle default export');
    workerTested = true;

    for (const testCase of CASES) {
      const req = new Request('https://hub-assistente-ifba.felipejuan.workers.dev/api/assistant/message', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ message: testCase.q, sessionId: 'routing-test' })
      });
      const res = await worker.fetch(req, {});
      assert.equal(res.status, 200, `Worker HTTP ${res.status} for "${testCase.q}"`);
      const data = await res.json();
      const wkResult = {
        intent: data?.meta?.intent || 'unknown',
        cardId: data?.meta?.cardId || null,
        text: String(data?.replies?.[0]?.text || '')
      };
      const wkError = checkCase('worker', testCase, wkResult);
      if (wkError) failures.push(wkError);
    }
  } else if (requireWorker) {
    throw new Error('--require-worker was specified without --worker-bundle <path>');
  }

  if (failures.length) {
    console.error(`Assistente routing regression FAILED (${failures.length} failure(s)):`);
    for (const line of failures) console.error('  -', line);
    process.exit(1);
  }

  const engines = workerTested ? 'frontend + worker' : 'frontend';
  console.log(`Assistente routing regression OK (${CASES.length} queries verified on ${engines}).`);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
