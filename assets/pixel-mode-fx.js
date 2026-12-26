/* HUB Acadêmico BSI — Modo Pixel Selection FX & Opt-in 8-bit SFX (lazy-loaded only when Pixel Mode is active) */
(() => {
  "use strict";
  const SFX_KEY = "hubPixelSfxV1";
  let audioCtx = null;
  let bound = false;

  const isReducedMotion = () => matchMedia?.("(prefers-reduced-motion: reduce)")?.matches === true;
  const isSfxOn = () => { try { return localStorage.getItem(SFX_KEY) === "1"; } catch { return false; } };
  const setSfxOn = on => { try { on ? localStorage.setItem(SFX_KEY, "1") : localStorage.removeItem(SFX_KEY); } catch {} };

  function blip(freq = 540, endFreq = 780, ms = 55) {
    if (!isSfxOn() || isReducedMotion()) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!audioCtx) audioCtx = new AC();
      if (audioCtx.state === "suspended") audioCtx.resume();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      const now = audioCtx.currentTime;
      osc.type = "square";
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.setValueAtTime(endFreq, now + ms / 2000);
      gain.gain.setValueAtTime(0.035, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + ms / 1000);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + ms / 1000);
    } catch {}
  }

  function flashEl(el) {
    if (!el || isReducedMotion()) return;
    el.classList.remove("hub-px-flash");
    void el.offsetWidth;
    el.classList.add("hub-px-flash");
    setTimeout(() => el.classList.remove("hub-px-flash"), 200);
  }

  function ensureSfxToggle() {
    if (!document.body || document.getElementById("hubPixelSfxBtn")) return;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.id = "hubPixelSfxBtn";
    btn.className = "hub-pixel-sfx";
    const sync = () => {
      const on = isSfxOn();
      btn.setAttribute("aria-pressed", String(on));
      btn.textContent = on ? "SFX: ON" : "SFX: OFF";
    };
    sync();
    btn.addEventListener("click", () => {
      const next = !isSfxOn();
      setSfxOn(next);
      sync();
      if (next) blip(660, 990, 75);
    });
    document.body.appendChild(btn);
  }

  function onClick(event) {
    if (!document.documentElement.classList.contains("hub-pixel-mode")) return;
    const target = event.target?.closest?.(
      ".disc-done-btn, .sem-mark-btn, .favorite-toggle, [role='tab'], .view-toggle button, .offering-add-btn, .offering-added-btn, .quick-chips button, .hub-button, .small-action, .secondary-button, input[type='checkbox']"
    );
    if (!target || target.id === "hubPixelSfxBtn") return;
    const flashTarget = target.closest(".disc-card, .offering-item, .resource-card, .result-card") || target;
    flashEl(flashTarget);
    const isToggle = target.matches(".disc-done-btn, .sem-mark-btn, .favorite-toggle, input[type='checkbox']");
    blip(isToggle ? 620 : 480, isToggle ? 880 : 660, isToggle ? 65 : 48);
  }

  function mount() {
    if (!document.documentElement.classList.contains("hub-pixel-mode")) return;
    if (document.body) ensureSfxToggle();
    else document.addEventListener("DOMContentLoaded", ensureSfxToggle, { once: true });
    if (!bound) {
      document.addEventListener("click", onClick, true);
      bound = true;
    }
  }

  function unmount() {
    document.getElementById("hubPixelSfxBtn")?.remove();
    if (bound) {
      document.removeEventListener("click", onClick, true);
      bound = false;
    }
  }

  window.HUB_PIXEL_FX = Object.freeze({ mount, unmount, blip });
  if (document.documentElement.classList.contains("hub-pixel-mode")) mount();
})();
