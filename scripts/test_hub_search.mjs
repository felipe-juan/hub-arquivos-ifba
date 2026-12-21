#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const { HubSearchEngine } = require(path.join(ROOT, "js/search-engine.js"));

const failures = [];
const assert = (cond, msg) => {
  if (!cond) failures.push(msg);
};

// 1. Load real HUB index (same structure as app.js searchWorkerPayload)
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "documents/manifest-summary.json"), "utf8"));
const searchIdx = JSON.parse(fs.readFileSync(path.join(ROOT, "documents/search-index.json"), "utf8"));
const dataCtx = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(ROOT, "data.js"), "utf8"), dataCtx);
const hubData = dataCtx.window.HUB_DATA || {};
const indexedById = new Map((searchIdx.documents || []).map(d => [d.id, d]));
const docs = (manifest.documents || []).map(doc => {
  const indexed = indexedById.get(doc.id) || null;
  return {
    ...doc,
    normalized: indexed?.normalized || doc.normalized || null,
    chunks: indexed?.chunks || doc.chunks || [],
  };
});

const engine = new HubSearchEngine({
  documents: docs,
  vocabulary: searchIdx.vocabulary || [],
  links: hubData.usefulLinks || [],
  apps: hubData.apps || [],
  answers: hubData.answerCards || [],
  conceptMap: hubData.conceptMap || {},
});
const allFilters = { type: "all", status: "all", docType: "all", correspondent: "all", format: "all" };

// 2. Regression: "quebra" vs "quebra de pré-requisito" variants
const quebraRes = engine.search("quebra", allFilters);
assert(quebraRes.results.length >= 1, '"quebra" deve retornar resultados.');
assert(
  /Resolucao 023 2019/i.test(quebraRes.results[0]?.title || ""),
  `"quebra" deveria ranquear Resolução 023/2019 em #1, obteve: ${quebraRes.results[0]?.title}`
);

for (const q of ["quebra de pré-requisito", "quebra de pre requisito", "quebra de prerequisito"]) {
  const res = engine.search(q, allFilters);
  assert(res.results.length >= 1, `"${q}" deveria retornar resultados.`);
  assert(
    res.results.length <= quebraRes.results.length,
    `"${q}" retornou ${res.results.length} resultados, mais do que "quebra" (${quebraRes.results.length}).`
  );
  assert(
    /Resolucao 023 2019/i.test(res.results[0]?.title || ""),
    `"${q}" deveria ranquear IFBA CONSEPE Resolucao 023 2019 em #1, obteve: ${res.results[0]?.title}`
  );
  const titles = res.results.map(r => r.title || "");
  assert(
    !titles.some(t => /Convocatoria Eleicao|Guarda Religiosa/i.test(t)),
    `"${q}" não pode incluir Convocatoria Eleicao ou Guarda Religiosa (obteve: ${titles.join(", ")}).`
  );
}

// 3. Real BSI query ranking expectations
const rankingChecks = [
  { q: "estágio supervisionado", top1: /Regulamento Estagio Curricular Supervisionado 2023/i, maxCount: 20 },
  { q: "guarda religiosa", top1: /Guarda Religiosa/i, maxCount: 10 },
  { q: "trancamento de matrícula", top1: /Resolucao 023 2019/i, maxCount: 20 },
  { q: "aproveitamento de estudos", top1: /Resolucao 023 2019/i, maxCount: 20 },
  { q: "calendário acadêmico 2027", top1: /Calend[aá]rio Acad[eê]mico 2027/i, maxCount: 10 },
  { q: "barema", top1: /Barema/i, maxCount: 18 },
  { q: "PPC 2024", top1: /IFBA VCA BSI PPC 2024$/i, maxCount: 25 },
];

for (const check of rankingChecks) {
  const res = engine.search(check.q, allFilters);
  assert(res.results.length >= 1, `"${check.q}" não retornou resultados.`);
  assert(
    res.results.length <= check.maxCount,
    `"${check.q}" retornou resultados demais (${res.results.length} > ${check.maxCount}).`
  );
  assert(
    check.top1.test(res.results[0]?.title || ""),
    `"${check.q}" deveria ter #1 casando ${check.top1}, obteve: ${res.results[0]?.title}`
  );
}

// Verify PPC 2024 beats #2 cleanly (not a score tie)
const ppcRes = engine.search("PPC 2024", allFilters);
assert(
  ppcRes.results.length >= 2 && ppcRes.results[0].score > ppcRes.results[1].score,
  `"PPC 2024" deveria ter vantagem clara sobre #2 (${ppcRes.results[0]?.score} vs ${ppcRes.results[1]?.score}).`
);

// Co-requisito: must NOT false-match pré-requisito / com / curso
const coreqRes = engine.search("co-requisito", allFilters);
assert(
  coreqRes.results.length === 0,
  `"co-requisito" não deve retornar falsos positivos (retornou ${coreqRes.results.length}: ${coreqRes.results.slice(0, 3).map(r => r.title).join(", ")}).`
);

