(() => {
  'use strict';

  const CORE = window.HUB_GRADE_CORE;
  if (!CORE) return;

  const STORAGE_DRAFT_KEY = 'hubBsiGradeDraftV1';
  const STORAGE_MODE_KEY = 'hubBsiGradeModeV1';
  const STORAGE_COMPLETED_KEY = 'hubBsiCompletedV1';
  const STORAGE_RECONCILE_KEY = 'hubBsiReconcileDismissedV1';
  const FLUXAPP_PREFIX = 'fluxapp:';
  const LEGACY_FLUX_PREFIX = 'flux_done_v1_';
  const ACADEMIC_JSON_URL = '../assistente/offline-academic.json';

  const state = {
    matrix: 'bsi2024',
    mode: 'free',
    modeExplicitlyChosen: false,
    completedPanelOpen: false,
    completedSearch: '',
    pendingOpen: false,
    semester: 'all',
    day: 'all',
    query: '',
    onlyAvailable: false,
    hideClashes: false,
    offerings: [],
    period: '2027.1',
    sourceUrl: 'https://ifbaedubr-my.sharepoint.com/:x:/g/personal/rodrigobonfim_ifba_edu_br/cQrc5EAKSjEqTohwO5S8ToSiEgUD14pGiVmOs8YInZq8QwJQdQ?rtime=zEjXM4Bc30g',
    semesterStart: '2027-03-01',
    semesterEnd: '2027-07-14',
    selectedCodes: new Set(),
    completed: new Set(),
    prereqMap: new Map(),
    matrixSemesters: [],
  };

  const els = {
    prelimText: document.getElementById('prelimNoticeText'),
    officialLink: document.getElementById('officialScheduleLink'),
    subtitle: document.getElementById('gradeSubtitle'),
    modePrereqBtn: document.getElementById('modePrereqBtn'),
    modeFreeBtn: document.getElementById('modeFreeBtn'),
    gradeModeHint: document.getElementById('gradeModeHint'),
    onboardingBanner: document.getElementById('gradeOnboardingBanner'),
    activatePrereqBannerBtn: document.getElementById('activatePrereqBannerBtn'),
    completedPanel: document.getElementById('completedSelectorPanel'),
    completedCountLabel: document.getElementById('completedCountLabel'),
    completedSemToggles: document.getElementById('completedSemesterToggles'),
    completedSearch: document.getElementById('completedSearch'),
    completedCourseGrid: document.getElementById('completedCourseGrid'),
    clearCompletedBtn: document.getElementById('clearCompletedBtn'),
    doneCompletedBtn: document.getElementById('doneCompletedBtn'),
    prereqFilterSummary: document.getElementById('prereqFilterSummary'),
    prereqSummaryText: document.getElementById('prereqSummaryText'),
    editCompletedBtn: document.getElementById('editCompletedBtn'),
    reconcileNotice: document.getElementById('reconcileNotice'),
    reconcileText: document.getElementById('reconcileText'),
    reconcileApplyBtn: document.getElementById('reconcileApplyBtn'),
    reconcileDismissBtn: document.getElementById('reconcileDismissBtn'),
    lockedPeekDetails: document.getElementById('lockedPeekDetails'),
    lockedPeekSummary: document.getElementById('lockedPeekSummary'),
    lockedPeekList: document.getElementById('lockedPeekList'),
    onlyAvailableWrap: document.getElementById('onlyAvailableWrap'),
    offerCount: document.getElementById('offerCount'),
    offeringsList: document.getElementById('offeringsList'),
    timetableBody: document.getElementById('timetableBody'),
    absenceBody: document.getElementById('absenceTableBody'),
    alerts: document.getElementById('gradeAlerts'),
    kpiDisciplines: document.getElementById('kpiDisciplines'),
    kpiMinHint: document.getElementById('kpiMinHint'),
    kpiCredits: document.getElementById('kpiCredits'),
    kpiWorkload: document.getElementById('kpiWorkload'),
    kpiClashes: document.getElementById('kpiClashes'),
    kpiClashHint: document.getElementById('kpiClashHint'),
    kpiClashBadge: document.getElementById('kpiClashBadge'),
    kpiPrereqs: document.getElementById('kpiPrereqs'),
    kpiPrereqBadge: document.getElementById('kpiPrereqBadge'),
    kpiCompletedSync: document.getElementById('kpiCompletedSync'),
    timetableEmpty: document.getElementById('timetableEmpty'),
    absenceDrawerMeta: document.getElementById('absenceDrawerMeta'),
    prereqDetailsBox: document.getElementById('prereqDetailsBox'),
    capDrawerMeta: document.getElementById('capDrawerMeta'),
    search: document.getElementById('gradeSearch'),
    dayFilter: document.getElementById('dayFilter'),
    semesterChips: document.getElementById('semesterChips'),
    onlyAvailable: document.getElementById('onlyAvailableToggle'),
    hideClashes: document.getElementById('hideClashesToggle'),
    clearBtn: document.getElementById('clearSelectionBtn'),
    shareBtn: document.getElementById('shareScheduleBtn'),
    sharedBanner: document.getElementById('sharedScheduleBanner'),
    sharedText: document.getElementById('sharedScheduleText'),
    applySharedBtn: document.getElementById('applySharedScheduleBtn'),
    exitSharedBtn: document.getElementById('exitSharedScheduleBtn'),
    rule60Label: document.getElementById('gradeRule60Label'),
    rule60Wrap: document.getElementById('gradeRule60Wrap'),
    rule60Fill: document.getElementById('gradeRule60Fill'),
    copyBtn: document.getElementById('copyScheduleBtn'),
    exportIcsBtn: document.getElementById('exportIcsBtn'),
    printBtn: document.getElementById('printScheduleBtn'),
    capCre: document.getElementById('capCre'),
    capNd: document.getElementById('capNd'),
    capRpf: document.getElementById('capRpf'),
    capNs: document.getElementById('capNs'),
    capResult: document.getElementById('capResult'),
    toast: document.getElementById('gradeToast'),
  };

  let toastTimer = 0;
  let ownDraftBackup = null;

  function showToast(message) {
    if (!els.toast) return;
    els.toast.textContent = message;
    els.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { els.toast.hidden = true; }, 3200);
  }

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, ch => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[ch]);
  }

  function loadCompletedCourses() {
    const combined = new Set();
    const idToNorm = new Map();
    for (const sem of state.matrixSemesters) {
      for (const course of sem.courses) idToNorm.set(course.id, course.normName);
    }
    let hasCanonical = false;
    try {
      const rawFlux = localStorage.getItem(FLUXAPP_PREFIX + state.matrix);
      if (rawFlux !== null) {
        hasCanonical = true;
        const fluxIds = JSON.parse(rawFlux || '[]');
        if (Array.isArray(fluxIds)) {
          fluxIds.forEach(id => {
            const norm = idToNorm.get(id);
            if (norm) combined.add(norm);
          });
        }
      }
    } catch (_) {}
    if (!hasCanonical) {
      try {
        const shared = JSON.parse(localStorage.getItem(STORAGE_COMPLETED_KEY) || '{}');
        const list = Array.isArray(shared) ? shared : shared[state.matrix];
        if (Array.isArray(list)) {
          hasCanonical = true;
          list.forEach(item => combined.add(CORE.normalizeCourseName(item)));
        }
      } catch (_) {}
    }
    try {
      const legacyKey = LEGACY_FLUX_PREFIX + state.matrix;
      const rawLegacy = localStorage.getItem(legacyKey);
      if (rawLegacy !== null) {
        if (!hasCanonical) {
          const legacy = JSON.parse(rawLegacy || '[]');
          if (Array.isArray(legacy) && legacy.length) {
            legacy.forEach(item => combined.add(CORE.normalizeCourseName(item)));
            state.completed = combined;
            persistCompletedCourses();
            return;
          }
        }
        // Always retire legacy key once canonical storage exists so unchecked courses never resurrect
        localStorage.removeItem(legacyKey);
      }
    } catch (_) {}
    state.completed = combined;
  }

  function persistCompletedCourses() {
    const displayNames = [];
    const fluxIds = [];
    const seen = new Set();
    for (const sem of state.matrixSemesters) {
      for (const course of sem.courses) {
        if (state.completed.has(course.normName) && !seen.has(course.normName)) {
          seen.add(course.normName);
          displayNames.push(course.name);
          if (course.id) fluxIds.push(course.id);
        }
      }
    }
    for (const norm of state.completed) {
      if (!seen.has(norm)) displayNames.push(norm);
    }
    try {
      const existing = JSON.parse(localStorage.getItem(STORAGE_COMPLETED_KEY) || '{}');
      const next = existing && typeof existing === 'object' && !Array.isArray(existing) ? existing : {};
      next[state.matrix] = displayNames;
      localStorage.setItem(STORAGE_COMPLETED_KEY, JSON.stringify(next));
    } catch (_) {}
    try {
      localStorage.setItem(FLUXAPP_PREFIX + state.matrix, JSON.stringify(fluxIds));
    } catch (_) {}
    try {
      localStorage.removeItem(LEGACY_FLUX_PREFIX + state.matrix);
    } catch (_) {}
    window.HUB_MEU_BSI?.syncProgressMeta?.(window.FLUXOGRAMA_DATA?.DATA || null, state.matrix, fluxIds);
  }

  function saveMode() {
    try {
      localStorage.setItem(STORAGE_MODE_KEY, state.mode);
    } catch (_) {}
  }

  function loadMode() {
    try {
      const saved = localStorage.getItem(STORAGE_MODE_KEY);
      if (saved === 'prereq' || saved === 'free') {
        state.mode = saved;
        state.modeExplicitlyChosen = true;
      }
    } catch (_) {}
  }

  function saveDraft({ force = false } = {}) {
    if (ownDraftBackup && !force) return;
    try {
      localStorage.setItem(STORAGE_DRAFT_KEY, JSON.stringify({
        matrix: state.matrix,
        selectedCodes: [...state.selectedCodes],
      }));
    } catch (_) {}
  }

  function loadDraft() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_DRAFT_KEY) || '{}');
      if (saved.matrix === 'bsi2017' || saved.matrix === 'bsi2024') state.matrix = saved.matrix;
      if (Array.isArray(saved.selectedCodes)) state.selectedCodes = new Set(saved.selectedCodes);
    } catch (_) {}
  }

  function refreshPrereqs() {
    const fluxData = window.FLUXOGRAMA_DATA?.DATA || null;
    state.prereqMap = CORE.buildPrerequisiteMap(fluxData, state.matrix);
    state.matrixSemesters = CORE.listMatrixSemesters(fluxData, state.matrix);
    loadCompletedCourses();
    if (els.capNd && !els.capNd.value && state.completed.size > 0) {
      els.capNd.value = String(state.completed.size);
    }
  }

  function selectedOfferings() {
    return state.offerings.filter(o => state.selectedCodes.has(o.offerCode));
  }

  function wouldClashWithCurrent(offering) {
    if (state.selectedCodes.has(offering.offerCode)) return false;
    const candidate = [...selectedOfferings(), offering];
    return CORE.detectClashes(candidate).clashedCodes.has(offering.offerCode);
  }

  function incompatibleSelectedOfferings() {
    return selectedOfferings().filter(o => {
      const normName = CORE.normalizeCourseName(o.discipline);
      if (state.completed.has(normName)) return true;
      return !CORE.checkPrerequisites(o, state.completed, state.prereqMap).ok;
    });
  }

  function computeCatalogView() {
    const modeResult = CORE.filterOfferingsByMode(state.offerings, {
      mode: state.mode,
      completedSet: state.completed,
      prereqMap: state.prereqMap,
    });
    const q = CORE.normalizeCourseName(state.query);
    const filtered = modeResult.visible.filter(o => {
      if (state.semester !== 'all' && String(o.semesterNumber) !== state.semester) return false;
      if (state.day !== 'all') {
        const days = (o.days || [o.day]).map(CORE.normalizeDayKey);
        if (!days.includes(state.day)) return false;
      }
      if (q) {
        const hay = CORE.normalizeCourseName(`${o.discipline} ${o.code} ${o.offerCode} ${o.professor || ''} ${o.semester || ''}`);
        if (!hay.includes(q)) return false;
      }
      if (state.mode === 'free' && state.onlyAvailable) {
        const normName = CORE.normalizeCourseName(o.discipline);
        if (state.completed.has(normName)) return false;
        const check = CORE.checkPrerequisites(o, state.completed, state.prereqMap);
        if (!check.ok) return false;
      }
      if (state.hideClashes && wouldClashWithCurrent(o)) return false;
      return true;
    });
    const flatten = state.semester !== 'all' || Boolean(q);
    let partition;
    if (state.mode === 'prereq') {
      partition = CORE.partitionCatalog(filtered, {
        completedSet: state.completed,
        prereqMap: state.prereqMap,
        fluxData: window.FLUXOGRAMA_DATA?.DATA || null,
        matrixId: state.matrix,
        selectedOfferings: selectedOfferings(),
        flatten,
      });
    } else {
      partition = { main: filtered, pending: [] };
    }
    const full = state.mode === 'prereq'
      ? CORE.partitionCatalog(modeResult.available, {
        completedSet: state.completed,
        prereqMap: state.prereqMap,
        fluxData: window.FLUXOGRAMA_DATA?.DATA || null,
        matrixId: state.matrix,
        selectedOfferings: selectedOfferings(),
      })
      : { main: [], pending: [] };
    return { modeResult, filtered, partition, full };
  }

  function renderModeControls(modeResult, full = { main: [], pending: [] }) {
    const isPrereq = state.mode === 'prereq';
    if (els.modePrereqBtn) {
      els.modePrereqBtn.classList.toggle('active', isPrereq);
      els.modePrereqBtn.setAttribute('aria-pressed', String(isPrereq));
    }
    if (els.modeFreeBtn) {
      els.modeFreeBtn.classList.toggle('active', !isPrereq);
      els.modeFreeBtn.setAttribute('aria-pressed', String(!isPrereq));
    }
    if (els.gradeModeHint) {
      els.gradeModeHint.textContent = isPrereq
        ? `Exibindo apenas disciplinas liberadas para o seu histórico (${state.completed.size} concluídas).`
        : 'Exibindo todas as ofertas 2027.1 (modo livre, com avisos não bloqueantes de pré-requisito).';
    }
    if (els.onboardingBanner) {
      els.onboardingBanner.hidden = isPrereq || state.modeExplicitlyChosen;
    }
    if (els.completedPanel) {
      els.completedPanel.hidden = !(isPrereq && state.completedPanelOpen);
    }
    if (els.onlyAvailableWrap) {
      els.onlyAvailableWrap.hidden = isPrereq;
    }

    if (els.prereqFilterSummary) {
      els.prereqFilterSummary.hidden = !isPrereq;
      if (isPrereq) {
        const hidden = modeResult.hiddenPrereq.length + modeResult.hiddenCompleted.length;
        els.prereqSummaryText.textContent = `Mostrando ${full.main.length} próximas disponíveis · ${full.pending.length} pendências anteriores · ${hidden} ocultas (concluídas ou pré-req.)`;
        if (els.lockedPeekDetails && els.lockedPeekList && els.lockedPeekSummary) {
          els.lockedPeekDetails.hidden = modeResult.hiddenPrereq.length === 0;
          els.lockedPeekSummary.textContent = `Ver por que ${modeResult.hiddenPrereq.length} disciplina(s) estão ocultas`;
          els.lockedPeekList.innerHTML = modeResult.hiddenPrereq.map(entry =>
            `<li><strong>${escapeHtml(entry.offering.discipline)}</strong> — requer: ${escapeHtml(entry.missing.join(', '))}</li>`
          ).join('');
        }
      }
    }
  }

  function renderCompletedSelector() {
    if (!els.completedSemToggles || !els.completedCourseGrid) return;
    const totalDone = state.completed.size;
    if (els.completedCountLabel) {
      els.completedCountLabel.textContent = `${totalDone} ${totalDone === 1 ? 'disciplina já cursada' : 'disciplinas já cursadas'} · Marque no fluxograma o que você já concluiu para liberar as matérias disponíveis em ${state.period}.`;
    }

    const fluxData = window.FLUXOGRAMA_DATA?.DATA || null;
    const classified = CORE.classifyMatrixCourses(fluxData, state.matrix, {
      completedSet: state.completed,
      offerings: state.offerings,
      selectedCodes: state.selectedCodes,
    });
    const lockSvg = window.HUB_ICONS?.svg ? window.HUB_ICONS.svg('lock', 11) : '';

    els.completedSemToggles.innerHTML = classified.map(sem => {
      const doneInSem = sem.courses.filter(c => c.isDone).length;
      const allDone = sem.courses.length > 0 && doneInSem === sem.courses.length;
      const partial = doneInSem > 0 && !allDone;
      const cls = ['grade-sem-toggle'];
      if (allDone) cls.push('is-full');
      else if (partial) cls.push('is-partial');
      return `<button type="button" class="${cls.join(' ')}" data-toggle-completed-sem="${sem.semester}" aria-pressed="${allDone ? 'true' : 'false'}" title="Marcar ou desmarcar todo o ${sem.semester}º semestre como já cursado">${allDone ? 'Desmarcar' : 'Marcar'} ${sem.semester}º sem. (${doneInSem}/${sem.courses.length})</button>`;
    }).join('');

    const q = CORE.normalizeCourseName(state.completedSearch);
    const semHtml = classified.map(sem => {
      const visibleCourses = q
        ? sem.courses.filter(c => c.normName.includes(q))
        : sem.courses;
      if (!visibleCourses.length) return '';
      const rows = visibleCourses.map(c => {
        const cls = ['grade-course-check'];
        if (c.status === 'done') cls.push('is-done');
        else if (c.status === 'available') cls.push('is-available');
        else if (c.status === 'locked') cls.push('is-locked');

        const tags = [];
        if (c.isDone) tags.push('<span class="grade-course-tag grade-course-tag--done">Já cursada</span>');
        else if (c.status === 'available') tags.push(`<span class="grade-course-tag grade-course-tag--avail">Disponível ${escapeHtml(state.period)}</span>`);
        else if (c.status === 'locked') tags.push(`<span class="grade-course-tag grade-course-tag--lock" title="Requer: ${escapeHtml(c.missing.join(', '))}">${lockSvg} Pré-req. (${c.missing.length})</span>`);
        if (c.inSchedule) tags.push(`<span class="grade-course-tag grade-course-tag--sched">Na grade ${escapeHtml(state.period)}</span>`);

        const titleTip = c.isDone
          ? 'Já cursada — clique para desmarcar'
          : c.missing.length
            ? `Pré-requisito pendente: ${c.missing.join(', ')} — marque apenas se já concluiu esta disciplina`
            : 'Marcar como já cursada (não adiciona à grade semanal)';

        return `<label class="${cls.join(' ')}" title="${escapeHtml(titleTip)}"><input type="checkbox" data-completed-course="${escapeHtml(c.normName)}" aria-label="Marcar ${escapeHtml(c.name)} como já cursada" ${c.isDone ? 'checked' : ''} /><span class="grade-course-check-body"><span>${escapeHtml(c.name)}</span>${tags.length ? `<span class="grade-course-check-tags">${tags.join('')}</span>` : ''}</span></label>`;
      }).join('');
      return `<div class="grade-completed-sem"><div class="grade-completed-sem-head"><span>${sem.semester}º semestre</span><span>${visibleCourses.filter(c => c.isDone).length}/${visibleCourses.length}</span></div>${rows}</div>`;
    }).filter(Boolean).join('');

    els.completedCourseGrid.innerHTML = semHtml || '<div class="hub-empty-state"><strong>Nenhuma disciplina encontrada</strong><span>Limpe o filtro para ver toda a matriz.</span></div>';
  }

  function renderOfferings(evaluation, catalogView) {
    const list = catalogView.filtered;
    els.offerCount.textContent = String(list.length);
    if (!list.length) {
      const hint = state.mode === 'prereq'
        ? 'Nenhuma disciplina disponível com os filtros atuais. Edite suas disciplinas já cursadas ou limpe os filtros.'
        : 'Ajuste os filtros de semestre, dia ou busca.';
      els.offeringsList.innerHTML = `<div class="hub-empty-state"><strong>Nenhuma oferta encontrada</strong><span>${escapeHtml(hint)}</span></div>`;
      return;
    }

    const renderCard = o => {
      const selected = state.selectedCodes.has(o.offerCode);
      const clashed = selected && evaluation.clashedCodes.has(o.offerCode);
      const willClash = !selected && wouldClashWithCurrent(o);
      const normName = CORE.normalizeCourseName(o.discipline);
      const isDone = state.completed.has(normName);
      const prCheck = CORE.checkPrerequisites(o, state.completed, state.prereqMap);
      const daysText = (o.days || [o.day]).map(d => {
        const key = CORE.normalizeDayKey(d);
        return CORE.DAYS.find(item => item.key === key)?.short || d;
      }).join(' e ');

      const badges = [];
      badges.push(`<span class="hub-badge">${escapeHtml(o.semester || '')}</span>`);
      if (isDone) badges.push('<span class="hub-badge hub-badge--primary">Concluída</span>');
      else if (prCheck.ok) badges.push('<span class="hub-badge hub-badge--info">Liberada</span>');
      else badges.push(`<span class="hub-badge hub-badge--warn" title="Pré-requisitos pendentes: ${escapeHtml(prCheck.missing.join(', '))}">Travada (${prCheck.missing.length})</span>`);
      if (clashed) badges.push('<span class="hub-badge hub-badge--danger">Choque</span>');
      else if (willClash) badges.push('<span class="hub-badge hub-badge--warn">Choca</span>');

      const missingLine = !isDone && !prCheck.ok
        ? `<div class="offering-prereq-note">Falta: ${escapeHtml(prCheck.missing.join(', '))}</div>`
        : '';

      const cls = ['offering-item'];
      if (clashed) cls.push('is-clashed');
      else if (selected) cls.push('is-selected');
      if (isDone && !selected) cls.push('is-completed');

      return `
        <article class="${cls.join(' ')}">
          <div class="offering-top">
            <h3 class="offering-title">${escapeHtml(o.discipline)}</h3>
            <button type="button" class="hub-button hub-button--sm ${selected ? (clashed ? 'hub-button--danger' : 'offering-added-btn') : 'offering-add-btn'}" data-toggle-offer="${escapeHtml(o.offerCode)}" aria-pressed="${selected ? 'true' : 'false'}">
              ${selected ? 'Na grade ×' : 'Adicionar'}
            </button>
          </div>
          <div class="offering-meta">
            <span>${escapeHtml(daysText)} · ${escapeHtml(o.hours || '')}</span>
            <span>${escapeHtml(o.professor || 'Prof. a definir')}</span>
          </div>
          ${missingLine}
          <div class="offering-foot">
            <div class="offering-badges">${badges.join('')}</div>
            <span class="offering-code">${escapeHtml(o.code || o.offerCode)} · ${Number(o.credits) || 4} cr.</span>
          </div>
        </article>`;
    };
    const { main, pending } = catalogView.partition;
    let html = main.map(renderCard).join('');
    if (pending.length) {
      html += `<details class="grade-pending-block" id="pendingBlock"${state.pendingOpen ? ' open' : ''}><summary>Pendências de semestres anteriores (${pending.length})</summary><div class="grade-pending-list">${pending.map(renderCard).join('')}</div></details>`;
    }
    els.offeringsList.innerHTML = html;
  }

  function renderTimetable(selected, evaluation) {
    if (els.timetableEmpty) els.timetableEmpty.hidden = selected.length > 0;
    const cellMap = new Map();
    for (const o of selected) {
      const slots = CORE.parseOfferingSlots(o);
      for (const s of slots) {
        const key = `${s.band}::${s.day}`;
        if (!cellMap.has(key)) cellMap.set(key, []);
        cellMap.get(key).push({ offering: o, slot: s });
      }
    }

    const incompatibleCodes = new Set(incompatibleSelectedOfferings().map(o => o.offerCode));
    const slotTones = ['blue', 'emerald', 'amber', 'violet', 'teal', 'coral', 'sky', 'orange'];
    const toneByCode = new Map();
    selected.forEach((o, idx) => {
      const semIdx = Number(o.semesterNumber) > 0 ? (Number(o.semesterNumber) - 1) % slotTones.length : idx % slotTones.length;
      let candidate = slotTones[semIdx];
      if ([...toneByCode.values()].includes(candidate)) {
        candidate = slotTones.find(t => ![...toneByCode.values()].includes(t)) || slotTones[idx % slotTones.length];
      }
      toneByCode.set(o.offerCode, candidate);
    });

    els.timetableBody.innerHTML = CORE.BANDS.map(band => {
      const cells = CORE.DAYS.map(day => {
        const items = cellMap.get(`${band.id}::${day.key}`) || [];
        if (!items.length) return '<td class="slot-cell"></td>';
        const isCellClash = items.length > 1;
        const cards = items.map(({ offering }) => {
          const isClash = isCellClash || evaluation.clashedCodes.has(offering.offerCode);
          const isIncompat = state.mode === 'prereq' && incompatibleCodes.has(offering.offerCode);
          const tone = toneByCode.get(offering.offerCode) || 'blue';
          return `
            <div class="slot-card${isClash || isIncompat ? ' is-clash' : ''}" data-slot-tone="${tone}">
              <div class="slot-card-head">
                <strong>${escapeHtml(offering.discipline)}</strong>
                <button type="button" class="slot-remove" data-remove-offer="${escapeHtml(offering.offerCode)}" aria-label="Remover ${escapeHtml(offering.discipline)}">×</button>
              </div>
              <small>${escapeHtml(offering.code)} · ${escapeHtml(offering.professor || 'A definir')}${isIncompat ? ' · pendente/concluída' : ''}</small>
            </div>`;
        }).join('');
        return `<td class="slot-cell"><div class="slot-stack">${cards}</div></td>`;
      }).join('');

      return `<tr><td class="band-cell"><strong>${escapeHtml(band.label)}</strong><small>${escapeHtml(band.caption)}</small></td>${cells}</tr>`;
    }).join('');
  }

  function renderAlerts(evaluation) {
    const blocks = [];
    for (const clash of evaluation.clashes) {
      blocks.push(`<div class="hub-callout hub-callout--danger"><div><strong>Choque de horário (Art. 76):</strong> ${escapeHtml(clash.a.discipline)} e ${escapeHtml(clash.b.discipline)} em ${escapeHtml(clash.overlaps.join(', '))}.</div></div>`);
    }
    for (const dup of evaluation.duplicateDisciplines) {
      blocks.push(`<div class="hub-callout hub-callout--danger"><div><strong>Disciplina duplicada:</strong> duas turmas de ${escapeHtml(dup.discipline)} (${escapeHtml(dup.codes.join(' / '))}).</div></div>`);
    }
    const incompat = incompatibleSelectedOfferings();
    if (incompat.length && (state.mode === 'prereq' || incompat.some(o => state.completed.has(CORE.normalizeCourseName(o.discipline))))) {
      const names = incompat.map(o => escapeHtml(o.discipline)).join(', ');
      blocks.push(`<div class="hub-callout hub-callout--warn"><div><strong>Incompatível com seu histórico:</strong> ${names} (já cursada ou sem pré-requisito). Sua grade foi mantida intacta.<div class="grade-alert-inline-action"><button type="button" class="hub-button hub-button--ghost hub-button--sm" data-remove-incompatible>Remover incompatíveis (${incompat.length})</button></div></div></div>`);
    }
    if (evaluation.minDisciplinesWarning) {
      blocks.push(`<div class="hub-callout hub-callout--warn"><div><strong>Mínimo regular (Art. 73):</strong> ${evaluation.totalDisciplines} disciplina(s) selecionada(s) — a matrícula regular exige ao menos 3 componentes.</div></div>`);
    }
    if (evaluation.totalDisciplines >= 3 && evaluation.isValidForEnrollment && incompat.length === 0) {
      blocks.push('<div class="hub-callout hub-callout--success"><div><strong>Grade consistente:</strong> sem choques, mínimo atendido e pré-requisitos conferidos.</div></div>');
    }
    els.alerts.innerHTML = blocks.join('');

    if (els.prereqDetailsBox) {
      if (evaluation.prereqWarnings.length) {
        const detail = evaluation.prereqWarnings
          .map(w => `<strong>${escapeHtml(w.offering.discipline)}</strong> (requer: ${escapeHtml(w.missing.join(', '))})`)
          .join(' · ');
        els.prereqDetailsBox.hidden = false;
        els.prereqDetailsBox.innerHTML = `Pré-requisitos pendentes: ${detail}. Atualize suas concluídas acima ou veja <a href="../protocolos/#quebra-requisito">Quebra de Pré-requisito</a>.`;
      } else {
        els.prereqDetailsBox.hidden = true;
        els.prereqDetailsBox.innerHTML = '';
      }
    }
  }

  function renderAbsences(evaluation) {
    if (els.absenceDrawerMeta) {
      const parts = [];
      parts.push(evaluation.totalDisciplines ? `${evaluation.totalDisciplines} disciplina(s)` : 'Selecione disciplinas para calcular');
      if (evaluation.prereqWarnings.length) parts.push(`${evaluation.prereqWarnings.length} pré-req. pendente(s)`);
      els.absenceDrawerMeta.textContent = parts.join(' · ');
    }
    if (!evaluation.absenceBudgets.length) {
      els.absenceBody.innerHTML = '<tr><td colspan="4">Selecione disciplinas para ver o limite de faltas.</td></tr>';
      return;
    }
    els.absenceBody.innerHTML = evaluation.absenceBudgets.map(item => `
      <tr>
        <td><strong>${escapeHtml(item.discipline)}</strong></td>
        <td class="tabular-nums">${item.ch}h</td>
        <td class="tabular-nums">${item.totalLessons} aulas</td>
        <td class="tabular-nums"><strong>${item.maxAbsenceLessons} aulas</strong> (${item.maxAbsenceMeetings} encontros)</td>
      </tr>`).join('');
  }

  function renderKPIs(evaluation) {
    els.kpiDisciplines.textContent = String(evaluation.totalDisciplines);
    els.kpiMinHint.textContent = evaluation.totalDisciplines === 1 ? 'disciplina' : 'disciplinas';
    els.kpiCredits.textContent = String(evaluation.totalCredits);
    els.kpiWorkload.textContent = `${evaluation.totalWorkloadHours}h`;
    els.kpiClashes.textContent = String(evaluation.clashes.length);
    els.kpiClashHint.textContent = evaluation.clashes.length === 1 ? 'choque' : 'choques';
    if (els.kpiClashBadge) {
      els.kpiClashBadge.className = evaluation.clashes.length
        ? 'hub-badge hub-badge--danger'
        : (evaluation.totalDisciplines > 0 ? 'hub-badge hub-badge--primary' : 'hub-badge');
    }
    els.kpiPrereqs.textContent = String(evaluation.prereqWarnings.length);
    if (els.kpiPrereqBadge) {
      els.kpiPrereqBadge.hidden = evaluation.prereqWarnings.length === 0;
      els.kpiPrereqBadge.className = 'hub-badge hub-badge--warn';
    }
    els.kpiCompletedSync.textContent = state.completed.size
      ? `${state.completed.size} concluídas sincronizadas`
      : '';
  }

  function renderCAP() {
    const normalizeDec = v => String(v || '').trim().replace(',', '.');
    const cre = normalizeDec(els.capCre.value);
    const nd = normalizeDec(els.capNd.value);
    const rpf = normalizeDec(els.capRpf.value) || '0';
    const ns = normalizeDec(els.capNs.value);
    const defaultCapMeta = 'Art. 120 NAES · CAP = CRE × ND − RPF × NS';
    if (!cre || !nd || !ns) {
      els.capResult.textContent = 'Informe CRE, ND, RPF e NS para estimar seu CAP.';
      if (els.capDrawerMeta) els.capDrawerMeta.textContent = defaultCapMeta;
      return;
    }
    const res = CORE.computeCAP({ cre, nd, rpf, ns });
    if (!res) {
      els.capResult.textContent = 'Verifique os valores numéricos informados (CRE de 0 a 10).';
      if (els.capDrawerMeta) els.capDrawerMeta.textContent = defaultCapMeta;
      return;
    }
    const formatted = res.cap.toFixed(2).replace('.', ',');
    els.capResult.innerHTML = `Seu CAP estimado: <strong>${formatted}</strong> <span class="hub-kpi-sub">(${res.positive.toFixed(2)} − ${res.penalty.toFixed(2)}) · quanto maior o CAP, maior a prioridade em turmas cheias.</span>`;
    if (els.capDrawerMeta) els.capDrawerMeta.textContent = `CAP estimado: ${formatted} · Art. 120 NAES`;
  }

  function reconcileSignature(names) { return names.slice().sort().join('|'); }

  function renderReconcile() {
    if (!els.reconcileNotice) return;
    const names = state.mode === 'prereq' && state.completed.size
      ? CORE.missingAncestorNames(window.FLUXOGRAMA_DATA?.DATA || null, state.matrix, state.completed)
      : [];
    let dismissed = '';
    try { dismissed = localStorage.getItem(STORAGE_RECONCILE_KEY) || ''; } catch (_) {}
    const hide = !names.length || dismissed === reconcileSignature(names);
    els.reconcileNotice.hidden = hide;
    if (hide) return;
    els.reconcileText.textContent = 'Histórico salvo tem disciplinas concluídas sem alguns pré-requisitos marcados.';
    els.reconcileApplyBtn.textContent = `Completar pré-requisitos automaticamente (${names.length})`;
    els.reconcileNotice.dataset.names = JSON.stringify(names);
  }

  function renderRule60() {
    if (!els.rule60Label || !els.rule60Fill) return;
    const fluxData = window.FLUXOGRAMA_DATA?.DATA || null;
    const doneIds = new Set();
    state.matrixSemesters.forEach(sem => sem.courses.forEach(c => {
      if (state.completed.has(c.normName)) doneIds.add(c.id);
    }));
    const colacao = window.HUB_MEU_BSI?.computeColacaoProgress?.(fluxData, state.matrix, doneIds);
    if (!colacao) return;
    const r = colacao.rule60;
    const fmt = n => Number(n || 0).toLocaleString('pt-BR');
    els.rule60Label.textContent = r.met
      ? `Regra dos 60% atingida · ${fmt(r.done)}h / ${fmt(r.base)}h (${r.pct.toFixed(1).replace('.', ',')}%) — Estágio e Barema liberados`
      : `Regra dos 60% · ${fmt(r.done)}h / ${fmt(r.target)}h de ${fmt(r.base)}h (${r.pct.toFixed(1).replace('.', ',')}%, faltam ${fmt(r.remaining)}h)`;
    els.rule60Fill.style.width = `${Math.min(100, Math.round((r.done / Math.max(1, r.target)) * 100))}%`;
    if (els.rule60Wrap) els.rule60Wrap.setAttribute('aria-valuenow', String(Math.round(r.pct)));
  }

  function renderAll() {
    const selected = selectedOfferings();
    const evaluation = CORE.evaluateSchedule(selected, {
      matrixId: state.matrix,
      completedSet: state.completed,
      prereqMap: state.prereqMap,
    });
    const catalogView = computeCatalogView();
    renderModeControls(catalogView.modeResult, catalogView.full);
    renderRule60();
    if (state.mode === 'prereq' && state.completedPanelOpen) {
      renderCompletedSelector();
    }
    renderKPIs(evaluation);
    renderAlerts(evaluation);
    renderOfferings(evaluation, catalogView);
    renderTimetable(selected, evaluation);
    renderAbsences(evaluation);
    renderReconcile();
  }

  function setMode(nextMode, { openSelectorIfEmpty = false } = {}) {
    state.mode = nextMode === 'prereq' ? 'prereq' : 'free';
    state.modeExplicitlyChosen = true;
    if (state.mode === 'prereq') {
      state.completedPanelOpen = openSelectorIfEmpty ? true : state.completed.size === 0;
    } else {
      state.completedPanelOpen = false;
    }
    saveMode();
    renderAll();
  }

  function bindEvents() {
    document.querySelectorAll('[data-matrix]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.matrix = btn.dataset.matrix;
        document.querySelectorAll('[data-matrix]').forEach(b => {
          const active = b.dataset.matrix === state.matrix;
          b.classList.toggle('active', active);
          b.setAttribute('aria-pressed', String(active));
        });
        refreshPrereqs();
        saveDraft();
        renderAll();
      });
    });

    document.querySelectorAll('[data-grade-mode]').forEach(btn => {
      btn.addEventListener('click', () => {
        setMode(btn.dataset.gradeMode, { openSelectorIfEmpty: btn.dataset.gradeMode === 'prereq' && state.completed.size === 0 });
      });
    });

    els.activatePrereqBannerBtn?.addEventListener('click', () => {
      setMode('prereq', { openSelectorIfEmpty: true });
    });

    els.editCompletedBtn?.addEventListener('click', () => {
      state.completedPanelOpen = !state.completedPanelOpen;
      renderAll();
      if (state.completedPanelOpen) {
        els.completedPanel?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    });

    els.doneCompletedBtn?.addEventListener('click', () => {
      state.completedPanelOpen = false;
      renderAll();
      showToast('Catálogo atualizado com suas disciplinas disponíveis.');
    });

    els.clearCompletedBtn?.addEventListener('click', () => {
      state.completed.clear();
      persistCompletedCourses();
      renderAll();
      showToast('Lista de disciplinas já cursadas limpa.');
    });

    els.completedSearch?.addEventListener('input', () => {
      state.completedSearch = els.completedSearch.value;
      renderCompletedSelector();
    });

    els.completedSemToggles?.addEventListener('click', event => {
      const btn = event.target.closest('[data-toggle-completed-sem]');
      if (!btn) return;
      const semNum = Number(btn.dataset.toggleCompletedSem);
      const sem = state.matrixSemesters.find(s => s.semester === semNum);
      if (!sem) return;
      const allDone = sem.courses.every(c => state.completed.has(c.normName));
      sem.courses.forEach(c => {
        if (allDone) state.completed.delete(c.normName);
        else state.completed.add(c.normName);
      });
      persistCompletedCourses();
      renderAll();
    });

    els.completedCourseGrid?.addEventListener('change', event => {
      const box = event.target.closest('[data-completed-course]');
      if (!box) return;
      const norm = box.dataset.completedCourse;
      if (box.checked) state.completed.add(norm);
      else state.completed.delete(norm);
      persistCompletedCourses();
      renderAll();
    });

    const readReconcileNames = () => {
      try {
        const parsed = JSON.parse(els.reconcileNotice?.dataset?.names || '[]');
        return Array.isArray(parsed) ? parsed : [];
      } catch (_) { return []; }
    };
    els.reconcileApplyBtn?.addEventListener('click', () => {
      const names = readReconcileNames();
      if (!names.length) return;
      names.forEach(n => state.completed.add(n));
      persistCompletedCourses();
      renderAll();
      showToast(`${names.length} pré-requisito(s) marcados como concluídos.`);
    });
    els.reconcileDismissBtn?.addEventListener('click', () => {
      const names = readReconcileNames();
      try { localStorage.setItem(STORAGE_RECONCILE_KEY, reconcileSignature(names)); } catch (_) {}
      renderReconcile();
    });

    els.offeringsList?.addEventListener('toggle', event => {
      if (event.target && event.target.id === 'pendingBlock') state.pendingOpen = event.target.open;
    }, true);

    els.alerts?.addEventListener('click', event => {
      if (!event.target.closest('[data-remove-incompatible]')) return;
      const incompat = incompatibleSelectedOfferings();
      incompat.forEach(o => state.selectedCodes.delete(o.offerCode));
      saveDraft();
      renderAll();
      showToast(`${incompat.length} disciplina(s) incompatível(is) removida(s) da grade.`);
    });

    let searchTimer = 0;
    els.search.addEventListener('input', () => {
      state.query = els.search.value;
      clearTimeout(searchTimer);
      searchTimer = setTimeout(renderAll, 90);
    });

    els.dayFilter.addEventListener('change', () => {
      state.day = els.dayFilter.value;
      renderAll();
    });

    els.semesterChips.addEventListener('click', event => {
      const btn = event.target.closest('[data-sem]');
      if (!btn) return;
      state.semester = btn.dataset.sem;
      els.semesterChips.querySelectorAll('[data-sem]').forEach(b => b.classList.toggle('active', b === btn));
      renderAll();
    });

    els.onlyAvailable.addEventListener('change', () => {
      state.onlyAvailable = els.onlyAvailable.checked;
      renderAll();
    });

    els.hideClashes.addEventListener('change', () => {
      state.hideClashes = els.hideClashes.checked;
      renderAll();
    });

    els.offeringsList.addEventListener('click', event => {
      const btn = event.target.closest('[data-toggle-offer]');
      if (!btn) return;
      const code = btn.dataset.toggleOffer;
      if (state.selectedCodes.has(code)) state.selectedCodes.delete(code);
      else state.selectedCodes.add(code);
      saveDraft();
      renderAll();
    });

    els.timetableBody.addEventListener('click', event => {
      const btn = event.target.closest('[data-remove-offer]');
      if (!btn) return;
      state.selectedCodes.delete(btn.dataset.removeOffer);
      saveDraft();
      renderAll();
    });

    els.clearBtn.addEventListener('click', () => {
      state.selectedCodes.clear();
      saveDraft();
      renderAll();
      showToast('Grade limpa.');
    });

    els.shareBtn?.addEventListener('click', async () => {
      const selected = selectedOfferings();
      if (!selected.length) { showToast('Adicione disciplinas antes de compartilhar.'); return; }
      const hash = window.HUB_MEU_BSI?.encodeScheduleHash?.(state.matrix, [...state.selectedCodes], state.offerings);
      if (!hash) return;
      const shareUrl = `${location.origin}${location.pathname}${hash}`;
      try {
        await navigator.clipboard.writeText(shareUrl);
        showToast('Link da grade copiado! Envie para colegas ou abra em outro dispositivo.');
      } catch (_) {
        try { window.prompt('Copie o link da sua grade:', shareUrl); } catch (_) {}
        showToast('Link pronto para copiar.');
      }
    });

    els.applySharedBtn?.addEventListener('click', () => {
      ownDraftBackup = null;
      saveDraft({ force: true });
      if (els.sharedBanner) els.sharedBanner.hidden = true;
      try { history.replaceState(null, '', location.pathname); } catch (_) {}
      showToast('Grade compartilhada salva como sua grade.');
    });

    els.exitSharedBtn?.addEventListener('click', () => {
      if (ownDraftBackup) {
        state.matrix = ownDraftBackup.matrix;
        state.selectedCodes = new Set(ownDraftBackup.selectedCodes);
        ownDraftBackup = null;
        saveDraft({ force: true });
      } else {
        loadDraft();
      }
      if (els.sharedBanner) els.sharedBanner.hidden = true;
      try { history.replaceState(null, '', location.pathname); } catch (_) {}
      refreshPrereqs();
      renderAll();
      showToast('Sua grade pessoal foi restaurada.');
    });

    window.__hubApplySharedHash = () => {
      const parsed = window.HUB_MEU_BSI?.decodeScheduleHash?.(location.hash, state.offerings);
      if (!parsed || !parsed.selectedCodes.length) return false;
      if (!ownDraftBackup) {
        ownDraftBackup = { matrix: state.matrix, selectedCodes: [...state.selectedCodes] };
      }
      state.matrix = parsed.matrix;
      state.selectedCodes = new Set(parsed.selectedCodes);
      document.querySelectorAll('[data-matrix]').forEach(b => {
        const active = b.dataset.matrix === state.matrix;
        b.classList.toggle('active', active);
        b.setAttribute('aria-pressed', String(active));
      });
      if (els.sharedBanner && els.sharedText) {
        const picked = state.offerings.filter(o => state.selectedCodes.has(o.offerCode));
        const totalCredits = picked.reduce((sum, o) => sum + (Number(o.credits) || 4), 0);
        const totalHours = totalCredits * 15;
        const clashList = CORE.detectClashes ? (CORE.detectClashes(picked)?.clashes || []) : [];
        const clashLabel = clashList.length ? `${clashList.length} choque(s)` : 'Sem choques';
        els.sharedText.textContent = `Grade compartilhada · ${state.period} (${state.matrix === 'bsi2017' ? 'PPC 2017' : 'PPC 2024'}) · ${picked.length} disciplina(s) · ${totalHours}h (${totalCredits} cr.) · ${clashLabel}`;
        const pillsHost = document.getElementById('sharedSchedulePills');
        if (pillsHost) {
          pillsHost.innerHTML = picked.map(o => {
            const day = Array.isArray(o.days) && o.days.length ? o.days.join('/') : (o.day || '');
            return `<span class="grade-shared-pill">${escapeHtml(o.discipline)} · ${escapeHtml(day)}</span>`;
          }).join('');
        }
        els.sharedBanner.hidden = false;
      }
      refreshPrereqs();
      return true;
    };

    window.addEventListener('hashchange', () => {
      if (/^#.*g=/.test(location.hash) && window.__hubApplySharedHash?.()) {
        renderAll();
      }
    });

    els.copyBtn.addEventListener('click', async () => {
      const selected = selectedOfferings();
      if (!selected.length) { showToast('Adicione disciplinas antes de copiar.'); return; }
      const text = CORE.formatScheduleText(selected, state.period);
      try {
        await navigator.clipboard.writeText(text);
        showToast('Grade copiada para a área de transferência.');
      } catch (_) {
        showToast('Não foi possível copiar automaticamente.');
      }
    });

    els.exportIcsBtn.addEventListener('click', () => {
      const selected = selectedOfferings();
      const generator = CORE.generateUnifiedSemesterICS || CORE.generateScheduleICS;
      const ics = generator(selected, {
        period: state.period,
        semesterStart: state.semesterStart,
        semesterEnd: state.semesterEnd,
        calendar2027: state.calendar2027 || null,
      });
      const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `meu-semestre-bsi-${state.period.replace(/[^0-9a-z]/gi, '-')}.ics`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast(selected.length
        ? `Semestre ${state.period} (.ics) exportado com suas aulas + prazos e lembretes de 48h!`
        : `Prazos oficiais ${state.period} exportados (.ics). Adicione disciplinas para incluir suas aulas.`);
    });

    els.printBtn.addEventListener('click', () => window.print());

    [els.capCre, els.capNd, els.capRpf, els.capNs].forEach(input => {
      input.addEventListener('input', renderCAP);
    });

    window.addEventListener('storage', event => {
      if (event.key === STORAGE_COMPLETED_KEY || String(event.key || '').startsWith(FLUXAPP_PREFIX) || String(event.key || '').startsWith(LEGACY_FLUX_PREFIX)) {
        refreshPrereqs();
        renderAll();
      } else if (event.key === STORAGE_MODE_KEY) {
        loadMode();
        renderAll();
      }
    });
  }

  async function init() {
    loadDraft();
    loadMode();
    document.querySelectorAll('[data-matrix]').forEach(b => {
      const active = b.dataset.matrix === state.matrix;
      b.classList.toggle('active', active);
      b.setAttribute('aria-pressed', String(active));
    });
    refreshPrereqs();
    bindEvents();

    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort('timeout'), 8000) : 0;
    try {
      const res = await fetch(ACADEMIC_JSON_URL, { cache: 'no-cache', signal: controller?.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const academic = await res.json();
      state.period = academic.period || '2027.1';
      state.offerings = Array.isArray(academic.offerings) ? academic.offerings : [];
      if (academic.source?.url) {
        state.sourceUrl = academic.source.url;
        els.officialLink.href = academic.source.url;
      }
      if (academic.scheduleNotice) {
        els.prelimText.textContent = academic.scheduleNotice;
      }
      const cal = academic.calendar2027?.semesters?.['2027.1'];
      state.calendar2027 = academic.calendar2027 || null;
      const toIso = raw => {
        const m = String(raw || '').match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
        return m ? `${m[3]}-${m[2]}-${m[1]}` : '';
      };
      if (toIso(cal?.inicio)) state.semesterStart = toIso(cal.inicio);
      if (toIso(cal?.termino)) state.semesterEnd = toIso(cal.termino);

      // Prune stale saved offerCodes if period changes, then apply shared #g=... if present
      const validCodes = new Set(state.offerings.map(o => o.offerCode));
      state.selectedCodes = new Set([...state.selectedCodes].filter(c => validCodes.has(c)));
      const sharedLoaded = typeof window.__hubApplySharedHash === 'function' ? window.__hubApplySharedHash() : false;
      const profile = window.HUB_MEU_BSI?.readProfile?.();
      if (profile) {
        if (els.capCre && !els.capCre.value && profile.cre != null) els.capCre.value = String(profile.cre);
        if (els.capRpf && (!els.capRpf.value || els.capRpf.value === '0') && profile.rpf != null) els.capRpf.value = String(profile.rpf);
        if (els.capNs && !els.capNs.value && profile.ns != null) els.capNs.value = String(profile.ns);
      }
      renderAll();
      renderCAP();
      if (sharedLoaded) showToast('Grade compartilhada carregada em modo visualização.');
    } catch (error) {
      els.offeringsList.innerHTML = `<div class="hub-empty-state"><strong>Não foi possível carregar as ofertas ${escapeHtml(state.period)}</strong><span>${escapeHtml(error.message || 'Erro de rede')}</span></div>`;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  init();
})();
