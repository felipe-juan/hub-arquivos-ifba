import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test, expect } from "@playwright/test";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SUBPATH = "/hub-arquivos-ifba";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".ttf": "font/ttf",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
};

const PAGES = [
  { name: "Home", route: `${SUBPATH}/` },
  { name: "Assistente", route: `${SUBPATH}/apps/assistente/` },
  { name: "Montador de Grade", route: `${SUBPATH}/apps/grade/` },
  { name: "Fluxogramas", route: `${SUBPATH}/apps/fluxogramas/` },
  { name: "Barema", route: `${SUBPATH}/apps/barema/` },
  { name: "Calendário 2027", route: `${SUBPATH}/apps/calendario/` },
  { name: "Protocolos", route: `${SUBPATH}/apps/protocolos/` },
  { name: "TCCs", route: `${SUBPATH}/apps/tccs/` },
  { name: "Visualizador", route: `${SUBPATH}/document-viewer.html` },
  { name: "Offline", route: `${SUBPATH}/offline.html` },
];

const VIEWPORTS = [
  { label: "mobile-360", width: 360, height: 800 },
  { label: "desktop-1280", width: 1280, height: 800 },
];

const MODES = [
  { id: "dark", theme: "dark", pixel: false },
  { id: "light", theme: "light", pixel: false },
  { id: "pixel", theme: "dark", pixel: true },
];

function startStaticServer() {
  const server = http.createServer((req, res) => {
    const rawUrl = new URL(req.url || "/", "http://127.0.0.1");
    let pathname = decodeURIComponent(rawUrl.pathname);

    if (pathname === "/" || pathname === SUBPATH) {
      res.writeHead(302, { Location: `${SUBPATH}/` });
      res.end();
      return;
    }
    if (!pathname.startsWith(`${SUBPATH}/`)) {
      res.writeHead(404);
      res.end("Not Found");
      return;
    }

    let rel = pathname.slice(SUBPATH.length + 1);
    if (!rel || rel.endsWith("/")) rel = `${rel}index.html`;
    const abs = path.resolve(ROOT, rel);
    if (!abs.startsWith(ROOT) || !fs.existsSync(abs) || fs.statSync(abs).isDirectory()) {
      res.writeHead(404);
      res.end("Not Found");
      return;
    }
    const ext = path.extname(abs).toLowerCase();
    res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
    fs.createReadStream(abs).pipe(res);
  });

  return new Promise((resolve, reject) => {
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      resolve({ server, origin: `http://127.0.0.1:${addr.port}` });
    });
  });
}

let serverInfo;

test.beforeAll(async () => {
  serverInfo = await startStaticServer();
});

test.afterAll(async () => {
  if (serverInfo?.server) {
    await new Promise(resolve => serverInfo.server.close(resolve));
  }
});

async function attachGuards(page, origin) {
  const consoleErrors = [];
  const pageErrors = [];
  const local404s = [];

  await page.route("**/*", route => {
    const url = route.request().url();
    if (url.startsWith(origin) || url.startsWith("data:") || url.startsWith("blob:")) {
      return route.continue();
    }
    if (/workers\.dev\/api\/assistant\/popular/i.test(url)) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          ok: true,
          mode: "rolling",
          window: "all",
          windows: {
            "24h": [],
            "7d": [{ subject: "Horários 2027.1", prompt: "Quero consultar salas e horários 2027.1", count: 4 }],
            "30d": [{ subject: "Calendário Acadêmico 2027", prompt: "Me mostre o calendário acadêmico", count: 9 }],
          },
          items: [],
        }),
      });
    }
    if (/workers\.dev\/api\//i.test(url)) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ ok: true, items: [], mode: "mock" }),
      });
    }
    return route.abort();
  });

  page.on("console", msg => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("pageerror", err => {
    pageErrors.push(err.message);
  });
  page.on("response", res => {
    if (res.url().startsWith(origin) && res.status() === 404) {
      local404s.push(res.url());
    }
  });

  return { consoleErrors, pageErrors, local404s };
}

