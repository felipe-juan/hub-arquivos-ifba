/* HUB Acadêmico BSI — Microform "Avisar atualização / erro" (context-aware, 1-tap chips, lazy-loaded) */
(() => {
  "use strict";

  const API_BASE = "https://hub-assistente-ifba.felipejuan.workers.dev";
  const STYLE_ID = "hubReportModalStyles";
  const DIALOG_ID = "hubReportUpdateDialog";

  const REASON_CHIPS = [
    { id: "schedule_outdated", label: "Horário/sala desatualizado" },
    { id: "broken_link", label: "Link quebrado" },
    { id: "incomplete_answer", label: "Resposta incorreta/incompleta" },
    { id: "wrong_data", label: "Dado errado" }
  ];

  let activeContext = {};
  let selectedChip = "";

  function ensureStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent =
      ".hub-report-dialog{border:0;padding:0;background:transparent;width:min(480px,calc(100vw - 24px));max-width:none;color:var(--ifba-ink,#eff3f1)}" +
      ".hub-report-dialog::backdrop{background:var(--ifba-backdrop,rgba(0,0,0,.64))}" +
      ".hub-report-card{display:grid;gap:12px;padding:16px;border:1px solid var(--ifba-border-strong,#333f39);border-radius:var(--radius-lg,10px);background:var(--ifba-surface,#131715);box-shadow:var(--ifba-shadow-lg,0 12px 30px rgba(0,0,0,.45))}" +
      ".hub-report-head{display:flex;align-items:flex-start;justify-content:space-between;gap:10px}" +
      ".hub-report-head h2{margin:2px 0 0;font-size:1.02rem;line-height:1.25;color:var(--ifba-ink,#eff3f1)}" +
      ".hub-report-kicker{font-size:.68rem;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:var(--ifba-primary,#2ea066)}" +
      ".hub-report-close{width:30px;height:30px;border:1px solid var(--ifba-border,#262f2a);border-radius:var(--radius-xs,4px);background:var(--ifba-surface-2,#1a201d);color:var(--ifba-ink,#eff3f1);font-size:1.1rem;line-height:1;cursor:pointer}" +
      ".hub-report-chips{display:flex;flex-wrap:wrap;gap:6px}" +
      ".hub-report-chip{min-height:34px;padding:5px 9px;border:1px solid var(--ifba-border-strong,#333f39);border-radius:var(--radius-xs,4px);background:var(--ifba-surface-2,#1a201d);color:var(--ifba-ink,#eff3f1);font:inherit;font-size:.76rem;font-weight:600;cursor:pointer}" +
      ".hub-report-chip.is-active{border-color:var(--ifba-primary,#2ea066);background:var(--ifba-primary-soft,rgba(46,160,102,.16));color:var(--ifba-primary,#2ea066)}" +
      ".hub-report-ctx{font-family:var(--font-mono,monospace);font-size:.7rem;color:var(--ifba-muted,#8e9b94)}" +
      ".hub-report-form{display:grid;gap:10px}" +
      ".hub-report-form label{display:grid;gap:5px;font-size:.78rem;font-weight:700;color:var(--ifba-muted,#bfc8c3)}" +
      ".hub-report-form input,.hub-report-form textarea{width:100%;padding:8px 10px;border:1px solid var(--ifba-border-strong,#333f39);border-radius:var(--radius-sm,6px);background:var(--ifba-input-bg,#0a0d0b);color:var(--ifba-ink,#eff3f1);font:inherit;font-size:.86rem}" +
      ".hub-report-form textarea{resize:vertical;min-height:68px}" +
      ".hub-report-status{font-size:.78rem;line-height:1.4;color:var(--ifba-muted,#bfc8c3);min-height:1.1em}" +
      ".hub-report-status[data-tone='ok']{color:var(--ifba-primary,#2ea066);font-weight:700}" +
      ".hub-report-status[data-tone='err']{color:var(--ifba-danger,#e05a5a);font-weight:700}" +
      ".hub-report-actions{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}" +
      ".hub-report-wa,.hub-report-wa:link,.hub-report-wa:visited{font-size:.74rem;color:var(--ifba-muted,#8e9b94);text-decoration:underline}" +
      ".hub-report-wa:hover{color:var(--ifba-ink,#eff3f1)}";
    document.head.appendChild(style);
  }

  function currentRoute() {
    return `${location.pathname}${location.hash || ""}`.slice(0, 160);
  }

  function currentDataVersion() {
    return String(
      window.HUB_UI?.dataVersion
      || document.querySelector('meta[name="hub-sync"]')?.getAttribute("content")
      || window.HUB_UI?.HUB_VERSION
      || ""
    ).slice(0, 48);
  }

  function buildDialog() {
    let dlg = document.getElementById(DIALOG_ID);
    if (dlg) return dlg;
    ensureStyles();
    dlg = document.createElement("dialog");
    dlg.id = DIALOG_ID;
    dlg.className = "hub-report-dialog";
    dlg.setAttribute("aria-labelledby", "hubReportTitle");
    const chipsHtml = REASON_CHIPS.map(c =>
      `<button type="button" class="hub-report-chip" data-reason-chip="${c.id}" aria-pressed="false">${c.label}</button>`
    ).join("");
    dlg.innerHTML =
      '<div class="hub-report-card">' +
        '<header class="hub-report-head">' +
          '<div><span class="hub-report-kicker">Colaboração anônima · 1 clique · sem dados pessoais</span><h2 id="hubReportTitle">Avisar atualização / erro</h2></div>' +
          '<button type="button" class="hub-report-close" data-report-close aria-label="Fechar">×</button>' +
        '</header>' +
        '<form class="hub-report-form" id="hubReportForm">' +
          '<div><label>Motivo rápido (escolha 1)</label><div class="hub-report-chips" role="group" aria-label="Motivo do aviso">' + chipsHtml + '</div></div>' +
          '<label>Item ou seção' +
            '<input type="text" id="hubReportItem" name="item" required minlength="2" maxlength="140" placeholder="Ex.: Sala de SO, Link do SUAP, Barema..." />' +
          '</label>' +
          '<label>Detalhe curto (opcional se escolheu um motivo acima)' +
            '<textarea id="hubReportDesc" name="description" maxlength="500" placeholder="Ex.: A sala mudou para Lab 2 / Link retornando 404..."></textarea>' +
          '</label>' +
          '<div id="hubReportCtxLine" class="hub-report-ctx"></div>' +
          '<div id="hubReportStatus" class="hub-report-status" role="status" aria-live="polite"></div>' +
          '<div class="hub-report-actions">' +
            '<a id="hubReportWaFallback" class="hub-report-wa" href="#" target="_blank" rel="noopener noreferrer">Ou avisar via WhatsApp ↗</a>' +
            '<button type="submit" id="hubReportSubmit" class="hub-button hub-button--primary hub-button--sm">Enviar aviso</button>' +
          '</div>' +
        '</form>' +
      '</div>';
    document.body.appendChild(dlg);

    const closeDlg = () => {
      if (typeof dlg.close === "function") dlg.close();
      else dlg.removeAttribute("open");
    };
    dlg.querySelector("[data-report-close]")?.addEventListener("click", closeDlg);
    dlg.addEventListener("click", e => { if (e.target === dlg) closeDlg(); });

    dlg.querySelectorAll("[data-reason-chip]").forEach(btn => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.reasonChip || "";
        selectedChip = selectedChip === id ? "" : id;
        dlg.querySelectorAll("[data-reason-chip]").forEach(other => {
          const active = other.dataset.reasonChip === selectedChip;
          other.classList.toggle("is-active", active);
          other.setAttribute("aria-pressed", String(active));
        });
      });
    });

    const form = dlg.querySelector("#hubReportForm");
    const status = dlg.querySelector("#hubReportStatus");
    const submitBtn = dlg.querySelector("#hubReportSubmit");

    form.addEventListener("submit", async e => {
      e.preventDefault();
      const item = dlg.querySelector("#hubReportItem").value.trim();
      const rawDesc = dlg.querySelector("#hubReportDesc").value.trim();
      const chipMeta = REASON_CHIPS.find(c => c.id === selectedChip);
      const description = rawDesc || (chipMeta ? chipMeta.label : "");
      if (item.length < 2 || description.length < 5) {
        status.dataset.tone = "err";
        status.textContent = "Informe o item/seção e selecione um motivo rápido ou escreva um detalhe.";
        return;
      }
      submitBtn.disabled = true;
      status.dataset.tone = "";
      status.textContent = "Enviando aviso...";
      const route = currentRoute();
      const itemRef = String(activeContext.itemId || activeContext.id || item).slice(0, 120);
      const dataVersion = currentDataVersion();
      const controller = typeof AbortController === "function" ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort("timeout"), 6000) : 0;
      try {
        const res = await fetch(`${API_BASE}/api/reports`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            item: item.slice(0, 140),
            description: description.slice(0, 500),
            page: route,
            route,
            item_ref: itemRef,
            data_version: dataVersion,
            reason_chip: selectedChip
          }),
          signal: controller ? controller.signal : undefined
        });
        const data = await res.json().catch(() => null);
        if (!res.ok || !data || typeof data !== "object" || data.ok !== true) {
          const httpErr = new Error((data && typeof data.error === "string" && data.error) || `HTTP ${res.status}`);
          httpErr.isHttpError = true;
          httpErr.status = res.status;
          throw httpErr;
        }
        status.dataset.tone = "ok";
        status.textContent = "Aviso registrado! Obrigado por ajudar a manter o HUB atualizado.";
        form.reset();
        selectedChip = "";
        dlg.querySelectorAll("[data-reason-chip]").forEach(b => { b.classList.remove("is-active"); b.setAttribute("aria-pressed", "false"); });
        setTimeout(() => { if (dlg.open || dlg.hasAttribute("open")) closeDlg(); }, 1300);
      } catch (err) {
        status.dataset.tone = "err";
        const isTimeout = err?.name === "AbortError" || err === "timeout";
        if (err?.isHttpError) {
          const baseMsg = err.message && !/^HTTP \d+$/.test(err.message) ? err.message : `Erro no servidor (HTTP ${err.status || 500}).`;
          status.textContent = err.status === 429
            ? baseMsg
            : `${baseMsg} Tente novamente em instantes ou use o WhatsApp ao lado.`;
        } else if (isTimeout) {
          status.textContent = "O servidor demorou para responder. Tente novamente ou use o WhatsApp ao lado.";
        } else {
          status.textContent = "Sem conexão no momento. Tente novamente ou use o link do WhatsApp ao lado.";
        }
      } finally {
        if (timer) clearTimeout(timer);
        submitBtn.disabled = false;
      }
    });

    return dlg;
  }

  function open(extra = {}) {
    activeContext = extra && typeof extra === "object" ? extra : {};
    selectedChip = "";
    const dlg = buildDialog();
    const itemInput = dlg.querySelector("#hubReportItem");
    const descInput = dlg.querySelector("#hubReportDesc");
    const status = dlg.querySelector("#hubReportStatus");
    const ctxLine = dlg.querySelector("#hubReportCtxLine");
    const wa = dlg.querySelector("#hubReportWaFallback");
    dlg.querySelectorAll("[data-reason-chip]").forEach(b => { b.classList.remove("is-active"); b.setAttribute("aria-pressed", "false"); });
    if (status) { status.textContent = ""; status.dataset.tone = ""; }
    if (descInput) descInput.value = "";
    if (itemInput) {
      const label = extra?.itemLabel || extra?.title || document.title || "";
      itemInput.value = label
        ? String(label).replace(/\s*[—·-]\s*IFBA.*$/i, "").trim().slice(0, 80)
        : "";
    }
    if (ctxLine) {
      const dv = currentDataVersion();
      ctxLine.textContent = `Contexto automático: ${currentRoute()}${dv ? ` · v${dv}` : ""}`;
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