// Short acronyms & live typing prefix still work
for (const acronym of ["TCC", "BSI", "SEI", "ACC"]) {
  const res = engine.search(acronym, allFilters);
  assert(res.results.length >= 1, `Sigla curta "${acronym}" deveria retornar resultados.`);
}
const livePrefix = engine.search("matricul", allFilters);
assert(livePrefix.results.length >= 1, 'Prefixo de digitação "matricul" deveria retornar resultados.');

// 4. Test real app.js highlight() & snippetAroundLiteral()
const appSrc = fs.readFileSync(path.join(ROOT, "app.js"), "utf8");
const escapeFnStart = appSrc.indexOf("function escapeRegExp(");
const escapeFnEnd = appSrc.indexOf("function statusBadge(");
assert(escapeFnStart > 0 && escapeFnEnd > escapeFnStart, "Não foi possível isolar funções de destaque em app.js.");

const appHelpersCtx = { console };
vm.runInNewContext(
  `
  const escapeHtml = (t = "") => String(t).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
  const normalize = (t = "") => String(t || "").toLowerCase().normalize("NFD").replace(/[\\u0300-\\u036f]/g, "");
  const tokenize = (t = "") => normalize(t).split(/[^a-z0-9]+/).filter(Boolean);
  const compactText = (t = "", limit = 160) => { const c = String(t || "").replace(/\\s+/g, " ").trim(); return c.length > limit ? c.slice(0, limit - 1) + "…" : c; };
  ${appSrc.slice(escapeFnStart, escapeFnEnd)}
  this.highlight = highlight;
  this.snippetAroundLiteral = snippetAroundLiteral;
  this.literalMatchIndex = literalMatchIndex;
  `,
  appHelpersCtx
);

const quebraRes0 = engine.search("quebra de pré-requisito", allFilters).results[0];
const noiseText = "No presente edital, os resultados PRELIMINARES e a Prestação Alternativa seguem os preceitos e prestações de representantes.";
const noiseHighlighted = appHelpersCtx.highlight(
  noiseText,
  quebraRes0.exactTerms,
  [],
  quebraRes0.strictTerms,
  quebraRes0.matchPhrase
);
assert(
  !/<mark\b/i.test(noiseHighlighted),
  `highlight() não pode destacar substrings como "pre" em palavras comuns: ${noiseHighlighted}`
);

const naesText = "Art. 51. Texto introdutório longo sem relação direta. ".repeat(10)
  + "Parágrafo Único: As solicitações de quebra de pré-requisito serão analisadas pelo Colegiado do curso.";
const snippet = appHelpersCtx.snippetAroundLiteral(
  naesText,
  quebraRes0.exactTerms,
  [],
  quebraRes0.strictTerms,
  240,
  quebraRes0.matchPhrase
);
assert(
  /quebra de pré-requisito/i.test(snippet),
  `snippetAroundLiteral() deveria centralizar no trecho com "quebra de pré-requisito", obteve: ${snippet}`
);
const naesHighlighted = appHelpersCtx.highlight(
  snippet,
  quebraRes0.exactTerms,
  [],
  quebraRes0.strictTerms,
  quebraRes0.matchPhrase
);
assert(
  /<mark>quebra de pré-requisito<\/mark>/i.test(naesHighlighted),
  `highlight() deveria destacar a frase coesa <mark>quebra de pré-requisito</mark>, obteve: ${naesHighlighted}`
);

// 5. Test sidebar/hub-search.js against real hub-registry.json + offline-data.json
const sidebarSrc = fs.readFileSync(path.join(ROOT, "sidebar/hub-search.js"), "utf8");
const hubRegistry = JSON.parse(fs.readFileSync(path.join(ROOT, "sidebar/hub-registry.json"), "utf8"));
const offlineData = JSON.parse(fs.readFileSync(path.join(ROOT, "apps/assistente/offline-data.json"), "utf8"));
const sidebarAcademic = JSON.parse(fs.readFileSync(path.join(ROOT, "sidebar/hub-academic-search.json"), "utf8"));
const sidebarCtx = {
  URL,
  clearTimeout,
  setTimeout: () => 0,
  navigator: { onLine: true },
  document: { getElementById: () => null, querySelectorAll: () => [], addEventListener: () => {}, readyState: "complete" },
  location: { href: "https://felipe-juan.github.io/hub-arquivos-ifba/" },
  window: {
    HUB_URL_RESOLVER: { resolve: p => p },
  },
  fetch: async url => {
    const u = String(url);
    if (u.includes("hub-registry.json")) return { ok: true, json: async () => hubRegistry };
    if (u.includes("offline-data.json")) return { ok: true, json: async () => offlineData };
    if (u.includes("hub-academic-search.json")) return { ok: true, json: async () => sidebarAcademic };
    return { ok: false, json: async () => ({}) };
  },
  console,
};
sidebarCtx.globalThis = sidebarCtx;
vm.runInNewContext(sidebarSrc, sidebarCtx);

