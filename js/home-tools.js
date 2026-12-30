/* HUB Acadêmico BSI — Ferramentas abaixo da dobra (Onde resolvo, Calculadoras e Tabela Final) — lazy-loaded */
(() => {
  "use strict";
  if (window.HUB_HOME_TOOLS?.ready) return;

  const ctx = window.HUB_APP_CTX;
  if (!ctx) return;

  const { state, usefulLinks, apps, HUB_PREF_KEYS, escapeHtml, resourceIconSvg, linkTargetAttrs, resourceById, isMobileViewport, getGridColumnCount } = ctx;

  const GRADE_DRAFT_KEY = "hubBsiGradeDraftV1";
  const ATTENDANCE_STORAGE_KEY = "hubBsiAttendanceV1";
  const MEU_BSI_PROFILE_KEY = "hubMeuBsiProfileV1";
  const MEU_BSI_COMPLETED_KEY = "hubBsiCompletedV1";
  let refreshAttendanceTracker = null;
  let prefillHomeCapFromMeuBsi = null;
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

  const DAY_ORDER = ["segunda-feira", "terca-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sabado"];

  function inferBlockHours(offering) {
    if (!offering) return 4;
    const hoursStr = String(offering.hours || "");
    const slotsStr = String(offering.timeSlots || "");
    const slotCount = (slotsStr.match(/\(\d{1,2}:\d{2}\s*[-–]\s*\d{1,2}:\d{2}\)/g) || []).length;
    const days = Array.isArray(offering.days) && offering.days.length ? offering.days : (offering.day ? [offering.day] : []);
    if (days.length >= 2 && slotCount <= 4) return 2;
    if (slotCount === 2) return 2;
    if (/18h30.*20h20|20h20.*22h/i.test(hoursStr) && /18h30/i.test(hoursStr)) return 4;
    if ((Number(offering.credits) || 4) <= 2) return 2;
    return 4;
  }

  function computeAttendanceMargin({ ch = 60, absences = 0, blockHours = 4, lessonsRatio = 1.2, maxAbsencePct = 0.25 } = {}) {
    const validCh = [30, 45, 60, 75, 90].includes(Number(ch)) ? Number(ch) : 60;
    const block = Number(blockHours) === 2 ? 2 : 4;
    const totalLessons = Math.round(validCh * lessonsRatio);
    const maxAbsenceLessons = Math.floor(totalLessons * maxAbsencePct);
    const usedLessons = Math.max(0, Math.floor(Number(absences) || 0));
    const remainingLessons = maxAbsenceLessons - usedLessons;
    const remainingMeetings = remainingLessons < 0 ? 0 : Math.floor(remainingLessons / block);
    const maxMeetings = Math.floor(maxAbsenceLessons / block);
    const attendancePct = Math.max(0, Math.min(100, ((totalLessons - usedLessons) / totalLessons) * 100));

    let stateKey = "safe";
    let stateLabel = "Seguro";
    let marginText = `Ainda pode faltar ${remainingMeetings} encontro${remainingMeetings === 1 ? "" : "s"}`;

    if (remainingLessons < 0) {
      stateKey = "danger";
      stateLabel = "Reprovado por falta";
      marginText = `Limite de 25% excedido (${usedLessons}/${maxAbsenceLessons} aulas)`;
    } else if (remainingMeetings === 0) {
      stateKey = "limit";
      stateLabel = "No limite";
      marginText = remainingLessons === 0
        ? "Não pode mais faltar (0 encontros)"
        : `0 encontros inteiros (${remainingLessons} aula${remainingLessons === 1 ? "" : "s"} de folga)`;
    } else if (remainingMeetings === 1 || (maxAbsenceLessons > 0 && usedLessons / maxAbsenceLessons >= 0.6)) {
      stateKey = "warn";
      stateLabel = "Atenção";
      marginText = `Ainda pode faltar ${remainingMeetings} encontro${remainingMeetings === 1 ? "" : "s"}`;
    }

    return {
      ch: validCh,
      blockHours: block,
      totalLessons,
      maxAbsenceLessons,
      usedLessons,
      remainingLessons,
      remainingMeetings,
      maxMeetings,
      attendancePct,
      stateKey,
      stateLabel,
      marginText,
    };
  }

  function readAttendanceEntries() {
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
        blockHours: Number(item.blockHours) === 2 ? 2 : 4,
        absences: Math.max(0, Math.floor(Number(item.absences) || 0)),
      }));
  }

  let academicCachePromise = null;
  let academicMetaDate = "";
  function loadAcademicOfferings() {
    if (!academicCachePromise) {
      const controller = typeof AbortController === "function" ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort("timeout"), 8000) : 0;
      academicCachePromise = fetch("apps/assistente/offline-academic.json", {
        cache: "default",
        signal: controller ? controller.signal : undefined,
      })
        .then(res => {
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          return res.json();
        })
        .then(json => {
          if (json?.updatedAt) academicMetaDate = String(json.updatedAt);
          return Array.isArray(json?.offerings) ? json.offerings : [];
        })
        .catch(() => {
          academicCachePromise = null;
          return [];
        })
        .finally(() => { if (timer) clearTimeout(timer); });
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

  function extractTurmaTag(offering) {
    if (!offering) return "";
    if (offering.turma && String(offering.turma).trim()) return String(offering.turma).trim();
    const m = String(offering.offerCode || "").match(/\b(T\d+)\b/i);
    return m ? m[1].toUpperCase() : "";
  }

  function cleanProfessorName(offering) {
    if (!offering) return "";
    const raw = offering.professor || (Array.isArray(offering.professors) ? offering.professors.filter(Boolean).join(" / ") : "");
    const text = String(raw || "").replace(/\s+/g, " ").trim();
    if (!text || /^(?:a definir|n[aã]o informad[oa]|sem docente|-+)$/i.test(text)) return "";
    return /^prof\.?\s/i.test(text) ? text : `Prof. ${text}`;
  }

  function cleanRoomText(offering) {
    const text = String(offering?.room || "").replace(/\s+/g, " ").trim();
    if (!text || /^(?:sala\s+)?(?:n[aã]o informada|a definir|-+)$/i.test(text)) return "";
    return text;
  }

  function normCourseKey(name) {
    return String(name || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  }

  function buildHojeScheduleDays(offerings, codeSet, todayIdx) {
    const matched = offerings.filter(off => codeSet.has(off.offerCode));
    const todayKey = DAY_INDEX_KEYS[todayIdx] || "domingo";
    const tomorrowIdx = (todayIdx + 1) % 7;
    const tomorrowKey = DAY_INDEX_KEYS[tomorrowIdx] || "segunda-feira";

    const forDay = key => matched.filter(off => {
      const days = Array.isArray(off.days) && off.days.length ? off.days : (off.day ? [off.day] : []);
      return days.some(d => normDay(d) === key);
    });

    const todayClasses = forDay(todayKey);
    const tomorrowClasses = forDay(tomorrowKey);

    let nextAfterTomorrow = null;
    if (!tomorrowClasses.length && matched.length) {
      for (let offset = 2; offset < 7; offset += 1) {
        const idx = (todayIdx + offset) % 7;
        const key = DAY_INDEX_KEYS[idx];
        const hit = forDay(key);
        if (hit.length) {
          nextAfterTomorrow = { dayLabel: DAY_LABELS[key], firstDiscipline: hit[0].discipline, count: hit.length };
          break;
        }
      }
    }

    return {
      todayLabel: DAY_LABELS[todayKey] || "Hoje",
      tomorrowLabel: DAY_LABELS[tomorrowKey] || "Amanhã",
      todayClasses,
      tomorrowClasses,
      nextAfterTomorrow,
    };
  }

  function readSyncDateText() {
    const fromBuild = window.HUB_UI?.syncDate || "";
    if (fromBuild && fromBuild !== "atual") return fromBuild;
    const raw = academicMetaDate || "";
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
      const [, m, d] = raw.split("-");
      return `${d}/${m}`;
    }
    return raw || "";
  }

  function renderHojeClassCard(item, attendanceLookup) {
    const title = String(item?.discipline || "").trim();
    if (!title) return "";
    const timeText = String(item?.hours || "18h30–20h10 / 20h20–22h").trim();
    const profText = cleanProfessorName(item);
    const codeText = String(item?.code || "").trim();
    const turmaText = extractTurmaTag(item);
    const codeTag = codeText && turmaText ? `${codeText} · ${turmaText}` : (codeText || turmaText);
    const roomText = cleanRoomText(item);

    const attCalc = attendanceLookup.get(`grade:${item.offerCode}`) || attendanceLookup.get(normCourseKey(title)) || null;
    let attPill = "";
    if (attCalc && attCalc.stateKey !== "safe") {
      const attLabel = attCalc.stateKey === "danger"
        ? "Reprovado por falta"
        : (attCalc.remainingMeetings === 0
          ? "No limite · 0 encontros"
          : `Resta${attCalc.remainingMeetings === 1 ? "" : "m"} ${attCalc.remainingMeetings} encontro${attCalc.remainingMeetings === 1 ? "" : "s"}`);
      attPill = `<span class="hoje-class-att is-${escapeHtml(attCalc.stateKey)}">${escapeHtml(attLabel)}</span>`;
    }

    const tags = [
      codeTag ? `<span class="hoje-class-tag">${escapeHtml(codeTag)}</span>` : "",
      roomText ? `<span class="hoje-class-tag">${escapeHtml(roomText)}</span>` : "",
      attPill,
    ].filter(Boolean).join("");

    return `<div class="hoje-class-pill">
      <div class="hoje-class-top">
        <strong>${escapeHtml(title)}</strong>
        <span class="hoje-class-time">${escapeHtml(timeText)}</span>
      </div>
      ${profText ? `<span class="hoje-class-prof">${escapeHtml(profText)}</span>` : ""}
      ${tags ? `<div class="hoje-class-tags">${tags}</div>` : ""}
    </div>`;
  }

  async function setupHojeNoIfba() {
    const host = document.getElementById("hojeNoIfba");
    if (!host) return;
    const now = new Date();
    const todayIdx = now.getDay();
    const deadline = nextUpcomingDeadline(now);
    const savedCodes = readSavedGradeCodes();
    const attendanceEntries = readAttendanceEntries();

    const rules = window.HUB_ACADEMIC_RULES || {};
    const lessonsRatio = Number(rules.attendance?.lessonsPerClockHour) || 1.2;
    const maxAbsencePct = (Number(rules.attendance?.maxAbsencePct) || 25) / 100;

    const attendanceLookup = new Map();
    const criticalCourses = [];
    for (const item of attendanceEntries) {
      const calc = computeAttendanceMargin({ ...item, lessonsRatio, maxAbsencePct });
      attendanceLookup.set(item.id, calc);
      attendanceLookup.set(normCourseKey(item.name), calc);
      if (calc.stateKey !== "safe") criticalCourses.push({ item, calc });
    }
    criticalCourses.sort((a, b) => a.calc.remainingLessons - b.calc.remainingLessons);

    let daySchedule = null;
    if (savedCodes.length) {
      const offerings = await loadAcademicOfferings();
      daySchedule = buildHojeScheduleDays(offerings, new Set(savedCodes), todayIdx);
    }

    if (!deadline && !savedCodes.length && !criticalCourses.length) {
      host.hidden = true;
      return;
    }

    const hasSavedSchedule = Boolean(savedCodes.length && daySchedule);
    host.classList.toggle("is-compact-empty", !hasSavedSchedule);

    let scheduleHtml = "";
    if (hasSavedSchedule) {
      const todayCards = daySchedule.todayClasses.map(item => renderHojeClassCard(item, attendanceLookup)).filter(Boolean).join("");
      const tomorrowCards = daySchedule.tomorrowClasses.map(item => renderHojeClassCard(item, attendanceLookup)).filter(Boolean).join("");
      const nextHint = daySchedule.nextAfterTomorrow
        ? ` · Próxima aula: ${daySchedule.nextAfterTomorrow.dayLabel} (${daySchedule.nextAfterTomorrow.firstDiscipline})`
        : "";

      scheduleHtml = `<div class="hoje-schedule-grid">
        <div class="hoje-ifba-slot">
          <span class="hoje-ifba-kicker">Hoje (${escapeHtml(daySchedule.todayLabel)})</span>
          ${todayCards
            ? `<div class="hoje-ifba-pills">${todayCards}</div>`
            : `<span class="hoje-empty-note">Hoje (${escapeHtml(daySchedule.todayLabel)}): sem aulas na grade.</span>`}
        </div>
        <div class="hoje-ifba-slot">
          <span class="hoje-ifba-kicker">Amanhã (${escapeHtml(daySchedule.tomorrowLabel)})</span>
          ${tomorrowCards
            ? `<div class="hoje-ifba-pills">${tomorrowCards}</div>`
            : `<span class="hoje-empty-note">Amanhã (${escapeHtml(daySchedule.tomorrowLabel)}): sem aulas na grade${escapeHtml(nextHint)}.</span>`}
        </div>
      </div>`;
    }

    const criticalHtml = criticalCourses.length
      ? `<div class="hoje-ifba-slot hoje-ifba-slot--alert">
          <span class="hoje-ifba-kicker">Faltas críticas (${criticalCourses.length})</span>
          <button type="button" class="hoje-alert-btn is-${escapeHtml(criticalCourses[0].calc.stateKey)}" data-jump-attendance>
            <span class="hoje-alert-dot" aria-hidden="true"></span>
            <strong>${escapeHtml(criticalCourses[0].calc.stateLabel)}:</strong>
            <span>${escapeHtml(criticalCourses[0].item.name)} (${escapeHtml(criticalCourses[0].calc.remainingMeetings === 0 ? "0 encontros" : `${criticalCourses[0].calc.remainingMeetings} enc.`)})</span>
          </button>
        </div>`
      : (attendanceEntries.length
        ? `<div class="hoje-ifba-slot">
            <span class="hoje-ifba-kicker">Frequência (75%)</span>
            <button type="button" class="hoje-alert-btn is-safe" data-jump-attendance>
              <span class="hoje-alert-dot" aria-hidden="true"></span>
              <strong>Seguro</strong> · ${attendanceEntries.length} disciplina${attendanceEntries.length === 1 ? "" : "s"} acompanhada${attendanceEntries.length === 1 ? "" : "s"}
            </button>
          </div>`
        : "");

    const deadlineHtml = deadline
      ? `<div class="hoje-ifba-slot hoje-ifba-slot--deadline">
          ${hasSavedSchedule ? `<span class="hoje-ifba-kicker">Próximo prazo · Calendário 2027</span>` : ""}
          <div class="hoje-deadline-row">
            <span class="hoje-deadline-badge">${escapeHtml(deadline.badge)}</span>
            <strong class="hoje-deadline-label">${escapeHtml(deadline.label)}</strong>
            <span class="hoje-deadline-date">${escapeHtml(deadline.dateStr)}</span>
          </div>
        </div>`
      : "";

    const syncDate = readSyncDateText();
    const syncHtml = syncDate ? `<span class="hoje-sync-pill" id="hubSyncBadge" title="Última sincronização dos dados acadêmicos offline">Sincronizado em ${escapeHtml(syncDate)}</span>` : "";

    if (hasSavedSchedule) {
      host.innerHTML = `
        <div class="hoje-ifba-head">
          <div class="hoje-ifba-title-group">
            <h2 id="hojeIfbaTitle" class="hoje-ifba-title">Hoje no IFBA</h2>
            ${syncHtml}
          </div>
          <div class="hoje-ifba-links">
            <a class="hoje-ifba-link" href="apps/grade/">Grade</a>
            <a class="hoje-ifba-link" href="apps/calendario/">Calendário</a>
          </div>
        </div>
        <div class="hoje-ifba-body">
          ${scheduleHtml}
          ${(criticalHtml || deadlineHtml) ? `<div class="hoje-meta-row">${criticalHtml}${deadlineHtml}</div>` : ""}
        </div>
      `;
    } else {
      host.innerHTML = `
        <div class="hoje-ifba-head">
          <div class="hoje-ifba-title-group">
            <h2 id="hojeIfbaTitle" class="hoje-ifba-title">Hoje no IFBA</h2>
            ${syncHtml}
          </div>
        </div>
        <div class="hoje-ifba-body">
          ${(deadlineHtml || criticalHtml) ? `<div class="hoje-meta-row hoje-meta-row--compact">${deadlineHtml}${criticalHtml}</div>` : ""}
          <div class="hoje-ifba-links hoje-ifba-actions">
            <a class="hoje-ifba-link hoje-ifba-link--primary" href="apps/grade/">Montar grade</a>
            <a class="hoje-ifba-link" href="apps/calendario/">Calendário</a>
          </div>
        </div>
      `;
    }
    host.hidden = false;

    host.querySelector("[data-jump-attendance]")?.addEventListener("click", () => {
      document.getElementById("calcTabFaltas")?.click();
      document.getElementById("attendanceTrackerCard")?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
  }

  function setupAttendanceTracker(lessonsRatio, maxAbsencePct) {
    const listEl = document.getElementById("attendanceCourseList");
    const formEl = document.getElementById("attendanceAddForm");
    const nameInput = document.getElementById("attendanceCourseName");
    const chSelect = document.getElementById("attendanceCourseCh");
    const blockSelect = document.getElementById("attendanceCourseBlock");
    const importBtn = document.getElementById("attendanceImportBtn");
    const statusEl = document.getElementById("attendanceImportStatus");
    if (!listEl) return;

    function saveEntries(entries) {
      if (window.HUB_STORAGE) window.HUB_STORAGE.setVersioned(ATTENDANCE_STORAGE_KEY, 1, entries);
    }

    function setStatus(msg) {
      if (!statusEl) return;
      statusEl.textContent = msg;
      statusEl.hidden = !msg;
    }

    let entries = readAttendanceEntries();

    function render() {
      if (!entries.length) {
        const hasGrade = readSavedGradeCodes().length > 0;
        listEl.innerHTML = `<p class="attendance-empty">${hasGrade
          ? "Você tem uma grade salva no Montador — clique em <strong>Importar da minha grade</strong> ou adicione uma disciplina acima."
          : "Nenhuma disciplina adicionada ainda. Adicione suas disciplinas acima ou monte sua grade em <strong>Montador de Grade</strong> para importar em 1 clique."}</p>`;
        return;
      }
      listEl.innerHTML = entries.map(item => {
        const calc = computeAttendanceMargin({ ...item, lessonsRatio, maxAbsencePct });
        return `
          <div class="attendance-item is-${escapeHtml(calc.stateKey)}" data-att-id="${escapeHtml(item.id)}">
            <div class="attendance-item-info">
              <div class="attendance-item-title">
                <strong>${escapeHtml(item.name)}</strong>
                <span class="attendance-traffic-badge is-${escapeHtml(calc.stateKey)}"><span class="attendance-traffic-dot" aria-hidden="true"></span>${escapeHtml(calc.stateLabel)}</span>
                <span class="attendance-ch-pill">${calc.ch}h · bloco ${calc.blockHours}h</span>
              </div>
              <div class="attendance-item-meta">
                <strong class="attendance-margin">${escapeHtml(calc.marginText)}</strong>
                <span class="attendance-pct">${calc.attendancePct.toFixed(1).replace(".", ",")}% presença (${calc.usedLessons}/${calc.maxAbsenceLessons} aulas)</span>
              </div>
            </div>
            <div class="attendance-item-actions">
              <button type="button" class="attendance-step-btn" data-att-dec="${escapeHtml(item.id)}" aria-label="Desfazer 1 aula de falta em ${escapeHtml(item.name)}" ${item.absences <= 0 ? "disabled" : ""}>−1</button>
              <span class="attendance-count" aria-label="Aulas faltadas">${item.absences}</span>
              <button type="button" class="attendance-step-btn attendance-step-plus" data-att-today="${escapeHtml(item.id)}" aria-label="Registrar 1 falta hoje (${calc.blockHours} aulas) em ${escapeHtml(item.name)}">+1 falta hoje</button>
              <button type="button" class="attendance-util-btn" data-att-inc="${escapeHtml(item.id)}" aria-label="Somar 1 aula avulsa de falta em ${escapeHtml(item.name)}" title="Somar 1 aula avulsa">+1h</button>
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
      const todayId = btn.dataset.attToday;
      const inc = btn.dataset.attInc;
      const dec = btn.dataset.attDec;
      const rst = btn.dataset.attReset;
      const rem = btn.dataset.attRemove;
      if (todayId) {
        const found = entries.find(e => e.id === todayId);
        if (found) found.absences += (found.blockHours === 2 ? 2 : 4);
      } else if (inc) {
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
      setupHojeNoIfba();
    });

    formEl?.addEventListener("submit", event => {
      event.preventDefault();
      const name = String(nameInput?.value || "").trim();
      if (!name) { nameInput?.focus(); return; }
      const ch = Number(chSelect?.value) || 60;
      const blockHours = Number(blockSelect?.value) === 2 ? 2 : 4;
      const id = `manual:${Date.now().toString(36)}:${Math.random().toString(36).slice(2, 6)}`;
      entries.push({ id, name: name.slice(0, 80), ch, blockHours, absences: 0 });
      saveEntries(entries);
      if (nameInput) nameInput.value = "";
      setStatus(`Disciplina "${name}" adicionada (${ch}h · encontro de ${blockHours}h).`);
      render();
      setupHojeNoIfba();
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
        const blockHours = inferBlockHours(off);
        entries.push({ id, name: off.discipline, ch, blockHours, absences: 0 });
        existingIds.add(id);
        added += 1;
      }
      saveEntries(entries);
      render();
      setupHojeNoIfba();
      setStatus(added > 0
        ? `${added} disciplina${added === 1 ? "" : "s"} importada${added === 1 ? "" : "s"} da sua grade salva.`
        : "Todas as disciplinas da sua grade já estão na lista.");
    });

    refreshAttendanceTracker = () => {
      entries = readAttendanceEntries();
      render();
    };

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
        setFinalResult("positive", `<div class="official-result"><strong>Aprovado após a final</strong>${base}<span class="calc-detail">PF: <strong>${formatGrade(pf)}</strong> · MF: <strong>${formatGrade(mf)}</strong></span>${rule}</div>`);
      } else {
        setFinalResult("negative", `<div class="official-result"><strong>Reprovado após a final</strong>${base}<span class="calc-detail">PF: <strong>${formatGrade(pf)}</strong> · MF: <strong>${formatGrade(mf)}</strong></span><span class="calc-detail">Precisava tirar ${formatGrade(neededPf)} na PF.</span>${rule}</div>`);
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
    const activateCalcTab = mode => {
      calcTabs.forEach(b => {
        const active = b.dataset.calcTab === mode;
        b.classList.toggle("active", active);
        b.setAttribute("aria-selected", String(active));
      });
      if (panelMedia) panelMedia.hidden = mode !== "media";
      if (panelFaltas) panelFaltas.hidden = mode !== "faltas";
    };
    calcTabs.forEach(tab => tab.addEventListener("click", () => activateCalcTab(tab.dataset.calcTab)));
    try {
      const sp = new URLSearchParams(location.search);
      if (sp.get("tab") === "faltas" || location.hash === "#attendanceTrackerCard") {
        activateCalcTab("faltas");
      }
    } catch (_) {}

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

    function readMeuBsiCapDefaults() {
      let profile = null;
      if (window.HUB_STORAGE) {
        profile = window.HUB_STORAGE.getVersioned(MEU_BSI_PROFILE_KEY, 1, null);
      } else {
        try {
          const raw = JSON.parse(localStorage.getItem(MEU_BSI_PROFILE_KEY) || "null");
          profile = raw && typeof raw === "object" && "data" in raw ? raw.data : raw;
        } catch (_) {}
      }
      let completedCount = 0;
      try {
        const compRaw = window.HUB_STORAGE
          ? window.HUB_STORAGE.getJson(MEU_BSI_COMPLETED_KEY, null)
          : JSON.parse(localStorage.getItem(MEU_BSI_COMPLETED_KEY) || "null");
        const comp = compRaw && typeof compRaw === "object" && "data" in compRaw ? compRaw.data : compRaw;
        const mat = profile?.matrix === "bsi2017" ? "bsi2017" : "bsi2024";
        if (Array.isArray(comp?.[mat])) completedCount = comp[mat].length;
        else if (Array.isArray(comp?.bsi2024)) completedCount = comp.bsi2024.length;
        else if (Array.isArray(comp?.bsi2017)) completedCount = comp.bsi2017.length;
      } catch (_) {}
      return {
        cre: profile?.cre != null && Number.isFinite(Number(profile.cre)) ? Number(profile.cre) : null,
        nd: completedCount > 0 ? completedCount : (profile?.nd != null && Number.isFinite(Number(profile.nd)) ? Number(profile.nd) : null),
        rpf: profile?.rpf != null && Number.isFinite(Number(profile.rpf)) ? Number(profile.rpf) : null,
        ns: profile?.ns != null && Number.isFinite(Number(profile.ns)) ? Number(profile.ns) : null,
      };
    }

    function updateHomeCap() {
      if (!capOut) return;
      const vals = capIds.map(id => parseNumber(document.getElementById(id)?.value));
      if (vals[0] === null || vals[1] === null || vals[3] === null) {
        capOut.className = "result-box result-neutral";
        capOut.textContent = "Preencha CRE, ND, RPF e NS para calcular seu CAP.";
        return;
      }
      const cre = vals[0];
      const nd = vals[1];
      const rpf = vals[2] === null ? 0 : vals[2];
      const ns = vals[3];
      if (cre < 0 || cre > 10) {
        capOut.className = "result-box result-negative";
        capOut.textContent = "O CRE deve estar entre 0 e 10.";
        return;
      }
      if (nd < 0 || rpf < 0 || ns < 0) {
        capOut.className = "result-box result-negative";
        capOut.textContent = "ND, RPF e NS não podem ser negativos.";
        return;
      }
      const cap = (cre * nd) - (rpf * ns);
      capOut.className = "result-box result-positive";
      capOut.innerHTML = `CAP estimado: <strong>${formatGrade(cap)}</strong> (${formatGrade(cre * nd)} − ${formatGrade(rpf * ns)}).`;
    }

    prefillHomeCapFromMeuBsi = () => {
      const defaults = readMeuBsiCapDefaults();
      const map = [
        ["homeCapCre", defaults.cre],
        ["homeCapNd", defaults.nd],
        ["homeCapRpf", defaults.rpf],
        ["homeCapNs", defaults.ns],
      ];
      let filled = false;
      for (const [id, val] of map) {
        const input = document.getElementById(id);
        if (!input || val === null || input.dataset.userEdited === "1") continue;
        if (!input.value || (id === "homeCapRpf" && input.value === "0" && val > 0)) {
          input.value = String(val);
          filled = true;
        }
      }
      if (filled) updateHomeCap();
    };

    capIds.forEach(id => {
      const input = document.getElementById(id);
      input?.addEventListener("input", () => {
        input.dataset.userEdited = "1";
        updateHomeCap();
      });
    });
    prefillHomeCapFromMeuBsi();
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

    window.addEventListener?.("storage", event => {
      const key = String(event.key || "");
      if (key === GRADE_DRAFT_KEY || key === ATTENDANCE_STORAGE_KEY || key === MEU_BSI_PROFILE_KEY || key === MEU_BSI_COMPLETED_KEY || key.startsWith("fluxapp:")) {
        refreshAttendanceTracker?.();
        prefillHomeCapFromMeuBsi?.();
        setupHojeNoIfba();
      }
    });
    document.addEventListener?.("visibilitychange", () => {
      if (!document.hidden) {
        refreshAttendanceTracker?.();
        prefillHomeCapFromMeuBsi?.();
        setupHojeNoIfba();
      }
    });
  }

  window.HUB_HOME_TOOLS = Object.freeze({ ready: true, init, renderWhereResolve, buildHojeScheduleDays, renderHojeClassCard, cleanProfessorName, extractTurmaTag, cleanRoomText });
  init();
})();
