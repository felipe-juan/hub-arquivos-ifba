(() => {
  'use strict';

  const CORE = window.HUB_GRADE_CORE;
  if (!CORE) return;

  const STORAGE_DRAFT_KEY = 'hubBsiGradeDraftV1';
  const STORAGE_COMPLETED_KEY = 'hubBsiCompletedV1';
  const LEGACY_FLUX_PREFIX = 'flux_done_v1_';
  const ACADEMIC_JSON_URL = '../assistente/offline-academic.json';

  const state = {
    matrix: 'bsi2024',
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
  };

  const els = {
    prelimText: document.getElementById('prelimNoticeText'),
    officialLink: document.getElementById('officialScheduleLink'),
    subtitle: document.getElementById('gradeSubtitle'),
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
    try {
      const shared = JSON.parse(localStorage.getItem(STORAGE_COMPLETED_KEY) || '{}');
      const list = Array.isArray(shared) ? shared : (shared[state.matrix] || shared.all || []);
      list.forEach(item => combined.add(CORE.normalizeCourseName(item)));
    } catch (_) {}
    try {
      const legacy = JSON.parse(localStorage.getItem(LEGACY_FLUX_PREFIX + state.matrix) || '[]');
      if (Array.isArray(legacy)) legacy.forEach(item => combined.add(CORE.normalizeCourseName(item)));
    } catch (_) {}
    state.completed = combined;
  }

  function saveDraft() {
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

  function filteredOfferings() {
    const q = CORE.normalizeCourseName(state.query);
    return state.offerings.filter(o => {
      if (state.semester !== 'all' && String(o.semesterNumber) !== state.semester) return false;
      if (state.day !== 'all') {
        const days = (o.days || [o.day]).map(CORE.normalizeDayKey);
        if (!days.includes(state.day)) return false;
      }
      if (q) {
        const hay = CORE.normalizeCourseName(`${o.discipline} ${o.code} ${o.offerCode} ${o.professor || ''} ${o.semester || ''}`);
        if (!hay.includes(q)) return false;
      }
      if (state.onlyAvailable) {
        const normName = CORE.normalizeCourseName(o.discipline);
        if (state.completed.has(normName)) return false;
        const check = CORE.checkPrerequisites(o, state.completed, state.prereqMap);
        if (!check.ok) return false;
      }
      if (state.hideClashes && wouldClashWithCurrent(o)) return false;
      return true;
    });
  }

  function renderOfferings(evaluation) {
    const list = filteredOfferings();
    els.offerCount.textContent = String(list.length);
    if (!list.length) {
      els.offeringsList.innerHTML = '<div class="hub-empty-state"><strong>Nenhuma oferta encontrada</strong><span>Ajuste os filtros de semestre, dia ou busca.</span></div>';
      return;
    }

    els.offeringsList.innerHTML = list.map(o => {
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
      if (clashed) badges.push('<span class="hub-badge hub-badge--danger">Choque</span>');
      else if (willClash) badges.push('<span class="hub-badge hub-badge--warn">Choca</span>');
      if (!prCheck.ok && !isDone) badges.push(`<span class="hub-badge hub-badge--warn">Pré-req. (${prCheck.missing.length})</span>`);

      const cls = ['offering-item'];
      if (clashed) cls.push('is-clashed');
      else if (selected) cls.push('is-selected');
      if (isDone && !selected) cls.push('is-completed');

      return `
        <article class="${cls.join(' ')}">
          <div class="offering-top">
            <h3 class="offering-title">${escapeHtml(o.discipline)}</h3>
            <button type="button" class="hub-button hub-button--sm ${selected ? 'hub-button--danger' : 'hub-button--primary'}" data-toggle-offer="${escapeHtml(o.offerCode)}" aria-pressed="${selected ? 'true' : 'false'}">
              ${selected ? 'Remover' : 'Adicionar'}
            </button>
          </div>
          <div class="offering-meta">
            <span>${escapeHtml(daysText)} · ${escapeHtml(o.hours || '')}</span>
            <span>${escapeHtml(o.professor || 'Prof. a definir')}</span>
          </div>
          <div class="offering-foot">
            <div class="offering-badges">${badges.join('')}</div>
            <span class="offering-code">${escapeHtml(o.code || o.offerCode)} · ${Number(o.credits) || 4} cr.</span>
          </div>
        </article>`;
    }).join('');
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

    els.timetableBody.innerHTML = CORE.BANDS.map(band => {
      const cells = CORE.DAYS.map(day => {
        const items = cellMap.get(`${band.id}::${day.key}`) || [];
        if (!items.length) return '<td class="slot-cell"></td>';
        const isCellClash = items.length > 1;
        const cards = items.map(({ offering }) => {
          const isClash = isCellClash || evaluation.clashedCodes.has(offering.offerCode);
          return `
            <div class="slot-card${isClash ? ' is-clash' : ''}">
              <div class="slot-card-head">
                <strong>${escapeHtml(offering.discipline)}</strong>
                <button type="button" class="slot-remove" data-remove-offer="${escapeHtml(offering.offerCode)}" aria-label="Remover ${escapeHtml(offering.discipline)}">×</button>
              </div>
              <small>${escapeHtml(offering.code)} · ${escapeHtml(offering.professor || 'A definir')}</small>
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
    if (evaluation.minDisciplinesWarning) {
      blocks.push(`<div class="hub-callout hub-callout--warn"><div><strong>Mínimo regular (Art. 73):</strong> ${evaluation.totalDisciplines} disciplina(s) selecionada(s) — a matrícula regular exige ao menos 3 componentes.</div></div>`);
    }
    if (evaluation.totalDisciplines >= 3 && evaluation.isValidForEnrollment) {
      blocks.push('<div class="hub-callout hub-callout--success"><div><strong>Grade consistente:</strong> sem choques, mínimo atendido e pré-requisitos conferidos.</div></div>');
    }
    els.alerts.innerHTML = blocks.join('');

    if (els.prereqDetailsBox) {
      if (evaluation.prereqWarnings.length) {
        const detail = evaluation.prereqWarnings
          .map(w => `<strong>${escapeHtml(w.offering.discipline)}</strong> (requer: ${escapeHtml(w.missing.join(', '))})`)
          .join(' · ');
        els.prereqDetailsBox.hidden = false;
        els.prereqDetailsBox.innerHTML = `Pré-requisitos pendentes: ${detail}. Marque concluídas no <a href="../fluxogramas/">Fluxograma</a> ou veja <a href="../protocolos/#quebra-requisito">Quebra de Pré-requisito</a>.`;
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
    const cre = els.capCre.value.trim();
    const nd = els.capNd.value.trim();
    const rpf = els.capRpf.value.trim() || '0';
    const ns = els.capNs.value.trim();
    if (!cre || !nd || !ns) {
      els.capResult.textContent = 'Informe CRE, ND, RPF e NS para estimar seu CAP.';
      if (els.capDrawerMeta) els.capDrawerMeta.textContent = 'Art. 120 NAES · CAP = CRE × ND − RPF × NS';
      return;
    }
    const res = CORE.computeCAP({ cre, nd, rpf, ns });
    if (!res) {
      els.capResult.textContent = 'Verifique os valores numéricos informados.';
      return;
    }
    const formatted = res.cap.toFixed(2).replace('.', ',');
    els.capResult.innerHTML = `Seu CAP estimado: <strong>${formatted}</strong> <span class="hub-kpi-sub">(${res.positive.toFixed(2)} − ${res.penalty.toFixed(2)}) · quanto maior o CAP, maior a prioridade em turmas cheias.</span>`;
    if (els.capDrawerMeta) els.capDrawerMeta.textContent = `CAP estimado: ${formatted} · Art. 120 NAES`;
  }

  function renderAll() {
    const selected = selectedOfferings();
    const evaluation = CORE.evaluateSchedule(selected, {
      matrixId: state.matrix,
      completedSet: state.completed,
      prereqMap: state.prereqMap,
    });
    renderKPIs(evaluation);
    renderAlerts(evaluation);
    renderOfferings(evaluation);
    renderTimetable(selected, evaluation);
    renderAbsences(evaluation);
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
      if (!selected.length) { showToast('Adicione disciplinas antes de exportar .ics.'); return; }
      const ics = CORE.generateScheduleICS(selected, {
        period: state.period,
        semesterStart: state.semesterStart,
        semesterEnd: state.semesterEnd,
      });
      const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `grade-bsi-${state.period.replace(/[^0-9a-z]/gi, '-')}.ics`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast('Arquivo .ics gerado com as aulas da semana.');
    });

    els.printBtn.addEventListener('click', () => window.print());

    [els.capCre, els.capNd, els.capRpf, els.capNs].forEach(input => {
      input.addEventListener('input', renderCAP);
    });

    window.addEventListener('storage', event => {
      if (event.key === STORAGE_COMPLETED_KEY || String(event.key || '').startsWith(LEGACY_FLUX_PREFIX)) {
        refreshPrereqs();
        renderAll();
      }
    });
  }

  async function init() {
    loadDraft();
    document.querySelectorAll('[data-matrix]').forEach(b => {
      const active = b.dataset.matrix === state.matrix;
      b.classList.toggle('active', active);
      b.setAttribute('aria-pressed', String(active));
    });
    refreshPrereqs();
    bindEvents();

    try {
      const res = await fetch(ACADEMIC_JSON_URL, { cache: 'no-cache' });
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
      const toIso = raw => {
        const m = String(raw || '').match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
        return m ? `${m[3]}-${m[2]}-${m[1]}` : '';
      };
      if (toIso(cal?.inicio)) state.semesterStart = toIso(cal.inicio);
      if (toIso(cal?.termino)) state.semesterEnd = toIso(cal.termino);

      // Prune stale saved offerCodes if period changes
      const validCodes = new Set(state.offerings.map(o => o.offerCode));
      state.selectedCodes = new Set([...state.selectedCodes].filter(c => validCodes.has(c)));
      renderAll();
      renderCAP();
    } catch (error) {
      els.offeringsList.innerHTML = `<div class="hub-empty-state"><strong>Não foi possível carregar as ofertas ${escapeHtml(state.period)}</strong><span>${escapeHtml(error.message || 'Erro de rede')}</span></div>`;
    }
  }

  init();
})();
