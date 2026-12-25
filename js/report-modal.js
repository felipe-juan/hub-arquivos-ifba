/* HUB Acadêmico BSI — Microform "Avisar atualização / erro" (lazy-loaded strictly on demand) */
(() => {
  "use strict";

  const API_BASE = "https://hub-assistente-ifba.felipejuan.workers.dev";
  const STYLE_ID = "hubReportModalStyles";
  const DIALOG_ID = "hubReportUpdateDialog";

  function ensureStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent =
      ".hub-report-dialog{border:0;padding:0;background:transparent;width:min(460px,calc(100vw - 24px));max-width:none;color:var(--ifba-ink,#eff3f1)}" +
      ".hub-report-dialog::backdrop{background:var(--ifba-backdrop,rgba(0,0,0,.64))}" +
      ".hub-report-card{display:grid;gap:12px;padding:16px;border:1px solid var(--ifba-border-strong,#333f39);border-radius:var(--radius-lg,10px);background:var(--ifba-surface,#131715);box-shadow:var(--ifba-shadow-lg,0 12px 30px rgba(0,0,0,.45))}" +
      ".hub-report-head{display:flex;align-items:flex-start;justify-content:space-between;gap:10px}" +
      ".hub-report-head h2{margin:2px 0 0;font-size:1.02rem;line-height:1.25;color:var(--ifba-ink,#eff3f1)}" +
      ".hub-report-kicker{font-size:.68rem;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:var(--ifba-primary,#2ea066)}" +
      ".hub-report-close{width:30px;height:30px;border:1px solid var(--ifba-border,#262f2a);border-radius:var(--radius-xs,4px);background:var(--ifba-surface-2,#1a201d);color:var(--ifba-ink,#eff3f1);font-size:1.1rem;line-height:1;cursor:pointer}" +
      ".hub-report-form{display:grid;gap:10px}" +
      ".hub-report-form label{display:grid;gap:5px;font-size:.78rem;font-weight:700;color:var(--ifba-muted,#bfc8c3)}" +
      ".hub-report-form input,.hub-report-form textarea{width:100%;padding:8px 10px;border:1px solid var(--ifba-border-strong,#333f39);border-radius:var(--radius-sm,6px);background:var(--ifba-input-bg,#0a0d0b);color:var(--ifba-ink,#eff3f1);font:inherit;font-size:.86rem}" +
      ".hub-report-form textarea{resize:vertical;min-height:84px}" +
      ".hub-report-status{font-size:.78rem;line-height:1.4;color:var(--ifba-muted,#bfc8c3);min-height:1.1em}" +
      ".hub-report-status[data-tone='ok']{color:var(--ifba-primary,#2ea066);font-weight:700}" +
      ".hub-report-status[data-tone='err']{color:var(--ifba-danger,#e05a5a);font-weight:700}" +
      ".hub-report-actions{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}" +
      ".hub-report-wa{font-size:.74rem;color:var(--ifba-muted,#8e9b94);text-decoration:underline}";
    document.head.appendChild(style);
  }

  function buildDialog() {
    let dlg = document.getElementById(DIALOG_ID);
    if (dlg) return dlg;
    ensureStyles();
    dlg = document.createElement("dialog");
    dlg.id = DIALOG_ID;
    dlg.className = "hub-report-dialog";
    dlg.setAttribute("aria-labelledby", "hubReportTitle");
    dlg.innerHTML =
      '<div class="hub-report-card">' +
        '<header class="hub-report-head">' +
          '<div><span class="hub-report-kicker">Colaboração anônima · HUB SI</span><h2 id="hubReportTitle">Avisar atualização / erro</h2></div>' +
          '<button type="button" class="hub-report-close" data-report-close aria-label="Fechar">×</button>' +
        '</header>' +
        '<form class="hub-report-form" id="hubReportForm">' +
          '<label>Qual item ou seção?' +
            '<input type="text" id="hubReportItem" name="item" required minlength="2" maxlength="140" placeholder="Ex.: Sala de SO, Link do SUAP, Barema..." />' +
          '</label>' +
          '<label>O que mudou ou está errado?' +
            '<textarea id="hubReportDesc" name="description" required minlength="5" maxlength="500" placeholder="Ex.: A sala de Sistemas Operacionais mudou para o Lab 2 / Link quebrado..."></textarea>' +
          '</label>' +
          '<div id="hubReportStatus" class="hub-report-status" role="status" aria-live="polite"></div>' +
          '<div class="hub-report-actions">' +
            '<a id="hubReportWaFallback" class="hub-report-wa" href="#" target="_blank" rel="noopener noreferrer">Ou avisar via WhatsApp ↗</a>' +
            '<button type="submit" id="hubReportSubmit" class="hub-button hub-button--primary hub-button--sm">Enviar aviso</button>' +
          '</div>' +
        '</form>' +
      '</div>';
    document.body.appendChild(dlg);

    dlg.querySelector("[data-report-close]")?.addEventListener("click", () => dlg.close());
    dlg.addEventListener("click", e => { if (e.target === dlg) dlg.close(); });

    const form = dlg.querySelector("#hubReportForm");
    const status = dlg.querySelector("#hubReportStatus");
    const submitBtn = dlg.querySelector("#hubReportSubmit");

    form.addEventListener("submit", async e => {
      e.preventDefault();
      const item = dlg.querySelector("#hubReportItem").value.trim();
      const description = dlg.querySelector("#hubReportDesc").value.trim();
      if (item.length < 2 || description.length < 5) {
        status.dataset.tone = "err";
        status.textContent = "Preencha o item/seção e uma breve descrição do que mudou.";
        return;
      }
      submitBtn.disabled = true;
      status.dataset.tone = "";
      status.textContent = "Enviando aviso...";
      const controller = typeof AbortController === "function" ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort("timeout"), 6000) : 0;
      try {
        const res = await fetch(`${API_BASE}/api/reports`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            item: item.slice(0, 140),
            description: description.slice(0, 500),
            page: `${location.pathname}${location.hash || ""}`.slice(0, 160)
          }),
          signal: controller ? controller.signal : undefined
        });
        const data = await res.json().catch(() => null);
        if (!res.ok || !data || typeof data !== "object" || data.ok !== true) {
          throw new Error((data && typeof data.error === "string" && data.error) || `HTTP ${res.status}`);
        }
        status.dataset.tone = "ok";
        status.textContent = "Aviso registrado! Obrigado por ajudar a manter o HUB atualizado.";
        form.reset();
        setTimeout(() => { if (dlg.open) dlg.close(); }, 1400);
      } catch (err) {
        status.dataset.tone = "err";
        const isTimeout = err?.name === "AbortError" || err === "timeout";
        status.textContent = err?.message === "Muitas tentativas. Aguarde um minuto."
          ? err.message
          : (isTimeout
            ? "O servidor demorou para responder. Tente novamente ou use o WhatsApp ao lado."
            : "Sem conexão no momento. Tente novamente ou use o link do WhatsApp ao lado.");
      } finally {
        if (timer) clearTimeout(timer);
        submitBtn.disabled = false;
      }
    });

    return dlg;
  }

  function open(extra = {}) {
    const dlg = buildDialog();
    const itemInput = dlg.querySelector("#hubReportItem");
    const status = dlg.querySelector("#hubReportStatus");
    const wa = dlg.querySelector("#hubReportWaFallback");
    if (status) { status.textContent = ""; status.dataset.tone = ""; }
    if (itemInput && !itemInput.value && extra?.title) {
      itemInput.value = String(extra.title).replace(/\s*[—·-]\s*IFBA.*$/i, "").trim().slice(0, 80);
    }
    if (wa && window.HUB_UI?.issueUrl) {
      wa.href = window.HUB_UI.issueUrl(extra);
    }
    if (typeof dlg.showModal === "function") dlg.showModal();
    else dlg.setAttribute("open", "");
    itemInput?.focus();
    return dlg;
  }

  window.HUB_REPORT_MODAL = Object.freeze({ open });
})();
