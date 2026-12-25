#!/usr/bin/env node
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

function createMockDom(url = "https://felipe-juan.github.io/hub-arquivos-ifba/") {
  const listeners = new Map();
  const storageMap = new Map();
  const sessionMap = new Map();
  const elementsById = new Map();
  const allElements = [];

  class FakeClassList {
    constructor() { this.set = new Set(); }
    add(...cls) { cls.forEach(c => this.set.add(c)); }
    remove(...cls) { cls.forEach(c => this.set.delete(c)); }
    contains(c) { return this.set.has(c); }
    toggle(c, force) {
      if (force === true) { this.set.add(c); return true; }
      if (force === false) { this.set.delete(c); return false; }
      if (this.set.has(c)) { this.set.delete(c); return false; }
      this.set.add(c); return true;
    }
  }

  class FakeElement {
    constructor(tag) {
      this.tagName = String(tag || "div").toUpperCase();
      this.id = "";
      this.className = "";
      this.classList = new FakeClassList();
      this.dataset = {};
      this.attributes = {};
      this.children = [];
      this.parentNode = null;
      this.hidden = false;
      this.value = "";
      this._innerHTML = "";
      this.textContent = "";
      this.style = {};
      this._listeners = new Map();
      this.isConnected = true;
      allElements.push(this);
    }
    set innerHTML(val) {
      this._innerHTML = String(val ?? "");
      this.textContent = this._innerHTML.replace(/<[^>]+>/g, "");
      const tagMatches = [...this._innerHTML.matchAll(/<([a-z0-9-]+)\b([^>]*)>/gi)];
      for (const [, tagName, attrs] of tagMatches) {
        const idMatch = attrs.match(/\bid=["']([^"']+)["']/i);
        const classMatch = attrs.match(/\bclass=["']([^"']+)["']/i);
        const dataMatches = [...attrs.matchAll(/\b(data-[a-z0-9-]+)(?:=["']([^"']*)["'])?/gi)];
        const isTracked = idMatch || tagName.toLowerCase() === "canvas" || dataMatches.length > 0;
        if (!isTracked) continue;
        if (idMatch && elementsById.has(idMatch[1])) continue;
        const child = new FakeElement(tagName);
        if (idMatch) { child.id = idMatch[1]; elementsById.set(child.id, child); }
        if (classMatch) child.className = classMatch[1];
        for (const [, attr, v] of dataMatches) child.attributes[attr] = v ?? "";
        child.parentNode = this;
        if (tagName.toLowerCase() === "canvas") { child.width = 680; child.height = 220; }
        this.children.push(child);
      }
    }
    get innerHTML() { return this._innerHTML; }
    setAttribute(k, v) {
      this.attributes[k] = String(v);
      if (k === "id") { this.id = String(v); elementsById.set(this.id, this); }
    }
    getAttribute(k) { return this.attributes[k] ?? null; }
    appendChild(child) {
      child.parentNode = this;
      this.children.push(child);
      if (child.id) elementsById.set(child.id, child);
      return child;
    }
    append(...nodes) { nodes.forEach(n => this.appendChild(n)); }
    prepend(child) {
      child.parentNode = this;
      this.children.unshift(child);
      if (child.id) elementsById.set(child.id, child);
      return child;
    }
    remove() {
      this.isConnected = false;
      if (this.id && elementsById.get(this.id) === this) elementsById.delete(this.id);
      if (this.parentNode) {
        this.parentNode.children = this.parentNode.children.filter(c => c !== this);
      }
    }
    addEventListener(type, fn) {
      if (!this._listeners.has(type)) this._listeners.set(type, []);
      this._listeners.get(type).push(fn);
    }
    removeEventListener(type, fn) {
      if (!this._listeners.has(type)) return;
      this._listeners.set(type, this._listeners.get(type).filter(f => f !== fn));
    }
    dispatchEvent(evt) {
      evt.target = evt.target || this;
      evt.currentTarget = this;
      (this._listeners.get(evt.type) || []).forEach(fn => fn(evt));
    }
    click() {
      this.dispatchEvent({ type: "click", preventDefault() {}, stopPropagation() {} });
    }
    focus() {}
    setSelectionRange() {}
    closest(sel) {
      if (sel === "a[href]") return null;
      return null;
    }
    querySelector(sel) {
      if (sel.startsWith("#")) return elementsById.get(sel.slice(1)) || null;
      if (sel.startsWith(".")) return allElements.find(e => e.isConnected && e.className.split(/\s+/).includes(sel.slice(1))) || null;
      if (sel.startsWith("[") && sel.endsWith("]")) {
        const attr = sel.slice(1, -1);
        return allElements.find(e => e.isConnected && attr in e.attributes) || null;
      }
      if (sel === "canvas") return allElements.find(e => e.isConnected && e.tagName === "CANVAS") || null;
      return null;
    }
    querySelectorAll() { return []; }
    getContext() {
      return {
        setTransform() {}, scale() {}, fillRect() {}, strokeRect() {}, clearRect() {}, beginPath() {}, moveTo() {}, lineTo() {},
        stroke() {}, fill() {}, arc() {}, fillText() {}, save() {}, restore() {}, setLineDash() {},
        measureText: () => ({ width: 20 })
      };
    }
  }

  const head = new FakeElement("head");
  const body = new FakeElement("body");
  const documentElement = new FakeElement("html");
  const assignedUrls = [];
  const parsedUrl = new URL(url);

  const locationObj = {
    href: parsedUrl.href,
    origin: parsedUrl.origin,
    pathname: parsedUrl.pathname,
    search: parsedUrl.search,
    hash: parsedUrl.hash,
    assign(next) { assignedUrls.push(String(next)); },
    replace(next) { assignedUrls.push(String(next)); }
  };

  const makeStorage = map => ({
    getItem: k => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: k => map.delete(k),
    clear: () => map.clear()
  });

  const scripts = [{ src: new URL("sidebar/hub-url-resolver.js", "https://felipe-juan.github.io/hub-arquivos-ifba/").href }];

  const doc = {
    readyState: "complete",
    head,
    body,
    documentElement,
    scripts,
    currentScript: { src: new URL("assets/build/design-system.test.js", "https://felipe-juan.github.io/hub-arquivos-ifba/").href },
    fonts: [],
    createElement(tag) {
      const el = new FakeElement(tag);
      if (tag === "canvas") { el.width = 680; el.height = 220; }
      return el;
    },
    getElementById(id) {
      const el = elementsById.get(id);
      return el && el.isConnected ? el : null;
    },
    querySelector(sel) {
      if (sel === "script[data-hub-runner]") return head.children.find(c => c.dataset?.hubRunner === "1") || null;
      if (sel === ".hub-update-toast-host") return body.children.find(c => c.className === "hub-update-toast-host") || null;
      if (sel.startsWith("#")) return this.getElementById(sel.slice(1));
      return null;
    },
    querySelectorAll() { return []; },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      if (!listeners.has(type)) return;
      listeners.set(type, listeners.get(type).filter(f => f !== fn));
    },
    dispatchEvent(evt) {
      (listeners.get(evt.type) || []).forEach(fn => fn(evt));
    }
  };

  let rafCount = 0;
  let canceledRafs = 0;
  const win = {
    document: doc,
    location: locationObj,
    localStorage: makeStorage(storageMap),
    sessionStorage: makeStorage(sessionMap),
    navigator: { onLine: true },
    URL,
    CustomEvent: class CustomEvent { constructor(type, init = {}) { this.type = type; this.detail = init.detail; } },
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    devicePixelRatio: 1,
    setTimeout: (fn) => { return 1; },
    clearTimeout() {},
    requestAnimationFrame: () => ++rafCount,
    cancelAnimationFrame: () => { canceledRafs += 1; },
    addEventListener(type, fn) { doc.addEventListener(`win:${type}`, fn); },
    removeEventListener(type, fn) { doc.removeEventListener(`win:${type}`, fn); },
    console
  };
  win.window = win;
  win.self = win;
  win.globalThis = win;

  return {
    win, doc, head, body, documentElement, storageMap, sessionMap, assignedUrls,
    stats: () => ({ rafCount, canceledRafs }),
    FakeElement
  };
}

