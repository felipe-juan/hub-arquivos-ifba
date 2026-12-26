#!/usr/bin/env node
"use strict";
const { HubSearchEngine } = require("../js/search-engine.js");
const failures = [];
const assert = (condition, message) => { if (!condition) failures.push(message); };
const filters = { type: "all", status: "all", docType: "all", correspondent: "all", format: "all" };
const doc = {
  id: "regulamento-matricula",
  title: "Resolução de Matrícula e Educação",
  summary: "Regras acadêmicas de matrícula.",
  tags: ["matrícula", "educação", "resolução"],
  status: "verified",
  documentType: "Regulamento",
  correspondent: "CORES",
  fileFormat: "PDF",
  sourceUrl: "documents/regulamento.pdf",
  chunks: [
    { id: "p2", page: "2", heading: "Segunda chamada", text: "Matrícula e segunda chamada de avaliações." },
    { id: "p6", page: "6", heading: "Prazo", text: "Prazo para solicitação de matrícula." },
    { id: "p7", page: "7", heading: "Exceções", text: "Casos excepcionais de matrícula e educação." },
  ],
};
const engine = new HubSearchEngine({
  documents: [doc], links: [], apps: [], answers: [],
  conceptMap: { matricula: ["matrícula", "registro acadêmico"], resolucao: ["resolução"] },
});

for (const query of ["matricula", "matrícula", "matriclua", "matricul"]) {
  const response = engine.search(query, filters);
  assert(response.results.length === 1, `${query}: deveria retornar um único documento.`);
  assert(response.results[0]?.id === doc.id, `${query}: retornou documento incorreto.`);
  assert(response.results[0]?.matchCount === 3, `${query}: deveria agrupar três trechos reais.`);
  assert(JSON.stringify(response.results[0]?.matchedPages) === JSON.stringify(["2", "6", "7"]), `${query}: páginas agrupadas incorretas.`);
}
for (const query of ["resolucao", "resolução", "educacao", "educação"]) {
  const response = engine.search(query, filters);
  assert(response.results[0]?.id === doc.id, `${query}: tolerância a acento/cedilha falhou.`);
}
const typo = engine.search("matriclua", filters);
assert(typo.correction?.changed === true, "Transposição inequívoca deveria ser anunciada como correção.");
assert(String(typo.effectiveQuery).toLowerCase().includes("matr"), "Consulta corrigida não foi devolvida.");
const advanced = engine.search('"matriclua"', filters);
assert(advanced.correction?.changed === false, "Busca entre aspas não deve ser reescrita silenciosamente.");

// Chunks with null/placeholder pages must never produce "páginas —" or "página —"
const docNoPages = {
  id: "ppc-sem-paginas",
  title: "PPC 2024 BSI",
  summary: "Projeto pedagógico do curso.",
  tags: ["ppc", "matriz"],
  status: "verified",
  documentType: "PPC",
  correspondent: "Colegiado BSI",
  fileFormat: "PDF",
  sourceUrl: "documents/ppc.pdf",
  chunks: [
    { id: "c1", page: "—", heading: "Seção 1", text: "Projeto pedagógico e estágio supervisionado do curso." },
    { id: "c2", page: null, heading: "Seção 2", text: "Carga horária de estágio supervisionado obrigatório." },
  ],
};
const noPageEngine = new HubSearchEngine({ documents: [docNoPages], links: [], apps: [], answers: [], conceptMap: {} });
const noPageRes = noPageEngine.search("estagio supervisionado", filters);
assert(noPageRes.results.length === 1, "Documento sem números de página deve ser encontrado.");
assert(JSON.stringify(noPageRes.results[0]?.matchedPages) === "[]", "Páginas placeholder '—'/null não devem entrar em matchedPages.");
assert(!/p[áa]ginas?\s*[—–-]/i.test(noPageRes.results[0]?.subtitle || ""), `Subtítulo não deve conter placeholder de página: ${noPageRes.results[0]?.subtitle}`);
assert(noPageRes.results[0]?.subtitle === "PPC · 2 trechos encontrados", `Subtítulo esperado sem página: obtido '${noPageRes.results[0]?.subtitle}'`);

if (failures.length) {
  console.error(`Search engine regression test failed with ${failures.length} issue(s):`);
  failures.forEach(item => console.error(`- ${item}`));
  process.exit(1);
}
console.log("Search engine regression test: OK");
