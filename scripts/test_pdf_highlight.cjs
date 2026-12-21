#!/usr/bin/env node
"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.resolve(__dirname, "..");
const viewerPath = path.join(ROOT, "document-viewer.html");
const viewerHtml = fs.readFileSync(viewerPath, "utf8");

// 1. Verify syntax of the entire inline script in document-viewer.html
const inlineScripts = [...viewerHtml.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)];
assert.ok(inlineScripts.length >= 1, "Script inline de document-viewer.html não encontrado.");
for (let i = 0; i < inlineScripts.length; i += 1) {
  new vm.Script(inlineScripts[i][1], { filename: `document-viewer.html#script-${i + 1}` });
}

// 2. Verify structural invariants (DOM Range measurement + calibrated fonts/scaleX, no average char width hacks)
assert.ok(viewerHtml.includes("range.getClientRects()"), "Highlight deve medir via DOM Range.getClientRects().");
assert.ok(viewerHtml.includes("calibrateTextLayerSpans("), "Camada de texto deve calibrar fonte e scaleX no DOM.");
assert.ok(viewerHtml.includes("pairTextDivsWithItems("), "Spans da camada de texto devem ser pareados aos items PDF.");
assert.ok(viewerHtml.includes('mark.className = "search-hit"'), "Trechos destacados devem usar mark.search-hit.");

// 3. Extract and execute the exact production highlight engine directly from document-viewer.html
const scriptText = inlineScripts[0][1];
const parseStart = scriptText.indexOf("const normalize = text =>");
const parseEnd = scriptText.indexOf("const parsedHighlight = parseHighlightQuery");
assert.ok(parseStart > 0 && parseEnd > parseStart, "Bloco parseHighlightQuery/buildHighlightRegex ausente.");

const engineStartMarker = "// HUB_PDF_HIGHLIGHT_ENGINE_START";
const engineEndMarker = "// HUB_PDF_HIGHLIGHT_ENGINE_END";
const engineStart = scriptText.indexOf(engineStartMarker);
const engineEnd = scriptText.indexOf(engineEndMarker);
assert.ok(engineStart > 0 && engineEnd > engineStart, "Marcadores HUB_PDF_HIGHLIGHT_ENGINE ausentes.");

const harnessCode = `
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  ${scriptText.slice(parseStart, parseEnd)}
  ${scriptText.slice(engineStart, engineEnd)}
  moduleExports = {
    normalize,
    parseHighlightQuery,
    buildHighlightRegex,
    resolvePdfFontStyle,
    buildNormalizedMap,
    computeHighlightRanges,
    getLeafTextSpans
  };
`;

const sandbox = { moduleExports: null };
vm.runInNewContext(harnessCode, sandbox, { filename: "document-viewer-highlight-engine.js" });
const engine = sandbox.moduleExports;

function extractMatchedSlices(spans, query, options = {}) {
  const parsed = engine.parseHighlightQuery(query);
  const regex = engine.buildHighlightRegex(parsed);
  assert.ok(regex, `Regex não gerada para consulta: ${query}`);
  const result = engine.computeHighlightRanges(spans, regex, options);
  const slices = [];
  for (const [spanIndex, ranges] of result.perSpanRanges.entries()) {
    const raw = typeof spans[spanIndex] === "string"
      ? spans[spanIndex]
      : (spans[spanIndex].textContent ?? spans[spanIndex].text ?? "");
    for (const { start, end } of ranges) {
      slices.push({ spanIndex, start, end, text: raw.slice(start, end) });
    }
  }
  return { ...result, slices };
}

