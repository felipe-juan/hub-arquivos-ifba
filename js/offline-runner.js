(() => {
  'use strict';

  if (window.HUB_RUNNER?.open) return;

  const HI_KEY = 'hubFRunnerHighV1';
  const STYLE_ID = 'hubRunnerStyles';
  const LOGICAL_W = 680;
  const LOGICAL_H = 220;
  const GROUND_Y = 182;

  const GROUND_OBSTACLES = [
    { label: 'SUAP', w: 46, h: 36, colorKey: 'danger' },
    { label: 'PPC', w: 42, h: 40, colorKey: 'warn' },
    { label: 'PRÉ-REQ', w: 60, h: 34, colorKey: 'danger' },
    { label: 'SÁBADO', w: 56, h: 38, colorKey: 'info' },
  ];

  const FLYING_OBSTACLES = [
    { label: 'PROVA FINAL', w: 82, h: 24, colorKey: 'danger' },
    { label: '25% FALTAS', w: 78, h: 24, colorKey: 'warn' },
    { label: 'BUG', w: 46, h: 22, colorKey: 'danger' },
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

  function ensureStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent =
      '.hub-runner-modal{position:fixed;inset:0;z-index:10050;display:grid;place-items:center;padding:14px;background:var(--ifba-backdrop,rgba(8,12,16,.68))}' +
      '.hub-runner-shell{width:min(740px,100%);display:grid;gap:10px;padding:14px;border:1px solid var(--ifba-border-strong,#3d4852);border-radius:var(--radius-lg,12px);background:var(--ifba-surface,#1b2126);color:var(--ifba-ink,#f3f6f8);box-shadow:var(--ifba-shadow-lg,0 12px 32px rgba(0,0,0,.44))}' +
      '.hub-runner-inline{display:grid;gap:8px;padding:10px;border:1px solid var(--ifba-border,#2c353d);border-radius:var(--radius-md,8px);background:var(--ifba-bg-subtle,#161b1f)}' +
      '.hub-runner-head{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}' +
      '.hub-runner-title{display:flex;align-items:center;gap:8px;font-size:.92rem;font-weight:700}' +
      '.hub-runner-sem{padding:2px 8px;border:1px solid var(--ifba-primary,#2ea066);border-radius:var(--radius-xs,4px);background:var(--ifba-primary-soft,rgba(46,160,102,.14));color:var(--ifba-primary,#2ea066);font-family:var(--font-mono,monospace);font-size:.72rem;font-weight:700;font-variant-numeric:tabular-nums}' +
      '.hub-runner-canvas-wrap{position:relative;border:1px solid var(--ifba-border,#2c353d);border-radius:var(--radius-md,8px);overflow:hidden;background:var(--ifba-bg,#111518);touch-action:none}' +
      '.hub-runner-canvas{display:block;width:100%;height:auto;aspect-ratio:680/220;cursor:pointer;image-rendering:pixelated}' +
      '.hub-runner-foot{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;font-size:.74rem;color:var(--ifba-muted,#93a1ae)}' +
      '.hub-runner-touch{display:flex;gap:8px;width:100%}' +
      '.hub-runner-touch button{flex:1;min-height:42px;border:1px solid var(--ifba-border-strong,#3d4852);border-radius:var(--radius-sm,6px);background:var(--ifba-surface-2,#222930);color:var(--ifba-ink,#f3f6f8);font:inherit;font-size:.82rem;font-weight:700;cursor:pointer;user-select:none;touch-action:manipulation}' +
      '.hub-runner-touch button:active,.hub-runner-touch button.is-down{background:var(--ifba-primary-fill,#1b7a4a);color:#fff;border-color:transparent}' +
      '@media(min-width:769px){.hub-runner-touch{display:none}}';
    document.head.appendChild(style);
  }

  function themeColors(milestonePulse) {
    const isLight = document.documentElement.dataset.theme === 'light';
    if (isLight) {
      return {
        bg: milestonePulse ? '#eef6f1' : '#f6f8f7',
        ground: '#b6c2be',
        grid: '#e2e9e5',
        ink: '#121d19',
        muted: '#52625c',
        primary: '#196b42',
        red: '#c41e24',
        danger: '#b42318',
        warn: '#946000',
        info: '#1d5b8c',
        pillBg: '#ffffff',
      };
    }
    return {
      bg: milestonePulse ? '#13241c' : '#111518',
      ground: '#3d4852',
      grid: '#1b2429',
      ink: '#f3f6f8',
      muted: '#93a1ae',
      primary: '#2ea066',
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
          '<span class="hub-runner-sem" data-sem-badge>1º SEM</span>' +
        '</div>' +
        (inline
          ? ''
          : '<button type="button" class="hub-button hub-button--ghost hub-button--sm" data-runner-close>Fechar (Esc)</button>') +
      '</div>' +
      '<div class="hub-runner-canvas-wrap">' +
        `<canvas class="hub-runner-canvas" width="${LOGICAL_W}" height="${LOGICAL_H}" aria-label="Jogo F-Runner do HUB IFBA"></canvas>` +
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
    let speed = 305;
    let spawnTimer = 0.8;
    let groundOffset = 0;
    let obstacles = [];
    let clouds = [
      { x: 140, y: 42, w: 36 },
      { x: 380, y: 28, w: 46 },
      { x: 560, y: 52, w: 32 },
    ];
    let semesterIdx = 1;
    let milestoneFlash = 0;
    let overCooldown = 0;
    let rafId = 0;
    let lastTs = 0;
    let dead = false;

    function semesterLabel(idx) {
      return idx > 8 ? 'FORMADO!' : `${idx}º SEM`;
    }

    function resetGame() {
      score = 0;
      speed = 305;
      spawnTimer = 0.75;
      obstacles = [];
      player.y = GROUND_Y;
      player.vy = 0;
      player.grounded = true;
      player.ducking = false;
      semesterIdx = 1;
      milestoneFlash = 0;
      overCooldown = 0;
      status = 'running';
      if (semBadge) semBadge.textContent = semesterLabel(1);
      if (hintEl) hintEl.textContent = 'Desvie das pendências do semestre';
    }

    function triggerJump() {
      if (status === 'ready') {
        resetGame();
        player.vy = -590;
        player.grounded = false;
        return;
      }
      if (status === 'over') {
        if (overCooldown <= 0) resetGame();
        return;
      }
      if (player.grounded) {
        player.vy = -590;
        player.grounded = false;
        player.ducking = false;
      }
    }

    function setDuck(active) {
      if (status !== 'running') return;
      player.ducking = active;
      if (active && !player.grounded && player.vy < 260) {
        player.vy = 320; // Fast-fall
      }
      duckBtn?.classList.toggle('is-down', active);
    }

    function spawnObstacle() {
      const allowFlying = score >= 120;
      const isFlying = allowFlying && Math.random() < 0.36;
      if (isFlying) {
        const spec = FLYING_OBSTACLES[Math.floor(Math.random() * FLYING_OBSTACLES.length)];
        // Mid-low height: hits standing F-mascot (top at GROUND_Y-40), cleared by ducking (top at GROUND_Y-22)
        const altitude = Math.random() < 0.72 ? GROUND_Y - 30 : GROUND_Y - 56;
        obstacles.push({
          kind: 'air',
          label: spec.label,
          colorKey: spec.colorKey,
          x: LOGICAL_W + 24,
          y: altitude,
          w: spec.w,
          h: spec.h,
          wingPhase: 0,
        });
      } else {
        const spec = GROUND_OBSTACLES[Math.floor(Math.random() * GROUND_OBSTACLES.length)];
        obstacles.push({
          kind: 'ground',
          label: spec.label,
          colorKey: spec.colorKey,
          x: LOGICAL_W + 24,
          y: GROUND_Y,
          w: spec.w,
          h: spec.h,
        });
      }
    }

    function playerHitbox() {
      const h = player.ducking && player.grounded ? player.duckH : player.h;
      const w = player.ducking && player.grounded ? 36 : player.w;
      return {
        x: player.x + 4,
        y: player.y - h + 4,
        w: w - 8,
        h: h - 7,
      };
    }

    function obstacleHitbox(obs) {
      return {
        x: obs.x + 3,
        y: obs.y - obs.h + 3,
        w: obs.w - 6,
        h: obs.h - 6,
      };
    }

    function overlaps(a, b) {
      return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
    }

    function drawMascot(palette) {
      const px = Math.round(player.x);
      const py = Math.round(player.y);
      const step = Math.floor(player.animTime * 11) % 2;

      if (player.ducking && player.grounded) {
        // Compact 2-row horizontal sprinting F-mascot (height = 22px)
        const s = 9;
        const g = 2;
        const topY = py - 21;
        // Row 0: red circle head + 2 green blocks
        ctx.fillStyle = palette.red;
        ctx.beginPath();
        ctx.arc(px + s / 2, topY + s / 2, s / 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = palette.bg;
        ctx.fillRect(px + 5, topY + 3, 2, 2);
        ctx.fillStyle = palette.primary;
        ctx.fillRect(px + s + g, topY, s, s);
        ctx.fillRect(px + (s + g) * 2, topY, s, s);
        // Row 1: stretched base + alternating stride
        const legOff = step === 0 ? 0 : 2;
        ctx.fillRect(px + legOff, topY + s + g, s, s);
        ctx.fillRect(px + s + g, topY + s + g, s, s);
        ctx.fillRect(px + (s + g) * 2 + (step === 0 ? 2 : 0), topY + s + g, s, s);
        return;
      }

      // Authentic 10-block 3x4 Federal Institute "F" mascot (height = 40px)
      const s = 8;
      const g = 2;
      const topY = py - 40;

      // Row 0: red circle head + 2 green squares
      ctx.fillStyle = palette.red;
      ctx.beginPath();
      ctx.arc(px + s / 2, topY + s / 2, s / 2, 0, Math.PI * 2);
      ctx.fill();
      // Pixel eye (X on game over)
      ctx.fillStyle = palette.bg;
      if (status === 'over') {
        ctx.fillRect(px + 4, topY + 2, 2, 4);
        ctx.fillRect(px + 3, topY + 3, 4, 2);
      } else {
        ctx.fillRect(px + 5, topY + 2, 2, 2);
      }

      ctx.fillStyle = palette.primary;
      ctx.fillRect(px + s + g, topY, s, s);
      ctx.fillRect(px + (s + g) * 2, topY, s, s);

      // Row 1: 2 green squares
      ctx.fillRect(px, topY + s + g, s, s);
      ctx.fillRect(px + s + g, topY + s + g, s, s);

      // Row 2: 3 green squares (crossbar)
      ctx.fillRect(px, topY + (s + g) * 2, s, s);
      ctx.fillRect(px + s + g, topY + (s + g) * 2, s, s);
      ctx.fillRect(px + (s + g) * 2, topY + (s + g) * 2, s, s);

      // Row 3: 2 animated leg blocks
      const leftLift = !player.grounded ? -2 : (status === 'running' && step === 0 ? -2 : 0);
      const rightLift = !player.grounded ? -2 : (status === 'running' && step === 1 ? -2 : 0);
      ctx.fillRect(px, topY + (s + g) * 3 + leftLift, s, s);
      ctx.fillRect(px + s + g, topY + (s + g) * 3 + rightLift, s, s);
    }

    function drawObstacles(palette, font) {
      for (const obs of obstacles) {
        const accent = palette[obs.colorKey] || palette.danger;
        const x = Math.round(obs.x);
        const topY = Math.round(obs.y - obs.h);

        if (obs.kind === 'ground') {
          // Post leg
          ctx.fillStyle = palette.ground;
          ctx.fillRect(x + Math.floor(obs.w / 2) - 2, topY + obs.h - 10, 4, 10);
          // Sign body
          ctx.fillStyle = palette.pillBg;
          ctx.fillRect(x, topY, obs.w, obs.h - 8);
          ctx.strokeStyle = accent;
          ctx.lineWidth = 2;
          ctx.strokeRect(x + 1, topY + 1, obs.w - 2, obs.h - 10);
          // Top stripe
          ctx.fillStyle = accent;
          ctx.fillRect(x, topY, obs.w, 4);
          // Label
          ctx.fillStyle = palette.ink;
          ctx.font = `700 10px ${font}`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(obs.label, x + obs.w / 2, topY + (obs.h - 4) / 2);
        } else {
          // Flying obstacle with animated pixel wing flap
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

    function drawFrame() {
      const palette = themeColors(milestoneFlash > 0);
      const font = fontStack();

      ctx.fillStyle = palette.bg;
      ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

      // Subtle pixel clouds
      ctx.fillStyle = palette.grid;
      for (const c of clouds) {
        ctx.fillRect(Math.round(c.x), c.y, c.w, 6);
        ctx.fillRect(Math.round(c.x) + 6, c.y - 4, c.w - 12, 4);
      }

      // Ground line & pixel dashes
      ctx.fillStyle = palette.ground;
      ctx.fillRect(0, GROUND_Y, LOGICAL_W, 2);
      for (let gx = -Math.floor(groundOffset % 28); gx < LOGICAL_W; gx += 28) {
        ctx.fillRect(gx, GROUND_Y + 6, 8, 2);
        ctx.fillRect(gx + 14, GROUND_Y + 11, 4, 2);
      }

      drawObstacles(palette, font);
      drawMascot(palette);

      // HUD (Top-right score & HI)
      ctx.textAlign = 'right';
      ctx.textBaseline = 'top';
      ctx.font = `700 13px ${font}`;
      const scoreStr = String(Math.floor(score)).padStart(5, '0');
      const hiStr = String(Math.floor(hiScore)).padStart(5, '0');
      ctx.fillStyle = palette.muted;
      ctx.fillText(`HI ${hiStr}`, LOGICAL_W - 84, 12);
      ctx.fillStyle = milestoneFlash > 0 ? palette.primary : palette.ink;
      ctx.fillText(scoreStr, LOGICAL_W - 14, 12);

      // Milestone banner
      if (milestoneFlash > 0) {
        ctx.textAlign = 'center';
        ctx.fillStyle = palette.primary;
        ctx.font = `700 12px ${font}`;
        ctx.fillText(`AVANÇOU PARA ${semesterLabel(semesterIdx)}!`, LOGICAL_W / 2, 16);
      }

      // Overlay messages for ready / game over
      if (status === 'ready') {
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = palette.ink;
        ctx.font = `700 14px ${font}`;
        ctx.fillText('PRESSIONE ESPAÇO OU TOQUE PARA CORRER', LOGICAL_W / 2, 92);
        ctx.fillStyle = palette.muted;
        ctx.font = `600 11px ${font}`;
        ctx.fillText('Sobreviva do 1º ao 8º semestre de BSI', LOGICAL_W / 2, 114);
      } else if (status === 'over') {
        ctx.fillStyle = palette.pillBg;
        ctx.fillRect(LOGICAL_W / 2 - 150, 62, 300, 66);
        ctx.strokeStyle = palette.danger;
        ctx.lineWidth = 2;
        ctx.strokeRect(LOGICAL_W / 2 - 150, 62, 300, 66);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = palette.danger;
        ctx.font = `700 14px ${font}`;
        ctx.fillText('TRANCAMENTO FORÇADO!', LOGICAL_W / 2, 84);
        ctx.fillStyle = palette.ink;
        ctx.font = `600 11px ${font}`;
        ctx.fillText('Espaço ou toque para tentar novamente', LOGICAL_W / 2, 108);
      }
    }

    function step(ts) {
      if (dead) return;
      if (!lastTs) lastTs = ts;
      const dt = Math.min(0.05, Math.max(0, (ts - lastTs) / 1000));
      lastTs = ts;

      if (status === 'running') {
        player.animTime += dt;
        score += dt * 15;
        speed = Math.min(660, 305 + score * 0.24);
        groundOffset += speed * dt;

        const nextSem = Math.min(9, Math.floor(score / 150) + 1);
        if (nextSem > semesterIdx) {
          semesterIdx = nextSem;
          milestoneFlash = 1.6;
          if (semBadge) semBadge.textContent = semesterLabel(semesterIdx);
        }
        if (milestoneFlash > 0) milestoneFlash = Math.max(0, milestoneFlash - dt);

        // Physics
        player.vy += 1720 * dt;
        player.y += player.vy * dt;
        if (player.y >= GROUND_Y) {
          player.y = GROUND_Y;
          player.vy = 0;
          player.grounded = true;
        }

        // Clouds
        for (const c of clouds) {
          c.x -= speed * 0.14 * dt;
          if (c.x + c.w < 0) { c.x = LOGICAL_W + 20 + Math.random() * 80; }
        }

        // Obstacles
        spawnTimer -= dt;
        if (spawnTimer <= 0) {
          spawnObstacle();
          const minGap = Math.max(0.68, 1.38 - (speed - 305) / 620);
          spawnTimer = minGap + Math.random() * 0.65;
        }

        const pBox = playerHitbox();
        for (let i = obstacles.length - 1; i >= 0; i--) {
          const obs = obstacles[i];
          obs.x -= speed * dt;
          if (obs.kind === 'air') obs.wingPhase += dt;
          if (overlaps(pBox, obstacleHitbox(obs))) {
            status = 'over';
            overCooldown = 0.28;
            if (score > hiScore) {
              hiScore = Math.floor(score);
              saveHi(hiScore);
            }
            if (hintEl) hintEl.textContent = `Pontuação: ${Math.floor(score)} · Recorde: ${hiScore}`;
            break;
          }
          if (obs.x + obs.w < -20) obstacles.splice(i, 1);
        }
      } else if (status === 'over' && overCooldown > 0) {
        overCooldown = Math.max(0, overCooldown - dt);
      }

      drawFrame();
      rafId = requestAnimationFrame(step);
    }

    const onKeyDown = event => {
      if (event.key === 'Escape' && !inline) {
        event.preventDefault();
        onClose?.();
        return;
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

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('resize', syncDpr);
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
    container.innerHTML = '';
    return createGame(container, { inline: true });
  }

  window.HUB_RUNNER = Object.freeze({ open, close, mountInline });
})();