for (const vp of VIEWPORTS) {
  test(`Layout, runtime e 404 em ${vp.label} (Dark, Light e Modo Pixel)`, async ({ page }) => {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    const guards = await attachGuards(page, serverInfo.origin);

    for (const target of PAGES) {
      for (const mode of MODES) {
        await page.addInitScript(({ theme, pixel }) => {
          try {
            localStorage.setItem("hubThemeMode", theme);
            if (pixel) localStorage.setItem("hubPixelModeV1", "1");
            else localStorage.removeItem("hubPixelModeV1");
          } catch {}
        }, mode);

        await page.goto(`${serverInfo.origin}${target.route}`, { waitUntil: "domcontentloaded" });
        await page.waitForTimeout(300);

        const metrics = await page.evaluate(() => ({
          title: document.title,
          scrollWidth: document.documentElement.scrollWidth,
          innerWidth: window.innerWidth,
          theme: document.documentElement.dataset.theme || "",
          pixelActive: document.documentElement.classList.contains("hub-pixel-mode"),
        }));

        expect(metrics.title.trim().length, `${target.name} (${vp.label}/${mode.id}) sem título`).toBeGreaterThan(0);
        expect(
          metrics.scrollWidth,
          `${target.name} (${vp.label}/${mode.id}) estourou largura horizontal (${metrics.scrollWidth} > ${metrics.innerWidth})`
        ).toBeLessThanOrEqual(metrics.innerWidth);
      }
    }

    expect(guards.pageErrors, `pageerror em ${vp.label}`).toEqual([]);
    expect(guards.consoleErrors, `console.error em ${vp.label}`).toEqual([]);
    expect(guards.local404s, `404 local em ${vp.label}`).toEqual([]);
  });
}

test("Interações críticas: Busca, Modo Pixel + cursor pixelado, F-Runner e Faltas 75%", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const guards = await attachGuards(page, serverInfo.origin);

  await page.goto(`${serverInfo.origin}${SUBPATH}/`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(350);

  // 1. Busca geral
  const searchInput = page.locator("#searchInput");
  await searchInput.fill("calendário");
  await searchInput.press("Enter");
  await page.waitForTimeout(250);
  const summaryText = await page.locator("#resultsSummary").textContent();
  expect((summaryText || "").trim().length).toBeGreaterThan(0);

  // 2. Modo Pixel + cursor SVG pixelado ativo
  await page.evaluate(() => window.HUB_PIXEL?.enable?.());
  await page.waitForFunction(() => {
    const link = document.getElementById("hubPixelModeStylesheet");
    return Boolean(link && link.sheet);
  }, { timeout: 6000 });
  const pixelCursor = await page.evaluate(() => getComputedStyle(document.body).cursor);
  expect(pixelCursor).toContain("data:image/svg+xml");

  // Desliga Modo Pixel e confirma retorno ao cursor normal
  await page.evaluate(() => window.HUB_PIXEL?.disable?.());
  await page.waitForTimeout(100);
  expect(await page.evaluate(() => document.documentElement.classList.contains("hub-pixel-mode"))).toBe(false);

  // 3. F-Runner abre, inicia e não exibe "undefined" no HUD
  await page.evaluate(() => window.HUB_EASTER_EGGS?.launch?.("runner"));
  await page.waitForSelector(".hub-runner-modal", { timeout: 6000 });
  await page.keyboard.press("Space");
  await page.waitForTimeout(250);
  const runnerCheck = await page.evaluate(() => {
    const modal = document.querySelector(".hub-runner-modal");
    const ms0 = window.HUB_RUNNER?.getMilestone?.(0);
    const goal0 = window.HUB_RUNNER?.formatHudGoal?.(ms0) || "";
    return { text: modal?.textContent || "", goal0 };
  });
  expect(runnerCheck.goal0).toContain("META:");
  expect(runnerCheck.goal0.toLowerCase()).not.toContain("undefined");
  expect(runnerCheck.text.toLowerCase()).not.toContain("undefined");
  await page.keyboard.press("Escape");
  await expect(page.locator(".hub-runner-modal")).toHaveCount(0);

  // 4. Rastreador persistente de Faltas (75%) em encontros reais (+1 falta hoje)
  await page.locator("#calcTabFaltas").click();
  await page.locator("#attendanceCourseName").fill("Estruturas de Dados");
  await page.locator("#attendanceAddForm button[type='submit']").click();
  await expect(page.locator("#attendanceCourseList")).toContainText("Estruturas de Dados");
  await expect(page.locator("#attendanceCourseList")).toContainText("Ainda pode faltar 4 encontros");
  await page.locator("#attendanceCourseList [data-att-today]").first().click();
  await expect(page.locator("#attendanceCourseList .attendance-count").first()).toHaveText("4");
  await expect(page.locator("#attendanceCourseList")).toContainText("Ainda pode faltar 3 encontros");

  expect(guards.pageErrors).toEqual([]);
  expect(guards.consoleErrors).toEqual([]);
  expect(guards.local404s).toEqual([]);
});

