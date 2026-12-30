(() => {
  "use strict";

  const RECENTS_KEY = "hubRecentItemsV1";
  const MAX_RECENTS = 8;

  const qs = (selector, root = document) => root?.querySelector?.(selector) ?? null;
  const qsa = (selector, root = document) => [...(root?.querySelectorAll?.(selector) || [])];
  const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, char => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"}[char]));
  const normalizeText = value => String(value ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const sameOriginUrl = path => new URL(path, document.baseURI).href;

  function readJson(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key) || JSON.stringify(fallback)); }
    catch (_) { return fallback; }
  }
  function writeJson(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (_) {}
  }

  function readRecents() {
    const items = readJson(RECENTS_KEY, []);
    return Array.isArray(items) ? items : [];
  }

  function recentKey(item) {
    return `${item.kind || "item"}:${item.id || item.url || item.title}`;
  }

  const RECENT_CATEGORY_MAP = Object.freeze({
    "ppc": "PPC",
    "ppcs": "PPC",
    "matrizes curriculares": "Matrizes curriculares",
    "regulamentos do curso": "Regulamentos",
    "regulamentos bsi": "Regulamentos",
    "portarias": "Portarias",
    "normas ifba": "Normas IFBA",
    "diretrizes cne": "Diretrizes CNE/MEC",
    "atos institucionais do curso": "Atos institucionais",
    "comunicados e resultados": "Comunicados",
    "calendarios e horarios": "Calendários e horários",
    "dasi representacao discente": "DASI",
    "documentos academicos operacionais": "Documentos acadêmicos"
  });

  function humanizeRecentMeta(raw = "") {
    const clean = String(raw || "").trim();
    if (!clean) return "Acesso recente";
    const stripped = clean.replace(/^\d+\s*[-_.\s]+\s*/, "").replace(/[_-]+/g, " ").trim();
    const key = normalizeText(stripped);
    return RECENT_CATEGORY_MAP[key] || stripped || clean;
  }

  function cleanRecentTitle(raw = "") {
    const clean = String(raw || "").trim();
    const short = clean.replace(/^IFBA\s+VCA\s+(?:BSI\s+)?/i, "").trim();
    return short.length >= 3 ? short : clean;
  }

  function getCatalog() {
    const ctx = window.HUB_APP_CTX || {};
    const data = window.HUB_DATA || {};
    const appList = Array.isArray(ctx.apps) ? ctx.apps : (Array.isArray(data.apps) ? data.apps : (typeof apps !== "undefined" && Array.isArray(apps) ? apps : []));
    const linkList = Array.isArray(ctx.usefulLinks) ? ctx.usefulLinks : (Array.isArray(data.usefulLinks) ? data.usefulLinks : (typeof usefulLinks !== "undefined" && Array.isArray(usefulLinks) ? usefulLinks : []));
    const docList = typeof ctx.getDocuments === "function" ? ctx.getDocuments() : (Array.isArray(data.documents) ? data.documents : (typeof documents !== "undefined" && Array.isArray(documents) ? documents : []));
    return { appList, linkList, docList, stateRef: ctx.state || (typeof state !== "undefined" ? state : null) };
  }

  function normalizeRecentUrl(raw = "") {
    const clean = String(raw || "").trim();
    if (!clean) return "";
    if (clean.startsWith("#")) return clean.toLowerCase();
    try {
      const parsed = new URL(clean, document.baseURI);
      if (parsed.origin === location.origin) {
        let path = parsed.pathname.replace(/^\/hub-arquivos-ifba\//i, "/").replace(/^\/+/, "").replace(/\/+$/, "");
        if (path === "index.html") path = "";
        if (!path && parsed.hash) return parsed.hash.toLowerCase();
        return `${path}${parsed.hash || ""}`.toLowerCase();
      }
      return parsed.href.replace(/\/+$/, "").toLowerCase();
    } catch (_) {
      return clean.replace(/^\.\/+/, "").replace(/^index\.html(?=#)/i, "").replace(/\/+$/, "").toLowerCase();
    }
  }

  function canonicalRecentMatch(item = {}) {
    const { appList, linkList } = getCatalog();
    const candidates = [
      ...appList.map(entry => ({ entry, kind: "app" })),
      ...linkList.map(entry => ({ entry, kind: "link" }))
    ];
    if (!candidates.length) return null;

    const itemId = String(item.id || "").trim();
    const itemUrl = normalizeRecentUrl(item.url || "");
    const itemTitle = normalizeText(item.title || item.label || "");

    if (itemId) {
      const byId = candidates.find(({ entry }) => entry.id && entry.id === itemId);
      if (byId) return byId;
    }
    if (itemUrl) {
      const byUrl = candidates.find(({ entry }) => {
        const entryUrl = normalizeRecentUrl(entry.url || "");
        return entryUrl && (entryUrl === itemUrl || entryUrl === `${itemUrl}/index.html` || `${entryUrl}/index.html` === itemUrl);
      });
      if (byUrl) return byUrl;
    }
    if (itemTitle) {
      const byTitle = candidates.find(({ entry }) => {
        const names = [entry.label, entry.title, entry.shortLabel, ...(entry.aliases || [])]
          .filter(Boolean)
          .map(normalizeText);
        return names.includes(itemTitle);
      });
      if (byTitle) return byTitle;
    }
    return null;
  }

  function enrichRecentItem(item = {}) {
    const matched = canonicalRecentMatch(item);
    if (!matched) return item;
    const { entry, kind } = matched;
    const canonicalIcon = entry.icon || entry.iconKey || item.icon || item.iconKey || "";
    const canonicalAccent = entry.accent || item.accent || "";
    return {
      ...item,
      id: item.id || entry.id || item.url,
      kind: item.kind && item.kind !== "item" ? item.kind : kind,
      icon: canonicalIcon,
      accent: canonicalAccent,
      openMode: item.openMode || entry.openMode || ""
    };
  }

  function addRecent(item = {}) {
    if (!item.title || !item.url) return;
    const enriched = enrichRecentItem(item);
    const clean = {
      id: enriched.id || enriched.url,
      kind: enriched.kind || "item",
      title: enriched.label || enriched.title,
      url: enriched.url,
      meta: humanizeRecentMeta(enriched.meta || enriched.subtitle || enriched.badge || enriched.category || "Acesso recente"),
      icon: enriched.icon || enriched.iconKey || "",
      accent: enriched.accent || "",
      openMode: enriched.openMode || "",
      emoji: enriched.emoji || (enriched.kind === "document" ? "📄" : enriched.kind === "matrix" ? "🗺️" : enriched.kind === "app" ? "🧰" : "🔗"),
      timestamp: Date.now()
    };
    const key = recentKey(clean);
    const next = [clean, ...readRecents().filter(entry => recentKey(entry) !== key)].slice(0, MAX_RECENTS);
    writeJson(RECENTS_KEY, next);
    renderRecents();
    document.dispatchEvent(new CustomEvent("hub:recents-changed"));
  }

  window.HUB_RECENTS = { add: addRecent, list: readRecents, render: renderRecents, resolve: enrichRecentItem };

  const recentSvg = (item = {}) => {
    const resolved = enrichRecentItem(item);
    const key = resolved.icon || resolved.iconKey || window.HUB_ICONS?.forItem?.(resolved, resolved.kind) || (resolved.kind === "document" ? "file" : resolved.kind === "matrix" ? "flow" : resolved.kind === "app" ? "grid" : "external");
    return window.HUB_ICONS?.svg ? window.HUB_ICONS.svg(key, 16) : "";
  };

  const recentTone = (item = {}) => {
    const resolved = enrichRecentItem(item);
    return window.HUB_ICONS?.tone?.(resolved, resolved.kind) || "emerald";
  };

  function safeRecentUrl(raw, item = {}) {
    const clean = String(raw || "").trim();
    if (!clean || /^(?:javascript|data|vbscript):/i.test(clean)) return { href: "#", isViewer: false };
    if (/\.pdf(?:$|[?#])/i.test(clean) && !/^(?:https?:)?\/\//i.test(clean) && !/document-viewer\.html/i.test(clean)) {
      const filePath = clean.replace(/^\.\/+/, "");
      const viewerRel = `document-viewer.html?file=${encodeURIComponent(filePath)}&title=${encodeURIComponent(item.title || "Documento")}`;
      const href = window.HUB_URLS?.resolve ? (window.HUB_URLS.resolve(viewerRel) || viewerRel) : viewerRel;
      return { href, isViewer: true };
    }
    if (window.HUB_URLS?.resolve) return { href: window.HUB_URLS.resolve(clean) || "#", isViewer: false };
    return { href: clean, isViewer: false };
  }

  function renderRecents() {
    const panel = qs("#recentItemsPanel");
    const list = qs("#recentItemsList");
    if (!panel || !list) return;
    const items = readRecents().map(enrichRecentItem);
    const searchActive = document.body?.classList?.contains("home-search-active");
    panel.hidden = Boolean(searchActive) || items.length === 0;
    list.innerHTML = items.map(item => {
      const { href, isViewer } = safeRecentUrl(item.url, item);
      const attrs = isViewer
        ? ""
        : (window.HUB_REGISTRY?.targetAttrs
          ? window.HUB_REGISTRY.targetAttrs(item, href)
          : (/^https?:/i.test(href) || /\.(xlsx?|docx?)($|[?#])/i.test(href) ? ' target="_blank" rel="noopener noreferrer"' : ""));
      return `
      <a class="recent-item" href="${escapeHtml(href)}"${attrs} data-recent-open="${escapeHtml(recentKey(item))}" title="${escapeHtml(item.title)}">
        <span class="recent-item-icon" data-icon-tone="${escapeHtml(recentTone(item))}" aria-hidden="true">${recentSvg(item)}</span>
        <span><strong>${escapeHtml(cleanRecentTitle(item.title))}</strong><small>${escapeHtml(humanizeRecentMeta(item.meta))}</small></span>
      </a>
    `;
    }).join("");
  }

  qs("#recentItemsList")?.addEventListener?.("click", event => {
    const link = event.target.closest("a.recent-item[href]");
    if (!link) return;
    const rawHref = link.getAttribute("href") || "";
    if (rawHref.startsWith("#") && typeof window.HUB_NAVIGATE_TO_ANCHOR === "function") {
      event.preventDefault();
      window.HUB_NAVIGATE_TO_ANCHOR(rawHref);
    }
  });

  qs("#clearRecentItems")?.addEventListener("click", () => {
    try { localStorage.removeItem(RECENTS_KEY); } catch (_) {}
    renderRecents();
    document.dispatchEvent(new CustomEvent("hub:recents-changed"));
  });

  function resourceFromClick(target) {
    const { appList, linkList, docList, stateRef } = getCatalog();
    const resourceCard = target.closest(".resource-card[id]");
    if (resourceCard) {
      const id = resourceCard.id;
      const doc = docList.find(item => item.id === id);
      if (doc) return { id: doc.id, kind: "document", title: doc.title, url: doc.pdfUrl || doc.sourceUrl || "#", meta: doc.group || doc.category || "Documento", emoji: "📄" };
      const app = appList.find(item => item.id === id);
      if (app) return { ...app, kind: "app", title: app.label || app.title, meta: app.subtitle || app.badge || app.category || "App acadêmico" };
      const link = linkList.find(item => item.id === id);
      if (link) return { ...link, kind: "link", title: link.label || link.title, meta: link.subtitle || link.badge || link.category || "Atalho" };
    }

    const rowDocId = target.closest("tr")?.querySelector("[data-directory-doc]")?.dataset.directoryDoc;
    if (rowDocId) {
      const doc = docList.find(item => item.id === rowDocId);
      if (doc) return { id: doc.id, kind: "document", title: doc.title, url: doc.pdfUrl || doc.sourceUrl || "#", meta: doc.group || doc.category || "Documento", emoji: "📄" };
    }

    const resultPreview = target.closest(".result-card")?.querySelector("[data-preview-index]");
    if (resultPreview && stateRef) {
      const result = stateRef.lastResults?.[Number(resultPreview.dataset.previewIndex)];
      const doc = result?.doc || result?.document;
      if (doc) return { id: doc.id, kind: "document", title: doc.title, url: doc.pdfUrl || doc.sourceUrl || "#", meta: doc.group || doc.category || "Documento", emoji: "📄" };
    }

    const docId = target.closest("[data-doc-preview]")?.dataset.docPreview
      || target.closest("[data-directory-doc]")?.dataset.directoryDoc
      || target.closest("[data-open-doc]")?.dataset.openDoc;
    if (docId) {
      const doc = docList.find(item => item.id === docId);
      if (doc) return { id: doc.id, kind: "document", title: doc.title, url: doc.pdfUrl || doc.sourceUrl || "#", meta: doc.group || doc.category || "Documento", emoji: "📄" };
    }

    const preview = target.closest("[data-preview-index]");
    if (preview && stateRef) {
      const result = stateRef.lastResults?.[Number(preview.dataset.previewIndex)];
      const doc = result?.doc || result?.document;
      if (doc) return { id: doc.id, kind: "document", title: doc.title, url: doc.pdfUrl || doc.sourceUrl || "#", meta: doc.group || doc.category || "Documento", emoji: "📄" };
    }

    const anchor = target.closest("a[href]");
    if (!anchor) return null;
    const href = anchor.getAttribute("href") || "";
    if (!href || href === "#" || href.startsWith("javascript:")) return null;
    const normHref = normalizeRecentUrl(href);
    const app = appList.find(item => item.url === href || normalizeRecentUrl(item.url || "") === normHref || sameOriginUrl(item.url || "") === anchor.href);
    if (app) return { ...app, kind: "app", title: app.label || app.title, meta: app.subtitle || app.badge || app.category || "App acadêmico" };
    const link = linkList.find(item => item.url === href || item.url === anchor.href || normalizeRecentUrl(item.url || "") === normHref);
    if (link) return { ...link, kind: "link", title: link.label || link.title, meta: link.subtitle || link.badge || link.category || "Atalho" };
    if (/\.(pdf|xlsx?|docx?)($|[?#])/i.test(href)) return { id: href, kind: "document", title: anchor.textContent.trim() || href.split("/").pop(), url: href, meta: "Arquivo", emoji: "📄" };
    return null;
  }

  document.addEventListener("click", event => {
    const item = resourceFromClick(event.target);
    if (item) addRecent(item);
  }, true);

  renderRecents();
})();
