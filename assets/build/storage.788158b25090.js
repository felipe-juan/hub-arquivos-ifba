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
  });
});