test("Fluxogramas: cascata de pré-requisitos e Desfazer", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const guards = await attachGuards(page, serverInfo.origin);

  await page.goto(`${serverInfo.origin}${SUBPATH}/apps/fluxogramas/`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".disc-card", { timeout: 8000 });

  const initialChecked = await page.locator(".disc-card.done").count();
  const targetCard = page.locator(".disc-card", { hasText: /Gestão e Governança de TI|Engenharia de Software/i }).first();
  await targetCard.locator(".disc-done-btn").click();
  await page.waitForTimeout(150);

  const afterClickChecked = await page.locator(".disc-card.done").count();
  expect(afterClickChecked).toBeGreaterThan(initialChecked + 1);

  const undoBtn = page.locator("button", { hasText: /Desfazer/i }).first();
  await expect(undoBtn).toBeVisible();
  await undoBtn.click();
  await page.waitForTimeout(150);

  const afterUndoChecked = await page.locator(".disc-card.done").count();
  expect(afterUndoChecked).toBe(initialChecked);

  expect(guards.pageErrors).toEqual([]);
  expect(guards.consoleErrors).toEqual([]);
  expect(guards.local404s).toEqual([]);
});

test("Montador de Grade: PE T3 (segunda) e T4 (quinta) sem falso conflito", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const guards = await attachGuards(page, serverInfo.origin);

  await page.goto(`${serverInfo.origin}${SUBPATH}/apps/grade/`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".offering-item", { timeout: 8000 });

  const freeBtn = page.locator("#modeFreeBtn");
  if (await freeBtn.isVisible()) await freeBtn.click();

  await page.locator("#gradeSearch").fill("Probabilidade");
  await page.waitForTimeout(200);

  const peItems = page.locator(".offering-item", { hasText: /Probabilidade/i });
  const count = await peItems.count();
  expect(count).toBeGreaterThanOrEqual(2);

  // Seleciona T3 e confirma 0 choques
  const t3 = peItems.filter({ hasText: /T3|segunda/i }).first();
  await t3.locator("input[type='checkbox'], button").first().click();
  await page.waitForTimeout(150);
  await expect(page.locator("#kpiClashes")).toHaveText("0");

  // Desmarca T3, seleciona T4 e confirma 0 choques
  await t3.locator("input[type='checkbox'], button").first().click();
  const t4 = peItems.filter({ hasText: /T4|quinta/i }).first();
  await t4.locator("input[type='checkbox'], button").first().click();
  await page.waitForTimeout(150);
  await expect(page.locator("#kpiClashes")).toHaveText("0");

  expect(guards.pageErrors).toEqual([]);
  expect(guards.consoleErrors).toEqual([]);
  expect(guards.local404s).toEqual([]);
});

