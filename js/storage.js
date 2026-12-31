/* HUB Acadêmico BSI — Camada versionada e resiliente de persistência local (browser + Node) */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) {
    root.HUB_STORAGE = api;
    root.prefGet = api.get;
    root.prefSet = api.set;
    root.prefRemove = api.remove;
    root.prefGetJson = api.getJson;
    root.prefSetJson = api.setJson;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const mem = new Map();
  let fallbackActive = false;

  function storageRef() {
    try {
      return typeof localStorage !== "undefined" ? localStorage : null;
    } catch {
      fallbackActive = true;
      return null;
    }
  }

  function get(key, fallback = null) {
    const k = String(key);
    const store = storageRef();
    if (store) {
      try {
        const val = store.getItem(k);
        if (val !== null) return val;
      } catch {
        fallbackActive = true;
      }
    }
    return mem.has(k) ? mem.get(k) : fallback;
  }

  function set(key, value) {
    const k = String(key);
    const s = String(value);
    mem.set(k, s);
    const store = storageRef();
    if (store) {
      try {
        store.setItem(k, s);
        return true;
      } catch {
        fallbackActive = true;
      }
    }
    return false;
  }

  function remove(key) {
    const k = String(key);
    mem.delete(k);
    const store = storageRef();
    if (store) {
      try {
        store.removeItem(k);
      } catch {
        fallbackActive = true;
      }
    }
  }

  function getJson(key, fallback = null) {
    const raw = get(key, null);
    if (raw === null || raw === "") return fallback;
    try {
      return JSON.parse(raw);
    } catch {
      return fallback;
    }
  }

  function setJson(key, value) {
    try {
      return set(key, JSON.stringify(value));
    } catch {
      return false;
    }
  }

  function setVersioned(key, version, data) {
    return setJson(key, { v: Number(version) || 1, data });
  }

  function getVersioned(key, version, fallback = null, options = {}) {
    const targetV = Number(version) || 1;
    const migrate = typeof options === "function" ? options : options?.migrate;
    const legacyKeys = Array.isArray(options?.legacyKeys) ? options.legacyKeys : [];

    let raw = get(key, null);
    let fromLegacyKey = false;
    if (raw === null) {
      for (const lk of legacyKeys) {
        const candidate = get(lk, null);
        if (candidate !== null) {
          raw = candidate;
          fromLegacyKey = true;
          break;
        }
      }
    }
    if (raw === null || raw === "") return fallback;

    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return fallback;
    }

    if (
      parsed &&
      typeof parsed === "object" &&
      !Array.isArray(parsed) &&
      typeof parsed.v === "number" &&
      Object.prototype.hasOwnProperty.call(parsed, "data")
    ) {
      if (parsed.v === targetV && !fromLegacyKey) return parsed.data;
      const migrated = typeof migrate === "function" ? migrate(parsed.data, parsed.v) : parsed.data;
      setVersioned(key, targetV, migrated);
      return migrated;
    }

    const migrated = typeof migrate === "function" ? migrate(parsed, 0) : parsed;
    setVersioned(key, targetV, migrated);
    return migrated;
  }

  function isFallbackActive() {
    return fallbackActive;
  }

  function clearMemory() {
    mem.clear();
    fallbackActive = false;
  }

  const gridPagination = Object.freeze({
    initialCount(total, cols, initialRows = 2, minSingleCol = 4) {
      const safeTotal = Math.max(0, Math.floor(Number(total) || 0));
      const safeCols = Math.max(1, Math.floor(Number(cols) || 1));
      const safeRows = Math.max(1, Math.floor(Number(initialRows) || 1));
      if (!safeTotal) return 0;
      const base = safeCols === 1 ? Math.max(minSingleCol, safeRows) : safeRows * safeCols;
      return Math.min(safeTotal, base);
    },
    snapToFullRows(visibleCount, total, cols, initialRows = 2, minSingleCol = 4) {
      const safeTotal = Math.max(0, Math.floor(Number(total) || 0));
      const safeCols = Math.max(1, Math.floor(Number(cols) || 1));
      if (!safeTotal) return 0;
      const vis = Math.max(0, Math.floor(Number(visibleCount) || 0));
      if (vis >= safeTotal) return safeTotal;
      const base = gridPagination.initialCount(safeTotal, safeCols, initialRows, minSingleCol);
      const snapped = Math.max(base, Math.ceil(Math.max(1, vis) / safeCols) * safeCols);
      return Math.min(safeTotal, snapped);
    },
    nextCount(visibleCount, total, cols, stepRows = 2, initialRows = 2, minSingleCol = 4) {
      const safeTotal = Math.max(0, Math.floor(Number(total) || 0));
      const safeCols = Math.max(1, Math.floor(Number(cols) || 1));
      const safeStepRows = Math.max(1, Math.floor(Number(stepRows) || 1));
      if (!safeTotal) return 0;
      const current = gridPagination.snapToFullRows(visibleCount, safeTotal, safeCols, initialRows, minSingleCol);
      if (current >= safeTotal) return safeTotal;
      const step = safeCols === 1 ? Math.max(minSingleCol, safeStepRows) : safeStepRows * safeCols;
      const next = Math.ceil((current + step) / safeCols) * safeCols;
      return Math.min(safeTotal, next);
    },
    renderedColumns(gridEl, fallbackCols = 1) {
      const fallback = Math.max(1, Math.floor(Number(fallbackCols) || 1));
      if (!gridEl || typeof getComputedStyle !== "function") return fallback;
      const raw = String(getComputedStyle(gridEl).gridTemplateColumns || "").trim();
      if (!raw || raw === "none" || raw === "auto") return fallback;
      const tracks = raw.split(/\s+/).filter(Boolean);
      return tracks.length >= 1 ? tracks.length : fallback;
    },
  });

  if (typeof globalThis !== "undefined") {
    globalThis.HUB_GRID_PAGINATION = gridPagination;
  }

  return Object.freeze({
    get,
    set,
    remove,
    getJson,
    setJson,
    getVersioned,
    setVersioned,
    isFallbackActive,
    clearMemory,
    gridPagination,
  });
});
