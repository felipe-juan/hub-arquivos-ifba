(() => {
  "use strict";

  const HUB_VERSION = "1.0.6";
  const REPORT_WHATSAPP_NUMBER = "5577981357782";
  let reloadScheduled = false;
  let promptedWorker = null;

  const SVG_PATHS = Object.freeze({
    home: '<path d="M3 10.5 12 3l9 7.5M5 9.5V20h5v-6h4v6h5V9.5"/>',
    folder: '<path d="M3 6.5A1.5 1.5 0 0 1 4.5 5H9l2 2h8.5A1.5 1.5 0 0 1 21 8.5v10A1.5 1.5 0 0 1 19.5 20h-15A1.5 1.5 0 0 1 3 18.5Z"/>',
    grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
    link: '<path d="M10 13a5 5 0 0 0 7.1 0l2.8-2.8a5 5 0 0 0-7.1-7.1L11 4.9M14 11a5 5 0 0 0-7.1 0L4.1 13.8a5 5 0 1 0 7.1 7.1L13 19.1"/>',
    star: '<path d="M12 3.3l2.75 5.57 6.15.9-4.45 4.34 1.05 6.12L12 17.34l-5.5 2.89 1.05-6.12L3.1 9.77l6.15-.9Z"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.8-3.8"/>',
    flag: '<path d="M5 21V4h11l-1.5 4.5L16 13H5"/>',
    reset: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8V3m0 5h5"/>',
    contrast: '<circle cx="12" cy="12" r="8"/><path d="M12 4v16a8 8 0 0 0 0-16Z" fill="currentColor" stroke="none"/>',
    moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5Z"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M5 5l1.4 1.4m11.2 11.2L19 19M2 12h2m16 0h2M5 19l1.4-1.4M17.6 6.4 19 5"/>',
    building: '<path d="M3 21h18M5 21V7l7-4 7 4v14M9 11h2m2 0h2M9 15h2m2 0h2"/>',
    lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    close: '<path d="m6 6 12 12M18 6 6 18"/>',
    chevLeft: '<path d="m15 6-6 6 6 6"/>',
    chevRight: '<path d="m9 6 6 6-6 6"/>',
    chevDown: '<path d="m6 9 6 6 6-6"/>',
    chat: '<path d="M4 5.5A1.5 1.5 0 0 1 5.5 4h13A1.5 1.5 0 0 1 20 5.5v9A1.5 1.5 0 0 1 18.5 16H9l-5 4Z"/>',
    book: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v17H6.5A2.5 2.5 0 0 0 4 22ZM8 7h8M8 11h6"/>',
    calc: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 12h2m4 0h2M8 16h2m4 0h2"/>',
    award: '<circle cx="12" cy="9" r="5"/><path d="M9.5 13.8 8 21l4-2 4 2-1.5-7.2"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>',
    flow: '<circle cx="6" cy="6" r="2.5"/><circle cx="18" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M8.5 6h7M18 8.5v7M6 8.5V15a3 3 0 0 0 3 3h6.5"/>',
    table: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M9 4v16M15 4v16"/>',
    fileCheck: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9Zm0 0v6h6m-11 6 2 2 4-4"/>',
    file: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9Zm0 0v6h6"/>',
    sheet: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9Zm0 0v6h6M8 13h8M8 17h5"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    phone: '<path d="M6.5 4h3l1.5 4-2 1.5a11 11 0 0 0 5.5 5.5L16 13l4 1.5v3A2 2 0 0 1 18 19.5C10.5 19.5 4.5 13.5 4.5 6A2 2 0 0 1 6.5 4Z"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m4 7 8 6 8-6"/>',
    compass: '<circle cx="12" cy="12" r="9"/><path d="m16 8-2.6 5.4L8 16l2.6-5.4Z"/>',
    external: '<path d="M14 5h5v5M10 14 19 5m0 9v5H5V5h5"/>',
    gamepad: '<rect x="3" y="7" width="18" height="10" rx="4"/><path d="M8 10v4M6 12h4"/>',
    briefcase: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a1.5 1.5 0 0 1 1.5-1.5h3A1.5 1.5 0 0 1 15 5v2M3 12h18"/>',
    code: '<path d="m8 8-4 4 4 4m8-8 4 4-4 4m-5.5 2 3-12"/>',
    chart: '<path d="M4 20h16M7 16v-5m5 5V7m5 9v-3"/>',
    users: '<circle cx="9" cy="8" r="3"/><path d="M3 19a6 6 0 0 1 12 0"/><circle cx="17" cy="9" r="2.2"/><path d="M15.5 14a4.5 4.5 0 0 1 5.5 4.5"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a13 13 0 0 1 0 18M12 3a13 13 0 0 0 0 18"/>',
    instagram: '<rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="0.8" fill="currentColor" stroke="none"/>',
    notion: '<rect x="3.5" y="3.5" width="17" height="17" rx="2.5"/><path d="M8.5 16.5v-9l7 9v-9"/>',
    bus: '<rect x="4" y="4" width="16" height="14" rx="2"/><path d="M4 11h16M7 18v2m10-2v2M8 14.5h.01M16 14.5h.01"/>',
    lightbulb: '<path d="M9 18h6m-5 3h4M9.5 14.5C7.6 13.3 6.5 11.4 6.5 9.2a5.5 5.5 0 1 1 11 0c0 2.2-1.1 4.1-3 5.3-.5.3-.8.9-.8 1.5h-3.4c0-.6-.3-1.2-.8-1.5Z"/>',
    pin: '<path d="m14 4 6 6-3 3v4l-5-5-6 6M7 17l-3 3m5-14 4 4"/>',
    clip: '<path d="m21 11.5-8.5 8.5a5 5 0 0 1-7-7l9-9a3.5 3.5 0 0 1 5 5l-9 9a2 2 0 0 1-2.8-2.8L16 7"/>',
    edit: '<path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
    wallet: '<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M16 12.5h5M3 10h18"/>'
  });

  function hubSvg(name, size = 16, extraClass = "") {
    const cls = extraClass ? `hub-icon ${extraClass}` : "hub-icon";
    return `<svg class="${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">${SVG_PATHS[name] || SVG_PATHS.link}</svg>`;
  }

  function ifbaBrandMarkSvg(size = 24) {
    const sq = (x, y) => `<rect x="${x}" y="${y}" width="4.4" height="4.4" rx="0.9" fill="var(--ifba-primary,#2f9e41)"/>`;
    return `<svg class="hub-brand-svg" viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true"><circle cx="6.6" cy="3.9" r="2.2" fill="var(--ifba-red,#d92b31)"/>${sq(9.8,1.7)}${sq(15.2,1.7)}${sq(4.4,7.1)}${sq(9.8,7.1)}${sq(4.4,12.5)}${sq(9.8,12.5)}${sq(15.2,12.5)}${sq(4.4,17.9)}${sq(9.8,17.9)}</svg>`;
  }

  const ICON_KEYS = Object.freeze(Object.keys(SVG_PATHS));
  const ACCENT_KEYS = Object.freeze(["emerald", "amber", "teal", "coral", "blue", "gold", "violet", "sky", "orange", "slate"]);
  const ICON_TONES = Object.fromEntries(
    "amber:fileCheck,briefcase,wallet|teal:flow,compass|coral:calendar|blue:table,clock,calc,chart|gold:award,sheet,star,lightbulb|violet:mail,instagram,link,users|sky:book,folder,code,globe|slate:notion,file,external|orange:bus,gamepad"
      .split("|")
      .flatMap(g => { const [t, ks] = g.split(":"); return ks.split(",").map(k => [k, t]); })
  );
  const isValidIcon = k => typeof k === "string" && Object.hasOwn(SVG_PATHS, k);
  const isValidAccent = k => typeof k === "string" && ACCENT_KEYS.includes(k);
  const TYPE_ICONS = Object.freeze({ document: "file", professor: "users", discipline: "book", workflow: "compass", answer: "lightbulb", app: "grid", matrix: "flow" });

  function iconKeyForItem(item = {}, type = "") {
    if (isValidIcon(item?.icon)) return item.icon;
    const url = String(item?.url || item?.sourceUrl || "").toLowerCase();
    return url.startsWith("mailto:") ? "mail" : url.includes("wa.me") ? "phone" : (TYPE_ICONS[type || item?.kind] || "external");
  }

  const iconToneForItem = (item = {}, type = "") => isValidAccent(item?.accent) ? item.accent : (ICON_TONES[iconKeyForItem(item, type)] || "emerald");

  const isExt = (i = {}) => i?.kind === "external" ? true : i?.kind === "internal" ? false : /^(?:https?:|mailto:|tel:)/i.test(String(i?.url || i?.href || i?.sourceUrl || "").trim());
  const SKEY = { sidebar: "showInSidebar", links: "showInLinks", ferramentas: "showInFerramentas", home: "showInFerramentas" };

  window.HUB_ICONS = Object.freeze({
    paths: SVG_PATHS,
    keys: ICON_KEYS,
    accents: ACCENT_KEYS,
    isValidIcon,
    isValidAccent,
    svg: hubSvg,
    brand: ifbaBrandMarkSvg,
    forItem: iconKeyForItem,
    tone: iconToneForItem,
    toneForKey: key => ICON_TONES[key] || "emerald"
  });

  window.HUB_REGISTRY = Object.freeze({
    isExternal: isExt,
    roleLabel: (i = {}) => isExt(i) ? "Link externo" : "Ferramenta do HUB",
    targetAttrs: (i = {}, h = "") => {
      const r = String(h || i?.url || i?.href || i?.sourceUrl || "").trim();
      if (!r || r.startsWith("#") || /^(?:mailto:|tel:)/i.test(r)) return "";
      const nt = i?.openMode === "new-tab" || i?.target === "_blank" || i?.newTab === true;
      return (nt || isExt(i) || /^https?:\/\//i.test(r)) ? ' target="_blank" rel="noopener noreferrer"' : "";
    },
    label: (i = {}, o = {}) => String((o?.compact ? i?.shortLabel : "") || i?.label || i?.title || i?.shortLabel || i?.name || "").trim(),
    badge: (i = {}, f = "") => String(i?.badge || i?.category || f || "").trim(),
    subtitle: (i = {}, f = "") => String(i?.subtitle || i?.badge || i?.category || f || "").trim(),
    keywords: (i = {}) => [...(i?.keywords || []), ...(i?.tags || []), ...(i?.aliases || []), i?.shortLabel, i?.fullTitle].filter(Boolean),
    canShowIn: (i = {}, s = "home") => Boolean(i) && !((s === "home" || s === "ferramentas") && i.hideInHome) && (typeof i[SKEY[s]] === "boolean" ? i[SKEY[s]] : i?.placement?.[s] !== false),
    sortByOrder: (a = []) => [...a].sort((x, y) => (Number(x?.order) || 1e4) - (Number(y?.order) || 1e4))
  });

  function toast(msg, o = {}) {
    let h = document.querySelector(".hub-update-toast-host");
    if (!h) { h = document.createElement("div"); h.className = "hub-update-toast-host"; h.setAttribute("aria-live", "polite"); document.body.appendChild(h); }
    const el = document.createElement("div"); el.className = "hub-update-toast";
    el.setAttribute("role", "status");
    if (o.tone) el.dataset.tone = o.tone;
    const ico = document.createElement("span");
    ico.className = "hub-update-toast-icon";
    ico.setAttribute("aria-hidden", "true");
    ico.innerHTML = o.tone === "success"
      ? '<svg class="hub-icon hub-icon--sm" width="15" height="15" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="m8.5 12.5 2.4 2.4 4.8-5.2"/></svg>'
      : '<svg class="hub-icon hub-icon--sm" width="15" height="15" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 8v4m0 4h.01"/></svg>';
    el.appendChild(ico);
    const p = document.createElement("p"); p.textContent = msg; el.appendChild(p);
    if (o.actionLabel && typeof o.onAction === "function") {
      const b = document.createElement("button"); b.type = "button"; b.className = "hub-update-toast-action"; b.textContent = o.actionLabel;
      b.addEventListener("click", () => o.onAction(el)); el.appendChild(b);
    }
    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "hub-update-toast-close";
    closeBtn.setAttribute("aria-label", "Fechar aviso");
    closeBtn.textContent = "×";
    closeBtn.addEventListener("click", () => el.remove());
    el.appendChild(closeBtn);
    h.appendChild(el);
    if (o.duration !== 0) setTimeout(() => el.remove(), Number(o.duration || 5000));
    return el;
  }

  function compactReportValue(v, n = 240) {
    const c = String(v || "").replace(/\s+/g, " ").trim();
    return c.length > n ? `${c.slice(0, n - 1)}…` : c;
  }

  function issueReportMessage(extra = {}) {
    let rt = {};
    try { rt = window.HUB_REPORT_CONTEXT?.() || {}; } catch (_) {}
    const lbl = compactReportValue(extra.context || extra.title || rt.area || document.title || "HUB SI", 100);
    const route = `${location.pathname}${location.hash || ""}`;
    const ctx = lbl && !route.includes(lbl) ? `${lbl} · ${route}` : (route || lbl);
    const base = `Olá! Encontrei um problema no HUB Arquivos IFBA (página: ${ctx}): `;
    const details = [
      rt.diagnosticId ? `Diagnóstico: ${compactReportValue(rt.diagnosticId, 80)}` : "",
      rt.lastUserMessage ? `Última pergunta: ${compactReportValue(rt.lastUserMessage, 180)}` : ""
    ].filter(Boolean);
    return details.length ? `${base}\n\n(${details.join(" | ")})` : base;
  }

  const issueUrl = (extra = {}) => `https://wa.me/${REPORT_WHATSAPP_NUMBER}?text=${encodeURIComponent(issueReportMessage(extra))}`;

  function openIssue(extra = {}) {
    const waHref = issueUrl(extra);
    loadAssetScript(
      "hubReportModalScript",
      "js/report-modal.js",
      () => window.HUB_REPORT_MODAL?.open?.(extra),
      () => {
        toast("Não foi possível abrir o formulário local. Abrindo WhatsApp...", { duration: 3200 });
        window.open(waHref, "_blank", "noopener,noreferrer");
      }
    );
    return waHref;
  }

  function setupReportButton(btn, extra = {}) {
    if (!btn || btn.dataset.hubReportReady === "1" || btn.dataset.whatsappIssueBound === "1") return;
    btn.dataset.hubReportReady = btn.dataset.whatsappIssueBound = "1";
    if (btn.tagName === "A") { btn.href = issueUrl(extra); btn.target = "_blank"; btn.rel = "noopener noreferrer"; }
    btn.addEventListener("click", e => { e.preventDefault(); openIssue(extra); });
  }

  let userApprovedReload = false;

  function promptWorker(worker) {
    if (!worker || promptedWorker === worker) return;
    promptedWorker = worker;
    toast("Nova versão disponível.", {
      actionLabel: "Atualizar",
      duration: 0,
      onAction: item => {
        userApprovedReload = true;
        try { sessionStorage.setItem("hubUpdateNotice", "pending"); } catch (_) {}
        worker.postMessage({ type: "SKIP_WAITING" });
        item.remove();
      }
    });
  }

  async function registerServiceWorker({ url = "service-worker.js", scope = "./" } = {}) {
    if (!("serviceWorker" in navigator)) return null;
    try {
      const had = Boolean(navigator.serviceWorker.controller);
      const reg = await navigator.serviceWorker.register(url, { scope });
      if (reg.waiting && had) promptWorker(reg.waiting);
      reg.addEventListener("updatefound", () => {
        const inst = reg.installing;
        inst?.addEventListener("statechange", () => {
          if (inst.state === "installed" && navigator.serviceWorker.controller) promptWorker(inst);
        });
      });
      navigator.serviceWorker.addEventListener("controllerchange", () => {
        if (userApprovedReload && !reloadScheduled) { reloadScheduled = true; location.reload(); }
      });
      return reg;
    } catch (_) { return null; }
  }

  const PIXEL_KEY = "hubPixelModeV1";
  const PIXEL_LINK_ID = "hubPixelModeStylesheet";
  const dsScriptSrc = document.currentScript?.src || "";

  function resolveHubAsset(relPath) {
    if (window.HUB_URLS?.resolve) return window.HUB_URLS.resolve(relPath);
    try {
      if (dsScriptSrc) {
        const b = new URL(dsScriptSrc, location.href);
        return new URL(relPath, new URL(/\/assets\/build\//i.test(b.pathname) ? "../../" : "../", b)).href;
      }
    } catch (_) {}
    return /\/apps\/[^/]+\//i.test(location.pathname) ? `../../${relPath}` : relPath;
  }

  const resolvePixelCssUrl = () => resolveHubAsset("assets/pixel-mode.css");
  const isPixelActive = () => document.documentElement.classList.contains("hub-pixel-mode");

  function ensurePixelExitPill() {
    if (!document.body || document.getElementById("hubPixelExitBtn")) return;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.id = "hubPixelExitBtn";
    btn.className = "hub-pixel-exit";
    btn.setAttribute("aria-label", "Desativar Modo Pixel e voltar ao normal");
    btn.innerHTML = '<span class="hub-pixel-exit-dot" aria-hidden="true"></span><span>Modo Pixel · Voltar ao normal</span>';
    btn.addEventListener("click", () => disablePixelMode());
    document.body.appendChild(btn);
  }

  function loadAssetScript(id, relPath, onLoad, onError) {
    const existing = id ? document.getElementById(id) : null;
    if (existing) {
      if (existing.dataset?.loaded === "1") onLoad?.();
      else {
        if (onLoad) (existing._hubOnLoad ||= []).push(onLoad);
        if (onError) (existing._hubOnError ||= []).push(onError);
      }
      return existing;
    }
    const s = document.createElement("script");
    if (id) s.id = id;
    s.src = resolveHubAsset(relPath);
    s.defer = true;
    s._hubOnLoad = onLoad ? [onLoad] : [];
    s._hubOnError = onError ? [onError] : [];
    s.onload = () => {
      if (s.dataset) s.dataset.loaded = "1";
      const cbs = s._hubOnLoad || [];
      s._hubOnLoad = [];
      s._hubOnError = [];
      cbs.forEach(fn => { try { fn(); } catch (_) {} });
    };
    s.onerror = () => {
      const errs = s._hubOnError || [];
      s._hubOnLoad = [];
      s._hubOnError = [];
      s.remove?.();
      errs.forEach(fn => { try { fn(); } catch (_) {} });
    };
    document.head.appendChild(s);
    return s;
  }

  function enablePixelMode({ silent = false } = {}) {
    if (!document.getElementById(PIXEL_LINK_ID)) {
      const l = document.createElement("link");
      l.id = PIXEL_LINK_ID; l.rel = "stylesheet"; l.href = resolvePixelCssUrl();
      document.head.appendChild(l);
    }
    loadAssetScript("hubPixelFxScript", "assets/pixel-mode-fx.js", () => { if (isPixelActive()) window.HUB_PIXEL_FX?.mount?.(); });
    document.documentElement.classList.add("hub-pixel-mode");
    try { localStorage.setItem(PIXEL_KEY, "1"); } catch (_) {}
    if (document.body) ensurePixelExitPill();
    else document.addEventListener("DOMContentLoaded", ensurePixelExitPill, { once: true });
    if (!silent) toast("Modo Pixel (Monocraft) ativado!", { tone: "success", duration: 3600 });
  }

  function disablePixelMode({ silent = false } = {}) {
    document.documentElement.classList.remove("hub-pixel-mode");
    try { localStorage.removeItem(PIXEL_KEY); } catch (_) {}
    document.getElementById("hubPixelExitBtn")?.remove();
    window.HUB_PIXEL_FX?.unmount?.();
    if (!silent) toast("Modo normal restaurado.", { duration: 3000 });
  }

  const togglePixelMode = () => (isPixelActive() ? disablePixelMode() : enablePixelMode(), isPixelActive());

  function bindPixelLogoTrigger(el) {
    if (!el || el.dataset.pixelLogoBound === "1") return;
    el.dataset.pixelLogoBound = "1";
    let clicks = 0, lastAt = 0, pulseTimer = 0, navTimer = 0;
    el.addEventListener("click", e => {
      if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || (typeof e.button === "number" && e.button !== 0)) return;
      const link = el.closest("a[href]"), now = Date.now();
      clicks = now - lastAt <= 1400 ? clicks + 1 : 1;
      lastAt = now;
      if (link) {
        e.preventDefault(); e.stopPropagation(); clearTimeout(navTimer);
        if (clicks === 1) navTimer = setTimeout(() => { if (clicks === 1) location.href = link.href; }, 280);
      }
      if (clicks === 3 || clicks === 4) {
        el.dataset.pixelPulse = "1"; clearTimeout(pulseTimer);
        pulseTimer = setTimeout(() => delete el.dataset.pixelPulse, 220);
        if (clicks === 4) toast(isPixelActive() ? "Mais 1 clique para voltar ao normal…" : "Mais 1 clique para o Modo Pixel…", { duration: 1400 });
      }
      if (clicks >= 5) { clicks = lastAt = 0; togglePixelMode(); }
    });
  }

  const EASTER_EGGS = Object.freeze([
    { id: "doom", title: "DOOM (1993) — Subsistema oculto", subtitle: "Abrir DOOM clássico no navegador", icon: "gamepad", triggers: ["doom", "/doom", "iddqd", "idkfa"] },
    { id: "pixel", title: "Modo Pixel (Monocraft)", subtitle: "Alternar interface pixelada com fonte Monocraft", icon: "grid", triggers: ["monocraft", "/pixel", "pixel", "modo pixel"] },
    { id: "runner", title: "F-Runner — Jogo offline IFBA", subtitle: "Correr e pular obstáculos do BSI no estilo Dino", icon: "gamepad", triggers: ["/offline", "/runner", "sem internet", "dino", "f-runner"] }
  ]);

  const normalizeEasterQuery = (raw = "") => String(raw || "").trim().replace(/^(["'])(.+)\1$/, "$2").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
  const matchEasterEgg = (raw = "") => { const c = normalizeEasterQuery(raw); return c ? (EASTER_EGGS.find(i => i.triggers.includes(c)) || null) : null; };

  function launchDoomWithGrant() {
    if (typeof window.HUB_LAUNCH_DOOM === "function") { window.HUB_LAUNCH_DOOM(); return true; }
    const issuedAt = Date.now();
    const rand = globalThis.crypto?.getRandomValues ? [...globalThis.crypto.getRandomValues(new Uint32Array(2))].map(v => v.toString(36)).join("") : Math.random().toString(36).slice(2);
    const token = `${issuedAt.toString(36)}-${rand}`;
    try {
      sessionStorage.setItem("hubDoomReturnContextV1", JSON.stringify({ returnUrl: location.href }));
      sessionStorage.setItem("hubDoomLaunchGrantV1", JSON.stringify({ source: "search-result", issuedAt, token }));
    } catch (_) {}
    const t = new URL(resolveHubAsset("apps/doom/"), location.href);
    t.searchParams.set("from", "hub"); t.searchParams.set("grant", token);
    location.assign(t.href);
    return true;
  }

  function launchEasterEgg(id) {
    if (id === "doom") return launchDoomWithGrant();
    if (id === "pixel") { togglePixelMode(); return true; }
    if (id === "runner") {
      if (window.HUB_NETWORK?.launchRunner) { Promise.resolve(window.HUB_NETWORK.launchRunner()).catch(() => {}); return true; }
      if (window.HUB_RUNNER?.open) { window.HUB_RUNNER.open(); return true; }
      const s = loadAssetScript("", "js/offline-runner.js", () => window.HUB_RUNNER?.open?.());
      if (s) s.dataset.hubRunner = "1";
      return true;
    }
    return false;
  }

  const bindAllLogoTriggers = () => document.querySelectorAll(".hub-inst-mark, #siteSidebar .brand-mark, .mobile-topbar .brand-mark").forEach(bindPixelLogoTrigger);

  function decorate() {
    document.querySelectorAll(".primary-button").forEach(n => n.classList.add("hub-button", "hub-button--primary"));
    document.querySelectorAll(".secondary-button,.reset-preferences,.campus-portal,.hub-shell-reset,.hub-shell-portal").forEach(n => n.classList.add("hub-button", "hub-button--ghost"));
    const compositeSearchSelector = ".hub-search,.searchbox,.inline-search,.toolbar-search,.main-search,.sidebar-search-form,.hub-search-header,.command-palette-search,.search-box";
    document.querySelectorAll("input[type='search'],input[type='text'],input[type='number'],select,textarea").forEach(n => {
      if (n.tagName === "INPUT" && n.closest(compositeSearchSelector)) return;
      n.classList.add("hub-field");
    });
    bindAllLogoTriggers();
    document.addEventListener("hub:sidebar-ready", bindAllLogoTriggers);
    try { if (localStorage.getItem(PIXEL_KEY) === "1") enablePixelMode({ silent: true }); } catch (_) {}
    try {
      if (sessionStorage.getItem("hubUpdateNotice")) {
        sessionStorage.removeItem("hubUpdateNotice");
        toast(`HUB atualizado para v${HUB_VERSION}.`, { tone: "success", duration: 4200 });
      }
    } catch (_) {}
  }

  const syncMetaEl = document.querySelector('meta[name="hub-sync"]');
  const dataVersion = syncMetaEl?.getAttribute("content") || HUB_VERSION;
  const syncDate = syncMetaEl?.getAttribute("data-sync-date") || "";

  window.HUB_PIXEL = Object.freeze({ isActive: isPixelActive, enable: enablePixelMode, disable: disablePixelMode, toggle: togglePixelMode, bindLogoTrigger: bindPixelLogoTrigger });
  window.HUB_EASTER_EGGS = Object.freeze({ list: EASTER_EGGS, match: matchEasterEgg, launch: launchEasterEgg, resolveAsset: resolveHubAsset });
  window.HUB_UI = { HUB_VERSION, dataVersion, syncDate, toast, issueUrl, openIssue, setupReportButton, registerServiceWorker, decorate };
  document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", decorate, { once: true }) : decorate();
})();