test("Assistente do HUB: Home enxuta, estado online/offline coerente, links temáticos e drawer de histórico", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const guards = await attachGuards(page, serverInfo.origin);

  await page.goto(`${serverInfo.origin}${SUBPATH}/apps/assistente/`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(350);

  // Max 6 starter cards and removed old bloated blocks; compact rolling-window #popularCuriosity present
  const starterCount = await page.locator("#promptGrid button[data-prompt]").count();
  expect(starterCount).toBeGreaterThanOrEqual(4);
  expect(starterCount).toBeLessThanOrEqual(6);
  await expect(page.locator("#favoritesPanel")).toHaveCount(0);
  await expect(page.locator("#popularPanel")).toHaveCount(0);
  await expect(page.locator(".welcome-examples")).toHaveCount(0);
  await expect(page.locator("#popularCuriosity")).toBeVisible();
  await expect(page.locator("#popularCuriosityGrid .popular-window-col")).toHaveCount(3);

  // Mobile 360px: segmented selector visible, auto-selects non-empty 7d tab, zero overflow
  await page.setViewportSize({ width: 360, height: 800 });
  await page.waitForTimeout(150);
  await expect(page.locator('#popularCuriosity [data-popular-period="7d"]')).toHaveAttribute("aria-selected", "true");
  await page.locator('#popularCuriosity [data-popular-period="30d"]').click();
  await expect(page.locator('#popularCuriosity [data-popular-period="30d"]')).toHaveAttribute("aria-selected", "true");
  const mobOverflow = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  expect(mobOverflow).toBe(true);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.waitForTimeout(100);

  // Empty history: Continue card hidden and offline banner hidden when online
  await expect(page.locator("#continueConversationCard")).toBeHidden();
  await expect(page.locator("#offlineBanner")).toBeHidden();

  // History drawer opens and closes cleanly
  await page.locator("#historyDrawerButton").click();
  await expect(page.locator("#conversationHistoryDrawer")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("#conversationHistoryDrawer")).toBeHidden();

  // Disclaimer link is explicitly styled (not browser-default purple rgb(85, 26, 139))
  const linkColor = await page.locator(".welcome .disclaimer a").evaluate(el => getComputedStyle(el).color);
  expect(linkColor).not.toBe("rgb(85, 26, 139)");

  // Sidebar footer button does not truncate
  const resetText = (await page.locator("#resetPreferencesButton .preference-label").textContent() || "").trim();
  expect(resetText).toBe("Redefinir");

  expect(guards.pageErrors).toEqual([]);
  expect(guards.consoleErrors).toEqual([]);
  expect(guards.local404s).toEqual([]);
});

