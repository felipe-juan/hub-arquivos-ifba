(() => {
  'use strict';

  if (window.HUB_SEARCH?.active) return;

  const scriptUrl = new URL(document.currentScript?.src || 'sidebar/hub-search.js', location.href);
  const rootUrl = new URL('../', scriptUrl);
  const registryUrl = new URL('hub-registry.json', scriptUrl);
  const academicUrl = new URL('hub-academic-search.json', scriptUrl);
  const offlineUrl = new URL('../apps/assistente/offline-data.json', scriptUrl);
  const GROUPS = Object.freeze([
    ['document', 'Documentos', 'file'],
    ['app', 'Apps', 'grid'],
    ['professor', 'Professores', 'users'],
    ['discipline', 'Disciplinas', 'book'],
    ['link', 'Links', 'link']
  ]);
  const iconSvg = (name, size = 15) => window.HUB_ICONS?.svg ? window.HUB_ICONS.svg(name, size) : '';
  const LIMITS = Object.freeze({ document: 5, app: 4, professor: 4, discipline: 4, link: 4 });
  const STOPWORDS = new Set(['a','as','o','os','de','da','das','do','dos','e','em','no','na','nos','nas','para','por','com','que','se','um','uma','ao','aos','me','quero','abrir','abre','mostrar','mostra']);
  const SHORT_ALLOW = new Set(['si','ti','ia','ru','bd','lp','so','sei','bsi','tcc','acc','ppc','acp','cap','cre']);
  const COMPOUND_PREFIXES = new Set(['pre','pos','co','sub','semi','anti','auto','inter','intra','micro','macro','multi','recem','super','ultra','vice','tecnico','e']);
  const CORE_VOCABULARY = Object.freeze(['trancamento','matricula','calendario','fluxograma','calculo','barema','professor','disciplina','jubilamento','estagio','ppc']);

  let index = [];
  let vocabulary = [];
  let loading = null;
  let indexPartial = true;
  let lastLoadedAt = 0;
  let retryTimer = 0;
  let overlay = null;
  let overlayInput = null;
  let resultsRoot = null;
  let currentQuery = '';
  let activeResultIndex = -1;
  let previousFocus = null;

  const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);

  function normalize(value = '') {
    return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
      .replace(/\btranacamento\b/g, 'trancamento')
      .replace(/\btrancamneto\b/g, 'trancamento')
      .replace(/\bmatricual\b/g, 'matricula')
      .replace(/\bmatriucula\b/g, 'matricula')
      .replace(/\bcauculo\b/g, 'calculo')
      .replace(/\bcaledario\b/g, 'calendario')
      .replace(/\bfluxogama\b/g, 'fluxograma')
      .replace(/[^a-z0-9]+/g, ' ').trim();
  }

  function tokens(value = '') {
    const raw = String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
      .replace(/\btranacamento\b/g, 'trancamento').replace(/\btrancamneto\b/g, 'trancamento')
      .replace(/\bmatricual\b/g, 'matricula').replace(/\bmatriucula\b/g, 'matricula')
      .replace(/\bcauculo\b/g, 'calculo').replace(/\bcaledario\b/g, 'calendario')
      .replace(/\bfluxogama\b/g, 'fluxograma')
      .replace(/[^a-z0-9\s-]/g, ' ').replace(/-{2,}/g, ' ').trim();
    const parts = raw.split(/\s+/).map(t => t.replace(/^-+|-+$/g, '')).filter(Boolean);
    const out = [];
    for (let i = 0; i < parts.length; i += 1) {
      const tok = parts[i];
      if (tok.includes('-')) {
        const segs = tok.split('-').filter(Boolean);
        if (segs.length >= 2) { out.push(segs.join('-')); continue; }
      }
      if (i < parts.length - 1 && COMPOUND_PREFIXES.has(tok) && !STOPWORDS.has(parts[i + 1]) && parts[i + 1].length >= 4) {
        out.push(`${tok}-${parts[i + 1]}`);
        i += 1;
        continue;
      }
      if (STOPWORDS.has(tok)) continue;
      if (tok.length >= 3 || SHORT_ALLOW.has(tok) || /^\d{4}$/.test(tok)) out.push(tok);
    }
    return [...new Set(out)];
  }

  function unitVariants(token) {
    if (token.includes('-')) {
      const [p, s] = token.split('-');
      const doubled = (p === 'co' || p === 'pre' || p === 'semi') && /^[rs]/.test(s) ? `${p}${s[0]}${s}` : '';
      return [...new Set([`${p} ${s}`, `${p}${s}`, doubled].filter(Boolean))];
    }
    for (const p of ['pre','pos','co','semi']) {
      if (token.startsWith(p) && token.length >= p.length + 6) {
        let rest = token.slice(p.length);
        if ((p === 'co' || p === 'pre' || p === 'semi') && (rest.startsWith('rr') || rest.startsWith('ss'))) rest = rest.slice(1);
        if (rest.startsWith('requisit') || rest.startsWith('gradua') || rest.startsWith('presenc')) {
          return [`${p} ${rest}`, token, `${p}${rest}`];
        }
      }
    }
    return [token];
  }

  function hasWordMatch(haystack, wordList, token, allowPrefix) {
    for (const variant of unitVariants(token)) {
      if (variant.includes(' ')) {
        const re = new RegExp(`(?:^| )${variant.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}s?(?: |$)`);
        if (re.test(haystack)) return 'exact';
      } else {
        const base = variant.length >= 5 && variant.endsWith('s') ? variant.slice(0, -1) : variant;
        if (wordList.some(w => w === variant || w === base || w === `${base}s`)) return 'exact';
        if (allowPrefix && variant.length >= 3 && wordList.some(w => w.startsWith(variant))) return 'prefix';
      }
    }
    return '';
  }

  function boundedDistance(a, b, max = 2) {
    a = String(a || ''); b = String(b || '');
    if (a === b) return 0;
    if (!a || !b) return Math.max(a.length, b.length);
    if (Math.abs(a.length - b.length) > max) return max + 1;
    let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i += 1) {
      const current = [i];
      let rowMin = current[0];
      for (let j = 1; j <= b.length; j += 1) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        const value = Math.min(current[j - 1] + 1, previous[j] + 1, previous[j - 1] + cost);
        current[j] = value;
        rowMin = Math.min(rowMin, value);
      }
      if (rowMin > max) return max + 1;
      previous = current;
    }
    return previous[b.length];
  }

  function resolveHref(value = '') {
    const raw = String(value || '').trim();
    if (!raw) return '';
    if (window.HUB_URLS?.resolve) return window.HUB_URLS.resolve(raw, { root: rootUrl });
    try {
      if (/^(?:https?:|mailto:|tel:)/iu.test(raw)) return raw;
      if (raw.startsWith('#')) return new URL(`index.html${raw}`, rootUrl).href;
      return new URL(raw.replace(/^\.\//, ''), rootUrl).href;
    } catch { return ''; }
  }

  function assistantHref(query) {
    const url = new URL('apps/assistente/', rootUrl);
    if (String(query || '').trim()) url.searchParams.set('q', String(query).trim());
    return url.href;
  }

  function searchAliases(item = {}, kind = '') {
    const key = normalize([item.id, item.title, item.name, item.url].filter(Boolean).join(' '));
    const aliases = [];
    if (kind === 'app' && (key.includes('media final') || key.includes('prova final'))) aliases.push('calculadora calculo nota media notas final prova');
    if (key.includes('calendario')) aliases.push('datas prazos feriados recesso letivo cronograma');
    if (key.includes('barema')) aliases.push('atividade complementar atividades complementares horas');
    if (key.includes('fluxograma')) aliases.push('matriz curricular grade curriculo');
    if (key.includes('suap')) aliases.push('sistema aluno login boletim matricula');
    if (key.includes('portal')) aliases.push('ifba site institucional campus conquista');
    return aliases.join(' ');
  }

  function normalizeItem(item = {}, kind = '') {
    if (item?.placement && item.placement.search === false) return null;
    const cleanKind = kind || item.kind || 'link';
    const title = String(item.label || item.title || item.name || '').trim();
    if (!title) return null;
    const badge = String(item.badge || item.category || '').trim();
    const summary = String(item.summary || item.description || '').trim();
    const tags = [...new Set((window.HUB_REGISTRY?.keywords ? window.HUB_REGISTRY.keywords(item) : (item.tags || [])).map(String).filter(Boolean))];
    const snippetText = (Array.isArray(item.snippets) ? item.snippets.slice(0, 6) : []).map(c => `${c.heading || ''} ${c.text || ''}`).join(' ');
    const searchText = normalize([title, item.subtitle || '', summary, badge, item.group || '', ...tags, searchAliases(item, cleanKind), snippetText].join(' '));
    const titleNorm = normalize(title);
    const words = [...new Set(searchText.split(' ').filter(w => w.length > 2))];
    const url = cleanKind === 'professor' || cleanKind === 'discipline'
      ? assistantHref(item.query || `${cleanKind === 'professor' ? 'professor' : 'informações sobre'} ${title}`)
      : resolveHref(item.url || item.href || '');
    if (!url) return null;
    return {
      id: String(item.id || `${cleanKind}-${titleNorm}`).trim(),
      kind: cleanKind,
      title, summary, badge, tags, url,
      icon: String(item.icon || '').trim(),
      accent: String(item.accent || '').trim(),
      openMode: String(item.openMode || '').trim(),
      titleNorm, searchText, words,
      query: String(item.query || '').trim()
    };
  }

  function dedupe(items) {
    const seen = new Set();
    const result = [];
    for (const item of items) {
      if (!item) continue;
      const key = `${item.kind}|${normalize(item.id || item.url || item.title)}`;
      if (!key || seen.has(key)) continue;
      seen.add(key); result.push(item);
    }
    return result;
  }

  function fallbackFromDom() {
    const items = [];
    for (const anchor of document.querySelectorAll('#appsMenu a, #sidebarLinksList a, #sidebarExternalLinks a')) {
      const parent = anchor.closest('#appsMenu, #sidebarLinksList, #sidebarExternalLinks');
      const kind = parent?.id === 'appsMenu' ? 'app' : 'link';
      const title = (anchor.querySelector('.sidebar-label')?.textContent || anchor.textContent).trim();
      const emoji = (anchor.querySelector('span[aria-hidden]')?.textContent || '').trim();
      if (title) items.push(normalizeItem({ title, url: anchor.href, emoji }, kind));
    }
    return items;
  }

  async function loadJson(url) {
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort('timeout'), 5000) : 0;
    try {
      const response = await fetch(url, { cache: 'default', signal: controller ? controller.signal : undefined });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return await response.json();
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async function loadIndex({ force = false } = {}) {
    const fresh = Date.now() - lastLoadedAt < 5 * 60 * 1000;
    if (!force && index.length && fresh && !indexPartial) return index;
    if (loading) return loading;
    loading = (async () => {
      const results = await Promise.allSettled([loadJson(registryUrl), loadJson(offlineUrl), loadJson(academicUrl)]);
      const [registryResult, offlineResult, academicResult] = results;
      const registry = registryResult.status === 'fulfilled' ? registryResult.value : {};
      const offline = offlineResult.status === 'fulfilled' ? offlineResult.value : {};
      const academic = academicResult.status === 'fulfilled' ? academicResult.value : {};
      const collected = [];
      for (const app of registry.apps || []) collected.push(normalizeItem(app, 'app'));
      for (const link of [...(registry.links || []), ...(registry.externalLinks || [])]) collected.push(normalizeItem(link, 'link'));
      for (const item of offline.items || []) collected.push(normalizeItem(item, item.kind));
      for (const item of academic.items || []) collected.push(normalizeItem(item, item.kind));
      collected.push(...fallbackFromDom());
      index = dedupe(collected);
      indexPartial = results.some(result => result.status !== 'fulfilled');
      lastLoadedAt = Date.now();
      const frequencies = new Map(CORE_VOCABULARY.map(word => [word, 100]));
      for (const item of index) for (const word of item.words) frequencies.set(word, (frequencies.get(word) || 0) + 1);
      vocabulary = [...frequencies].filter(([word]) => word.length >= 4).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([word]) => word);
      clearTimeout(retryTimer);
      if (indexPartial && navigator.onLine !== false) retryTimer = setTimeout(() => { loadIndex({ force:true }).catch(() => {}); }, 4000);
      return index;
    })().catch(error => {
      console.warn('Busca global: índice local indisponível:', error);
      if (!index.length) index = dedupe(fallbackFromDom());
      indexPartial = true;
      lastLoadedAt = Date.now();
      return index;
    }).finally(() => { loading = null; });
    return loading;
  }

  function scoreItem(item, query, rawQuery = query) {
    const q = normalize(query);
    if (!q) return { score: 0, matched: 0, total: 0 };
    const qTokens = tokens(rawQuery);
    if (!qTokens.length) return { score: 0, matched: 0, total: 0 };
    const titleWords = item.titleNorm.split(' ').filter(Boolean);
    let score = 0;
    if (item.titleNorm === q) score += 220;
    else if (item.titleNorm.startsWith(q) && (item.titleNorm.length === q.length || item.titleNorm[q.length] === ' ')) score += 150;
    else if (new RegExp(`(?:^| )${q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?: |$)`).test(item.titleNorm)) score += 120;
    else if (new RegExp(`(?:^| )${q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?: |$)`).test(item.searchText)) score += 90;

    let matched = 0;
    qTokens.forEach((token, idx) => {
      const isLast = idx === qTokens.length - 1;
      const allowPrefix = isLast && (qTokens.length === 1 ? token.length >= 3 : token.length >= 4);
      let tokenScore = 0;
      const titleHit = hasWordMatch(item.titleNorm, titleWords, token, allowPrefix);
      const bodyHit = titleHit ? '' : hasWordMatch(item.searchText, item.words, token, allowPrefix);
      if (titleHit === 'exact') tokenScore = 58;
      else if (titleHit === 'prefix') tokenScore = 36;
      else if (bodyHit === 'exact') tokenScore = 34;
      else if (bodyHit === 'prefix') tokenScore = 20;
      else if (!token.includes('-')) {
        const threshold = token.length >= 8 ? 2 : token.length >= 5 ? 1 : 0;
        if (threshold) {
          let best = threshold + 1;
          for (const word of item.words) {
            if (Math.abs(word.length - token.length) > threshold) continue;
            const distance = boundedDistance(token, word, threshold);
            if (distance < best) best = distance;
            if (best === 1) break;
          }
          if (best <= threshold) tokenScore = 18 - (best * 4);
        }
      }
      if (tokenScore > 0) matched += 1;
      score += tokenScore;
    });
    if (!matched) return { score: 0, matched: 0, total: qTokens.length };
    if (matched === qTokens.length) score += 45;
    if (item.kind === 'app' && q.length <= 6 && matched === qTokens.length) score += 5;
    return { score: Math.max(0, score), matched, total: qTokens.length };
  }

  function search(query) {
    const scored = index.map(item => {
      const res = scoreItem(item, query, query);
      return { item, score: res.score, matched: res.matched, total: res.total };
    }).filter(entry => entry.score > 0);
    const strict = scored.filter(entry => entry.total <= 1 || entry.matched === entry.total);
    const pool = strict.length ? strict : scored;
    return pool.sort((a, b) => (b.matched - a.matched) || (b.score - a.score) || a.item.title.localeCompare(b.item.title, 'pt-BR'));
  }

  function bestWordSuggestion(token) {
    const q = normalize(token);
    if (q.length < 4 || vocabulary.includes(q)) return '';
    const max = q.length >= 9 ? 2 : 1;
    let best = ''; let bestDistance = max + 1;
    for (const word of vocabulary) {
      if (Math.abs(word.length - q.length) > max) continue;
      if (q.length >= 5 && word[0] !== q[0]) continue;
      const distance = boundedDistance(q, word, max);
      if (distance < bestDistance) { best = word; bestDistance = distance; if (distance === 1) break; }
    }
    return bestDistance <= max ? best : '';
  }

  function suggestionFor(query) {
    const rawTokens = normalize(query).split(' ').filter(Boolean);
    let changed = false;
    const corrected = rawTokens.map(token => {
      if (STOPWORDS.has(token) || token.length < 4) return token;
      const candidate = bestWordSuggestion(token);
      if (candidate && candidate !== token) { changed = true; return candidate; }
      return token;
    });
    return changed ? corrected.join(' ') : '';
  }

  function groupResults(entries) {
    const grouped = Object.fromEntries(GROUPS.map(([kind]) => [kind, []]));
    for (const entry of entries) {
      const group = grouped[entry.item.kind];
      if (!group || group.length >= (LIMITS[entry.item.kind] || 4)) continue;
      group.push(entry);
    }
    return grouped;
  }

  function resultRow(entry, icon) {
    const item = entry.item;
    const attrs = window.HUB_REGISTRY?.targetAttrs ? window.HUB_REGISTRY.targetAttrs(item, item.url) : '';
    const rowIconKey = window.HUB_ICONS?.forItem ? window.HUB_ICONS.forItem(item, item.kind) : icon;
    const rowTone = window.HUB_ICONS?.tone ? window.HUB_ICONS.tone(item, item.kind) : 'emerald';
    return `<a class="hub-search-result" href="${escapeHtml(item.url)}"${attrs} data-search-kind="${escapeHtml(item.kind)}">
      <span class="hub-search-result-icon" data-icon-tone="${escapeHtml(rowTone)}" aria-hidden="true">${iconSvg(rowIconKey, 16)}</span>
      <span class="hub-search-result-copy"><strong>${escapeHtml(item.title)}</strong>${item.summary ? `<small>${escapeHtml(item.summary)}</small>` : ''}</span>
      <span class="hub-search-result-arrow" aria-hidden="true">›</span>
    </a>`;
  }

  function render(query) {
    if (!resultsRoot) return;
    const q = String(query || '').trim();
    currentQuery = q;
    if (!q) {
      activeResultIndex = -1;
      overlayInput?.removeAttribute?.('aria-activedescendant');
      resultsRoot.innerHTML = `<div class="hub-search-empty hub-search-intro"><strong>Encontre qualquer coisa no HUB</strong><p>Digite o nome de um documento, app, professor, disciplina ou serviço.</p><span>Exemplos: cálculo, PPC, calendário, trancamento, Allan.</span></div>`;
      return;
    }
    const easter = window.HUB_EASTER_EGGS?.match?.(q) || null;
    const easterMarkup = easter
      ? `<section class="hub-search-group hub-search-easter" data-search-group="easter"><h3><span class="hub-search-group-ico" aria-hidden="true">${iconSvg(easter.icon, 14)}</span> Atalho secreto · Easter Egg</h3><button type="button" class="hub-search-result hub-search-easter-btn" data-easter-trigger="${escapeHtml(easter.id)}"><span class="hub-search-result-icon" aria-hidden="true">${iconSvg(easter.icon, 16)}</span><span class="hub-search-result-copy"><strong>${escapeHtml(easter.title)}</strong><small>${escapeHtml(easter.subtitle)} · Pressione Enter para abrir</small></span><span class="hub-search-result-arrow" aria-hidden="true">↵</span></button></section>`
      : '';
    const entries = search(q);
    const grouped = groupResults(entries);
    const suggestion = easter ? '' : suggestionFor(q);
    const sections = [];
    for (const [kind, label, icon] of GROUPS) {
      const items = grouped[kind] || [];
      if (!items.length) continue;
      sections.push(`<section class="hub-search-group" data-search-group="${kind}"><h3><span class="hub-search-group-ico" aria-hidden="true">${iconSvg(icon, 14)}</span> ${label}</h3>${items.map(entry => resultRow(entry, icon)).join('')}</section>`);
    }
    const ask = `<section class="hub-search-group hub-search-ask" data-search-group="assistant"><h3><span class="hub-search-group-ico" aria-hidden="true">${iconSvg('chat', 14)}</span> Perguntar ao Assistente</h3><a class="hub-search-result hub-search-assistant" href="${escapeHtml(assistantHref(q))}"><span class="hub-search-result-icon" aria-hidden="true">${iconSvg('chat', 16)}</span><span class="hub-search-result-copy"><strong>Perguntar “${escapeHtml(q)}”</strong><small>Abra o Assistente já com esta pergunta.</small></span><span class="hub-search-result-arrow" aria-hidden="true">›</span></a></section>`;
    const suggestionMarkup = suggestion && suggestion !== normalize(q)
      ? `<button class="hub-search-suggestion" type="button" data-search-suggestion="${escapeHtml(suggestion)}">Não encontrou exatamente “${escapeHtml(q)}”? <b>Você quis dizer “${escapeHtml(suggestion)}”?</b></button>`
      : '';
    if (easter && !sections.length) {
      resultsRoot.innerHTML = `${easterMarkup}`;
      syncActiveResult(0);
      return;
    }
    if (!sections.length) {
      resultsRoot.innerHTML = `<div class="hub-search-empty"><strong>Não encontrei “${escapeHtml(q)}”.</strong>${suggestion ? `<button type="button" data-search-suggestion="${escapeHtml(suggestion)}">Você quis dizer <b>“${escapeHtml(suggestion)}”</b>?</button>` : '<p>Tente uma palavra mais curta, o nome da disciplina ou o tipo do documento.</p>'}</div>${ask}`;
      syncActiveResult(0);
      return;
    }
    resultsRoot.innerHTML = `${easterMarkup}${suggestionMarkup}<div class="hub-search-groups">${sections.join('')}</div>${ask}`;
    syncActiveResult(0);
  }

  function getSelectableResults() {
    if (!resultsRoot || typeof resultsRoot.querySelectorAll !== 'function') return [];
    return [...resultsRoot.querySelectorAll('.hub-search-result')];
  }

  function syncActiveResult(nextIndex, { scroll = false } = {}) {
    const items = getSelectableResults();
    if (!items.length) {
      activeResultIndex = -1;
      overlayInput?.removeAttribute?.('aria-activedescendant');
      return null;
    }
    const clamped = ((nextIndex % items.length) + items.length) % items.length;
    activeResultIndex = clamped;
    items.forEach((el, idx) => {
      if (!el.id) el.id = `hub-search-option-${idx}`;
      const selected = idx === clamped;
      el.classList?.toggle?.('is-active', selected);
      el.setAttribute?.('aria-selected', selected ? 'true' : 'false');
    });
    const active = items[clamped];
    if (active?.id) overlayInput?.setAttribute?.('aria-activedescendant', active.id);
    if (scroll && typeof active?.scrollIntoView === 'function') {
      try { active.scrollIntoView({ block: 'nearest' }); } catch (_) {}
    }
    return active;
  }

  function activateResult(el) {
    if (!el) return false;
    const easterId = el.dataset?.easterTrigger || el.getAttribute?.('data-easter-trigger') || '';
    if (easterId) {
      currentQuery = '';
      if (overlayInput) overlayInput.value = '';
      close({ restoreFocus: false });
      window.HUB_EASTER_EGGS?.launch?.(easterId);
      return true;
    }
    if (typeof el.click === 'function') {
      el.click();
      close({ restoreFocus: false });
      return true;
    }
    if (el.href) {
      close({ restoreFocus: false });
      location.assign(el.href);
      return true;
    }
    return false;
  }

  function getFocusableInPanel() {
    const panel = overlay?.querySelector?.('.hub-search-panel');
    if (!panel || typeof panel.querySelectorAll !== 'function') return [];
    return [...panel.querySelectorAll('input:not([disabled]), button:not([disabled]):not([hidden]), a[href], [tabindex]:not([tabindex="-1"])')]
      .filter(el => !el.hidden && el.offsetParent !== null);
  }

  function ensureOverlay() {
    if (overlay?.isConnected) return overlay;
    overlay = document.createElement('div');
    overlay.id = 'hubGlobalSearch';
    overlay.className = 'hub-global-search';
    overlay.hidden = true;
    overlay.innerHTML = `<div class="hub-search-backdrop" data-search-close></div><section class="hub-search-panel" role="dialog" aria-modal="true" aria-label="Busca no HUB">
      <header class="hub-search-header"><span aria-hidden="true">${iconSvg('search', 16)}</span><input id="hubGlobalSearchInput" type="search" autocomplete="off" spellcheck="false" placeholder="Buscar documentos, apps, professores, disciplinas e links" aria-label="Buscar no HUB" aria-controls="hubGlobalSearchResults"><button type="button" data-search-close aria-label="Fechar busca">×</button></header>
      <div id="hubGlobalSearchResults" class="hub-search-results" aria-live="polite"></div>
      <footer><span>↑↓ navegar · Enter abrir ·</span><kbd>Esc</kbd><span>fecha</span></footer>
    </section>`;
    document.body.append(overlay);
    overlayInput = overlay.querySelector('#hubGlobalSearchInput');
    resultsRoot = overlay.querySelector('#hubGlobalSearchResults');
    overlayInput.addEventListener('input', () => render(overlayInput.value));
    overlayInput.addEventListener('keydown', event => {
      if (event.key === 'ArrowDown') {
        const items = getSelectableResults();
        if (!items.length) return;
        event.preventDefault();
        syncActiveResult(activeResultIndex < 0 ? 0 : activeResultIndex + 1, { scroll: true });
        return;
      }
      if (event.key === 'ArrowUp') {
        const items = getSelectableResults();
        if (!items.length) return;
        event.preventDefault();
        syncActiveResult(activeResultIndex <= 0 ? items.length - 1 : activeResultIndex - 1, { scroll: true });
        return;
      }
      if (event.key !== 'Enter') return;
      const items = getSelectableResults();
      const active = activeResultIndex >= 0 && activeResultIndex < items.length ? items[activeResultIndex] : items[0];
      if (active) {
        event.preventDefault();
        activateResult(active);
        return;
      }
      const easter = window.HUB_EASTER_EGGS?.match?.(overlayInput.value);
      if (easter) {
        event.preventDefault();
        currentQuery = '';
        overlayInput.value = '';
        close({ restoreFocus: false });
        window.HUB_EASTER_EGGS.launch(easter.id);
      }
    });
    overlay.addEventListener('keydown', event => {
      if (event.key !== 'Tab' || overlay.hidden) return;
      const focusable = getFocusableInPanel();
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    });
    overlay.addEventListener('click', event => {
      const easterBtn = event.target.closest('[data-easter-trigger]');
      if (easterBtn) {
        const id = easterBtn.dataset.easterTrigger || '';
        currentQuery = '';
        overlayInput.value = '';
        close({ restoreFocus: false });
        window.HUB_EASTER_EGGS?.launch?.(id);
        return;
      }
      const suggestion = event.target.closest('[data-search-suggestion]');
      if (suggestion) {
        overlayInput.value = suggestion.dataset.searchSuggestion || '';
        render(overlayInput.value);
        overlayInput.focus();
        return;
      }
      const resultLink = event.target.closest('a.hub-search-result');
      if (resultLink) {
        close({ restoreFocus: false });
        return;
      }
      if (event.target.closest('[data-search-close]')) close();
    });
    return overlay;
  }

  async function open(initial = '') {
    const wasHidden = !overlay || overlay.hidden;
    if (wasHidden) {
      const current = document.activeElement;
      if (current && current !== document.body && current !== overlayInput) previousFocus = current;
    }
    ensureOverlay();
    overlay.hidden = false;
    document.body.classList.add('hub-search-open');
    overlayInput.value = String(initial || '').trim();
    activeResultIndex = -1;
    resultsRoot.innerHTML = '<div class="hub-search-loading">Carregando busca local…</div>';
    await loadIndex();
    render(overlayInput.value);
    requestAnimationFrame(() => { overlayInput.focus({ preventScroll: true }); overlayInput.setSelectionRange(overlayInput.value.length, overlayInput.value.length); });
  }

  function close({ restoreFocus = true } = {}) {
    if (!overlay) return;
    overlay.hidden = true;
    document.body.classList.remove('hub-search-open');
    const sidebarInput = document.getElementById('sidebarSearchInput');
    if (sidebarInput) sidebarInput.value = currentQuery;
    const target = previousFocus;
    previousFocus = null;
    if (restoreFocus && target && target.isConnected && typeof target.focus === 'function') {
      try { target.focus({ preventScroll: true }); } catch (_) {}
    }
  }

  function bindSidebar() {
    const form = document.getElementById('sidebarSearchForm');
    const input = document.getElementById('sidebarSearchInput');
    const button = document.getElementById('sidebarSearchButton');
    if (!form || !input || form.dataset.hubSearchBound) return;
    form.dataset.hubSearchBound = '1';
    const trigger = event => { event?.preventDefault?.(); event?.stopImmediatePropagation?.(); open(input.value); };
    form.addEventListener('submit', trigger, true);
    input.addEventListener('pointerdown', event => { if (document.activeElement !== input) { event.preventDefault(); trigger(event); } }, true);
    // Também cobre ativação sintética/acessível (element.click(), leitores de tela e labels),
    // além de digitação ou seta para baixo sem sequestrar foco via Tab.
    input.addEventListener('click', event => { if (!overlay || overlay.hidden) trigger(event); }, true);
    input.addEventListener('input', () => {
      if (input.value.trim() && (!overlay || overlay.hidden)) open(input.value);
    });
    input.addEventListener('keydown', event => {
      if ((event.key === 'ArrowDown' || event.key === 'Enter') && (!overlay || overlay.hidden)) {
        trigger(event);
      }
    });
    button?.addEventListener('click', trigger, true);
  }

  function bind() {
    bindSidebar();
    document.addEventListener('hub:sidebar-ready', bindSidebar);
    document.addEventListener('keydown', event => {
      if (event.defaultPrevented) return;
      if (event.key === 'Escape' && overlay && !overlay.hidden) { event.preventDefault(); close(); return; }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); open(''); }
    });
  }

  window.HUB_SEARCH = Object.freeze({ active: true, open, close, loadIndex, normalize, search: query => search(query).map(entry => ({ ...entry.item, score: entry.score })), suggestionFor });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind, { once: true });
  else bind();
})();
