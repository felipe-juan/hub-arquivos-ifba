(() => {
  "use strict";

  const HUB_VERSION = "0.4.0";
  const REPORT_WHATSAPP_NUMBER = "5577981357782";
  let reloadScheduled = false;
  let promptedWorker = null;

  const SVG_PATHS = Object.freeze({
    home: '<path d="M3 10.5 12 3l9 7.5M5 9.5V20h5v-6h4v6h5V9.5"/>',
    folder: '<path d="M3 6.5A1.5 1.5 0 0 1 4.5 5H9l2 2h8.5A1.5 1.5 0 0 1 21 8.5v10A1.5 1.5 0 0 1 19.5 20h-15A1.5 1.5 0 0 1 3 18.5Z"/>',
    grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
    link: '<path d="M10 13a5 5 0 0 0 7.1 0l2.8-2.8a5 5 0 0 0-7.1-7.1L11 4.9M14 11a5 5 0 0 0-7.1 0L4.1 13.8a5 5 0 1 0 7.1 7.1L13 19.1"/>',
    star: '<path d="m12 3 2.8 5.7 6.3.9-4.5 4.4 1.1 6.2L12 17.3l-5.6 3 1.1-6.2L2.9 9.6l6.3-.9Z"/>',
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

  function normIconKey(v = "") {
    return String(v || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
  }

  function hubSvg(name, size = 16, extraClass = "") {
    const cls = extraClass ? `hub-icon ${extraClass}` : "hub-icon";
    return `<svg class="${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">${SVG_PATHS[name] || SVG_PATHS.link}</svg>`;
  }

  function ifbaBrandMarkSvg(size = 24) {
    const sq = (x, y) => `<rect x="${x}" y="${y}" width="4.4" height="4.4" rx="0.9" fill="var(--ifba-primary,#2f9e41)"/>`;
    return `<svg class="hub-brand-svg" viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true"><circle cx="6.6" cy="3.9" r="2.2" fill="var(--ifba-red,#d92b31)"/>${sq(9.8,1.7)}${sq(15.2,1.7)}${sq(4.4,7.1)}${sq(9.8,7.1)}${sq(4.4,12.5)}${sq(9.8,12.5)}${sq(15.2,12.5)}${sq(4.4,17.9)}${sq(9.8,17.9)}</svg>`;
  }

  const ICON_TONES = Object.fromEntries(
    "amber:fileCheck,briefcase,wallet|teal:flow,compass|coral:calendar|blue:table,clock,calc,chart|gold:award,sheet,star,lightbulb|violet:mail,instagram,link,users|sky:book,folder,code,globe|slate:notion,file,external|orange:bus,gamepad"
      .split("|")
      .flatMap(g => { const [t, ks] = g.split(":"); return ks.split(",").map(k => [k, t]); })
  );

  function iconKeyForItem(item = {}, type = "") {
    const url = String(item?.url || item?.sourceUrl || "").toLowerCase();
    const s = normIconKey([item?.id, item?.title, item?.name, item?.category, item?.kind, type, ...(item?.tags || [])].filter(Boolean).join(" "));
    if (s.includes("grupy") || url.includes("github.com") || s.includes("python") || s.includes("linguagem c") || s.includes("codigo")) return "code";
    if (url.includes("instagram.com")) return "instagram";
    if (url.includes("notion.com") || (s.includes("notion") && !s.includes("manual"))) return "notion";
    if (url.includes("wa.me") || s.includes("whatsapp")) return "phone";
    if (url.includes("linktr.ee") || url.includes("linkme.bio")) return "link";
    if (url.startsWith("mailto:")) return "mail";
    if (s.includes("assistente") || s.includes("chat")) return "chat";
    if (s.includes("montador de grade") || s.includes("apps grade") || s.includes("simulador de matricula")) return "table";
    if (s.includes("protocolo") || s.includes("requerimento") || url.includes("docs.google.com/forms") || url.includes("forms.gle")) return "fileCheck";
    if (s.includes("tcc") || s.includes("monografia") || s.includes("pergamum") || s.includes("biblioteca")) return "book";
    if (s.includes("media") || s.includes("prova final") || s.includes("calculadora") || s.includes("nota")) return "calc";
    if (s.includes("quadro de horario") || s.includes("horario")) return "clock";
    if (url.endsWith(".xlsx") && s.includes("barema")) return "sheet";
    if (s.includes("barema") || s.includes("certificado") || s.includes("atividades complementares")) return "award";
    if (url.endsWith(".xlsx") || s.includes("planilha") || url.includes("spreadsheets")) return "table";
    if (s.includes("calendario")) return "calendar";
    if (s.includes("fluxograma") || s.includes("matriz curricular") || s.includes("grade atual") || s.includes("grade antiga")) return "flow";
    if (s.includes("onde resolvo") || s.includes("guia") || s.includes("manual")) return "compass";
    if (s.includes("doom") || s.includes("jogo")) return "gamepad";
    if (s.includes("estagio") || s.includes("caens") || s.includes("vagas")) return "briefcase";
    if (s.includes("suap")) return "lock";
    if (s.includes("portal ifba") || s.includes("portal")) return "building";
    if (s.includes("email") || s.includes("e mail") || s.includes("contato")) return "mail";
    if (s.includes("grupo")) return "chat";
    if (url.includes("powerbi.com") || s.includes("power bi") || s.includes("ensalamento")) return "chart";
    if (url.includes("drive.google.com") || s.includes("drive") || s.includes("provas passadas")) return "folder";
    if (s.includes("onibus") || s.includes("transporte")) return "bus";
    if (s.includes("dasi") || s.includes("assistencia") || s.includes("capne") || s.includes("napne") || s.includes("coordenacao") || s.includes("professor")) return "users";
    if (s.includes("auxilio") || s.includes("paae") || s.includes("bolsa")) return "wallet";
    if (type === "workflow") return "compass";
    if (type === "answer") return "lightbulb";
    if (type === "document" || s.includes("document")) return "file";
    if (type === "app") return "grid";
    return "external";
  }

  function iconToneForItem(item = {}, type = "") {
    return ICON_TONES[iconKeyForItem(item, type)] || "emerald";
  }

  window.HUB_ICONS = Object.freeze({
    paths: SVG_PATHS,
    svg: hubSvg,
    brand: ifbaBrandMarkSvg,
    forItem: iconKeyForItem,
    tone: iconToneForItem,
    toneForKey: key => ICON_TONES[key] || "emerald"
  });

  function toast(message, options = {}) {
    let host = document.querySelector(".hub-update-toast-host");
    if (!host) {
      host = document.createElement("div");
      host.className = "hub-update-toast-host";
      host.setAttribute("aria-live", "polite");
      document.body.appendChild(host);
    }
    const item = document.createElement("div");
    item.className = "hub-update-toast";
    if (options.tone) item.dataset.tone = options.tone;
    const paragraph = document.createElement("p");
    paragraph.textContent = message;
    item.appendChild(paragraph);
    if (options.actionLabel && typeof options.onAction === "function") {
      const action = document.createElement("button");
      action.type = "button";
      action.textContent = options.actionLabel;
      action.addEventListener("click", () => options.onAction(item));
      item.appendChild(action);
    }
    host.appendChild(item);
    if (options.duration !== 0) {
      window.setTimeout(() => item.remove(), Number(options.duration || 5000));
    }
    return item;
  }

  function compactReportValue(value, limit = 240) {
    const clean = String(value || "").replace(/\s+/g, " ").trim();
    return clean.length > limit ? `${clean.slice(0, limit - 1)}…` : clean;
  }

  function issueReportMessage(extra = {}) {
    let runtime = {};
    try { runtime = window.HUB_REPORT_CONTEXT?.() || {}; } catch (_) {}
    const label = compactReportValue(
      extra.context || extra.title || runtime.area || document.title || "HUB SI",
      100
    );
    const route = `${location.pathname}${location.hash || ""}`;
    const pageContext = label && !route.includes(label) ? `${label} · ${route}` : (route || label);
    const base = `Olá! Encontrei um problema no HUB Arquivos IFBA (página: ${pageContext}): `;
    const details = [
      runtime.diagnosticId ? `Diagnóstico: ${compactReportValue(runtime.diagnosticId, 80)}` : "",
      runtime.lastUserMessage ? `Última pergunta: ${compactReportValue(runtime.lastUserMessage, 180)}` : ""
    ].filter(Boolean);
    return details.length ? `${base}\n\n(${details.join(" | ")})` : base;
  }

  function issueUrl(extra = {}) {
    return `https://wa.me/${REPORT_WHATSAPP_NUMBER}?text=${encodeURIComponent(issueReportMessage(extra))}`;
  }

  function openIssue(extra = {}) {
    const href = issueUrl(extra);
    const link = document.createElement("a");
    link.href = href;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.click();
    return href;
  }

  function setupReportButton(button, extra = {}) {
    if (!button || button.dataset.hubReportReady === "1" || button.dataset.whatsappIssueBound === "1") return;
    button.dataset.hubReportReady = "1";
    button.dataset.whatsappIssueBound = "1";
    if (button.tagName === "A") {
      const syncHref = () => { button.href = issueUrl(extra); };
      button.target = "_blank";
      button.rel = "noopener noreferrer";
      syncHref();
      button.addEventListener("pointerenter", syncHref);
      button.addEventListener("focus", syncHref);
      button.addEventListener("click", syncHref);
    } else {
      button.addEventListener("click", () => openIssue(extra));
    }
  }

  function promptWorker(worker) {
    if (!worker || promptedWorker === worker) return;
    promptedWorker = worker;
    toast("Uma nova versão do HUB está disponível.", {
      actionLabel: "Atualizar agora",
      duration: 0,
      onAction: item => {
        try { sessionStorage.setItem("hubUpdateNotice", "pending"); } catch (_) {}
        worker.postMessage({ type: "SKIP_WAITING" });
        item.remove();
      }
    });
  }

  async function registerServiceWorker({ url = "service-worker.js", scope = "./" } = {}) {
    if (!("serviceWorker" in navigator)) return null;
    try {
      const hadController = Boolean(navigator.serviceWorker.controller);
      const registration = await navigator.serviceWorker.register(url, { scope });
      if (registration.waiting && hadController) promptWorker(registration.waiting);
      registration.addEventListener("updatefound", () => {
        const installing = registration.installing;
        if (!installing) return;
        installing.addEventListener("statechange", () => {
          if (installing.state === "installed" && navigator.serviceWorker.controller) promptWorker(installing);
        });
      });
      navigator.serviceWorker.addEventListener("controllerchange", () => {
        if (!hadController || reloadScheduled) return;
        reloadScheduled = true;
        location.reload();
      });
      return registration;
    } catch (error) {
      console.warn("Service worker não registrado:", error);
      return null;
    }
  }

  const PIXEL_KEY = "hubPixelModeV1";
  const PIXEL_LINK_ID = "hubPixelModeStylesheet";
  const dsScriptSrc = document.currentScript?.src || "";

  function resolveHubAsset(relPath) {
    if (window.HUB_URLS?.resolve) return window.HUB_URLS.resolve(relPath);
    try {
      if (dsScriptSrc) {
        const base = new URL(dsScriptSrc, location.href);
        const root = /\/assets\/build\//i.test(base.pathname)
          ? new URL("../../", base)
          : new URL("../", base);
        return new URL(relPath, root).href;
      }
    } catch (_) {}
    return /\/apps\/[^/]+\//i.test(location.pathname) ? `../../${relPath}` : relPath;
  }

  function resolvePixelCssUrl() {
    return resolveHubAsset("assets/pixel-mode.css");
  }

  function isPixelActive() {
    return document.documentElement.classList.contains("hub-pixel-mode");
  }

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

  function enablePixelMode({ silent = false } = {}) {
    if (!document.getElementById(PIXEL_LINK_ID)) {
      const link = document.createElement("link");
      link.id = PIXEL_LINK_ID;
      link.rel = "stylesheet";
      link.href = resolvePixelCssUrl();
      document.head.appendChild(link);
    }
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
    if (!silent) toast("Modo normal restaurado.", { duration: 3000 });
  }

  function togglePixelMode() {
    if (isPixelActive()) disablePixelMode();
    else enablePixelMode();
    return isPixelActive();
  }

  function bindPixelLogoTrigger(el) {
    if (!el || el.dataset.pixelLogoBound === "1") return;
    el.dataset.pixelLogoBound = "1";
    let clicks = 0;
    let lastAt = 0;
    let pulseTimer = 0;
    let navTimer = 0;
    el.addEventListener("click", event => {
      const parentLink = el.closest("a[href]");
      const now = Date.now();
      clicks = now - lastAt <= 1400 ? clicks + 1 : 1;
      lastAt = now;
      if (parentLink) {
        event.preventDefault();
        event.stopPropagation();
        clearTimeout(navTimer);
        if (clicks === 1) {
          const dest = parentLink.href;
          navTimer = setTimeout(() => {
            if (clicks === 1) location.href = dest;
          }, 280);
        }
      }
      if (clicks === 3 || clicks === 4) {
        el.dataset.pixelPulse = "1";
        clearTimeout(pulseTimer);
        pulseTimer = setTimeout(() => { delete el.dataset.pixelPulse; }, 220);
        if (clicks === 4) {
          toast(isPixelActive() ? "Mais 1 clique para voltar ao normal…" : "Mais 1 clique para o Modo Pixel…", { duration: 1400 });
        }
      }
      if (clicks >= 5) {
        clicks = 0;
        lastAt = 0;
        togglePixelMode();
      }
    });
  }

  const EASTER_EGGS = Object.freeze([
    { id: "doom", title: "DOOM (1993) — Subsistema oculto", subtitle: "Abrir DOOM clássico no navegador", icon: "gamepad", triggers: ["doom", "/doom", "iddqd", "idkfa"] },
    { id: "pixel", title: "Modo Pixel (Monocraft)", subtitle: "Alternar interface pixelada com fonte Monocraft", icon: "grid", triggers: ["monocraft", "/pixel", "pixel", "modo pixel"] },
    { id: "runner", title: "F-Runner — Jogo offline IFBA", subtitle: "Correr e pular obstáculos do BSI no estilo Dino", icon: "gamepad", triggers: ["/offline", "/runner", "sem internet", "dino", "f-runner"] }
  ]);

  function normalizeEasterQuery(raw = "") {
    return String(raw || "")
      .trim()
      .replace(/^(["'])(.+)\1$/, "$2")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/\s+/g, " ")
      .trim();
  }

  function matchEasterEgg(raw = "") {
    const clean = normalizeEasterQuery(raw);
    if (!clean) return null;
    return EASTER_EGGS.find(item => item.triggers.includes(clean)) || null;
  }

  function launchDoomWithGrant() {
    if (typeof window.HUB_LAUNCH_DOOM === "function") {
      window.HUB_LAUNCH_DOOM();
      return true;
    }
    const issuedAt = Date.now();
    const rand = globalThis.crypto?.getRandomValues
      ? [...globalThis.crypto.getRandomValues(new Uint32Array(2))].map(v => v.toString(36)).join("")
      : Math.random().toString(36).slice(2);
    const token = `${issuedAt.toString(36)}-${rand}`;
    try {
      sessionStorage.setItem("hubDoomReturnContextV1", JSON.stringify({ returnUrl: location.href }));
      sessionStorage.setItem("hubDoomLaunchGrantV1", JSON.stringify({ source: "search-result", issuedAt, token }));
    } catch (_) {}
    const target = new URL(resolveHubAsset("apps/doom/"), location.href);
    target.searchParams.set("from", "hub");
    target.searchParams.set("grant", token);
    location.assign(target.href);
    return true;
  }

  function launchEasterEgg(id) {
    if (id === "doom") return launchDoomWithGrant();
    if (id === "pixel") { togglePixelMode(); return true; }
    if (id === "runner") {
      if (window.HUB_NETWORK?.launchRunner) { window.HUB_NETWORK.launchRunner(); return true; }
      if (window.HUB_RUNNER?.open) { window.HUB_RUNNER.open(); return true; }
      const script = document.createElement("script");
      script.src = resolveHubAsset("js/offline-runner.js");
      script.defer = true;
      script.dataset.hubRunner = "1";
      script.onload = () => window.HUB_RUNNER?.open?.();
      document.head.appendChild(script);
      return true;
    }
    return false;
  }

  function bindAllLogoTriggers() {
    document.querySelectorAll(".hub-inst-mark, #siteSidebar .brand-mark, .mobile-topbar .brand-mark").forEach(bindPixelLogoTrigger);
  }

  function decorate() {
    document.querySelectorAll(".primary-button").forEach(node => node.classList.add("hub-button", "hub-button--primary"));
    document.querySelectorAll(".secondary-button,.reset-preferences,.campus-portal,.hub-shell-reset,.hub-shell-portal").forEach(node => node.classList.add("hub-button", "hub-button--ghost"));
    document.querySelectorAll("input[type='search'],input[type='text'],input[type='number'],select,textarea").forEach(node => {
      if (!node.closest(".sidebar-search-form")) node.classList.add("hub-field");
    });
    bindAllLogoTriggers();
    document.addEventListener("hub:sidebar-ready", bindAllLogoTriggers);
    try {
      if (localStorage.getItem(PIXEL_KEY) === "1") enablePixelMode({ silent: true });
    } catch (_) {}
    const updated = (() => { try { return sessionStorage.getItem("hubUpdateNotice"); } catch (_) { return ""; } })();
    if (updated) {
      try { sessionStorage.removeItem("hubUpdateNotice"); } catch (_) {}
      toast(`HUB atualizado para v${HUB_VERSION}.`, { tone: "success", duration: 4200 });
    }
  }

  window.HUB_PIXEL = Object.freeze({
    isActive: isPixelActive,
    enable: enablePixelMode,
    disable: disablePixelMode,
    toggle: togglePixelMode,
    bindLogoTrigger: bindPixelLogoTrigger
  });
  window.HUB_EASTER_EGGS = Object.freeze({
    list: EASTER_EGGS,
    match: matchEasterEgg,
    launch: launchEasterEgg,
    resolveAsset: resolveHubAsset
  });
  window.HUB_UI = { HUB_VERSION, toast, issueUrl, openIssue, setupReportButton, registerServiceWorker, decorate };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", decorate, { once: true });
  else decorate();
})();
