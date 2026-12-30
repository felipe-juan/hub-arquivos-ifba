(() => {
  'use strict';

  if (window.HUB_RUNNER?.open) return;

  const HI_KEY = 'hubFRunnerHighV1';
  const BEST_RANK_KEY = 'hubFRunnerBestRankV1';
  const STYLE_ID = 'hubRunnerStyles';
  const LOGICAL_W = 680;
  const LOGICAL_H = 220;
  const GROUND_Y = 182;

  const MILESTONES = Object.freeze([
    { score: 0,    badge: 'CALOURO',      title: 'Calouro BSI',     graduated: false },
    { score: 180,  badge: '2º SEMESTRE',  title: '2º Semestre',     graduated: false },
    { score: 480,  badge: 'VETERANO',     title: 'Veterano BSI',    graduated: false },
    { score: 900,  badge: 'ESTAGIÁRIO',   title: 'Estagiário TI',   graduated: false },
    { score: 1450, badge: 'FORMANDO',     title: 'Formando BSI',    graduated: false },
    { score: 2200, badge: 'FORMADO!',     title: 'Formado em BSI',  graduated: true  },
    { score: 3100, badge: 'PÓS-GRADUADO', title: 'Pós-Graduado',    graduated: true  },
    { score: 4200, badge: 'MESTRE SI',    title: 'Mestre em SI',    graduated: true  },
    { score: 5500, badge: 'DOUTOR TI',    title: 'Doutor em TI',    graduated: true  },
    { score: 7000, badge: 'LENDA BSI',    title: 'Lenda do BSI',    graduated: true  },
  ]);

  const GRADUATION_SCORE = 2200;
  const ENDLESS_BASE_SCORE = 7000;
  const ENDLESS_STEP = 1600;

  function getMilestone(pts) {
    const s = Math.max(0, Number(pts) || 0);
    let current = MILESTONES[0];
    let next = MILESTONES[1] || null;
    for (let i = 0; i < MILESTONES.length; i++) {
      if (s >= MILESTONES[i].score) {
        current = MILESTONES[i];
        next = MILESTONES[i + 1] || null;
      }
    }
    if (s >= ENDLESS_BASE_SCORE + ENDLESS_STEP) {
      const extraTier = Math.floor((s - ENDLESS_BASE_SCORE) / ENDLESS_STEP);
      const baseScore = ENDLESS_BASE_SCORE + extraTier * ENDLESS_STEP;
      return {
        score: baseScore,
        badge: `LENDA +${extraTier}`,
        title: `Lenda do BSI Nv.${extraTier}`,
        graduated: true,
        nextScore: baseScore + ENDLESS_STEP,
        nextBadge: `LENDA +${extraTier + 1}`,
        nextTitle: `Lenda do BSI Nv.${extraTier + 1}`,
      };
    }
    if (next) {
      return {
        ...current,
        nextScore: next.score,
        nextBadge: next.badge,
        nextTitle: next.title,
      };
    }
    return {
      ...current,
      nextScore: ENDLESS_BASE_SCORE + ENDLESS_STEP,
      nextBadge: 'LENDA +1',
      nextTitle: 'Lenda do BSI Nv.1',
    };
  }

  function formatHudGoal(ms) {
    const safe = ms && Number.isFinite(ms.nextScore) && ms.nextBadge ? ms : getMilestone(ms?.score ?? 0);
    const prefix = safe.graduated ? 'PRÓX' : 'META';
    return `${prefix}: ${safe.nextScore} pts · ${safe.nextBadge}`;
  }

  function formatFooterHint(ms, hi, bestRank) {
    const safe = ms && Number.isFinite(ms.nextScore) && ms.nextTitle ? ms : getMilestone(ms?.score ?? 0);
    const recordSuffix = hi > 0 ? ` · Recorde: ${Math.floor(hi)}` : '';
    if (safe.graduated) {
      return `Formado! Próximo título infinito: ${safe.nextTitle} (${safe.nextScore} pts)${recordSuffix}`;
    }
    return `Próxima meta: ${safe.nextTitle} (${safe.nextScore} pts)${recordSuffix}`;
  }

  function computeSpeed(pts) {
    const s = Math.max(0, Number(pts) || 0);
    // Smooth ramp through Formado (305 -> ~595 at 2200), continuing asymptotically toward 890 in endless
    const pre = Math.min(s, GRADUATION_SCORE) * 0.132;
    const post = s > GRADUATION_SCORE ? 295 * (1 - Math.exp(-(s - GRADUATION_SCORE) / 3600)) : 0;
    return Math.round(305 + pre + post);
  }

  function computeWaveSpeed(pts, breatherTimer = 0) {
    const base = computeSpeed(pts);
    const ms = getMilestone(pts);
    const span = Math.max(1, ms.nextScore - ms.score);
    const tierPct = Math.max(0, Math.min(1, (Math.max(0, Number(pts) || 0) - ms.score) / span));
    // Build intensity toward each milestone peak, then ease briefly (~2.6s) right after unlocking
    const peakBoost = Math.round(28 * Math.sin(tierPct * Math.PI * 0.5));
    const breatherEase = breatherTimer > 0 ? Math.round(48 * Math.min(1, breatherTimer / 2.6)) : 0;
    return Math.max(285, base + peakBoost - breatherEase);
  }

  function gameOverCopy(pts, hi, isNewBest) {
    const ms = getMilestone(pts);
    const finalScore = Math.floor(pts);
    if (ms.graduated) {
      return {
        heading: isNewBest ? `NOVO RECORDE · ${ms.badge}` : `CARREIRA ENCERRADA · ${ms.badge}`,
        sub: `Diploma garantido! ${finalScore} pts · Recorde: ${hi}`,
        cta: 'Espaço ou toque para nova corrida infinita',
        tone: 'primary',
      };
    }
    return {
      heading: 'TRANCAMENTO FORÇADO!',
      sub: `${ms.title} · ${finalScore} pts${isNewBest ? ' (Novo recorde!)' : ` · Recorde: ${hi}`}`,
      cta: 'Espaço ou toque para tentar novamente',
      tone: 'danger',
    };
  }

  const GROUND_BASE = [
    { label: 'SUAP', w: 46, h: 36, colorKey: 'danger' },
    { label: 'PPC', w: 42, h: 40, colorKey: 'warn' },
    { label: 'PRÉ-REQ', w: 60, h: 34, colorKey: 'danger' },
    { label: 'SÁBADO', w: 56, h: 38, colorKey: 'info' },
  ];

  const GROUND_ADVANCED = [
    { label: 'TCC', w: 44, h: 42, colorKey: 'danger' },
    { label: 'ACEX', w: 48, h: 36, colorKey: 'info' },
    { label: 'ESTÁGIO', w: 62, h: 36, colorKey: 'warn' },
  ];

  const GROUND_ENDLESS = [
    { label: 'DEPLOY', w: 58, h: 40, colorKey: 'danger' },
    { label: 'BANCA', w: 52, h: 42, colorKey: 'warn' },
    { label: 'PROD', w: 48, h: 38, colorKey: 'danger' },
  ];

  const FLYING_OBSTACLES = [
    { label: 'PROVA FINAL', w: 82, h: 24, colorKey: 'danger' },
    { label: '25% FALTAS', w: 78, h: 24, colorKey: 'warn' },
    { label: 'BUG', w: 46, h: 22, colorKey: 'danger' },
    { label: 'PRAZO SEI', w: 72, h: 22, colorKey: 'info' },
  ];

  let activeModal = null;
  let activeCleanup = null;
  let prevFocus = null;

  function readHi() {
    try { return Math.max(0, Number(localStorage.getItem(HI_KEY) || 0) || 0); } catch { return 0; }
  }
  function saveHi(score) {
    try { localStorage.setItem(HI_KEY, String(Math.floor(score))); } catch {}
  }
  function readBestRank() {
    try { return String(localStorage.getItem(BEST_RANK_KEY) || ''); } catch { return ''; }
  }
  function saveBestRank(badge) {
    try { localStorage.setItem(BEST_RANK_KEY, String(badge || '')); } catch {}
  }

  function ensureStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent =
      '.hub-runner-modal{position:fixed;inset:0;z-index:10050;display:grid;place-items:center;padding:14px;background:var(--ifba-backdrop,rgba(8,12,10,.68))}' +
      '.hub-runner-shell{width:min(740px,100%);display:grid;gap:10px;padding:14px;border:1px solid var(--ifba-border-strong,#2f4037);border-radius:var(--radius-lg,12px);background:var(--ifba-surface,#161c19);color:var(--ifba-ink,#edf2ef);box-shadow:var(--ifba-shadow-lg,0 12px 32px rgba(0,0,0,.44))}' +
      '.hub-runner-inline{display:grid;gap:8px;padding:10px;border:1px solid var(--ifba-border,#222e28);border-radius:var(--radius-md,8px);background:var(--ifba-bg-subtle,#131816)}' +
      '.hub-runner-head{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}' +
      '.hub-runner-title{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:.92rem;font-weight:700}' +
      '.hub-runner-sem{padding:2px 8px;border:1px solid var(--ifba-primary,#2ea066);border-radius:var(--radius-xs,4px);background:var(--ifba-primary-soft,rgba(46,160,102,.14));color:var(--ifba-primary,#2ea066);font-family:var(--font-mono,monospace);font-size:.72rem;font-weight:700;font-variant-numeric:tabular-nums}' +
      '.hub-runner-sem.is-graduated{border-color:#d49b35;background:rgba(212,155,53,.16);color:#e6b84c}' +
      '.hub-runner-canvas-wrap{position:relative;border:1px solid var(--ifba-border,#222e28);border-radius:var(--radius-md,8px);overflow:hidden;background:var(--ifba-bg,#101412);touch-action:none}' +
      '.hub-runner-canvas{display:block;width:100%;height:auto;aspect-ratio:680/220;cursor:pointer;image-rendering:pixelated}' +
      '.hub-runner-foot{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;font-size:.74rem;color:var(--ifba-muted,#9eb0a6)}' +
      '.hub-runner-touch{display:flex;gap:8px;width:100%}' +
      '.hub-runner-touch button{flex:1;min-height:42px;border:1px solid var(--ifba-border-strong,#2f4037);border-radius:var(--radius-sm,6px);background:var(--ifba-surface-2,#1b231f);color:var(--ifba-ink,#edf2ef);font:inherit;font-size:.82rem;font-weight:700;cursor:pointer;user-select:none;touch-action:manipulation}' +
      '.hub-runner-touch button:active,.hub-runner-touch button.is-down{background:var(--ifba-primary-fill,#1b7a4a);color:#fff;border-color:transparent}' +
      '@media(min-width:769px){.hub-runner-touch{display:none}}';
    document.head.appendChild(style);
  }

  function themeColors(milestonePulse, celebrationPulse) {
    const isLight = document.documentElement.dataset.theme === 'light';
    if (isLight) {
      return {
        bg: celebrationPulse ? '#f3efe0' : (milestonePulse ? '#eaf4ee' : '#f4f7f5'),
        ground: '#cad6cf',
        grid: '#e2eae5',
        ink: '#141d18',
        muted: '#4a5d52',
        primary: '#196b42',
        gold: '#b87d14',
        red: '#c41e24',
        danger: '#b42318',
        warn: '#946000',
        info: '#1d5b8c',
        pillBg: '#ffffff',
      };
    }
    return {
      bg: celebrationPulse ? '#1c2116' : (milestonePulse ? '#13241c' : '#101412'),
      ground: '#2f4037',
      grid: '#18211c',
      ink: '#edf2ef',
      muted: '#9eb0a6',
      primary: '#2ea066',
      gold: '#e6b84c',
      red: '#dc4c4c',
      danger: '#e05a5a',
      warn: '#d49b35',
      info: '#5ba0d6',
      pillBg: '#1b2126',
    };
  }

  function fontStack() {
    const hasMonocraft = document.documentElement.classList.contains('hub-pixel-mode') ||
      (document.fonts && [...document.fonts].some(f => /monocraft/i.test(f.family) && f.status === 'loaded'));
    return hasMonocraft ? '"Monocraft", ui-monospace, monospace' : '"IBM Plex Mono", ui-monospace, Menlo, Consolas, monospace';
  }

  function createGame(hostEl, { inline = false, onClose = null } = {}) {
    ensureStyles();
    const wrap = document.createElement('div');
    wrap.className = inline ? 'hub-runner-inline' : 'hub-runner-shell';
    wrap.innerHTML =
      '<div class="hub-runner-head">' +
        '<div class="hub-runner-title">' +
          '<span>F-Runner · BSI IFBA</span>' +
          '<span class="hub-runner-sem" data-sem-badge>CALOURO</span>' +
        '</div>' +
        (inline
          ? ''
          : '<button type="button" class="hub-button hub-button--ghost hub-button--sm" data-runner-close>Fechar (Esc)</button>') +
      '</div>' +
      '<div class="hub-runner-canvas-wrap">' +
        `<canvas class="hub-runner-canvas" tabindex="0" width="${LOGICAL_W}" height="${LOGICAL_H}" aria-label="Jogo F-Runner do HUB IFBA"></canvas>` +
      '</div>' +
      '<div class="hub-runner-touch">' +
        '<button type="button" data-touch-duck>↓ Abaixar</button>' +
        '<button type="button" data-touch-jump>↑ Pular</button>' +
      '</div>' +
      '<div class="hub-runner-foot">' +
        '<span>Espaço / ↑ / W: pular · ↓ / S: abaixar</span>' +
        '<span data-runner-hint>Toque ou pressione Espaço para iniciar</span>' +
      '</div>';

    hostEl.appendChild(wrap);
    const canvas = wrap.querySelector('canvas');
    const ctx = canvas.getContext('2d');
    const semBadge = wrap.querySelector('[data-sem-badge]');
    const hintEl = wrap.querySelector('[data-runner-hint]');
    const jumpBtn = wrap.querySelector('[data-touch-jump]');
    const duckBtn = wrap.querySelector('[data-touch-duck]');
    const closeBtn = wrap.querySelector('[data-runner-close]');

    function syncDpr() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(LOGICAL_W * dpr);
      canvas.height = Math.round(LOGICAL_H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    syncDpr();

    const player = {
      x: 56,
      y: GROUND_Y,
      vy: 0,
      w: 30,
      h: 40,
      duckH: 22,
      grounded: true,
      ducking: false,
      animTime: 0,
    };

    let status = 'ready'; // ready | running | over
    let score = 0;
    let hiScore = readHi();
    let bestRank = readBestRank();
    let isNewBest = false;
    let speed = 305;
    let spawnTimer = 0.85;
    let groundOffset = 0;
    let obstacles = [];
    let particles = [];
    let clouds = [
      { x: 140, y: 42, w: 36 },
      { x: 380, y: 28, w: 46 },
      { x: 560, y: 52, w: 32 },
    ];
    let currentMilestone = getMilestone(0);
    let milestoneFlash = 0;
    let milestoneBanner = '';
    let celebrationTimer = 0;
    let breatherTimer = 0;
    let overCooldown = 0;
    let rafId = 0;
    let lastTs = 0;
    let dead = false;

    const prefersReducedMotion = () => Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);

    function spawnConfetti(count) {
      if (prefersReducedMotion()) return;
      const tones = ['primary', 'gold', 'info', 'warn', 'red'];
      for (let i = 0; i < count; i++) {
        particles.push({
          x: player.x + 14 + (Math.random() - 0.5) * 24,
          y: player.y - 36 + (Math.random() - 0.5) * 16,
          vx: (Math.random() - 0.35) * 260,
          vy: -140 - Math.random() * 240,
          size: 3 + Math.floor(Math.random() * 4),
          life: 1.4 + Math.random() * 1.1,
          colorKey: tones[i % tones.length],
        });
      }
    }

    function updateBadge(ms) {
      if (!semBadge) return;
      semBadge.textContent = ms.badge;
      semBadge.classList.toggle('is-graduated', Boolean(ms.graduated));
    }

    function resetGame() {
      score = 0;
      isNewBest = false;
      speed = 305;
      spawnTimer = 0.8;
      obstacles = [];
      particles = [];
      player.y = GROUND_Y;
      player.vy = 0;
      player.grounded = true;
      player.ducking = false;
      currentMilestone = getMilestone(0);
      milestoneFlash = 0;
      milestoneBanner = '';
      celebrationTimer = 0;
      breatherTimer = 0;
      overCooldown = 0;
      status = 'running';
      updateBadge(currentMilestone);
      if (hintEl) hintEl.textContent = formatFooterHint(currentMilestone, hiScore, bestRank);
    }

    function triggerJump() {
      if (status === 'ready') {
        resetGame();
        player.vy = -595;
        player.grounded = false;
        return;
      }
      if (status === 'over') {
        if (overCooldown <= 0) resetGame();
        return;
      }
      if (player.grounded) {
        player.vy = -595;
        player.grounded = false;
        player.ducking = false;
      }
    }

    function setDuck(active) {
      if (status !== 'running') return;
      player.ducking = active;
      if (active && !player.grounded && player.vy < 280) {
        player.vy = 340;
      }
      duckBtn?.classList.toggle('is-down', active);
    }

    function pickGroundPool() {
      if (score >= GRADUATION_SCORE) return [...GROUND_BASE, ...GROUND_ADVANCED, ...GROUND_ENDLESS];
      if (score >= 1400) return [...GROUND_BASE, ...GROUND_ADVANCED];
      return GROUND_BASE;
    }

    function pushGround(xOffset, spec) {
      const pool = pickGroundPool();
      const s = spec || pool[Math.floor(Math.random() * pool.length)];
      obstacles.push({
        kind: 'ground',
        label: s.label,
        colorKey: s.colorKey,
        x: LOGICAL_W + 24 + xOffset,
        y: GROUND_Y,
        w: s.w,
        h: s.h,
        speedMult: 1,
      });
      return s;
    }

    function pushAir(xOffset, forceLow) {
      const spec = FLYING_OBSTACLES[Math.floor(Math.random() * FLYING_OBSTACLES.length)];
      const altitude = forceLow || Math.random() < 0.74 ? GROUND_Y - 22 : GROUND_Y - 56;
      const speedMult = score >= GRADUATION_SCORE ? (1.03 + Math.random() * 0.08) : 1;
      obstacles.push({
        kind: 'air',
        label: spec.label,
        colorKey: spec.colorKey,
        x: LOGICAL_W + 24 + xOffset,
        y: altitude,
        w: spec.w,
        h: spec.h,
        wingPhase: Math.random() * 6,
        speedMult,
      });
      return spec;
    }

    function spawnPattern() {
      const roll = Math.random();
      // Stage 4+ (Formado Endless): progressive multi-obstacle patterns with safe recovery gaps
      if (score >= GRADUATION_SCORE) {
        if (roll < 0.24) {
          // Ground followed by low air (jump -> fast-fall/duck)
          const g = pushGround(0);
          const safeGap = Math.max(210, speed * 0.44) + g.w;
          pushAir(safeGap, true);
          return 1.38;
        }
        if (roll < 0.46) {
          // Tight double ground hurdle
          const g = pushGround(0);
          const pairGap = Math.max(190, speed * 0.38) + g.w;
          pushGround(pairGap);
          return 1.32;
        }
        if (roll < 0.74) {
          pushAir(0, false);
          return 1.0;
        }
        pushGround(0);
        return 0.96;
      }

      // Stage 3 (Formando, 1450-2199): introduces ground+air weave & double hurdles
      if (score >= 1450) {
        if (roll < 0.22) {
          const g = pushGround(0);
          pushGround(Math.max(205, speed * 0.42) + g.w);
          return 1.34;
        }
        if (roll < 0.56) {
          pushAir(0, false);
          return 1.0;
        }
        pushGround(0);
        return 1.0;
      }

      // Stage 2 (Veterano / Estagiário, 480-1449): flying obstacles join regularly
      if (score >= 480) {
        if (roll < 0.38) {
          pushAir(0, false);
          return 1.02;
        }
        pushGround(0);
        return 1.0;
      }

      // Stage 1 (Calouro / 2º Semestre, 0-479): approachable ramp, rare flying obstacle after 240
      if (score >= 240 && roll < 0.22) {
        pushAir(0, false);
        return 1.08;
      }
      pushGround(0);
      return 1.05;
    }

    function playerHitbox() {
      const h = player.ducking && player.grounded ? player.duckH : player.h;
      const w = player.ducking && player.grounded ? 36 : player.w;
      // Slightly generous inward pixel margin so close jumps feel fair and crisp
      return {
        x: player.x + 6,
        y: player.y - h + 6,
        w: Math.max(10, w - 12),
        h: Math.max(10, h - 10),
      };
    }

    function obstacleHitbox(obs) {
      return {
        x: obs.x + 5,
        y: obs.y - obs.h + 5,
        w: Math.max(8, obs.w - 10),
        h: Math.max(8, obs.h - 9),
      };
    }

    function overlaps(a, b) {
      return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
    }

    function drawGradCap(px, topY, palette) {
      // Pixel mortarboard (capelo) perched on the F-mascot once Formado
      ctx.fillStyle = palette.ink;
      ctx.fillRect(px - 2, topY - 5, 16, 3);
      ctx.fillRect(px + 1, topY - 8, 10, 3);
      ctx.fillStyle = palette.gold;
      ctx.fillRect(px + 13, topY - 4, 2, 6);
      ctx.fillRect(px + 12, topY + 1, 4, 2);
    }

    function drawMascot(palette) {
      const px = Math.round(player.x);
      const py = Math.round(player.y);
      const step = Math.floor(player.animTime * 11) % 2;

      if (player.ducking && player.grounded) {
        const s = 9;
        const g = 2;
        const topY = py - 21;
        ctx.fillStyle = palette.red;
        ctx.beginPath();
        ctx.arc(px + s / 2, topY + s / 2, s / 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = palette.bg;
        ctx.fillRect(px + 5, topY + 3, 2, 2);
        ctx.fillStyle = palette.primary;
        ctx.fillRect(px + s + g, topY, s, s);
        ctx.fillRect(px + (s + g) * 2, topY, s, s);
        const legOff = step === 0 ? 0 : 2;
        ctx.fillRect(px + legOff, topY + s + g, s, s);
        ctx.fillRect(px + s + g, topY + s + g, s, s);
        ctx.fillRect(px + (s + g) * 2 + (step === 0 ? 2 : 0), topY + s + g, s, s);
        if (currentMilestone.graduated) drawGradCap(px, topY, palette);
        return;
      }

      const s = 8;
      const g = 2;
      const topY = py - 40;

      ctx.fillStyle = palette.red;
      ctx.beginPath();
      ctx.arc(px + s / 2, topY + s / 2, s / 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = palette.bg;
      if (status === 'over' && !currentMilestone.graduated) {
        ctx.fillRect(px + 4, topY + 2, 2, 4);
        ctx.fillRect(px + 3, topY + 3, 4, 2);
      } else {
        ctx.fillRect(px + 5, topY + 2, 2, 2);
      }

      ctx.fillStyle = palette.primary;
      ctx.fillRect(px + s + g, topY, s, s);
      ctx.fillRect(px + (s + g) * 2, topY, s, s);
      ctx.fillRect(px, topY + s + g, s, s);
      ctx.fillRect(px + s + g, topY + s + g, s, s);
      ctx.fillRect(px, topY + (s + g) * 2, s, s);
      ctx.fillRect(px + s + g, topY + (s + g) * 2, s, s);
      ctx.fillRect(px + (s + g) * 2, topY + (s + g) * 2, s, s);

      const leftLift = !player.grounded ? -2 : (status === 'running' && step === 0 ? -2 : 0);
      const rightLift = !player.grounded ? -2 : (status === 'running' && step === 1 ? -2 : 0);
      ctx.fillRect(px, topY + (s + g) * 3 + leftLift, s, s);
      ctx.fillRect(px + s + g, topY + (s + g) * 3 + rightLift, s, s);

      if (currentMilestone.graduated) drawGradCap(px, topY, palette);
    }

    function drawObstacles(palette, font) {
      for (const obs of obstacles) {
        const accent = palette[obs.colorKey] || palette.danger;
        const x = Math.round(obs.x);
        const topY = Math.round(obs.y - obs.h);

        if (obs.kind === 'ground') {
          ctx.fillStyle = palette.ground;
          ctx.fillRect(x + Math.floor(obs.w / 2) - 2, topY + obs.h - 10, 4, 10);
          ctx.fillStyle = palette.pillBg;
          ctx.fillRect(x, topY, obs.w, obs.h - 8);
          ctx.strokeStyle = accent;
          ctx.lineWidth = 2;
          ctx.strokeRect(x + 1, topY + 1, obs.w - 2, obs.h - 10);
          ctx.fillStyle = accent;
          ctx.fillRect(x, topY, obs.w, 4);
          ctx.fillStyle = palette.ink;
          ctx.font = `700 10px ${font}`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(obs.label, x + obs.w / 2, topY + (obs.h - 4) / 2);
        } else {
          const wingY = Math.sin(obs.wingPhase * 12) > 0 ? -4 : 3;
          ctx.fillStyle = accent;
          ctx.fillRect(x + 4, topY + wingY, 10, 4);
          ctx.fillRect(x + obs.w - 14, topY + wingY, 10, 4);
          ctx.fillStyle = palette.pillBg;
          ctx.fillRect(x, topY, obs.w, obs.h);
          ctx.strokeStyle = accent;
          ctx.lineWidth = 2;
          ctx.strokeRect(x + 1, topY + 1, obs.w - 2, obs.h - 2);
          ctx.fillStyle = accent;
          ctx.font = `700 9.5px ${font}`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(obs.label, x + obs.w / 2, topY + obs.h / 2 + 0.5);
        }
      }
    }

    function drawParticles(palette) {
      for (const p of particles) {
        ctx.fillStyle = palette[p.colorKey] || palette.gold;
        ctx.fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size);
      }
    }

    function drawFrame() {
      const palette = themeColors(milestoneFlash > 0, celebrationTimer > 0);
      const font = fontStack();

      ctx.fillStyle = palette.bg;
      ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

      ctx.fillStyle = palette.grid;
      for (const c of clouds) {
        ctx.fillRect(Math.round(c.x), c.y, c.w, 6);
        ctx.fillRect(Math.round(c.x) + 6, c.y - 4, c.w - 12, 4);
      }

      ctx.fillStyle = palette.ground;
      ctx.fillRect(0, GROUND_Y, LOGICAL_W, 2);
      for (let gx = -Math.floor(groundOffset % 28); gx < LOGICAL_W; gx += 28) {
        ctx.fillRect(gx, GROUND_Y + 6, 8, 2);
        ctx.fillRect(gx + 14, GROUND_Y + 11, 4, 2);
      }

      drawObstacles(palette, font);
      drawMascot(palette);
      drawParticles(palette);

      // Top-left progress bar toward immediate next milestone / endless rank
      if (status === 'running') {
        const ms = Number.isFinite(currentMilestone?.nextScore) ? currentMilestone : getMilestone(score);
        const span = Math.max(1, ms.nextScore - ms.score);
        const pct = Math.max(0, Math.min(1, (score - ms.score) / span));
        ctx.fillStyle = palette.grid;
        ctx.fillRect(14, 15, 118, 6);
        ctx.fillStyle = ms.graduated ? palette.gold : palette.primary;
        ctx.fillRect(14, 15, Math.round(118 * pct), 6);
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillStyle = palette.muted;
        ctx.font = `600 9.5px ${font}`;
        ctx.fillText(formatHudGoal(ms), 14, 25);
      }

      // HUD (Top-right score & HI)
      ctx.textAlign = 'right';
      ctx.textBaseline = 'top';
      ctx.font = `700 13px ${font}`;
      const scoreStr = String(Math.floor(score)).padStart(5, '0');
      const hiStr = String(Math.floor(hiScore)).padStart(5, '0');
      ctx.fillStyle = palette.muted;
      ctx.fillText(`HI ${hiStr}`, LOGICAL_W - 84, 12);
      ctx.fillStyle = celebrationTimer > 0 ? palette.gold : (milestoneFlash > 0 ? palette.primary : palette.ink);
      ctx.fillText(scoreStr, LOGICAL_W - 14, 12);

      // Milestone / Graduation celebration banner
      if (milestoneFlash > 0 && milestoneBanner) {
        ctx.textAlign = 'center';
        ctx.fillStyle = celebrationTimer > 0 ? palette.gold : palette.primary;
        ctx.font = `700 12px ${font}`;
        ctx.fillText(milestoneBanner, LOGICAL_W / 2, 16);
      }

      if (status === 'ready') {
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = palette.ink;
        ctx.font = `700 14px ${font}`;
        ctx.fillText('PRESSIONE ESPAÇO OU TOQUE PARA CORRER', LOGICAL_W / 2, 86);
        ctx.fillStyle = palette.muted;
        ctx.font = `600 11px ${font}`;
        ctx.fillText('Calouro → 2º Sem → Veterano → Formando → Formado (2200) + Infinito', LOGICAL_W / 2, 110);
      } else if (status === 'over') {
        const copy = gameOverCopy(score, hiScore, isNewBest);
        const accent = copy.tone === 'primary' ? palette.gold : palette.danger;
        ctx.fillStyle = palette.pillBg;
        ctx.fillRect(LOGICAL_W / 2 - 190, 56, 380, 78);
        ctx.strokeStyle = accent;
        ctx.lineWidth = 2;
        ctx.strokeRect(LOGICAL_W / 2 - 190, 56, 380, 78);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = accent;
        ctx.font = `700 13px ${font}`;
        ctx.fillText(copy.heading, LOGICAL_W / 2, 76);
        ctx.fillStyle = palette.ink;
        ctx.font = `600 10.5px ${font}`;
        ctx.fillText(copy.sub, LOGICAL_W / 2, 97);
        ctx.fillStyle = palette.muted;
        ctx.font = `600 10px ${font}`;
        ctx.fillText(copy.cta, LOGICAL_W / 2, 117);
      }
    }

    function step(ts) {
      if (dead) return;
      if (!lastTs) lastTs = ts;
      const dt = Math.min(0.05, Math.max(0, (ts - lastTs) / 1000));
      lastTs = ts;

      if (status === 'running') {
        player.animTime += dt;
        // Score rate gently accelerates at higher speeds for rewarding endless play
        score += dt * (15 + Math.max(0, speed - 305) * 0.015);
        speed = computeWaveSpeed(score, breatherTimer);
        groundOffset += speed * dt;

        const nextMs = getMilestone(score);
        if (nextMs.badge !== currentMilestone.badge) {
          const justGraduated = nextMs.graduated && !currentMilestone.graduated;
          currentMilestone = nextMs;
          updateBadge(currentMilestone);
          milestoneFlash = justGraduated ? 3.2 : 2.1;
          breatherTimer = justGraduated ? 3.0 : 2.5;
          if (justGraduated) {
            celebrationTimer = 3.2;
            milestoneBanner = 'FORMADO EM BSI! MODO INFINITO LIBERADO!';
            spawnConfetti(34);
          } else if (currentMilestone.graduated) {
            celebrationTimer = 2.0;
            milestoneBanner = `NOVO TÍTULO: ${currentMilestone.title.toUpperCase()}!`;
            spawnConfetti(20);
          } else {
            milestoneBanner = `MARCO ALCANÇADO: ${currentMilestone.title.toUpperCase()}!`;
            spawnConfetti(12);
          }
          if (hintEl) hintEl.textContent = formatFooterHint(currentMilestone, hiScore, bestRank);
        }
        if (milestoneFlash > 0) milestoneFlash = Math.max(0, milestoneFlash - dt);
        if (celebrationTimer > 0) celebrationTimer = Math.max(0, celebrationTimer - dt);
        if (breatherTimer > 0) breatherTimer = Math.max(0, breatherTimer - dt);

        // Physics
        player.vy += 1740 * dt;
        player.y += player.vy * dt;
        if (player.y >= GROUND_Y) {
          player.y = GROUND_Y;
          player.vy = 0;
          player.grounded = true;
        }

        // Particles
        for (let i = particles.length - 1; i >= 0; i--) {
          const p = particles[i];
          p.vy += 420 * dt;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.life -= dt;
          if (p.life <= 0) particles.splice(i, 1);
        }

        // Clouds
        for (const c of clouds) {
          c.x -= speed * 0.14 * dt;
          if (c.x + c.w < 0) c.x = LOGICAL_W + 20 + Math.random() * 80;
        }

        // Obstacles with wave-paced breather spacing right after milestone unlocks
        spawnTimer -= dt;
        if (spawnTimer <= 0) {
          const patternMult = spawnPattern();
          const breatherMult = breatherTimer > 0 ? 1.32 : 1.0;
          const minGap = Math.max(0.52, 1.36 - (speed - 305) / 680);
          const variance = Math.max(0.28, 0.64 - (speed - 305) / 1400);
          spawnTimer = (minGap + Math.random() * variance) * patternMult * breatherMult;
        }

        const pBox = playerHitbox();
        for (let i = obstacles.length - 1; i >= 0; i--) {
          const obs = obstacles[i];
          obs.x -= speed * (obs.speedMult || 1) * dt;
          if (obs.kind === 'air') obs.wingPhase += dt;
          if (overlaps(pBox, obstacleHitbox(obs))) {
            status = 'over';
            overCooldown = 0.28;
            const finalScore = Math.floor(score);
            if (finalScore > hiScore) {
              hiScore = finalScore;
              isNewBest = true;
              saveHi(hiScore);
              bestRank = currentMilestone.badge;
              saveBestRank(bestRank);
            }
            const copy = gameOverCopy(score, hiScore, isNewBest);
            if (hintEl) hintEl.textContent = copy.sub;
            break;
          }
          if (obs.x + obs.w < -24) obstacles.splice(i, 1);
        }
      } else if (status === 'over' && overCooldown > 0) {
        overCooldown = Math.max(0, overCooldown - dt);
      }

      drawFrame();
      rafId = requestAnimationFrame(step);
    }

    const getModalFocusable = () => {
      if (typeof wrap.querySelectorAll !== 'function') return [];
      return [...wrap.querySelectorAll('button:not([disabled]), canvas[tabindex], a[href], [tabindex]:not([tabindex="-1"])')];
    };

    const onKeyDown = event => {
      if (event.key === 'Escape' && !inline) {
        event.preventDefault();
        onClose?.();
        return;
      }
      if (event.key === 'Tab' && !inline) {
        const focusable = getModalFocusable();
        if (focusable.length) {
          const first = focusable[0];
          const last = focusable[focusable.length - 1];
          if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last.focus?.();
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first.focus?.();
          }
        }
        return;
      }
      if (event.target?.closest?.('input, textarea, select, [contenteditable]')) return;
      if (inline) {
        const activeInWrap = Boolean(wrap.contains?.(document.activeElement) || wrap.contains?.(event.target));
        if (status !== 'running' && !activeInWrap) return;
        if (!activeInWrap && event.target?.closest?.('button, a[href], summary, [role="button"]')) return;
      }
      if (event.code === 'Space' || event.key === 'ArrowUp' || event.key === 'w' || event.key === 'W') {
        event.preventDefault();
        triggerJump();
      } else if (event.key === 'ArrowDown' || event.key === 's' || event.key === 'S') {
        event.preventDefault();
        setDuck(true);
      }
    };

    const onKeyUp = event => {
      if (event.key === 'ArrowDown' || event.key === 's' || event.key === 'S') {
        setDuck(false);
      }
    };

    const onCanvasPointer = event => {
      event.preventDefault();
      triggerJump();
    };

    const onJumpDown = event => { event.preventDefault(); jumpBtn?.classList.add('is-down'); triggerJump(); };
    const onJumpUp = () => jumpBtn?.classList.remove('is-down');
    const onDuckDown = event => { event.preventDefault(); setDuck(true); };
    const onDuckUp = () => setDuck(false);

    const onBlur = () => { setDuck(false); lastTs = 0; };
    const onVisibility = () => {
      if (document.hidden) {
        setDuck(false);
        lastTs = 0;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('resize', syncDpr);
    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onVisibility);
    canvas.addEventListener('pointerdown', onCanvasPointer);
    jumpBtn?.addEventListener('pointerdown', onJumpDown);
    jumpBtn?.addEventListener('pointerup', onJumpUp);
    jumpBtn?.addEventListener('pointercancel', onJumpUp);
    duckBtn?.addEventListener('pointerdown', onDuckDown);
    duckBtn?.addEventListener('pointerup', onDuckUp);
    duckBtn?.addEventListener('pointercancel', onDuckUp);
    duckBtn?.addEventListener('pointerleave', onDuckUp);
    closeBtn?.addEventListener('click', () => onClose?.());

    rafId = requestAnimationFrame(step);

    return () => {
      dead = true;
      cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('resize', syncDpr);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onVisibility);
      canvas.removeEventListener('pointerdown', onCanvasPointer);
      wrap.remove();
    };
  }

  function close() {
    if (activeCleanup) {
      activeCleanup();
      activeCleanup = null;
    }
    if (activeModal) {
      activeModal.remove();
      activeModal = null;
    }
    if (prevFocus?.isConnected) {
      try { prevFocus.focus(); } catch {}
    }
    prevFocus = null;
  }

  function open() {
    if (activeModal) return;
    ensureStyles();
    prevFocus = document.activeElement;
    const modal = document.createElement('div');
    modal.className = 'hub-runner-modal';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-label', 'F-Runner — Jogo offline BSI IFBA');
    modal.addEventListener('click', event => {
      if (event.target === modal) close();
    });
    document.body.appendChild(modal);
    activeModal = modal;
    activeCleanup = createGame(modal, { inline: false, onClose: close });
    modal.querySelector('[data-runner-close]')?.focus?.();
  }

  function mountInline(container) {
    if (!container) return () => {};
    if (typeof container._hubRunnerCleanup === 'function') {
      try { container._hubRunnerCleanup(); } catch {}
      container._hubRunnerCleanup = null;
    }
    container.innerHTML = '';
    const cleanup = createGame(container, { inline: true });
    container._hubRunnerCleanup = cleanup;
    return () => {
      cleanup();
      if (container._hubRunnerCleanup === cleanup) container._hubRunnerCleanup = null;
    };
  }

  window.HUB_RUNNER = Object.freeze({
    open,
    close,
    mountInline,
    MILESTONES,
    getMilestone,
    formatHudGoal,
    formatFooterHint,
    computeSpeed,
    computeWaveSpeed,
    gameOverCopy,
    GRADUATION_SCORE,
  });
})();
