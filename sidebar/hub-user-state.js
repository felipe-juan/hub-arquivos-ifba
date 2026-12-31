(() => {
  'use strict';
  if (window.HUB_USER_STATE?.version >= 2) return;

  const FAVORITES_KEY = 'hubFavoritesV2';
  const LEGACY_FAVORITES = ['hubFavoritesV1', 'hubAssistantFavoritesV1'];
  const ASSISTANT_DB = 'hubAssistantHistoryV1';
  const ASSISTANT_TIMELINE_KEYS = ['hubAssistantTimelineV1', 'hubAssistantTimelineV1:draft'];
  const ASSISTANT_LOCAL_KEYS = [
    ...ASSISTANT_TIMELINE_KEYS,
    'hubAssistantStateV1', 'hubAssistantStateV1:draft',
    'hubAssistantSettingsV1', 'hubAssistantPopularCacheV1'
  ];
  const INTERFACE_KEYS = [
    'hubSidebarCollapsed','hubSidebarWidth','hubSidebarAppsOpen','hubSidebarFavoritesOpen','hubSidebarLinksOpen',
    'hubThemeMode','hubPopularPeriodV1','hubPixelModeV1','hubPixelSfxV1',
    'hubArchiveView','hubDesktopColumns','hubDirectoryColumnWidths','hubFiltersOpen',
    'hubLinksViewDesktop','hubLinksViewMobile','hubLinksColumnsCards','hubLinksColumnsQuick','hubLinksCustomOrderV1',
    'hubWhereExpanded','hubWhereSectionOpen',
    'hubSearchColumns','hubSearchDirectoryColumnWidths','hubSearchDirectoryPage','hubSearchDirectoryRows',
    'hubSearchDirectorySort','hubSearchFilters','hubSearchNavigationV1','hubSearchResultsView',
    'hubSavedSearchesV1','hubRecentSearchesV1','hubSidebarPendingSavedSearchV1',
    'hubPerfMode','hubPerformanceReportsV1'
  ];
  const APP_KEY_PREFIXES = [
    'barema','hubBarema:','hubCalendario','hubFluxogramas','hubDoom','fluxapp:','flux_done_v1_',
    'hubApp:','hubPdf','hub-pdf-','hubDocument','hubRecent','hubBsi','hubMeuBsi','hubFRunner','hubProtocolos'
  ];
  let favoritesMigrated = false;

  const _mem = new Map();
  function readJson(key, fallback) {
    if (window.HUB_STORAGE) return window.HUB_STORAGE.getJson(key, fallback);
    try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : (_mem.has(key) ? _mem.get(key) : fallback); }
    catch { return _mem.has(key) ? _mem.get(key) : fallback; }
  }
  function writeJson(key, value) {
    if (window.HUB_STORAGE) { window.HUB_STORAGE.setJson(key, value); return; }
    _mem.set(key, value);
    try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
  }
  function cleanText(value, max = 240) { return String(value || '').replace(/\s+/g, ' ').trim().slice(0, max); }
  function normalizeFavorite(item = {}, index = 0) {
    const allowed = new Set(['document','answer','app','tool','link']);
    const kind = allowed.has(String(item.kind || '')) ? String(item.kind) : (item.url ? 'link' : 'answer');
    const id = cleanText(item.id || item.messageId || item.serverId || `${kind}-${index}-${Date.now()}`, 180);
    return {
      id, kind,
      title: cleanText(item.title || item.label || 'Favorito', 180),
      summary: cleanText(item.summary || item.text || '', 320),
      url: cleanText(item.url || item.href || '', 1200),
      emoji: cleanText(item.emoji || item.icon || '', 16),
      prompt: cleanText(item.prompt || '', 500),
      messageId: cleanText(item.messageId || '', 180),
      serverId: cleanText(item.serverId || '', 180),
      createdAt: Number(item.createdAt || Date.now())
    };
  }
  function dedupe(items = []) {
    const seen = new Set(); const result = [];
    for (const [index, raw] of items.entries()) {
      if (!raw || typeof raw !== 'object') continue;
      const item = normalizeFavorite(raw, index);
      const marker = item.id || `${item.kind}|${item.url}|${item.title}`;
      if (seen.has(marker)) continue;
      seen.add(marker); result.push(item);
    }
    return result.sort((a,b) => b.createdAt - a.createdAt).slice(0, 100);
  }
  function migrateFavorites() {
    if (favoritesMigrated) return getFavorites();
    favoritesMigrated = true;
    const existing = readJson(FAVORITES_KEY, null);
    let hadLegacy = false;
    const merged = Array.isArray(existing) ? [...existing] : [];
    for (const key of LEGACY_FAVORITES) {
      let rawLegacy = null;
      try { rawLegacy = localStorage.getItem(key); } catch {}
      if (rawLegacy !== null) {
        hadLegacy = true;
        const legacy = readJson(key, []);
        if (Array.isArray(legacy)) merged.push(...legacy);
      }
    }
    const normalized = dedupe(merged);
    if (hadLegacy) {
      writeJson(FAVORITES_KEY, normalized);
      for (const key of LEGACY_FAVORITES) { try { localStorage.removeItem(key); } catch {} }
    } else if (Array.isArray(existing)) {
      const prevStr = JSON.stringify(existing);
      const nextStr = JSON.stringify(normalized);
      if (prevStr !== nextStr) writeJson(FAVORITES_KEY, normalized);
    }
    return normalized;
  }
  function getFavorites() {
    if (!favoritesMigrated) return migrateFavorites();
    const existing = readJson(FAVORITES_KEY, []);
    return Array.isArray(existing) ? dedupe(existing) : [];
  }
  function setFavorites(items = []) {
    const normalized = dedupe(items);
    writeJson(FAVORITES_KEY, normalized);
    window.dispatchEvent(new CustomEvent('hub:favorites-changed', { detail:{ count:normalized.length } }));
    return normalized;
  }
  function addFavorite(item) {
    const next = getFavorites().filter(entry => entry.id !== item?.id);
    next.unshift(normalizeFavorite(item));
    return setFavorites(next);
  }
  function removeFavorite(id) { return setFavorites(getFavorites().filter(item => item.id !== String(id || ''))); }
  function hasFavorite(id) { return getFavorites().some(item => item.id === String(id || '')); }

  function deleteDatabase(name) {
    return new Promise(resolve => {
      if (!('indexedDB' in window)) return resolve();
      try {
        const request = indexedDB.deleteDatabase(name);
        request.onsuccess = request.onerror = request.onblocked = () => resolve();
      } catch { resolve(); }
    });
  }
  function removeByPrefix(prefixes = []) {
    const keys = [];
    try { for (let i=0;i<localStorage.length;i+=1) keys.push(localStorage.key(i)); } catch {}
    for (const key of keys) if (key && prefixes.some(prefix => key.startsWith(prefix))) { try { localStorage.removeItem(key); } catch {} }
  }
  async function deleteDatabasesByPrefix(prefixes = [], exclusions = []) {
    if (!globalThis.indexedDB?.databases) return;
    let entries = [];
    try { entries = await indexedDB.databases(); } catch { return; }
    await Promise.all(entries.map(entry => String(entry?.name || '')).filter(name => name && prefixes.some(prefix => name.startsWith(prefix)) && !exclusions.includes(name)).map(deleteDatabase));
  }
  async function reset(selection = {}) {
    const all = Boolean(selection.all);
    if (all || selection.interface) for (const key of INTERFACE_KEYS) { try { localStorage.removeItem(key); } catch {} }
    if (all || selection.favorites) { try { localStorage.removeItem(FAVORITES_KEY); } catch {}; for (const key of LEGACY_FAVORITES) { try { localStorage.removeItem(key); } catch {} } }
    if (all || selection.assistant) {
      for (const key of ASSISTANT_LOCAL_KEYS) { try { localStorage.removeItem(key); } catch {} }
      await deleteDatabase(ASSISTANT_DB);
    }
    if (all || selection.apps) {
      removeByPrefix(APP_KEY_PREFIXES);
      for (const key of ASSISTANT_TIMELINE_KEYS) { try { localStorage.removeItem(key); } catch {} }
      try { localStorage.removeItem('hubAssistantStateV1'); localStorage.removeItem('hubAssistantStateV1:draft'); } catch {}
      await deleteDatabasesByPrefix(['hub','barema','flux'], all || selection.assistant ? [] : [ASSISTANT_DB]);
    }
    if (all) {
      // "Tudo" é um reset realmente global do HUB: remove qualquer chave hub*
      // restante, além dos dados dos apps conhecidos. IndexedDB já foi tratado acima.
      removeByPrefix(['hub','barema','fluxapp:','flux_done_v1_']);
    }
    window.dispatchEvent(new CustomEvent('hub:state-reset', { detail:{ ...selection, all } }));
  }

  window.HUB_USER_STATE = Object.freeze({ version:2, FAVORITES_KEY, getFavorites, setFavorites, addFavorite, removeFavorite, hasFavorite, reset });
  migrateFavorites();
})();
