/* HUB Acadêmico BSI — Ferramentas abaixo da dobra (Onde resolvo, Calculadoras e Tabela Final) — lazy-loaded */
(() => {
  "use strict";
  if (window.HUB_HOME_TOOLS?.ready) return;

  const ctx = window.HUB_APP_CTX;
  if (!ctx) return;

  const { state, usefulLinks, apps, HUB_PREF_KEYS, escapeHtml, resourceIconSvg, linkTargetAttrs, resourceById, isMobileViewport, getGridColumnCount } = ctx;

  const GRADE_DRAFT_KEY = "hubBsiGradeDraftV1";
  const ATTENDANCE_STORAGE_KEY = "hubBsiAttendanceV1";
  const DAY_INDEX_KEYS = ["domingo", "segunda-feira", "terca-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sabado"];
  const DAY_LABELS = {
    "domingo": "Domingo",
    "segunda-feira": "Segunda-feira",
    "terca-feira": "Terça-feira",
    "quarta-feira": "Quarta-feira",
    "quinta-feira": "Quinta-feira",
    "sexta-feira": "Sexta-feira",
    "sabado": "Sábado",
  };

  // Marcos críticos oficiais da Graduação no Calendário 2027 (IFBA VCA — Ata 5299965)
  const CRITICAL_DEADLINES_2027 = [
    { start: "2027-02-15", end: "2027-02-18", label: "Renovação de matrículas 2027.1", kind: "matricula" },
    { start: "2027-02-22", end: "2027-02-23", label: "Reajuste de matrículas 2027.1", kind: "matricula" },
    { start: "2027-03-01", end: "2027-03-01", label: "Início do semestre letivo 2027.1", kind: "periodo" },
    { start: "2027-03-25", end: "2027-03-27", label: "Recesso de Semana Santa", kind: "feriado" },
    { start: "2027-03-31", end: "2027-03-31", label: "Limite de trancamento (25%) — 2027.1", kind: "trancamento" },
    { start: "2027-04-16", end: "2027-04-16", label: "Prazo p/ requerer 1ª Colação de Grau", kind: "colacao" },
    { start: "2027-04-21", end: "2027-04-21", label: "Feriado — Tiradentes", kind: "feriado" },
    { start: "2027-05-01", end: "2027-05-01", label: "Feriado — Dia do Trabalho", kind: "feriado" },
    { start: "2027-05-27", end: "2027-05-27", label: "Feriado — Corpus Christi", kind: "feriado" },
    { start: "2027-06-18", end: "2027-06-18", label: "Publicação dos horários 2027.2", kind: "planejamento" },
    { start: "2027-06-21", end: "2027-06-26", label: "Recesso de São João", kind: "feriado" },
    { start: "2027-07-02", end: "2027-07-02", label: "Feriado — Independência da Bahia", kind: "feriado" },
    { start: "2027-07-14", end: "2027-07-14", label: "Término das aulas 2027.1", kind: "periodo" },
    { start: "2027-07-15", end: "2027-07-21", label: "Provas Finais — 2027.1", kind: "avaliacao" },
    { start: "2027-07-26", end: "2027-07-29", label: "Renovação de matrículas 2027.2", kind: "matricula" },
    { start: "2027-08-02", end: "2027-08-03", label: "Reajuste de matrículas 2027.2", kind: "matricula" },
    { start: "2027-08-09", end: "2027-08-09", label: "Início do semestre letivo 2027.2", kind: "periodo" },
    { start: "2027-08-15", end: "2027-08-15", label: "Feriado — Padroeira de Vitória da Conquista", kind: "feriado" },
    { start: "2027-09-07", end: "2027-09-07", label: "Feriado — Independência do Brasil", kind: "feriado" },
    { start: "2027-09-08", end: "2027-09-08", label: "Limite de trancamento (25%) — 2027.2", kind: "trancamento" },
    { start: "2027-09-24", end: "2027-09-24", label: "Prazo p/ requerer 2ª Colação de Grau", kind: "colacao" },
    { start: "2027-10-11", end: "2027-10-12", label: "Servidor Público / Padroeira do Brasil", kind: "feriado" },
    { start: "2027-10-18", end: "2027-10-23", label: "SACTEC IFBA", kind: "evento" },
    { start: "2027-11-02", end: "2027-11-02", label: "Feriado — Finados", kind: "feriado" },
    { start: "2027-11-09", end: "2027-11-09", label: "Feriado — Aniversário de Vitória da Conquista", kind: "feriado" },
    { start: "2027-11-15", end: "2027-11-15", label: "Feriado — Proclamação da República", kind: "feriado" },
    { start: "2027-11-20", end: "2027-11-20", label: "Feriado — Dia da Consciência Negra", kind: "feriado" },
    { start: "2027-12-15", end: "2027-12-15", label: "Término das aulas 2027.2", kind: "periodo" },
    { start: "2027-12-16", end: "2027-12-22", label: "Provas Finais — 2027.2", kind: "avaliacao" },
  ];

  let academicCachePromise = null;
  function loadAcademicOfferings() {
    if (!academicCachePromise) {
      academicCachePromise = fetch("apps/assistente/offline-academic.json", { cache: "default" })
        .then(res => (res.ok ? res.json() : null))
        .then(json => (Array.isArray(json?.offerings) ? json.offerings : []))
        .catch(() => []);
    }
    return academicCachePromise;
  }

  function parseLocalIsoDate(iso) {
    const [y, m, d] = String(iso || "").split("-").map(Number);
    if (!y || !m || !d) return null;
    return new Date(y, m - 1, d);
  }

  function formatShortBrDate(iso) {
    const dt = parseLocalIsoDate(iso);
    if (!dt) return "";
    return `${String(dt.getDate()).padStart(2, "0")}/${String(dt.getMonth() + 1).padStart(2, "0")}`;
  }

  function normDay(raw) {
    const clean = String(raw || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
    if (clean.startsWith("seg")) return "segunda-feira";
    if (clean.startsWith("ter")) return "terca-feira";
    if (clean.startsWith("qua")) return "quarta-feira";
    if (clean.startsWith("qui")) return "quinta-feira";
    if (clean.startsWith("sex")) return "sexta-feira";
    if (clean.startsWith("sab")) return "sabado";
    if (clean.startsWith("dom")) return "domingo";
    return clean;
  }

  function readSavedGradeCodes() {
    const raw = window.HUB_STORAGE ? window.HUB_STORAGE.getJson(GRADE_DRAFT_KEY, null) : null;
    const payload = raw && typeof raw === "object" && "data" in raw && typeof raw.v === "number" ? raw.data : raw;
    return Array.isArray(payload?.selectedCodes) ? payload.selectedCodes.filter(Boolean) : [];
  }

  function nextUpcomingDeadline(now = new Date()) {
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const MS_DAY = 86400000;
    for (const ev of CRITICAL_DEADLINES_2027) {
      const start = parseLocalIsoDate(ev.start);
      const end = parseLocalIsoDate(ev.end || ev.start);
      if (!start || !end) continue;
      if (end < today) continue;
      const diff = Math.round((start - today) / MS_DAY);
      if (diff > 180) return null;
      let badge;
      if (diff <= 0) badge = ev.end && ev.end !== ev.start ? "Em andamento" : "Hoje";
      else if (diff === 1) badge = "Amanhã";
      else badge = `em ${diff} dias`;
      const dateStr = ev.end && ev.end !== ev.start
        ? `${formatShortBrDate(ev.start)}–${formatShortBrDate(ev.end)}`
        : formatShortBrDate(ev.start);
      return { ...ev, diff, badge, dateStr };
    }
    return null;
  }

  async function setupHojeNoIfba() {
    const host = document.getElementById("hojeNoIfba");
    if (!host) return;
    const now = new Date();
    const todayKey = DAY_INDEX_KEYS[now.getDay()] || "domingo";
    const todayLabel = DAY_LABELS[todayKey] || "Hoje";
    const deadline = nextUpcomingDeadline(now);
    const savedCodes = readSavedGradeCodes();

    let todayClasses = [];
    if (savedCodes.length) {
      const offerings = await loadAcademicOfferings();
      const codeSet = new Set(savedCodes);
      todayClasses = offerings.filter(off => {
        if (!codeSet.has(off.offerCode)) return false;
        const days = Array.isArray(off.days) && off.days.length ? off.days : (off.day ? [off.day] : []);
        return days.some(d => normDay(d) === todayKey);
      });
    }

    if (!deadline && !savedCodes.length) {
      host.hidden = true;
      return;
    }

    const classesHtml = savedCodes.length
      ? (todayClasses.length
        ? `<div class="hoje-ifba-classes">
            <span class="hoje-ifba-kicker">Sua grade hoje (${escapeHtml(todayLabel)})</span>
            <div class="hoje-ifba-pills">
              ${todayClasses.map(item => {
                const roomText = item.room && !/n[aã]o informada/i.test(item.room) ? ` · ${item.room}` : "";
                const timeText = item.hours || "18h30–22h";
                return `<span class="hoje-class-pill"><strong>${escapeHtml(item.discipline)}</strong><small>${escapeHtml(timeText)}${escapeHtml(roomText)}</small></span>`;
              }).join("")}
            </div>
          </div>`
        : `<div class="hoje-ifba-classes">
            <span class="hoje-ifba-kicker">Sua grade hoje (${escapeHtml(todayLabel)})</span>
            <span class="hoje-empty-note">Sem aulas na sua grade hoje (${savedCodes.length} disciplina${savedCodes.length === 1 ? "" : "s"} salva${savedCodes.length === 1 ? "" : "s"}).</span>
          </div>`)
      : "";

    const deadlineHtml = deadline
      ? `<div class="hoje-ifba-deadline">
          <span class="hoje-ifba-kicker">Próximo marco · Calendário 2027</span>
          <div class="hoje-deadline-row">
            <span class="hoje-deadline-badge">${escapeHtml(deadline.badge)}</span>
            <strong>${escapeHtml(deadline.label)}</strong>
            <span class="hoje-deadline-date">${escapeHtml(deadline.dateStr)}</span>
          </div>
        </div>`
      : "";

    host.innerHTML = `
      <div class="hoje-ifba-head">
        <h2 id="hojeIfbaTitle" class="hoje-ifba-title">Hoje no IFBA</h2>
        <div class="hoje-ifba-links">
          <a class="hoje-ifba-link" href="apps/grade/" target="_blank" rel="noopener noreferrer">${savedCodes.length ? "Ver grade" : "Montar grade"} ↗</a>
          <a class="hoje-ifba-link" href="apps/calendario/" target="_blank" rel="noopener noreferrer">Calendário 2027 ↗</a>
        </div>
      </div>
      <div class="hoje-ifba-body">
        ${classesHtml}
        ${deadlineHtml}
      </div>
    `;
    host.hidden = false;
  }

  function setupAttendanceTracker(lessonsRatio, maxAbsencePct) {
    const listEl = document.getElementById("attendanceCourseList");
    const formEl = document.getElementById("attendanceAddForm");
    const nameInput = document.getElementById("attendanceCourseName");
    const chSelect = document.getElementById("attendanceCourseCh");
    const importBtn = document.getElementById("attendanceImportBtn");
    const statusEl = document.getElementById("attendanceImportStatus");
    if (!listEl) return;

    function readEntries() {
      const raw = window.HUB_STORAGE
        ? window.HUB_STORAGE.getVersioned(ATTENDANCE_STORAGE_KEY, 1, [])
        : [];
      if (!Array.isArray(raw)) return [];
      return raw
        .filter(item => item && typeof item.name === "string" && item.name.trim())
        .map(item => ({
          id: String(item.id || item.name),
          name: item.name.trim().slice(0, 80),
          ch: [30, 45, 60, 75, 90].includes(Number(item.ch)) ? Number(item.ch) : 60,
          absences: Math.max(0, Math.floor(Number(item.absences) || 0)),
        }));
    }

    function saveEntries(entries) {
      if (window.HUB_STORAGE) window.HUB_STORAGE.setVersioned(ATTENDANCE_STORAGE_KEY, 1, entries);
    }

    function setStatus(msg) {
      if (!statusEl) return;
      statusEl.textContent = msg;
      statusEl.hidden = !msg;
    }

    let entries = readEntries();

    function render() {
      if (!entries.length) {
        const hasGrade = readSavedGradeCodes().length > 0;
        listEl.innerHTML = `<p class="attendance-empty">${hasGrade
          ? "Você tem uma grade salva no Montador — clique em <strong>Importar da minha grade</strong> ou adicione uma disciplina acima."
          : "Nenhuma disciplina adicionada ainda. Adicione suas disciplinas acima ou monte sua grade em <strong>Montador de Grade</strong> para importar em 1 clique."}</p>`;
        return;
      }
      listEl.innerHTML = entries.map(item => {
        const total = Math.round(item.ch * lessonsRatio);
        const maxAbs = Math.floor(total * maxAbsencePct);
        const rem = maxAbs - item.absences;
        const pct = Math.max(0, ((total - item.absences) / total) * 100);
        const tone = rem < 0 ? "danger" : rem <= 4 ? "warn" : "ok";
        const marginText = rem < 0
          ? `Reprovado por falta (${item.absences}/${maxAbs})`
          : `Restam ${rem} aula${rem === 1 ? "" : "s"} (teto ${maxAbs})`;
        return `
          <div class="attendance-item is-${tone}" data-att-id="${escapeHtml(item.id)}">
            <div class="attendance-item-info">
              <div class="attendance-item-title">
                <strong>${escapeHtml(item.name)}</strong>
                <span class="attendance-ch-pill">${item.ch}h · ${total} aulas</span>
              </div>
              <div class="attendance-item-meta">
                <span class="attendance-pct">${pct.toFixed(1).replace(".", ",")}% presença</span>
                <span class="attendance-margin">${escapeHtml(marginText)}</span>
              </div>
            </div>
            <div class="attendance-item-actions">
              <button type="button" class="attendance-step-btn" data-att-dec="${escapeHtml(item.id)}" aria-label="Remover 1 falta de ${escapeHtml(item.name)}" ${item.absences <= 0 ? "disabled" : ""}>−1</button>
              <span class="attendance-count" aria-label="Faltas acumuladas">${item.absences}</span>
              <button type="button" class="attendance-step-btn attendance-step-plus" data-att-inc="${escapeHtml(item.id)}" aria-label="Adicionar 1 falta em ${escapeHtml(item.name)}">+1 falta</button>
              <button type="button" class="attendance-util-btn" data-att-reset="${escapeHtml(item.id)}" aria-label="Zerar faltas de ${escapeHtml(item.name)}" title="Zerar faltas">↺</button>
              <button type="button" class="attendance-util-btn" data-att-remove="${escapeHtml(item.id)}" aria-label="Remover ${escapeHtml(item.name)}" title="Remover disciplina">×</button>
            </div>
          </div>
        `;
      }).join("");
    }

    listEl.addEventListener("click", event => {
      const btn = event.target.closest("button");
      if (!btn) return;
      const inc = btn.dataset.attInc;
      const dec = btn.dataset.attDec;
      const rst = btn.dataset.attReset;
      const rem = btn.dataset.attRemove;
      if (inc) {
        const found = entries.find(e => e.id === inc);
        if (found) found.absences += 1;
      } else if (dec) {
        const found = entries.find(e => e.id === dec);
        if (found) found.absences = Math.max(0, found.absences - 1);
      } else if (rst) {
        const found = entries.find(e => e.id === rst);
        if (found) found.absences = 0;
      } else if (rem) {
        entries = entries.filter(e => e.id !== rem);
      } else {
        return;
      }
      saveEntries(entries);
      render();
    });

    formEl?.addEventListener("submit", event => {
      event.preventDefault();
      const name = String(nameInput?.value || "").trim();
      if (!name) { nameInput?.focus(); return; }
      const ch = Number(chSelect?.value) || 60;
      const id = `manual:${Date.now().toString(36)}:${Math.random().toString(36).slice(2, 6)}`;
      entries.push({ id, name: name.slice(0, 80), ch, absences: 0 });
      saveEntries(entries);
      if (nameInput) nameInput.value = "";
      setStatus(`Disciplina "${name}" adicionada.`);
      render();
    });

    importBtn?.addEventListener("click", async () => {
      const savedCodes = readSavedGradeCodes();
      if (!savedCodes.length) {
        setStatus("Nenhuma grade salva encontrada. Selecione suas turmas no Montador de Grade primeiro.");
        return;
      }
      const offerings = await loadAcademicOfferings();
      const codeSet = new Set(savedCodes);
      const matched = offerings.filter(o => codeSet.has(o.offerCode));
      if (!matched.length) {
        setStatus("Não foi possível carregar as turmas salvas offline.");
        return;
      }
      const existingIds = new Set(entries.map(e => e.id));
      let added = 0;
      for (const off of matched) {
        const id = `grade:${off.offerCode}`;
        if (existingIds.has(id)) continue;
        const credits = Number(off.credits) || 4;
        const rawCh = credits * 15;
        const ch = [30, 45, 60, 75, 90].includes(rawCh) ? rawCh : 60;
        entries.push({ id, name: off.discipline, ch, absences: 0 });
        existingIds.add(id);
        added += 1;
      }
      saveEntries(entries);
      render();
      setStatus(added > 0
        ? `${added} disciplina${added === 1 ? "" : "s"} importada${added === 1 ? "" : "s"} da sua grade salva.`
        : "Todas as disciplinas da sua grade já estão na lista.");
    });

    render();
  }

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
    setupAttendanceTracker(lessonsRatio, maxAbsencePct);
  }

  let initialized = false;
  function init() {
    if (initialized) return;
    initialized = true;
    setupHojeNoIfba();
    setupCalculators();
    setupWhereResolve();
    buildFinalExamTable();
  }

  window.HUB_HOME_TOOLS = Object.freeze({ ready: true, init, renderWhereResolve });
  init();
})();