function runInEnv(env, relPath) {
  const code = fs.readFileSync(path.join(ROOT, relPath), "utf8");
  vm.runInNewContext(code, env.win, { filename: relPath });
}

// 1. Test shared command matcher & root/sub-app URL resolution
for (const pageUrl of [
  "https://felipe-juan.github.io/hub-arquivos-ifba/",
  "https://felipe-juan.github.io/hub-arquivos-ifba/apps/grade/"
]) {
  const env = createMockDom(pageUrl);
  runInEnv(env, "sidebar/hub-url-resolver.js");
  runInEnv(env, "js/design-system.js");
  const eggs = env.win.HUB_EASTER_EGGS;
  assert.ok(eggs && typeof eggs.match === "function" && typeof eggs.launch === "function", "HUB_EASTER_EGGS must exist");

  // All expected triggers
  for (const q of ["doom", "DOOM", "/doom", "iddqd", "IDKFA", '"doom"']) {
    assert.equal(eggs.match(q)?.id, "doom", `Expected "${q}" -> doom`);
  }
  for (const q of ["monocraft", "Monocraft", "/pixel", "pixel", "modo pixel", "Modo  Pixel"]) {
    assert.equal(eggs.match(q)?.id, "pixel", `Expected "${q}" -> pixel`);
  }
  for (const q of ["/offline", "/runner", "sem internet", "Sem Internet", "dino", "f-runner"]) {
    assert.equal(eggs.match(q)?.id, "runner", `Expected "${q}" -> runner`);
  }

  // Academic & normal queries must NEVER be hijacked
  for (const safe of [
    "", "internet", "desenvolvimento distribuído", "desenvolvimento distribuido na internet",
    "quebra de pré-requisito", "estágio", "offline", "pixel art", "calendário 2027", "ppc 2024"
  ]) {
    assert.equal(eggs.match(safe), null, `Academic query "${safe}" must NOT trigger an easter egg`);
  }

  // Asset resolution works identically from root and sub-apps
  assert.equal(eggs.resolveAsset("assets/pixel-mode.css"), "https://felipe-juan.github.io/hub-arquivos-ifba/assets/pixel-mode.css");
  assert.equal(eggs.resolveAsset("js/offline-runner.js"), "https://felipe-juan.github.io/hub-arquivos-ifba/js/offline-runner.js");
  assert.equal(eggs.resolveAsset("apps/doom/"), "https://felipe-juan.github.io/hub-arquivos-ifba/apps/doom/");

  // 2. Test Pixel Mode activation, exit pill, and clean teardown
  assert.equal(env.win.HUB_PIXEL.isActive(), false);
  eggs.launch("pixel");
  assert.equal(env.win.HUB_PIXEL.isActive(), true, "Pixel mode should activate");
  assert.equal(env.storageMap.get("hubPixelModeV1"), "1");
  const cssLink = env.head.children.find(el => el.id === "hubPixelModeStylesheet");
  assert.ok(cssLink && cssLink.href === "https://felipe-juan.github.io/hub-arquivos-ifba/assets/pixel-mode.css", "Pixel CSS should be lazy-injected with root URL");
  const exitBtn = env.doc.getElementById("hubPixelExitBtn");
  assert.ok(exitBtn && exitBtn.innerHTML.includes("Voltar ao normal"), "Floating exit button must exist");
  exitBtn.click();
  assert.equal(env.win.HUB_PIXEL.isActive(), false, "Exit button must restore normal UI");
  assert.equal(env.doc.getElementById("hubPixelExitBtn"), null, "Exit button must be removed");
  assert.equal(env.storageMap.has("hubPixelModeV1"), false);

  // Test 5x rapid click on brand-mark toggles Pixel Mode
  const brandMark = env.doc.createElement("span");
  env.win.HUB_PIXEL.bindLogoTrigger(brandMark);
  for (let i = 0; i < 5; i += 1) brandMark.click();
  assert.equal(env.win.HUB_PIXEL.isActive(), true, "5x rapid logo click should activate Pixel Mode");
  for (let i = 0; i < 5; i += 1) brandMark.click();
  assert.equal(env.win.HUB_PIXEL.isActive(), false, "Second 5x rapid logo click should disable Pixel Mode");

  // 3. Test DOOM launch grant & URL resolution
  eggs.launch("doom");
  assert.equal(env.assignedUrls.length, 1, "DOOM launch should navigate");
  const doomUrl = new URL(env.assignedUrls[0]);
  assert.equal(doomUrl.pathname, "/hub-arquivos-ifba/apps/doom/");
  assert.equal(doomUrl.searchParams.get("from"), "hub");
  const grantToken = doomUrl.searchParams.get("grant");
  assert.ok(grantToken, "DOOM URL must carry grant token");
  const storedGrant = JSON.parse(env.sessionMap.get("hubDoomLaunchGrantV1") || "null");
  assert.equal(storedGrant?.source, "search-result");
  assert.equal(storedGrant?.token, grantToken);

  // 4. Test F-Runner lazy-load + open + Esc clean close
  eggs.launch("runner");
  const runnerScript = env.head.children.find(el => el.dataset?.hubRunner === "1");
  assert.ok(runnerScript && runnerScript.src === "https://felipe-juan.github.io/hub-arquivos-ifba/js/offline-runner.js", "F-Runner script must be lazy-injected with root URL");
  runInEnv(env, "js/offline-runner.js");
  runnerScript.onload();
  assert.ok(env.body.querySelector(".hub-runner-modal"), "F-Runner modal must open");
  assert.ok(env.body.querySelector("canvas"), "F-Runner canvas must render");

  // Verify F-Runner progressive milestones, HUD formatting (zero undefined/NaN), endless speed ramp, and post-Formado non-Trancamento copy
  const runner = env.win.HUB_RUNNER;
  assert.equal(runner.getMilestone(0).badge, "CALOURO");
  assert.equal(runner.getMilestone(0).nextScore, 180);
  assert.equal(runner.getMilestone(180).badge, "2º SEMESTRE");
  assert.equal(runner.getMilestone(480).badge, "VETERANO");
  assert.equal(runner.getMilestone(900).badge, "ESTAGIÁRIO");
  assert.equal(runner.getMilestone(1450).badge, "FORMANDO");
  assert.equal(runner.getMilestone(2199).graduated, false);
  assert.equal(runner.getMilestone(2200).badge, "FORMADO!");
  assert.equal(runner.getMilestone(2200).graduated, true);
  assert.equal(runner.getMilestone(3100).badge, "PÓS-GRADUADO");
  assert.equal(runner.getMilestone(4200).badge, "MESTRE SI");
  assert.equal(runner.getMilestone(5500).badge, "DOUTOR TI");
  assert.equal(runner.getMilestone(7000).badge, "LENDA BSI");
  assert.equal(runner.getMilestone(8600).badge, "LENDA +1");
  for (const pts of [0, 1, 179, 180, 480, 900, 1450, 2199, 2200, 3100, 4200, 5500, 7000, 8600, 12500]) {
    const ms = runner.getMilestone(pts);
    assert.ok(Number.isFinite(ms.nextScore) && ms.nextScore > ms.score, `nextScore must be valid at ${pts}`);
    assert.ok(typeof ms.nextBadge === "string" && ms.nextBadge.length > 0, `nextBadge must be valid at ${pts}`);
    const hud = runner.formatHudGoal(ms);
    const foot = runner.formatFooterHint(ms, 0, "");
    assert.ok(!/undefined|nan/i.test(hud), `HUD goal must never contain undefined/NaN at ${pts}: ${hud}`);
    assert.ok(!/undefined|nan/i.test(foot), `Footer hint must never contain undefined/NaN at ${pts}: ${foot}`);
  }
  assert.ok(runner.computeSpeed(2200) > runner.computeSpeed(480), "Speed must ramp up toward Formado");
  assert.ok(runner.computeSpeed(5500) > runner.computeSpeed(2200), "Speed must keep escalating past Formado");
  assert.ok(runner.computeWaveSpeed(470, 0) > runner.computeWaveSpeed(485, 2.5), "Wave pacing must ease speed during post-milestone breather window");
  assert.ok(runner.computeWaveSpeed(2210, 3.0) < runner.computeWaveSpeed(2190, 0), "Formado breather window must briefly ease cadence before endless ramp");
  assert.ok(runner.gameOverCopy(900, 900, true).heading.includes("TRANCAMENTO"), "Pre-Formado crash shows Trancamento");
  const postGradOver = runner.gameOverCopy(2600, 2600, true);
  assert.ok(!/trancamento/i.test(postGradOver.heading) && !/trancamento/i.test(postGradOver.sub), "Post-Formado must NEVER show Trancamento");

  env.doc.dispatchEvent({ type: "win:keydown", key: "Escape", preventDefault() {} });
  assert.equal(env.body.querySelector(".hub-runner-modal"), null, "Escape must close F-Runner modal cleanly");
  assert.ok(env.stats().canceledRafs >= 1, "Closing F-Runner must cancel RAF loop");
}

