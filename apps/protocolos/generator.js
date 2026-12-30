/* HUB Acadêmico BSI — Gerador de Requerimentos Formal (lazy-loaded sob demanda em apps/protocolos/) */
(() => {
  'use strict';
  if (window.HUB_PROTO_GENERATOR?.ready) return;

  const PROFILE_KEY = 'hubMeuBsiProfileV1';
  const GRADE_DRAFT_KEY = 'hubBsiGradeDraftV1';

  function readStorageJson(key, fallback) {
    if (window.HUB_STORAGE) return window.HUB_STORAGE.getJson(key, fallback);
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch { return fallback; }
  }

  function readProfile() {
    if (window.HUB_STORAGE) {
      const p = window.HUB_STORAGE.getVersioned(PROFILE_KEY, 1, {});
      return p && typeof p === 'object' ? p : {};
    }
    const raw = readStorageJson(PROFILE_KEY, {});
    if (raw && typeof raw === 'object' && 'data' in raw && typeof raw.v === 'number') return raw.data || {};
    return raw && typeof raw === 'object' ? raw : {};
  }

  function saveProfile(patch) {
    const next = { ...readProfile(), ...(patch || {}), updatedAt: Date.now() };
    if (window.HUB_STORAGE) {
      window.HUB_STORAGE.setVersioned(PROFILE_KEY, 1, next);
    } else {
      try { localStorage.setItem(PROFILE_KEY, JSON.stringify({ v: 1, data: next })); } catch {}
    }
    return next;
  }

  function readSavedGradeCodes() {
    const raw = readStorageJson(GRADE_DRAFT_KEY, null);
    const payload = raw && typeof raw === 'object' && 'data' in raw && typeof raw.v === 'number' ? raw.data : raw;
    return Array.isArray(payload?.selectedCodes) ? payload.selectedCodes.filter(Boolean) : [];
  }

  function activeDisciplinesFromState(academicData) {
    const names = new Set();
    const profile = readProfile();
    if (Array.isArray(profile.inProgress)) {
      profile.inProgress.forEach(n => { if (typeof n === 'string' && n.trim()) names.add(n.trim()); });
    }
    const codes = new Set(readSavedGradeCodes());
    const offerings = Array.isArray(academicData?.offerings) ? academicData.offerings : [];
    for (const off of offerings) {
      if (codes.has(off.offerCode) && off.discipline) {
        const label = off.code ? `${off.discipline} (${off.code})` : off.discipline;
        names.add(label);
      }
    }
    return [...names];
  }

  function mount(ctx) {
    const {
      els,
      getProtocol,
      getAcademic,
      todayPtBr,
      showToast,
      escapeHtml,
      PROTOCOL_FORM_URL,
    } = ctx;

    const profile = readProfile();
    if (els.reqName && !els.reqName.value && profile.nome) els.reqName.value = String(profile.nome);
    if (els.reqEnrollment && !els.reqEnrollment.value && profile.matricula) els.reqEnrollment.value = String(profile.matricula);
    if (els.reqShift && profile.turno) els.reqShift.value = String(profile.turno);

    function refreshActiveCourses() {
      const p = getProtocol();
      const hideCourseFields = p?.id === 'nome-social';
      const activeCourses = hideCourseFields ? [] : activeDisciplinesFromState(getAcademic?.());
      if (els.activeCoursePills) {
        if (activeCourses.length) {
          els.activeCoursePills.hidden = false;
          els.activeCoursePills.innerHTML =
            '<span class="proto-courses-kicker">Suas disciplinas em curso (toque para preencher):</span>' +
            activeCourses.map(name => `<button type="button" class="proto-course-chip" data-fill-disc="${escapeHtml(name)}">${escapeHtml(name)}</button>`).join('');
        } else {
          els.activeCoursePills.hidden = true;
          els.activeCoursePills.innerHTML = '';
        }
      }
    }

    function syncProtocolFields(p) {
      const isNomeSocial = p?.id === 'nome-social';
      const discWrap = els.reqDiscipline?.closest('label');
      const profWrap = els.reqProfessor?.closest('label');
      if (discWrap) discWrap.hidden = isNomeSocial;
      if (profWrap) profWrap.hidden = isNomeSocial;
      if (els.reqReason) {
        els.reqReason.placeholder = isNomeSocial
          ? 'Informe o nome social completo a ser registrado no SUAP e diários'
          : 'Ex.: atestado médico do dia 14/04/2027, choque de estágio, etc.';
      }
      refreshActiveCourses();
    }

    function updatePreview() {
      const p = getProtocol();
      syncProtocolFields(p);
      const shiftVal = els.reqShift?.value?.trim() || 'Noturno';
      const fields = {
        name: els.reqName.value.trim() || '[SEU NOME COMPLETO]',
        enrollment: els.reqEnrollment.value.trim() || '[SUA MATRÍCULA SUAP]',
        shift: shiftVal,
        discipline: els.reqDiscipline.value.trim() || '[NOME E CÓDIGO DA DISCIPLINA]',
        professor: els.reqProfessor.value.trim() || '[NOME DO(A) DOCENTE]',
        reason: els.reqReason.value.trim() || (p?.id === 'nome-social' ? '[NOME SOCIAL DESEJADO]' : '[DESCREVA BREVEMENTE O MOTIVO / COMPROVANTE ANEXADO]'),
        today: todayPtBr(),
      };
      const rawBody = p.bodyFn(fields);
      const body = rawBody.includes('Turno:')
        ? rawBody
        : rawBody.replace(/Matrícula: /, `Turno: ${fields.shift}\nMatrícula: `);
      els.reqPreview.value = body;
      els.emailBtn.href = `mailto:${p.email}?subject=${encodeURIComponent(p.subject)}&body=${encodeURIComponent(body)}`;
      els.emailBtn.textContent = `E-mail (${p.email})`;
      els.openProtocolBtn.href = PROTOCOL_FORM_URL;
    }

    function persistProfileFields() {
      const nome = els.reqName?.value?.trim() || '';
      const matricula = els.reqEnrollment?.value?.trim() || '';
      const turno = els.reqShift?.value?.trim() || 'Noturno';
      if (!nome && !matricula) return;
      saveProfile({ nome, matricula, turno });
    }

    if (!els.generatorBody.dataset.bound) {
      els.generatorBody.dataset.bound = '1';
      [els.reqName, els.reqEnrollment, els.reqShift, els.reqDiscipline, els.reqProfessor, els.reqReason].forEach(el => {
        el?.addEventListener('input', updatePreview);
        el?.addEventListener('change', updatePreview);
      });

      els.saveProfileBtn?.addEventListener('click', () => {
        persistProfileFields();
        showToast('Dados salvos no Meu BSI para os próximos requerimentos.');
      });

      els.activeCoursePills?.addEventListener('click', event => {
        const chip = event.target.closest('[data-fill-disc]');
        if (!chip || !els.reqDiscipline) return;
        els.reqDiscipline.value = chip.dataset.fillDisc || '';
        updatePreview();
        els.reqDiscipline.focus();
      });

      els.copyBtn?.addEventListener('click', async () => {
        persistProfileFields();
        try {
          await navigator.clipboard.writeText(els.reqPreview.value);
          showToast('Requerimento copiado! Cole no formulário de Protocolo ou e-mail.');
        } catch {
          els.reqPreview.select();
          showToast('Selecione e copie o texto acima.');
        }
      });

      els.printBtn?.addEventListener('click', () => {
        persistProfileFields();
        const p = getProtocol();
        const printArea = document.getElementById('protoPrintSheet');
        if (printArea) {
          printArea.innerHTML =
            `<h1>${escapeHtml(p.title)}</h1>` +
            `<p class="proto-print-meta">IFBA — Campus Vitória da Conquista · Bacharelado em Sistemas de Informação · ${escapeHtml(p.legal)}</p>` +
            `<pre>${escapeHtml(els.reqPreview.value)}</pre>`;
        }
        document.body.classList.add('proto-printing-req');
        const cleanup = () => { document.body.classList.remove('proto-printing-req'); };
        window.addEventListener('afterprint', cleanup, { once: true });
        window.print();
        setTimeout(cleanup, 1200);
      });
    }

    updatePreview();
    return { updatePreview, refreshActiveCourses };
  }

  window.HUB_PROTO_GENERATOR = Object.freeze({ ready: true, mount });
})();