// Test A: Precomposed mixed case ("Marco Aurélio")
{
  const spans = ["Considerando as demandas apresentadas pelo discente Marco Aur\u00e9lio Garcia Silva relacionadas \u00e0 organiza\u00e7\u00e3o dos"];
  const res = extractMatchedSlices(spans, "marco aurelio");
  assert.deepEqual(res.slices.map(s => s.text), ["Marco", "Aur\u00e9lio"]);
  assert.equal(res.slices[1].text.endsWith("o"), true, "Precomposed lowercase deve incluir o 'o' final.");

  const phrase = extractMatchedSlices(spans, '"marco aurelio"');
  assert.deepEqual(phrase.slices.map(s => s.text), ["Marco Aur\u00e9lio"]);
}

// Test B: Precomposed uppercase ("Cc: MARCO AURÉLIO GARCIA SILVA <202311190011@ifba.edu.br>")
{
  const spans = ["Cc: MARCO AUR\u00c9LIO GARCIA SILVA <202311190011@ifba.edu.br>"];
  const unquoted = extractMatchedSlices(spans, "MARCO AUR\u00c9LIO");
  assert.deepEqual(unquoted.slices.map(s => s.text), ["MARCO", "AUR\u00c9LIO"]);
  assert.equal(unquoted.slices[1].text.endsWith("O"), true, "Precomposed uppercase deve incluir o 'O' final.");

  const quoted = extractMatchedSlices(spans, '"MARCO AUR\u00c9LIO"');
  assert.deepEqual(quoted.slices.map(s => s.text), ["MARCO AUR\u00c9LIO"]);
  assert.equal(quoted.slices[0].start, 4);
  assert.equal(quoted.slices[0].end, 17);
  assert.equal(quoted.slices[0].text.endsWith("O"), true);
}

// Test C: NFD-decomposed uppercase ("AURE\u0301LIO") — must cover all 8 UTF-16 code units including trailing 'O'
{
  const nfdLine = "Cc: MARCO AURE\u0301LIO GARCIA SILVA <202311190011@ifba.edu.br>";
  const spans = [nfdLine];
  const unquoted = extractMatchedSlices(spans, "marco aurelio");
  assert.deepEqual(unquoted.slices.map(s => s.text), ["MARCO", "AURE\u0301LIO"]);
  assert.equal(unquoted.slices[1].start, 10);
  assert.equal(unquoted.slices[1].end, 18, "NFD AURE\\u0301LIO deve ir até o índice 18 (incluindo 'O').");
  assert.equal(unquoted.slices[1].text.endsWith("O"), true, "NFD uppercase não pode perder o 'O' final.");

  const quoted = extractMatchedSlices(spans, '"MARCO AUR\u00c9LIO"');
  assert.deepEqual(quoted.slices.map(s => s.text), ["MARCO AURE\u0301LIO"]);
  assert.equal(quoted.slices[0].end, 18);
  assert.equal(quoted.slices[0].text.endsWith("O"), true);
}

// Test D: Cross-span matches (two PDF text runs: "Cc: MARCO " + "AURE\u0301LIO GARCIA")
{
  const spans = [
    { text: "Cc: MARCO ", rect: { left: 33.75, right: 89.54, top: 477, bottom: 488, width: 55.79, height: 11 } },
    { text: "AURE\u0301LIO GARCIA", rect: { left: 89.54, right: 172.44, top: 477, bottom: 488, width: 82.90, height: 11 } }
  ];
  const quoted = extractMatchedSlices(spans, '"marco aurelio"');
  assert.deepEqual(quoted.slices, [
    { spanIndex: 0, start: 4, end: 10, text: "MARCO " },
    { spanIndex: 1, start: 0, end: 8, text: "AURE\u0301LIO" }
  ]);
  assert.equal(quoted.slices[1].text.endsWith("O"), true);

  const unquoted = extractMatchedSlices(spans, "MARCO AUR\u00c9LIO");
  assert.deepEqual(unquoted.slices, [
    { spanIndex: 0, start: 4, end: 9, text: "MARCO" },
    { spanIndex: 1, start: 0, end: 8, text: "AURE\u0301LIO" }
  ]);
}