// 5. Test Global Quick-Search Overlay (`sidebar/hub-search.js`) shows top Easter Egg row & launches on Enter
{
  const env = createMockDom("https://felipe-juan.github.io/hub-arquivos-ifba/apps/calendario/");
  env.win.fetch = async () => ({ ok: true, json: async () => ({ apps: [], links: [], items: [{ id: "d1", kind: "discipline", title: "Desenvolvimento Distribuído na Internet", summary: "6º semestre" }] }) });
  runInEnv(env, "sidebar/hub-url-resolver.js");
  runInEnv(env, "js/design-system.js");
  const launched = [];
  env.win.HUB_EASTER_EGGS = Object.freeze({
    ...env.win.HUB_EASTER_EGGS,
    launch(id) { launched.push(id); return true; }
  });
  runInEnv(env, "sidebar/hub-search.js");

  await env.win.HUB_SEARCH.open("monocraft");
  const resultsHtml = env.doc.getElementById("hubGlobalSearchResults").innerHTML;
  assert.ok(resultsHtml.includes('data-easter-trigger="pixel"'), "Quick-search must show top Pixel Mode row for 'monocraft'");
  assert.ok(!resultsHtml.includes("Não encontrei"), "Quick-search must NEVER show 'Não encontrei' for 'monocraft'");

  // Simulate Enter key in overlay input
  const overlayInput = env.doc.getElementById("hubGlobalSearchInput");
  overlayInput.value = "sem internet";
  overlayInput.dispatchEvent({ type: "input" });
  const runnerHtml = env.doc.getElementById("hubGlobalSearchResults").innerHTML;
  assert.ok(runnerHtml.indexOf('data-easter-trigger="runner"') !== -1, "Quick-search must show F-Runner row for 'sem internet'");
  if (runnerHtml.includes("Desenvolvimento Distribuído")) {
    assert.ok(
      runnerHtml.indexOf('data-easter-trigger="runner"') < runnerHtml.indexOf("Desenvolvimento Distribuído"),
      "Easter egg row must appear ABOVE partial academic matches"
    );
  }
  overlayInput.dispatchEvent({ type: "keydown", key: "Enter", preventDefault() {} });
  assert.deepEqual(launched, ["runner"], "Pressing Enter in quick-search must launch F-Runner");
  assert.equal(env.doc.getElementById("hubGlobalSearch").hidden, true, "Quick-search overlay must close on launch");
}

console.log("OK: All 3 Easter Eggs (DOOM, Pixel/Monocraft, F-Runner) passed matcher, root/sub-app resolution, DOM lifecycle & quick-search tests.");