const sidebarSearch = sidebarCtx.window.HUB_SEARCH;
assert(Boolean(sidebarSearch && typeof sidebarSearch.search === "function"), "sidebar/hub-search.js não expôs HUB_SEARCH.search.");
await sidebarSearch.loadIndex();
const sbQuebra = sidebarSearch.search("quebra de pré-requisito");
const sbQuebraTitles = sbQuebra.map(r => r.title || "");
assert(sbQuebra.length >= 1, 'Sidebar search "quebra de pré-requisito" deveria retornar ao menos 1 resultado.');
assert(
  !sbQuebraTitles.some(t => /Convocatoria Eleicao|Guarda Religiosa/i.test(t)),
  `Sidebar search "quebra de pré-requisito" incluiu falso positivo: ${sbQuebraTitles.join(", ")}`
);
const sbCoreq = sidebarSearch.search("co-requisito");
assert(
  sbCoreq.length === 0,
  `Sidebar search "co-requisito" deveria retornar 0 falsos positivos, retornou: ${sbCoreq.map(r => r.title).join(", ")}`
);

// 6. Test apps/assistente/app.js offline catalog search (compound + word-boundary + AND-first)
const assistSrc = fs.readFileSync(path.join(ROOT, "apps/assistente/app.js"), "utf8");
const offStart = assistSrc.indexOf("const OFFLINE_STOP");
const offEnd = assistSrc.indexOf("function bestOfflineSnippet(", offStart);
assert(offStart > 0 && offEnd > offStart, "Não foi possível localizar OFFLINE_STOP/extractOfflineTerms em apps/assistente/app.js.");
const normalizeOfflineFn = (t = "") => String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").replace(/\s+/g, " ").trim();
const assistCtx = {
  state: { offlineCatalog: offlineData },
  normalizeOffline: normalizeOfflineFn,
};
vm.runInNewContext(
  `
  ${assistSrc.slice(offStart, offEnd)}
  this.extractOfflineTerms = extractOfflineTerms;
  this.offlineTermMatches = offlineTermMatches;
  this.findOfflineItems = findOfflineItems;
  `,
  assistCtx
);
const assistTerms = assistCtx.extractOfflineTerms("quebra de pré-requisito");
assert(
  assistTerms.includes("pre-requisito") && !assistTerms.includes("pre"),
  `Assistente offline não preservou "pre-requisito": ${JSON.stringify(assistTerms)}`
);
assert(
  !assistCtx.offlineTermMatches(normalizeOfflineFn(noiseText), "pre-requisito"),
  "Assistente offline casou falso positivo em presente/preliminares/prestação."
);
const assistQuebra = assistCtx.findOfflineItems("quebra de pré-requisito", 5);
assert(
  !assistQuebra.some(item => /Convocatoria Eleicao|Guarda Religiosa/i.test(item.title || "")),
  `Assistente offline incluiu falso positivo em "quebra de pré-requisito": ${assistQuebra.map(i => i.title).join(", ")}`
);

// 7. Test document-viewer.html in-PDF highlight query parser
const viewerHtml = fs.readFileSync(path.join(ROOT, "document-viewer.html"), "utf8");
const parseStart = viewerHtml.indexOf("const viewerStopWords =");
const buildEnd = viewerHtml.indexOf("const parsedHighlight =", parseStart);
assert(parseStart > 0 && buildEnd > parseStart, "Não foi possível localizar parseHighlightQuery em document-viewer.html.");
const viewerCtx = {};
vm.runInNewContext(
  `
  const normalize = (v = "") => String(v || "").toLowerCase().normalize("NFD").replace(/[\\u0300-\\u036f]/g, "");
  ${viewerHtml.slice(parseStart, buildEnd)}
  this.parseHighlightQuery = parseHighlightQuery;
  this.buildHighlightRegex = buildHighlightRegex;
  `,
  viewerCtx
);
const viewerParsed = viewerCtx.parseHighlightQuery("quebra de pré-requisito");
assert(
  !viewerParsed.terms.includes("pre"),
  `document-viewer.html não deve quebrar "pré-requisito" em token solto "pre": ${JSON.stringify(viewerParsed.terms)}`
);
const viewerRe = viewerCtx.buildHighlightRegex(viewerParsed);
const normViewerStr = s => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
assert(viewerRe && viewerRe.test(normViewerStr("solicitações de quebra de pré-requisito")), "document-viewer.html deveria casar quebra de pré-requisito.");
viewerRe.lastIndex = 0;
assert(!viewerRe.test(normViewerStr(noiseText)), "document-viewer.html não pode casar presente/preliminares/prestação/preceitos.");

if (failures.length) {
  console.error(`HUB search accuracy test FAILED (${failures.length}):`);
  for (const f of failures) console.error(`- ${f}`);
  process.exit(1);
}

console.log(
  `HUB search accuracy test: OK (engine 12 queries, app.js highlighter/snippet, sidebar/hub-search.js, apps/assistente/app.js, document-viewer.html verified).`
);