// Test E: Cross-span mid-word kerning splits & isolated combining mark span (touching rects on same line)
{
  const spans = [
    { text: "Cc: MARCO ", rect: { left: 33, right: 89, top: 477, bottom: 488, width: 56, height: 11 } },
    { text: "AURE", rect: { left: 89, right: 114, top: 477, bottom: 488, width: 25, height: 11 } },
    { text: "\u0301", rect: { left: 108, right: 113, top: 477, bottom: 488, width: 5, height: 11 } },
    { text: "LI", rect: { left: 114, right: 124, top: 477, bottom: 488, width: 10, height: 11 } },
    { text: "O GARCIA", rect: { left: 124, right: 172, top: 477, bottom: 488, width: 48, height: 11 } }
  ];
  const res = extractMatchedSlices(spans, "marco aurelio");
  assert.deepEqual(res.slices, [
    { spanIndex: 0, start: 4, end: 9, text: "MARCO" },
    { spanIndex: 1, start: 0, end: 4, text: "AURE" },
    { spanIndex: 2, start: 0, end: 1, text: "\u0301" },
    { spanIndex: 3, start: 0, end: 2, text: "LI" },
    { spanIndex: 4, start: 0, end: 1, text: "O" }
  ]);
}

// Test F: Separate words on same line with real horizontal gap MUST NOT merge into one token
{
  const spans = [
    { text: "MARCO", rect: { left: 51, right: 87, top: 477, bottom: 488, width: 36, height: 11 } },
    { text: "AUR\u00c9LIO", rect: { left: 91, right: 133, top: 477, bottom: 488, width: 42, height: 11 } }
  ];
  const res = extractMatchedSlices(spans, '"marco aurelio"');
  assert.equal(res.norm, "marco aurelio");
  assert.deepEqual(res.slices.map(s => s.text), ["MARCO", "AUR\u00c9LIO"]);
}

// Test G: Ligatures (ﬁ/ﬂ) and collapsed whitespace / NBSP / soft hyphen
{
  const spans = ["Per\uFB01l   \u00A0 do   discente AURE\u0301\u00ADLIO"];
  const lig = extractMatchedSlices(spans, '"perfil do discente"');
  assert.deepEqual(lig.slices.map(s => s.text), ["Per\uFB01l   \u00A0 do   discente"]);

  const soft = extractMatchedSlices(spans, "aurelio");
  assert.deepEqual(soft.slices.map(s => s.text), ["AURE\u0301\u00ADLIO"]);
  assert.equal(soft.slices[0].text.endsWith("O"), true);
}

// Test H: PDF font-metric resolution maps ArialMT / Bold / Times / Helvetica-BoldOblique accurately
{
  const arial = engine.resolvePdfFontStyle({ name: "CAAAAA+ArialMT", fallbackName: "sans-serif" }, { fontFamily: "sans-serif" });
  assert.ok(arial.fontFamily.includes("Arial") && arial.fontFamily.includes("Liberation Sans"));
  assert.equal(arial.fontWeight, "400");
  assert.equal(arial.fontStyle, "normal");

  const arialBold = engine.resolvePdfFontStyle({ name: "AAAAAA+Arial-BoldMT", bold: true }, { fontFamily: "sans-serif" });
  assert.equal(arialBold.fontWeight, "700");

  const helvBoldObl = engine.resolvePdfFontStyle({ name: "EAAAAA+Helvetica-BoldOblique" }, { fontFamily: "sans-serif" });
  assert.equal(helvBoldObl.fontWeight, "700");
  assert.equal(helvBoldObl.fontStyle, "italic");

  const times = engine.resolvePdfFontStyle({ name: "TimesNewRomanPSMT" }, { fontFamily: "serif" });
  assert.ok(times.fontFamily.includes("Times New Roman") && times.fontFamily.includes("Liberation Serif"));
}

console.log("PDF highlight regression test: OK (all accent, NFD, ligature, whitespace, cross-span, and font calibration assertions passed)");
