(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.HubSearchEngine = api.HubSearchEngine;
})(typeof self !== "undefined" ? self : globalThis, function () {
  "use strict";

  const STOP_WORDS = new Set([
    "a", "o", "as", "os", "e", "em", "de", "da", "do", "das", "dos",
    "na", "no", "nas", "nos", "ao", "aos", "um", "uma", "uns", "umas",
    "para", "por", "com", "que", "se", "ou", "pelo", "pela", "pelos", "pelas",
    "seu", "sua", "seus", "suas", "the", "and", "for"
  ]);

  const SHORT_ALLOW = new Set([
    "si", "ti", "ia", "ru", "bd", "lp", "so", "ed", "bi", "pj", "rg",
    "sei", "bsi", "tcc", "acc", "ppc", "pfc", "acp", "cre", "cap", "nde",
    "iel", "mei", "pdf", "doc", "xls", "vca", "ifba"
  ]);

  const COMPOUND_PREFIXES = new Set([
    "pre", "pos", "co", "sub", "semi", "anti", "auto", "inter", "intra",
    "micro", "macro", "multi", "neo", "recem", "retro", "super", "supra",
    "tele", "trans", "ultra", "vice", "extra", "infra", "socio", "tecnico", "e"
  ]);

  const UNHYPHENATED_PREFIXES = ["pre", "pos", "co", "semi", "sub", "anti", "auto", "inter", "multi", "super", "ultra"];

  const normalize = (text = "") =>
    String(text || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");

  const normalizeSpace = (text = "") =>
    normalize(text).replace(/[^a-z0-9]+/g, " ").replace(/\s+/g, " ").trim();

  const unique = values => [...new Set((values || []).filter(Boolean))];
  const rawSearchText = (text = "") => String(text || "").toLowerCase();
  const escapeRegExp = text => String(text || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const compactText = (text = "", limit = 110) => {
    const clean = String(text || "").replace(/\s+/g, " ").trim();
    return clean.length > limit ? `${clean.slice(0, limit - 1)}…` : clean;
  };

  const isWordLikeTerm = term => /^[A-Za-zÀ-ÖØ-öø-ÿ0-9_-]+$/.test(String(term || "").trim());

  const compileStrictTerm = (term = "") => {
    const needle = rawSearchText(term).trim();
    if (!needle) return null;
    if (!isWordLikeTerm(needle)) return { needle, regex: null };
    const chars = "A-Za-zÀ-ÖØ-öø-ÿ0-9_";
    return { needle, regex: new RegExp(`(^|[^${chars}])${escapeRegExp(needle)}(?=[^${chars}]|$)`, "i") };
  };

  const containsStrictTerm = (text = "", matcher = null) => {
    if (!matcher) return false;
    const hay = rawSearchText(text);
    return matcher.regex ? matcher.regex.test(hay) : hay.includes(matcher.needle);
  };

  function singularStem(word) {
    if (word.length >= 5 && word.endsWith("s") && !word.endsWith("ss") && !word.endsWith("is")) {
      return word.slice(0, -1);
    }
    return word;
  }

  function pluralPattern(word) {
    if (!word) return "";
    if (word.length >= 5 && word.endsWith("s") && !word.endsWith("ss") && !word.endsWith("is")) {
      return `${escapeRegExp(word.slice(0, -1))}s?`;
    }
    if (word.length >= 4 && /[aeioulnr]$/.test(word)) {
      return `${escapeRegExp(word)}s?`;
    }
    return escapeRegExp(word);
  }

  function buildCompoundUnit(prefix, stem, displayRaw = "") {
    const p = normalize(prefix).replace(/[^a-z0-9]/g, "");
    const s = normalize(stem).replace(/[^a-z0-9]/g, "");
    const baseStem = singularStem(s);
    const stemPat = pluralPattern(s);
    const variants = unique([
      `${p}-${s}`,
      `${p} ${s}`,
      `${p}${s}`,
      baseStem !== s ? `${p}-${baseStem}` : "",
      baseStem !== s ? `${p} ${baseStem}` : "",
      baseStem !== s ? `${p}${baseStem}` : "",
      // Portuguese orthographic doubling (co + requisito -> correquisito, pre + requisito -> prerrequisito)
      (p === "co" || p === "pre" || p === "semi" || p === "anti" || p === "auto") && /^[rs]/.test(s)
        ? `${p}${s[0]}${s}`
        : "",
      (p === "co" || p === "pre" || p === "semi" || p === "anti" || p === "auto") && /^[rs]/.test(baseStem)
        ? `${p}${baseStem[0]}${baseStem}`
        : ""
    ]);
    const doubled = (p === "co" || p === "pre" || p === "semi" || p === "anti" || p === "auto") && /^[rs]/.test(s)
      ? `|${escapeRegExp(p)}${escapeRegExp(s[0])}${stemPat}`
      : "";
    const exactRe = new RegExp(`(^|[^a-z0-9])(${escapeRegExp(p)}[\\s-]?${stemPat}${doubled})(?=[^a-z0-9]|$)`, "g");
    const canonical = `${p}-${s}`;
    return {
      key: canonical,
      display: displayRaw || canonical,
      isCompound: true,
      prefix: p,
      stem: s,
      variants,
      exactRe,
      prefixRe: null
    };
  }

  function detectJoinedCompound(word) {
    if (word.length < 7) return null;
    for (const p of UNHYPHENATED_PREFIXES) {
      if (!word.startsWith(p)) continue;
      let rest = word.slice(p.length);
      if ((p === "co" || p === "pre" || p === "semi" || p === "anti" || p === "auto") && (rest.startsWith("rr") || rest.startsWith("ss"))) {
        rest = rest.slice(1);
      }
      if (rest.length >= 6 && (rest.startsWith("requisit") || rest.startsWith("gradua") || rest.startsWith("presenc") || rest.startsWith("administ") || rest.startsWith("curricul"))) {
        return { prefix: p, stem: rest };
      }
    }
    if (word === "email" || word === "emails") return { prefix: "e", stem: word.slice(1) };
    return null;
  }

  function buildSimpleUnit(word, allowPrefix = false) {
    const clean = normalize(word).replace(/[^a-z0-9]/g, "");
    const pat = pluralPattern(clean);
    const exactRe = new RegExp(`(^|[^a-z0-9])(${pat})(?=[^a-z0-9]|$)`, "g");
    const prefixRe = allowPrefix && clean.length >= 3 && !/^\d+$/.test(clean)
      ? new RegExp(`(^|[^a-z0-9])(${escapeRegExp(clean)}[a-z0-9]+)(?=[^a-z0-9]|$)`, "g")
      : null;
    return {
      key: clean,
      display: clean,
      isCompound: false,
      variants: [clean],
      exactRe,
      prefixRe
    };
  }

  function extractQueryUnits(query = "", { allowFinalPrefix = true } = {}) {
    const rawTokens = normalize(query)
      .replace(/[^a-z0-9\s-]/g, " ")
      .replace(/-{2,}/g, " ")
      .split(/\s+/)
      .map(t => t.replace(/^-+|-+$/g, ""))
      .filter(Boolean);

    const units = [];
    for (let i = 0; i < rawTokens.length; i++) {
      const tok = rawTokens[i];
      const isLast = i === rawTokens.length - 1;

      // 1. Explicit hyphenated compound (e.g. pre-requisito, co-requisito, pos-graduacao, e-mail, ri-ifba)
      if (tok.includes("-")) {
        const parts = tok.split("-").filter(Boolean);
        if (parts.length === 2 && parts[0].length >= 1 && parts[1].length >= 3) {
          units.push(buildCompoundUnit(parts[0], parts[1], tok));
          continue;
        }
        if (parts.length > 2) {
          const joined = parts.join("-");
          const re = new RegExp(`(^|[^a-z0-9])(${parts.map(pluralPattern).join("[\\s-]?")})(?=[^a-z0-9]|$)`, "g");
          units.push({ key: joined, display: joined, isCompound: true, variants: [joined, parts.join(" ")], exactRe: re, prefixRe: null });
          continue;
        }
      }

      // 2. Space-separated prefix compound (e.g. "pre requisito", "co requisito", "pos graduacao", "e mail")
      if (!isLast && COMPOUND_PREFIXES.has(tok)) {
        const next = rawTokens[i + 1];
        if (next && !next.includes("-") && !STOP_WORDS.has(next) && next.length >= 4 && !/^\d+$/.test(next)) {
          units.push(buildCompoundUnit(tok, next, `${tok}-${next}`));
          i += 1;
          continue;
        }
      }

      if (STOP_WORDS.has(tok)) continue;

      // 3. Unhyphenated known compound (e.g. prerequisito, correquisito, email, posgraduacao)
      const joinedComp = detectJoinedCompound(tok);
      if (joinedComp) {
        units.push(buildCompoundUnit(joinedComp.prefix, joinedComp.stem, tok));
        continue;
      }

      // 4. Filter ultra-short noise unless known acronym/code or 4-digit year / number
      const isShortKnown = SHORT_ALLOW.has(tok) || /^\d{4}$/.test(tok) || (/^\d{1,3}$/.test(tok) && rawTokens.length > 1);
      if (tok.length < 3 && !isShortKnown) continue;

      const canPrefix = allowFinalPrefix && isLast && (rawTokens.length === 1 ? tok.length >= 3 : tok.length >= 4);
      units.push(buildSimpleUnit(tok, canPrefix));
    }

    // Deduplicate units by canonical key preserving order (keep prefix capability if last)
    const seen = new Map();
    const deduped = [];
    for (const unit of units) {
      if (!seen.has(unit.key)) {
        seen.set(unit.key, unit);
        deduped.push(unit);
      } else if (unit.prefixRe && !seen.get(unit.key).prefixRe) {
        seen.get(unit.key).prefixRe = unit.prefixRe;
      }
    }
    return deduped;
  }

  function tokenize(text = "") {
    return extractQueryUnits(text, { allowFinalPrefix: false }).map(u => u.key);
  }

  function buildFlexiblePhraseRegex(rawQuery = "") {
    const tokens = normalize(rawQuery)
      .replace(/[^a-z0-9\s-]/g, " ")
      .replace(/-{2,}/g, " ")
      .split(/\s+/)
      .map(t => t.replace(/^-+|-+$/g, ""))
      .filter(Boolean);
    if (tokens.length < 2) return null;

    const parts = [];
    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      if (tok.includes("-")) {
        const segs = tok.split("-").filter(Boolean);
        if (segs.length === 2) {
          const unit = buildCompoundUnit(segs[0], segs[1], tok);
          const inner = unit.exactRe.source.replace(/^\(\^\|\[\^a-z0-9\]\)\(/, "").replace(/\)\(\?=\[\^a-z0-9\]\|\$\)$/, "");
          parts.push(`(?:${inner})`);
          continue;
        }
      }
      if (i < tokens.length - 1 && COMPOUND_PREFIXES.has(tok) && tokens[i + 1].length >= 4 && !STOP_WORDS.has(tokens[i + 1])) {
        const unit = buildCompoundUnit(tok, tokens[i + 1]);
        const inner = unit.exactRe.source.replace(/^\(\^\|\[\^a-z0-9\]\)\(/, "").replace(/\)\(\?=\[\^a-z0-9\]\|\$\)$/, "");
        parts.push(`(?:${inner})`);
        i += 1;
        continue;
      }
      const joinedComp = detectJoinedCompound(tok);
      if (joinedComp) {
        const unit = buildCompoundUnit(joinedComp.prefix, joinedComp.stem, tok);
        const inner = unit.exactRe.source.replace(/^\(\^\|\[\^a-z0-9\]\)\(/, "").replace(/\)\(\?=\[\^a-z0-9\]\|\$\)$/, "");
        parts.push(`(?:${inner})`);
        continue;
      }
      parts.push(pluralPattern(tok));
    }
    if (parts.length < 2) return null;
    // Also build a strict-singular variant to rank exact singular matches above plural matches
    const pattern = parts.join("[\\s-]+");
    return new RegExp(`(^|[^a-z0-9])(${pattern})(?=[^a-z0-9]|$)`, "g");
  }

  function countRegexMatches(text = "", regex = null, cap = 6) {
    if (!text || !regex) return { count: 0, first: -1, positions: [] };
    regex.lastIndex = 0;
    let count = 0;
    let first = -1;
    const positions = [];
    let m;
    while ((m = regex.exec(text)) !== null) {
      const idx = m.index + (m[1] ? m[1].length : 0);
      if (first < 0) first = idx;
      if (positions.length < cap) positions.push(idx);
      count += 1;
      if (count >= cap) break;
      if (m[0].length === 0) regex.lastIndex += 1;
    }
    return { count, first, positions };
  }

  function matchUnitInText(text = "", unit = null) {
    if (!text || !unit) return { count: 0, exact: false, prefix: false, first: -1, positions: [] };
    const exactHit = countRegexMatches(text, unit.exactRe, 6);
    if (exactHit.count > 0) {
      return { count: exactHit.count, exact: true, prefix: false, first: exactHit.first, positions: exactHit.positions };
    }
    if (unit.prefixRe) {
      const prefHit = countRegexMatches(text, unit.prefixRe, 4);
      if (prefHit.count > 0) {
        return { count: prefHit.count, exact: false, prefix: true, first: prefHit.first, positions: prefHit.positions };
      }
    }
    return { count: 0, exact: false, prefix: false, first: -1, positions: [] };
  }

  function minSpanProximity(positionLists = []) {
    const valid = positionLists.filter(list => list && list.length > 0);
    if (valid.length < 2) return Infinity;
    let bestSpan = Infinity;
    // Fast bounded check over up to 6 occurrences per unit
    const firstList = valid[0];
    for (const anchor of firstList) {
      let lo = anchor;
      let hi = anchor;
      for (let k = 1; k < valid.length; k++) {
        let closest = valid[k][0];
        let bestDist = Math.abs(closest - anchor);
        for (let m = 1; m < valid[k].length; m++) {
          const d = Math.abs(valid[k][m] - anchor);
          if (d < bestDist) { bestDist = d; closest = valid[k][m]; }
        }
        if (closest < lo) lo = closest;
        if (closest > hi) hi = closest;
      }
      const span = hi - lo;
      if (span < bestSpan) bestSpan = span;
    }
    return bestSpan;
  }

  function saturatedTf(count, baseWeight) {
    if (count <= 0) return 0;
    return baseWeight * (1 + Math.min(1.2, Math.log2(count) * 0.45));
  }

  class HubSearchEngine {
    constructor(payload = {}) { this.update(payload); }

    update(payload = {}) {
      this.documents = payload.documents || [];
      this.links = payload.links || [];
      this.apps = payload.apps || [];
      this.answers = payload.answers || [];
      this.conceptMap = payload.conceptMap || {};
      this.precomputedVocabulary = payload.vocabulary || [];
      this.docById = new Map(this.documents.map(item => [item.id, item]));
      this.conceptMapNormalized = new Map(
        Object.entries(this.conceptMap).map(([key, values]) => [normalizeSpace(key), unique((values || []).map(v => normalizeSpace(v)).filter(Boolean))])
      );
      this.vocabulary = null;
      this.vocabularyKeys = null;
      this.vocabularyBuckets = null;
      this.resources = null;
      this.browseResources = null;
      this.docAllNormCache = new Map();
    }

    expandedTerms(query = "") {
      const units = extractQueryUnits(query, { allowFinalPrefix: true });
      const exact = unique(units.map(u => u.key));
      // Keep conceptMap synonyms as cohesive phrases (never split into loose noise words like "atividades")
      const semanticPhrases = [];
      const fullNorm = normalizeSpace(query);
      if (fullNorm && this.conceptMapNormalized.has(fullNorm)) {
        semanticPhrases.push(...this.conceptMapNormalized.get(fullNorm));
      }
      for (const u of units) {
        const mapped = this.conceptMapNormalized.get(u.key.replace(/-/g, " "));
        if (mapped) semanticPhrases.push(...mapped);
      }
      const cleanSemantic = unique(semanticPhrases).filter(p => p && !exact.includes(p) && p !== fullNorm);
      return { exact, units, semantic: cleanSemantic };
    }

    sourceWords(text = "") {
      return (String(text || "").match(/[A-Za-zÀ-ÖØ-öø-ÿÇç0-9]+/g) || []).filter(word => {
        const clean = normalize(word);
        return clean.length >= 4 && !STOP_WORDS.has(clean);
      });
    }

    searchVocabulary() {
      if (this.vocabulary) return this.vocabulary;
      const map = new Map();
      (this.precomputedVocabulary || []).forEach(item => {
        if (item?.key) map.set(item.key, { key: item.key, display: item.display || item.key, weight: Number(item.weight) || 0 });
      });
      const add = (text, weight = 1) => {
        this.sourceWords(text).forEach(display => {
          const key = normalize(display);
          if (!key || /^\d+$/.test(key)) return;
          const cur = map.get(key) || { key, display, weight: 0 };
          cur.weight += weight;
          if (display !== normalize(display) && cur.display === normalize(cur.display)) cur.display = display;
          map.set(key, cur);
        });
      };
      this.documents.forEach(doc => {
        add(doc.title, 12);
        add((doc.tags || []).join(" "), 7);
        add(`${doc.documentType || doc.kind || ""} ${doc.correspondent || ""}`, 5);
        add(doc.summary || "", 2);
        // Sample chunk headings so academic domain vocabulary (e.g. "estudos", "requisitos", "quebra") is never mis-corrected
        (doc.chunks || []).slice(0, 12).forEach(ch => add(`${ch.heading || ""} ${String(ch.text || "").slice(0, 160)}`, 1));
      });
      [...this.links, ...this.apps, ...this.answers].forEach(item => {
        add(item.title || "", 10);
        add((item.tags || []).join(" "), 6);
        add(`${item.category || ""} ${item.description || item.answer || ""}`, 2);
      });
      Object.entries(this.conceptMap || {}).forEach(([key, values]) => {
        add(key, 8);
        add((values || []).join(" "), 5);
      });
      this.vocabulary = [...map.values()];
      this.vocabularyKeys = new Set(this.vocabulary.map(item => item.key));
      this.vocabularyBuckets = new Map();
      for (const item of this.vocabulary) {
        const bucketKey = `${item.key[0] || ""}:${item.key.length}`;
        if (!this.vocabularyBuckets.has(bucketKey)) this.vocabularyBuckets.set(bucketKey, []);
        this.vocabularyBuckets.get(bucketKey).push(item);
      }
      return this.vocabulary;
    }

    damerau(left = "", right = "", limit = 2) {
      const a = normalize(left), b = normalize(right);
      if (a === b) return 0;
      if (Math.abs(a.length - b.length) > limit) return limit + 1;
      let previous = Array.from({ length: b.length + 1 }, (_, index) => index), beforePrevious = null;
      for (let i = 1; i <= a.length; i++) {
        const current = Array(b.length + 1).fill(0);
        current[0] = i;
        let rowMin = current[0];
        for (let j = 1; j <= b.length; j++) {
          const cost = a[i - 1] === b[j - 1] ? 0 : 1;
          current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + cost);
          if (beforePrevious && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
            current[j] = Math.min(current[j], beforePrevious[j - 2] + 1);
          }
          rowMin = Math.min(rowMin, current[j]);
        }
        if (rowMin > limit) return limit + 1;
        beforePrevious = previous;
        previous = current;
      }
      return previous[b.length];
    }

    spellingCandidate(token = "") {
      const clean = normalize(token);
      this.searchVocabulary();
      if (clean.length < 4 || /^\d+$/.test(clean) || STOP_WORDS.has(clean)) return null;
      if (this.vocabularyKeys.has(clean)) return null;
      // Never "correct" valid plurals/singulars or known joined compounds or live prefix of a known word
      if (clean.endsWith("s") && this.vocabularyKeys.has(clean.slice(0, -1))) return null;
      if (this.vocabularyKeys.has(`${clean}s`)) return null;
      if (detectJoinedCompound(clean)) return null;
      if (clean.length >= 5) {
        for (const known of this.vocabularyKeys) {
          if (known.startsWith(clean) && known.length <= clean.length + 3) return null;
        }
      }
      const limit = clean.length <= 5 ? 1 : 2;
      const candidatePool = [];
      for (let length = clean.length - limit; length <= clean.length + limit; length += 1) {
        candidatePool.push(...(this.vocabularyBuckets.get(`${clean[0] || ""}:${length}`) || []));
      }
      const candidates = candidatePool
        .map(item => {
          const distance = this.damerau(clean, item.key, limit);
          return { ...item, distance, similarity: 1 - distance / Math.max(clean.length, item.key.length) };
        })
        .filter(item => item.distance <= limit && item.similarity >= 0.75)
        .sort((a, b) => a.distance - b.distance || b.similarity - a.similarity || b.weight - a.weight);
      const best = candidates[0], second = candidates[1];
      if (!best) return null;
      if (second && second.distance === best.distance && Math.abs(second.weight - best.weight) < 3 && second.key !== best.key) return null;
      return best;
    }

    correct(query = "") {
      const original = String(query || "").trim();
      if (!original || /["'()]/.test(original) || /(^|\s)-(?!\s)/.test(original) || /\b(?:AND|OR)\b/i.test(original)) {
        return { original, effective: original, corrections: [], changed: false };
      }
      const corrections = [];
      const effective = original.split(/(\s+)/).map(part => {
        if (/^\s+$/.test(part) || part.includes("-")) return part;
        const match = part.match(/^([^A-Za-zÀ-ÖØ-öø-ÿÇç0-9]*)([A-Za-zÀ-ÖØ-öø-ÿÇç0-9]+)(.*)$/);
        if (!match) return part;
        const candidate = this.spellingCandidate(match[2]);
        if (!candidate) return part;
        corrections.push({ from: match[2], to: candidate.display, normalized: candidate.key });
        return `${match[1]}${candidate.display}${match[3]}`;
      }).join("");
      return { original, effective, corrections, changed: corrections.length > 0 && normalize(effective) !== normalize(original) };
    }

    parse(query = "") {
      const raw = String(query || "");
      const exactPhrases = [];
      const without = raw.replace(/"([^"\\]*(?:\\.[^"\\]*)*)"/g, (_, phrase) => {
        const clean = phrase.replace(/\\"/g, '"').trim();
        if (clean) exactPhrases.push(clean);
        return " ";
      });
      const rawTokens = without.match(/\S+/g) || [];
      const excludes = [];
      const visible = [];
      const hasExplicitAnd = rawTokens.some(t => normalize(t) === "and");
      const hasExplicitOr = rawTokens.some(t => normalize(t) === "or");
      rawTokens.forEach(token => {
        const n = normalize(token);
        if (n === "and" || n === "or") return;
        if (token.startsWith("-") && token.length > 1) excludes.push(token.slice(1));
        else visible.push(token);
      });
      const flexQuery = visible.join(" ").trim();
      const flexTerms = this.expandedTerms(flexQuery);
      const uniquePhrases = unique(exactPhrases);
      const phraseRegex = buildFlexiblePhraseRegex(flexQuery);
      const exactNormPhrase = normalize(flexQuery).replace(/\s+/g, " ").trim();
      const excludeUnits = excludes.flatMap(ex => extractQueryUnits(ex, { allowFinalPrefix: false }));
      const semanticRegexes = flexTerms.semantic.map(p => ({
        phrase: p,
        regex: new RegExp(`(^|[^a-z0-9])(${p.split(/\s+/).map(pluralPattern).join("[\\s-]+")})(?=[^a-z0-9]|$)`, "g")
      }));

      return {
        raw,
        flexQuery,
        exactNormPhrase,
        phraseRegex,
        exactPhrases: uniquePhrases,
        strictMatchers: uniquePhrases.map(compileStrictTerm).filter(Boolean),
        flexTerms,
        units: flexTerms.units,
        semanticRegexes,
        excludeTerms: unique(excludeUnits.map(u => u.key)),
        excludeUnits,
        andTerms: hasExplicitAnd ? flexTerms.exact : [],
        orTerms: hasExplicitOr ? flexTerms.exact : [],
        hasExplicitAnd,
        hasExplicitOr
      };
    }

    intent(query = "") {
      const n = normalizeSpace(query);
      const units = new Set(tokenize(query));
      const has = (...terms) => terms.some(term => {
        const t = normalizeSpace(term);
        return t.includes(" ") ? n.includes(t) : units.has(t);
      });
      const intent = { primary: "mixed", app: 0, link: 0, document: 0 };
      if (!n) return intent;
      if (has(
        "calcular", "calcule", "calculo", "calculadora", "simular", "simule",
        "quanto preciso", "preciso tirar", "nota necessaria", "media final",
        "prova final", "tabela da final", "tabela final", "barema",
        "horas complementares", "montador de grade", "calendario academico 2027",
        "calendario 2027", "fluxograma", "onde resolvo"
      )) intent.app += 14;
      if (has(
        "abrir", "acessar", "link", "site", "formulario", "instagram",
        "e-mail", "email", "contato", "whatsapp", "quadro de horarios",
        "provas passadas", "atividades passadas", "pergamum", "suap"
      )) intent.link += 12;
      if (has(
        "documento", "pdf", "arquivo", "regulamento", "resolucao", "lei",
        "norma", "diretriz", "ppc", "matriz", "ementario", "portaria",
        "regimento", "projeto pedagogico", "quebra", "pre-requisito",
        "trancamento", "aproveitamento", "guarda religiosa", "estagio",
        "segunda chamada", "conhecimentos previos"
      )) intent.document += 14;
      const scored = [["app", intent.app], ["link", intent.link], ["document", intent.document]].sort((a, b) => b[1] - a[1]);
      if (scored[0][1] > 0 && scored[0][1] >= scored[1][1] + 4) intent.primary = scored[0][0];
      return intent;
    }

    linkResource(item) {
      const isExt = item.kind === "external" || (item.kind !== "internal" && /^(?:https?:|mailto:|tel:)/i.test(String(item.url || "")));
      const badge = item.badge || item.category || "Link";
      const tags = [...new Set([...(item.keywords || []), ...(item.tags || []), ...(item.aliases || []), item.shortLabel].filter(Boolean))];
      return {
        type: "link", id: item.id, title: item.label || item.title,
        subtitle: `${item.subtitle || badge} · ${isExt ? "Link externo" : "Ferramenta do HUB"}`,
        text: item.description || "", tags,
        status: item.status || "review", url: item.url, scoreBase: 4,
        fileFormat: item.fileFormat || item.format || "Link", correspondent: item.correspondent || (isExt ? "Link externo" : "HUB SI")
      };
    }

    appResource(item) {
      const badge = item.badge || item.category || "App";
      const tags = [...new Set([...(item.keywords || []), ...(item.tags || []), ...(item.aliases || []), item.shortLabel].filter(Boolean))];
      return {
        type: "app", id: item.id, title: item.label || item.title,
        subtitle: `${item.subtitle || badge} · Ferramenta do HUB`,
        text: item.description || "", tags,
        status: item.status || "verified", url: item.url, scoreBase: 5,
        fileFormat: "App", correspondent: "HUB SI"
      };
    }

    answerResource(item) {
      return {
        type: "answer", id: item.id, title: item.title,
        subtitle: item.category || "Resposta direta",
        text: `${item.answer || ""}. ${item.description || ""}`,
        tags: item.tags || [], status: "verified", url: item.url || "#",
        scoreBase: 6, fileFormat: "Info", correspondent: item.sourceLabel || "HUB SI"
      };
    }

    makeResources(browse = false) {
      const cacheKey = browse ? "browseResources" : "resources";
      if (this[cacheKey]) return this[cacheKey];
      const docs = this.documents.flatMap(doc => {
        const chunks = browse
          ? [(doc.chunks || [])[0] || { id: "main", page: 1, heading: doc.documentType || doc.kind || "Documento", text: doc.summary || doc.title || "", normalized: null }]
          : ((doc.chunks || []).length ? doc.chunks : [{ id: "main", page: 1, heading: doc.documentType || doc.kind || "Documento", text: doc.summary || doc.title || "", normalized: null }]);
        return chunks.map((chunk, index) => ({
          type: "document",
          id: browse ? doc.id : `${doc.id}:${chunk.id}`,
          docId: doc.id,
          title: doc.title,
          subtitle: `${doc.documentType || doc.kind || "Documento"} · ${doc.correspondent || ""}`,
          text: browse ? (doc.summary || chunk.text || doc.title) : chunk.text,
          tags: unique([...(doc.tags || []), ...(chunk.semanticTags || [])]),
          status: doc.status,
          url: doc.sourceUrl || doc.pdfUrl,
          scoreBase: doc.status === "verified" ? 6 : 3,
          fileFormat: doc.fileFormat,
          correspondent: doc.correspondent,
          documentType: doc.documentType || doc.kind,
          chunk,
          chunkIndex: index,
          normalized: { doc: doc.normalized || null, chunk: chunk.normalized || null, browse }
        }));
      });
      this[cacheKey] = [
        ...docs,
        ...this.links.map(i => this.linkResource(i)),
        ...this.apps.map(i => this.appResource(i)),
        ...this.answers.map(i => this.answerResource(i))
      ];
      return this[cacheKey];
    }

    fields(r) {
      if (r._searchFields) return r._searchFields;
      const title = r.title || "";
      const text = `${r.chunk?.heading || ""} ${r.text || ""}`;
      const tags = (r.tags || []).join(" ");
      const meta = `${r.subtitle || ""} ${r.correspondent || ""} ${r.documentType || ""} ${r.fileFormat || ""} ${r.status || ""}`;
      const pre = r.normalized || {}, docPre = pre.doc || {}, chunkPre = pre.chunk || {};
      const titleNorm = docPre.title || normalize(title);
      const textNorm = pre.browse
        ? (docPre.summary || normalize(text))
        : `${chunkPre.heading || normalize(r.chunk?.heading || "")} ${chunkPre.text || normalize(r.text || "")}`.trim();
      const tagNorm = [docPre.tags || "", chunkPre.tags || ""].filter(Boolean).join(" ") || normalize(tags);
      const metaNorm = docPre.meta || normalize(meta);
      const fields = {
        title, text, tags, meta,
        all: `${title} ${text} ${tags} ${meta}`,
        titleNorm, textNorm, tagNorm, metaNorm,
        correspondentNorm: normalize(r.correspondent || ""),
        documentTypeNorm: normalize(r.documentType || ""),
        fileFormatNorm: normalize(r.fileFormat || ""),
        allNorm: `${titleNorm} ${textNorm} ${tagNorm} ${metaNorm}`
      };
      try { Object.defineProperty(r, "_searchFields", { value: fields, configurable: true }); }
      catch (_) { r._searchFields = fields; }
      return fields;
    }

    score(r, query, filters, intent, parsed) {
      filters = filters || {};
      if (filters.type && filters.type !== "all" && r.type !== filters.type) return null;
      if (filters.status && filters.status !== "all" && r.status !== filters.status) return null;
      if (filters.docType && filters.docType !== "all" && r.documentType !== filters.docType) return null;
      if (filters.correspondent && filters.correspondent !== "all" && r.correspondent !== filters.correspondent) return null;
      if (filters.format && filters.format !== "all" && r.fileFormat !== filters.format) return null;

      const trimmed = String(query || "").trim();
      if (!trimmed) {
        return {
          ...r, score: r.scoreBase, rankTier: 9,
          exactTerms: [], semanticTerms: [], strictTerms: [],
          matchPhrase: "", matchedUnitKeys: [], queryMode: "normal",
          matchSources: { browse: true }
        };
      }

      const f = this.fields(r);
      const { titleNorm, textNorm, tagNorm, metaNorm, allNorm } = f;

      // 1. Exclusions (word-boundary aware)
      if (parsed.excludeUnits.some(u => matchUnitInText(allNorm, u).count > 0)) return null;

      // 2. Quoted strict phrase matchers
      if (parsed.strictMatchers.some(matcher => !containsStrictTerm(f.all, matcher))) return null;

      const units = parsed.units || [];
      let score = r.scoreBase;
      let matched = false;
      const ms = {
        title: false, text: false, tag: false, meta: false,
        semantic: false, semanticText: false, strict: false,
        phraseTitle: false, phraseText: false, phraseExactText: false,
        browse: false
      };
      const mark = (field, pts) => { ms[field] = true; matched = true; score += pts; };

      // Quoted strict phrases
      for (const matcher of parsed.strictMatchers) {
        if (containsStrictTerm(f.title, matcher)) { mark("title", 120); ms.strict = true; ms.phraseTitle = true; }
        if (containsStrictTerm(f.text, matcher)) { mark("text", 75); ms.strict = true; ms.phraseText = true; }
        if (containsStrictTerm(f.tags, matcher)) { mark("tag", 28); ms.strict = true; }
        if (containsStrictTerm(f.meta, matcher)) { mark("meta", 22); ms.strict = true; }
      }

      // Flexible multi-word exact phrase match (hyphen/space/plural tolerant)
      if (parsed.phraseRegex) {
        const tHit = countRegexMatches(titleNorm, parsed.phraseRegex, 3);
        if (tHit.count > 0) {
          mark("title", 115);
          ms.phraseTitle = true;
        }
        const bHit = countRegexMatches(textNorm, parsed.phraseRegex, 4);
        if (bHit.count > 0) {
          mark("text", 78 + Math.min(18, Math.log2(bHit.count) * 8));
          ms.phraseText = true;
          // Exact singular/verbatim phrase tie-breaker (e.g. "quebra de pre-requisito" > "quebra de pre-requisitos")
          if (parsed.exactNormPhrase && textNorm.includes(parsed.exactNormPhrase)) {
            score += 18;
            ms.phraseExactText = true;
          }
        }
        const tagHit = countRegexMatches(tagNorm, parsed.phraseRegex, 2);
        if (tagHit.count > 0) mark("tag", 14);
        const metaHit = countRegexMatches(metaNorm, parsed.phraseRegex, 2);
        if (metaHit.count > 0) mark("meta", 10);
      }

      // Per-unit word-boundary & compound scoring
      const matchedUnitKeys = [];
      const exactTitleUnits = [];
      const textPositions = [];
      let wholeWordMatches = 0;
      let prefixOnlyMatches = 0;

      for (const unit of units) {
        const th = matchUnitInText(titleNorm, unit);
        const bh = matchUnitInText(textNorm, unit);
        const gh = matchUnitInText(tagNorm, unit);
        const mh = matchUnitInText(metaNorm, unit);

        const anyHit = th.count > 0 || bh.count > 0 || gh.count > 0 || mh.count > 0;
        if (!anyHit) continue;

        matchedUnitKeys.push(unit.key);
        const isExact = th.exact || bh.exact || gh.exact || mh.exact;
        if (isExact) wholeWordMatches += 1;
        else prefixOnlyMatches += 1;

        const mult = isExact ? 1 : 0.55;
        if (th.count > 0) {
          mark("title", saturatedTf(th.count, 30 * (th.exact ? 1 : 0.55)));
          if (th.exact) exactTitleUnits.push(unit.key);
        }
        if (bh.count > 0) {
          mark("text", saturatedTf(bh.count, 16 * (bh.exact ? 1 : 0.55)));
          textPositions.push(bh.positions);
        }
        if (gh.count > 0) mark("tag", saturatedTf(gh.count, 10 * mult));
        if (mh.count > 0) mark("meta", saturatedTf(mh.count, 7 * mult));
      }

      // Cohesive semantic phrase matches (conceptMap — whole phrases only, never loose fragments)
      for (const sem of parsed.semanticRegexes || []) {
        const bHit = countRegexMatches(textNorm, sem.regex, 2);
        if (bHit.count > 0) {
          mark("semantic", 9);
          ms.semanticText = true;
        } else if (countRegexMatches(`${titleNorm} ${tagNorm}`, sem.regex, 1).count > 0) {
          mark("semantic", 6);
        }
      }

      // Non-first document chunks without internal text/semantic evidence shouldn't multiply
      if (r.type === "document" && !ms.text && !ms.semanticText && Number(r.chunkIndex || 0) > 0) return null;

      if (!matched) return null;

      // Proximity boost within the same passage/chunk
      if (units.length >= 2 && textPositions.length >= 2) {
        const span = minSpanProximity(textPositions);
        if (span <= 45) score += 38;
        else if (span <= 120) score += 22;
        else if (span <= 260) score += 10;
      }

      // Coverage bonus at chunk/resource level
      const coverage = units.length ? matchedUnitKeys.length / units.length : 1;
      if (units.length >= 2) {
        if (matchedUnitKeys.length === units.length) score += 45;
        else score += Math.round(coverage * 18);
      }

      // Gentle intent alignment (only when item actually matched well)
      if (coverage >= 0.99 || units.length <= 1) {
        if (r.type === intent.primary) score += 16;
        else if (intent.primary !== "mixed" && r.type !== intent.primary) score -= 4;
        if (r.type === "app") score += Math.round(intent.app * 0.6);
        if (r.type === "link") score += Math.round(intent.link * 0.6);
        if (r.type === "document") score += Math.round(intent.document * 0.6);
      }
      if (r.type === "document" && r.status === "verified") score += 4;

      // Rank tiers (lower is better):
      // 0: Exact title equality
      // 1: Exact phrase or all query terms in title
      // 2: Exact phrase in body text (or verified full-coverage body match with tight proximity)
      // 3: Partial title match (with full coverage on multi-word) or full-coverage body text
      // 4: Tag / metadata match
      // 5: Text match
      // 6: Semantic / partial fallback
      const normTitleClean = normalizeSpace(f.title);
      const normQueryClean = normalizeSpace(parsed.flexQuery);
      const allInTitle = units.length > 0 && exactTitleUnits.length === units.length;
      const fullCoverage = units.length === 0 || matchedUnitKeys.length === units.length;

      let tier = 6;
      if ((normQueryClean && normTitleClean === normQueryClean) || parsed.strictMatchers.some(m => rawSearchText(f.title).trim() === m.needle)) {
        tier = 0;
      } else if (ms.phraseTitle || allInTitle) {
        tier = 1;
      } else if (ms.phraseText) {
        tier = 2;
      } else if (fullCoverage && ms.title) {
        tier = 2;
      } else if (fullCoverage && ms.text) {
        tier = 3;
      } else if (fullCoverage && (ms.tag || ms.meta)) {
        tier = 4;
      } else if (ms.title || ms.text) {
        tier = 5;
      }

      // Title conciseness bonus when the query matches the title directly (e.g. "PPC 2024" -> "IFBA VCA BSI PPC 2024" > longer derivative titles)
      if (ms.phraseTitle || allInTitle) {
        const titleRatio = Math.min(1, (normQueryClean.length || 1) / Math.max(normTitleClean.length, 1));
        score += Math.round(titleRatio * 55);
      }

      // Penalize prefix-only vs whole-word on same tier
      if (wholeWordMatches === 0 && prefixOnlyMatches > 0) score -= 12;

      return {
        ...r,
        score: Math.round(score * 10) / 10,
        rankTier: tier,
        matchedUnitKeys,
        exactTerms: parsed.flexTerms.exact,
        semanticTerms: parsed.flexTerms.semantic,
        strictTerms: parsed.exactPhrases,
        excludeTerms: parsed.excludeTerms,
        matchPhrase: parsed.flexQuery,
        queryMode: parsed.exactPhrases.length ? "exact" : parsed.hasExplicitOr ? "or" : parsed.hasExplicitAnd ? "and" : "normal",
        matchSources: ms
      };
    }

    group(results, parsed) {
      const units = parsed?.units || [];
      const groups = new Map();
      const others = [];

      for (const r of results) {
        if (r.type !== "document") {
          const matchedSet = new Set(r.matchedUnitKeys || []);
          others.push({
            ...r,
            fullCoverage: units.length === 0 || units.every(u => matchedSet.has(u.key)),
            matchedCoverageCount: matchedSet.size
          });
          continue;
        }
        if (!groups.has(r.docId)) groups.set(r.docId, []);
        groups.get(r.docId).push(r);
      }

      const docs = [...groups.values()].map(matches => {
        // Compute document-wide union of matched units across title/meta/chunks
        const docMatchedUnits = new Set();
        for (const m of matches) {
          (m.matchedUnitKeys || []).forEach(k => docMatchedUnits.add(k));
        }
        const fullCoverage = units.length === 0 || units.every(u => docMatchedUnits.has(u.key));

        const sorted = [...matches].sort((a, b) =>
          (b.matchedUnitKeys?.length || 0) - (a.matchedUnitKeys?.length || 0) ||
          (a.rankTier ?? 99) - (b.rankTier ?? 99) ||
          b.score - a.score
        );
        const best = sorted[0];

        // Count real text-matched chunks (for multi-word full-coverage docs, prefer chunks with phrase or multi-term hits first)
        const internalAll = sorted.filter(i => i.matchSources?.text || i.matchSources?.semanticText);
        const internalStrong = units.length >= 2
          ? internalAll.filter(i => i.matchSources?.phraseText || (i.matchedUnitKeys?.length || 0) === units.length)
          : internalAll;
        const internal = internalStrong.length ? internalStrong : internalAll;

        const evidence = internal.length ? internal : sorted.slice(0, 1);
        const seen = new Set();
        const matchedChunks = evidence
          .map(i => i.chunk)
          .filter(Boolean)
          .filter(c => {
            const key = [c.id || "", c.page || "", compactText(c.text || "", 80)].join("::");
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
          });

        const doc = this.docById.get(best.docId) || {};
        const validPage = value => {
          if (value === null || value === undefined) return "";
          const clean = String(value).trim();
          if (!clean || /^[-–—]+$/.test(clean)) return "";
          return /^\d+$/.test(clean) && Number(clean) > 0 ? clean : "";
        };
        const pages = unique(evidence.map(i => validPage(i.chunk?.page)).filter(Boolean));
        const kind = doc.documentType || doc.kind || best.documentType || "Documento";
        const pagesText = pages.length === 1
          ? `página ${pages[0]}`
          : pages.length > 1
            ? `páginas ${pages.slice(0, 3).join(", ")}${pages.length > 3 ? ` e mais ${pages.length - 3}` : ""}`
            : "";
        const subtitle = internal.length
          ? [
              kind,
              `${internal.length} trecho${internal.length === 1 ? "" : "s"} encontrado${internal.length === 1 ? "" : "s"}`,
              pagesText
            ].filter(Boolean).join(" · ")
          : [kind, best.matchSources?.title ? "encontrado pelo título" : "encontrado por metadados"].join(" · ");

        // Capped log bonus for multiple strong matching passages (favors core governing regulations over passing mentions)
        const chunkBonus = internal.length > 1 ? Math.min(20, Math.round(Math.log2(internal.length) * 8)) : 0;
        const docTier = fullCoverage
          ? Math.min(...sorted.map(i => i.rankTier ?? 99))
          : Math.max(5, Math.min(...sorted.map(i => i.rankTier ?? 99)));

        return {
          ...evidence[0],
          id: best.docId,
          score: Math.round((best.score + chunkBonus) * 10) / 10,
          rankTier: docTier,
          fullCoverage,
          matchedCoverageCount: docMatchedUnits.size,
          subtitle,
          matchCount: internal.length,
          matchedPages: pages,
          matchedChunks,
          groupedMatches: sorted,
          text: evidence[0]?.text || doc.summary || doc.title
        };
      });

      return [...docs, ...others];
    }

    search(query = "", filters = {}) {
      const correction = this.correct(query);
      const effective = correction.changed ? correction.effective : String(query || "");
      const parsed = this.parse(effective);
      const intent = this.intent(parsed.flexQuery || effective);
      const resources = this.makeResources(!effective.trim());
      const scored = [];
      for (const resource of resources) {
        const result = this.score(resource, effective, filters, intent, parsed);
        if (result) scored.push(result);
      }

      const grouped = this.group(scored, parsed);
      const units = parsed.units || [];
      const requireStrictAnd = effective.trim().length > 0 && units.length >= 2 && !parsed.hasExplicitOr;

      let pool = grouped;
      if (requireStrictAnd) {
        const strictHits = grouped.filter(item => item.fullCoverage);
        if (strictHits.length > 0) {
          pool = strictHits;
        } else if (parsed.hasExplicitAnd) {
          pool = [];
        } else {
          // Graceful partial fallback ONLY when strict AND produces 0 results
          pool = grouped.filter(item => (item.matchedCoverageCount || 0) > 0);
        }
      } else if (effective.trim().length > 0 && units.length === 1) {
        // Single-term query: prefer direct matches over semantic-only matches if direct matches exist
        const directHits = grouped.filter(item => item.fullCoverage);
        if (directHits.length > 0) {
          pool = directHits;
        }
      }

      const ordered = pool.sort((a, b) =>
        Number(Boolean(b.fullCoverage)) - Number(Boolean(a.fullCoverage)) ||
        (b.matchedCoverageCount || 0) - (a.matchedCoverageCount || 0) ||
        (a.rankTier ?? 99) - (b.rankTier ?? 99) ||
        b.score - a.score ||
        String(a.title || "").localeCompare(String(b.title || ""), "pt-BR")
      );

      const seen = new Set();
      const results = [];
      for (const r of ordered) {
        const key = `${r.type}:${normalize(r.title || "")}:${normalize(r.url || r.id || "")}`;
        if (seen.has(key)) continue;
        seen.add(key);
        results.push(r);
        if (results.length >= 160) break;
      }
      return { query: String(query || ""), effectiveQuery: effective, correction, results };
    }
  }

  return {
    HubSearchEngine,
    extractQueryUnits,
    buildFlexiblePhraseRegex,
    normalize,
    STOP_WORDS,
    SHORT_ALLOW
  };
});
