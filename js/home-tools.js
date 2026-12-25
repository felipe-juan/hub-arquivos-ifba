/* HUB Acadêmico BSI — Ferramentas abaixo da dobra (Onde resolvo, Calculadoras e Tabela Final) — lazy-loaded */
(() => {
  "use strict";
  if (window.HUB_HOME_TOOLS?.ready) return;

  const ctx = window.HUB_APP_CTX;
  if (!ctx) return;

  const { state, usefulLinks, apps, HUB_PREF_KEYS, escapeHtml, resourceIconSvg, linkTargetAttrs, resourceById, isMobileViewport, getGridColumnCount } = ctx;

  function resolveLinkedResource(id) {
    return resourceById(id) || usefulLinks.find(item => item.id === id) || apps.find(item => item.id === id);
  }

  function linksForWhere(item = {}) {
    return (item.links || [])
      .map(id => {
        const resource = resolveLinkedResource(id);
        if (!resource) return null;
        const type = apps.includes(resource) ? "app" : "link";
        return { resource, type };
      })
      .filter(Boolean);
  }

  function renderWhereResolve() {
    const whereResolveItems = window.HUB_WHERE_ITEMS || [];
    const options = document.getElementById("whereOptions");
    const result = document.getElementById("whereResult");
    const control = document.getElementById("whereMoreControl");
    if (!options) return;

    state.whereExpanded = prefGet(HUB_PREF_KEYS.whereExpanded, "0") === "1";
    options.innerHTML = whereResolveItems.map(item => {
      const linked = linksForWhere(item);
      const actionLabel = item.action || item.checklist?.[0] || "Confira o caminho indicado.";
      const contactLabel = item.sector || "Setor a confirmar";
      const docLabel = item.docs?.[0] || "Documento a confirmar";
      const linksHtml = linked.length
        ? `<div class="where-link-list">${linked.map(({ resource, type }) => `
            <a class="where-card-action" href="${escapeHtml(resource.url || "#")}"${linkTargetAttrs(resource)}>
              <span>${resourceIconSvg(resource, type, 15)}</span>
              <strong>${escapeHtml(resource.title)}</strong>
            </a>
          `).join("")}</div>`
        : `<span class="where-card-action muted-action">Sem link direto</span>`;

      return `
        <article class="where-help-card" id="where-${escapeHtml(item.id)}">
          <header>
            <span class="where-help-emoji" aria-hidden="true">${resourceIconSvg(item, "workflow", 18)}</span>
            <div><h3>${escapeHtml(item.title)}</h3><p>${escapeHtml(item.summary)}</p></div>
          </header>
          <div class="where-help-grid">
            <div><small>O que fazer?</small><strong>${escapeHtml(actionLabel)}</strong></div>
            <div><small>Com quem falar?</small><strong>${escapeHtml(contactLabel)}</strong></div>
            <div><small>Qual documento consultar?</small><strong>${escapeHtml(docLabel)}</strong></div>
            <div class="where-links-cell"><small>Qual link usar?</small>${linksHtml}</div>
          </div>
          ${item.checklist?.length ? `<details class="where-checklist"><summary>Checklist rápido</summary><ul>${item.checklist.map(check => `<li>${escapeHtml(check)}</li>`).join("")}</ul></details>` : ""}
        </article>
      `;
    }).join("");

    const applyWhereLimit = () => {
      const cards = [...options.children];
      const limit = isMobileViewport() ? Math.min(2, cards.length) : Math.min(getGridColumnCount(options, 4), cards.length);
      const remaining = Math.max(0, cards.length - limit);
      cards.forEach((card, index) => card.classList.toggle("compact-hidden", remaining > 0 && !state.whereExpanded && index >= limit));
      if (control) {
        control.hidden = remaining <= 0;
        control.innerHTML = remaining > 0 ? `<button type="button" class="secondary-button" data-where-more>${state.whereExpanded ? "Mostrar menos" : `Ver mais ${remaining}`}</button>` : "";
      }
    };
    requestAnimationFrame(applyWhereLimit);
    if (result) result.innerHTML = "";
  }

  function setupWhereResolve() {
    const content = document.getElementById("whereSectionContent");
    const toggle = document.getElementById("whereSectionToggle");
    const applyOpen = (open, { persist = true } = {}) => {
      state.whereSectionOpen = Boolean(open);
      if (content) content.hidden = !state.whereSectionOpen;
      if (toggle) {
        toggle.setAttribute("aria-expanded", state.whereSectionOpen ? "true" : "false");
        toggle.textContent = state.whereSectionOpen ? "Ocultar" : "Mostrar";
      }
      if (persist) prefSet(HUB_PREF_KEYS.whereSectionOpen, state.whereSectionOpen ? "1" : "0");
    };
    applyOpen(prefGet(HUB_PREF_KEYS.whereSectionOpen, "1") !== "0", { persist: false });
    renderWhereResolve();
    toggle?.addEventListener("click", () => applyOpen(!state.whereSectionOpen));
    document.getElementById("whereMoreControl")?.addEventListener("click", event => {
      if (!event.target.closest("[data-where-more]")) return;
      state.whereExpanded = !state.whereExpanded;
      prefSet(HUB_PREF_KEYS.whereExpanded, state.whereExpanded ? "1" : "0");
      renderWhereResolve();
    });
    let whereResizeTimer = 0;
    window.addEventListener("resize", () => {
      window.clearTimeout(whereResizeTimer);
      whereResizeTimer = window.setTimeout(renderWhereResolve, 120);
    }, { passive: true });
  }

  function formatGrade(value) {
    return value.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  const finalExamGroups = [
    { cls: "g1", rows: [[6.9,1.2],[6.8,1.4],[6.7,1.6],[6.6,1.8],[6.5,2.0],[6.4,2.2],[6.3,2.4],[6.2,2.6],[6.1,2.8],[6.0,3.0]] },
    { cls: "g2", rows: [[5.9,3.2],[5.8,3.4],[5.7,3.6],[5.6,3.8],[5.5,4.0],[5.4,4.2],[5.3,4.4],[5.2,4.6],[5.1,4.8],[5.0,5.0]] },
    { cls: "g3", rows: [[4.9,5.2],[4.8,5.4],[4.7,5.6],[4.6,5.8],[4.5,6.0],[4.4,6.2],[4.3,6.4],[4.2,6.6],[4.1,6.8],[4.0,7.0]] },
    { cls: "g4", rows: [[3.9,7.2],[3.8,7.4],[3.7,7.6],[3.6,7.8],[3.5,8.0],[3.4,8.2],[3.3,8.4],[3.2,8.6],[3.1,8.8],[3.0,9.0]] },
    { cls: "g5", rows: [[2.9,9.2],[2.8,9.4],[2.7,9.6],[2.6,9.8],[2.5,10.0]] }
  ];

  function formatOneDecimal(value) {
    const rounded = Math.round(Number(value) * 10) / 10;
    return rounded.toLocaleString("pt-BR", { minimumFractionDigits: Number.isInteger(rounded) ? 0 : 1, maximumFractionDigits: 1 });
  }

  function clearFinalExamHighlight() {
    document.querySelectorAll(".final-row-active").forEach(row => row.classList.remove("final-row-active"));
  }

  function highlightClosestFinalRow(mp) {
    clearFinalExamHighlight();
    if (!Number.isFinite(mp) || mp < 2.5 || mp >= 7) return;
    const rows = [...document.querySelectorAll("#finalExamTable tr[data-media]")];
    if (!rows.length) return;
    const closest = rows.reduce((best, row) => {
      const media = Number(row.dataset.media);
      const distance = Math.abs(media - mp);
      return !best || distance < best.distance ? { row, distance } : best;
    }, null);
    if (closest?.row) {
      closest.row.classList.add("final-row-active");
      closest.row.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" });
    }
  }

  function buildFinalExamTable() {
    const container = document.getElementById("finalExamTable");
    if (!container) return;
    container.innerHTML = "";
    finalExamGroups.forEach(group => {
      const table = document.createElement("table");
      table.className = `grade-group ${group.cls}`;
      table.innerHTML = `<thead><tr><th>média</th><th>final</th></tr></thead>`;
      const tbody = document.createElement("tbody");
      group.rows.forEach(([media, final]) => {
        const tr = document.createElement("tr");
        tr.dataset.media = String(media);
        tr.dataset.final = String(final);
        tr.innerHTML = `<td>${formatOneDecimal(media)}</td><td>${formatOneDecimal(final)}</td>`;
        tbody.appendChild(tr);
      });
      table.appendChild(tbody);
      container.appendChild(table);
    });
  }

  function setupCalculators() {
    const finalButton = document.getElementById("finalGradeButton");
    const finalOutput = document.getElementById("finalGradeResult");
    const gradeList = document.getElementById("partialGrades");
    const addGradeButton = document.getElementById("addGradeButton");
    const clearGradesButton = document.getElementById("clearGradesButton");
    if (!finalOutput || !gradeList) return;

    const rules = window.HUB_ACADEMIC_RULES || {};
    const directMin = Number(rules.grading?.directApprovalMin) || 7;
    const finalMinMp = Number(rules.grading?.finalExamMinMp) || 2.5;
    const finalMinMf = Number(rules.grading?.finalApprovalMinMf) || 5;
    const pfTarget = Number(rules.grading?.pfTargetSum) || 15;
    const lessonsRatio = Number(rules.attendance?.lessonsPerClockHour) || 1.2;
    const maxAbsencePct = (Number(rules.attendance?.maxAbsencePct) || 25) / 100;

    function parseNumber(raw) {
      const normalized = (raw ?? "").toString().replace(",", ".").trim();
      if (!normalized) return null;
      const value = Number(normalized);
      return Number.isFinite(value) ? value : null;
    }

    function resultRangeClass(mp) {
      if (!Number.isFinite(mp) || mp < finalMinMp || mp >= directMin) return "";
      if (mp >= 6) return "result-range-g1";
      if (mp >= 5) return "result-range-g2";
      if (mp >= 4) return "result-range-g3";
      if (mp >= 3) return "result-range-g4";
      return "result-range-g5";
    }

    function setFinalResult(kind, html, mp = null) {
      finalOutput.classList.remove("result-positive", "result-negative", "result-warning", "result-neutral", "result-range-g1", "result-range-g2", "result-range-g3", "result-range-g4", "result-range-g5");
      const range = resultRangeClass(mp);
      finalOutput.classList.add(range || `result-${kind}`);
      finalOutput.innerHTML = html;
    }

    function renumberGrades() {
      [...gradeList.querySelectorAll(".grade-row")].forEach((row, index) => {
        const label = row.querySelector("label span");
        if (label) label.textContent = `Nota ${index + 1}`;
        const input = row.querySelector("input");
        if (input) input.placeholder = index === 0 ? "Ex.: 6,5" : index === 1 ? "Ex.: 7,0" : "Ex.: 8,0";
        const remove = row.querySelector("button");
        if (remove) remove.disabled = (gradeList.querySelectorAll(".grade-row").length <= 1);
      });
    }

    function createGradeRow(value = "") {
      const row = document.createElement("div");
      row.className = "grade-row";
      row.innerHTML = `
        <label><span>Nota</span><input type="number" class="partial-grade" min="0" max="10" step="0.01" inputmode="decimal" value="${escapeHtml(value)}" /></label>
        <button class="remove-row" type="button" aria-label="Remover nota">×</button>
      `;
      row.querySelector("input")?.addEventListener("input", () => {
        finalOutput.classList.remove("result-positive", "result-negative", "result-warning", "result-range-g1", "result-range-g2", "result-range-g3", "result-range-g4", "result-range-g5");
        finalOutput.classList.add("result-neutral");
      });
      row.querySelector("button")?.addEventListener("click", () => {
        row.remove();
        if (!gradeList.querySelector(".grade-row")) createGradeRow();
        renumberGrades();
      });
      gradeList.appendChild(row);
      renumberGrades();
    }

    function resetGrades() {
      gradeList.innerHTML = "";
      createGradeRow();
      createGradeRow();
      const pfInput = document.getElementById("pfFinal");
      if (pfInput) pfInput.value = "";
      clearFinalExamHighlight();
      setFinalResult("neutral", "Resultado: —");
    }

    function calculateFinalSituation() {
      const grades = [...gradeList.querySelectorAll(".partial-grade")].map(i => parseNumber(i?.value)).filter(v => v !== null);
      const pf = parseNumber(document.getElementById("pfFinal")?.value);

      if (!grades.length) { setFinalResult("warning", "Informe pelo menos uma nota parcial."); return; }
      if (grades.some(value => value < 0 || value > 10) || (pf !== null && (pf < 0 || pf > 10))) {
        setFinalResult("negative", "As notas devem estar entre 0 e 10.");
        return;
      }

      const round2 = v => Math.round((v + Number.EPSILON) * 100) / 100;
      const mp = round2(grades.reduce((sum, value) => sum + value, 0) / grades.length);
      const gradesText = grades.map(formatGrade).join(" · ");
      const base = `<span class="calc-detail">Notas usadas: ${gradesText}</span><span class="calc-detail">MP: <strong>${formatGrade(mp)}</strong></span>`;
      const rule = `<span class="calc-rule"><strong>Regra usada:</strong> MF = (MP × 2 + PF) / 3</span>`;

      if (mp >= directMin) {
        clearFinalExamHighlight();
        setFinalResult("positive", `<div class="official-result"><strong>Aprovado por média</strong>${base}<span class="calc-detail">Não precisa fazer prova final.</span>${rule}</div>`);
        return;
      }
      if (mp < finalMinMp) {
        clearFinalExamHighlight();
        setFinalResult("negative", `<div class="official-result"><strong>Reprovado sem direito à final</strong>${base}<span class="calc-detail">A média parcial mínima para fazer final é 2,5.</span>${rule}</div>`);
        return;
      }

      const neededPf = round2(Math.max(0, Math.min(10, pfTarget - (mp * 2))));
      highlightClosestFinalRow(mp);

      if (pf === null) {
        const resultKind = neededPf >= 7.2 ? "negative" : "warning";
        setFinalResult(resultKind, `<div class="official-result"><strong>Vai para prova final</strong>${base}<span class="calc-detail">Precisa tirar <strong>${formatGrade(neededPf)}</strong> na final.</span>${rule}</div>`, mp);
        return;
      }

      const mf = round2(((mp * 2) + pf) / 3);
      if (mf >= finalMinMf) {
        setFinalResult("positive", `<div class="official-result"><strong>Aprovado após a final</strong>${base}<span class="calc-detail">PF: <strong>${formatGrade(pf)}</strong> · MF: <strong>${formatGrade(mf)}</strong></span>${rule}</div>`, mp);
      } else {
        setFinalResult("negative", `<div class="official-result"><strong>Reprovado após a final</strong>${base}<span class="calc-detail">PF: <strong>${formatGrade(pf)}</strong> · MF: <strong>${formatGrade(mf)}</strong></span><span class="calc-detail">Precisava tirar ${formatGrade(neededPf)} na PF.</span>${rule}</div>`, mp);
      }
    }

    addGradeButton?.addEventListener("click", () => {
      createGradeRow();
      gradeList.querySelector(".grade-row:last-child input")?.focus();
    });
    clearGradesButton?.addEventListener("click", resetGrades);
    finalButton?.addEventListener("click", calculateFinalSituation);
    document.getElementById("pfFinal")?.addEventListener("keydown", event => {
      if (event.key === "Enter") calculateFinalSituation();
    });

    if (!gradeList.querySelector(".grade-row")) {
      createGradeRow();
      createGradeRow();
    }

    const calcTabs = document.querySelectorAll("[data-calc-tab]");
    const panelMedia = document.getElementById("calcPanelMedia");
    const panelFaltas = document.getElementById("calcPanelFaltas");
    calcTabs.forEach(tab => tab.addEventListener("click", () => {
      const mode = tab.dataset.calcTab;
      calcTabs.forEach(b => {
        const active = b.dataset.calcTab === mode;
        b.classList.toggle("active", active);
        b.setAttribute("aria-selected", String(active));
      });
      if (panelMedia) panelMedia.hidden = mode !== "media";
      if (panelFaltas) panelFaltas.hidden = mode !== "faltas";
    }));

    const chSel = document.getElementById("absenceChSelect");
    const absIn = document.getElementById("absenceUsedInput");
    const absOut = document.getElementById("absenceCalcResult");
    function updateAbsenceCalc() {
      if (!chSel || !absIn || !absOut) return;
      const ch = Number(chSel.value) || 60;
      const total = Math.round(ch * lessonsRatio);
      const maxAbs = Math.floor(total * maxAbsencePct);
      const used = Math.max(0, Math.floor(parseNumber(absIn.value) || 0));
      const rem = maxAbs - used;
      const pct = Math.max(0, ((total - used) / total) * 100);
      absOut.className = `result-box ${rem < 0 ? "result-negative" : rem <= 4 ? "result-warning" : "result-positive"}`;
      absOut.innerHTML = rem < 0
        ? `Reprovação por falta: ${used}/${maxAbs} aulas (${pct.toFixed(1).replace(".", ",")}% de presença).`
        : `Margem restante: <strong>${rem} aula(s)</strong> (teto ${maxAbs} de ${total} aulas · frequência atual ${pct.toFixed(1).replace(".", ",")}%).`;
    }
    chSel?.addEventListener("change", updateAbsenceCalc);
    absIn?.addEventListener("input", updateAbsenceCalc);
    updateAbsenceCalc();

    const capIds = ["homeCapCre", "homeCapNd", "homeCapRpf", "homeCapNs"];
    const capOut = document.getElementById("homeCapResult");
    function updateHomeCap() {
      if (!capOut) return;
      const vals = capIds.map(id => parseNumber(document.getElementById(id)?.value));
      if (vals[0] === null || vals[1] === null || vals[3] === null) {
        capOut.className = "result-box result-neutral";
        capOut.textContent = "Preencha CRE, ND, RPF e NS para calcular seu CAP.";
        return;
      }
      const rpf = vals[2] || 0;
      const cap = (vals[0] * vals[1]) - (rpf * vals[3]);
      capOut.className = "result-box result-positive";
      capOut.innerHTML = `CAP estimado: <strong>${formatGrade(cap)}</strong> (${formatGrade(vals[0] * vals[1])} − ${formatGrade(rpf * vals[3])}).`;
    }
    capIds.forEach(id => document.getElementById(id)?.addEventListener("input", updateHomeCap));
  }

  let initialized = false;
  function init() {
    if (initialized) return;
    initialized = true;
    setupCalculators();
    setupWhereResolve();
    buildFinalExamTable();
  }

  window.HUB_HOME_TOOLS = Object.freeze({ ready: true, init, renderWhereResolve });
  init();
})();