test("Cabeçalho compartilhado (.hub-app-header) consistente em todos os sub-apps e Fluxograma 8/10 semestres", async ({ page }) => {
  const guards = await attachGuards(page, serverInfo.origin);
  const stdSubApps = [
    { name: "Fluxogramas", route: `${SUBPATH}/apps/fluxogramas/` },
    { name: "Barema", route: `${SUBPATH}/apps/barema/` },
    { name: "Montador de Grade", route: `${SUBPATH}/apps/grade/` },
    { name: "Protocolos", route: `${SUBPATH}/apps/protocolos/` },
    { name: "Calendário 2027", route: `${SUBPATH}/apps/calendario/` },
    { name: "TCCs", route: `${SUBPATH}/apps/tccs/` },
  ];

  for (const vp of [
    { label: "desktop-1280", width: 1280, height: 800 },
    { label: "desktop-1440", width: 1440, height: 900 },
    { label: "mobile-360", width: 360, height: 800 },
    { label: "mobile-412", width: 412, height: 915 },
  ]) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    const isDesktop = vp.width >= 1280;
    const headerHeights = [];

    for (const app of stdSubApps) {
      await page.goto(`${serverInfo.origin}${app.route}`, { waitUntil: "domcontentloaded" });
      await page.waitForTimeout(220);

      const info = await page.evaluate(() => {
        const hdr = document.querySelector(".hub-app-header");
        const icon = hdr?.querySelector(".hub-app-header-icon");
        const h1 = hdr?.querySelector("h1.hub-app-header-title");
        const sub = hdr?.querySelector(".hub-app-header-sub");
        const hdrRect = hdr?.getBoundingClientRect();
        const h1Rect = h1?.getBoundingClientRect();
        const iconRect = icon?.getBoundingClientRect();
        const h1Style = h1 ? getComputedStyle(h1) : null;
        return {
          hasHeader: Boolean(hdr),
          headerHeight: hdrRect ? Math.round(hdrRect.height) : 0,
          iconWidth: iconRect ? Math.round(iconRect.width) : 0,
          h1Visible: Boolean(h1Rect && h1Rect.width > 0 && h1Rect.height > 0),
          h1FontSize: h1Style?.fontSize || "",
          subText: (sub?.textContent || "").trim(),
          scrollWidth: document.documentElement.scrollWidth,
          innerWidth: window.innerWidth,
        };
      });

      expect(info.hasHeader, `${app.name} (${vp.label}) sem .hub-app-header`).toBe(true);
      expect(info.h1Visible, `${app.name} (${vp.label}) sem <h1> visível`).toBe(true);
      expect(info.iconWidth, `${app.name} (${vp.label}) ícone desalinhado`).toBe(36);
      expect(info.subText.length, `${app.name} (${vp.label}) sem subtítulo`).toBeGreaterThan(0);
      expect(info.scrollWidth, `${app.name} (${vp.label}) overflow horizontal`).toBeLessThanOrEqual(info.innerWidth);
      if (isDesktop) {
        expect(info.headerHeight, `${app.name} (${vp.label}) altura fora do ritmo compacto`).toBeGreaterThanOrEqual(48);
        expect(info.headerHeight, `${app.name} (${vp.label}) altura excessiva`).toBeLessThanOrEqual(72);
        headerHeights.push(info.headerHeight);
      }
    }

    if (isDesktop) {
      const spread = Math.max(...headerHeights) - Math.min(...headerHeights);
      expect(spread, `Ritmo de altura do cabeçalho divergiu demais em ${vp.label}: ${headerHeights.join(", ")}`).toBeLessThanOrEqual(12);
    }
  }

  // Verify Fluxogramas 8-semester BSI fits cleanly at 1280x800 and non-BSI 10-semester matrix hides BSI tools without right-edge clipping
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${serverInfo.origin}${SUBPATH}/apps/fluxogramas/`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".disc-card", { timeout: 8000 });

  const bsiCheck = await page.evaluate(() => {
    const board = document.getElementById("board");
    const wrap = document.getElementById("boardWrap");
    const bsiTools = document.getElementById("fluxBsiTools");
    const availBtn = document.getElementById("filterAvailableBtn");
    const sub = document.getElementById("fluxHeaderSub");
    const cols = board ? board.querySelectorAll(".sem-col").length : 0;
    return {
      cols,
      wrapScrollW: wrap ? wrap.scrollWidth : 0,
      wrapClientW: wrap ? wrap.clientWidth : 0,
      bsiToolsHidden: Boolean(bsiTools?.hidden),
      availBtnHidden: Boolean(availBtn?.hidden),
      subText: (sub?.textContent || "").trim(),
    };
  });
  expect(bsiCheck.cols).toBe(8);
  expect(bsiCheck.wrapScrollW).toBeLessThanOrEqual(bsiCheck.wrapClientW + 2);
  expect(bsiCheck.bsiToolsHidden).toBe(false);
  expect(bsiCheck.availBtnHidden).toBe(false);
  expect(bsiCheck.subText).toContain("Sistemas de Informação");

  // Switch to Engenharia Mecânica (10 semesters) -> BSI tools hidden, zero right-edge clipping
  await page.locator("#courseSelect").selectOption({ label: "Engenharia Mecânica" });
  await page.waitForTimeout(250);
  const mecCheck = await page.evaluate(() => {
    const board = document.getElementById("board");
    const bsiTools = document.getElementById("fluxBsiTools");
    const availBtn = document.getElementById("filterAvailableBtn");
    const cols = board ? board.querySelectorAll(".sem-col") : [];
    const lastCol = cols[cols.length - 1];
    const lastHours = lastCol?.querySelector(".disc-hours")?.getBoundingClientRect();
    const lastCard = lastCol?.querySelector(".disc-card")?.getBoundingClientRect();
    return {
      cols: cols.length,
      bsiToolsHidden: Boolean(bsiTools?.hidden),
      availBtnHidden: Boolean(availBtn?.hidden),
      hoursClipped: Boolean(lastHours && lastCard && lastHours.right > lastCard.right + 1),
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    };
  });
  expect(mecCheck.cols).toBeGreaterThanOrEqual(9);
  expect(mecCheck.bsiToolsHidden).toBe(true);
  expect(mecCheck.availBtnHidden).toBe(true);
  expect(mecCheck.hoursClipped).toBe(false);
  expect(mecCheck.scrollWidth).toBeLessThanOrEqual(mecCheck.innerWidth);

  expect(guards.pageErrors).toEqual([]);
  expect(guards.consoleErrors).toEqual([]);
  expect(guards.local404s).toEqual([]);
});
