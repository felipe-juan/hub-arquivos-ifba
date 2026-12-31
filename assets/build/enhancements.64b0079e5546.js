(() => {
  "use strict";
  const FAVORITES_KEY = "hubFavoritesV1";
  const hasSharedSidebar = () => Boolean(window.HUB_SHARED_SIDEBAR?.active);
  const hasSharedState = () => Boolean(window.HUB_USER_STATE?.getFavorites);

  const safeHref = raw => {
    const clean = String(raw || "").trim();
    if (!clean || /^(?:javascript|data|vbscript):/i.test(clean)) return "#";
    if (window.HUB_URLS?.resolve) return window.HUB_URLS.resolve(clean) || "#";
    return clean;
  };

  const readFavorites = () => {
    if (hasSharedState()) return window.HUB_USER_STATE.getFavorites();
    try {
      const value = JSON.parse(localStorage.getItem(FAVORITES_KEY) || "[]");
      return Array.isArray(value) ? value : [];
    } catch (_) { return []; }
  };
  const saveFavorites = items => {
    if (hasSharedState()) { window.HUB_USER_STATE.setFavorites(items); return; }
    try { localStorage.setItem(FAVORITES_KEY, JSON.stringify(items)); } catch (_) {}
  };
  const favoriteKey = item => `${item.kind || "item"}:${item.id || item.url || item.title}`;
  const escapeHtmlLocal = value => String(value ?? "").replace(/[&<>'"]/g, char => ({"&":"&amp;","<":"&lt;",">":"&gt;","'":"&#039;",'"':"&quot;"}[char]));
  const snapshotFromButton = button => ({
    id: button.dataset.favoriteId || button.dataset.favoriteUrl || button.dataset.favoriteTitle,
    kind: button.dataset.favoriteKind || "item",
    title: button.dataset.favoriteTitle || "Item",
    url: safeHref(button.dataset.favoriteUrl || "#"),
    meta: button.dataset.favoriteMeta || "Favorito",
    summary: button.dataset.favoriteMeta || "Favorito"
  });
  const isExternal = url => /^(https?:|mailto:|tel:)/i.test(url || "");

  function syncFavoriteButtons() {
    const saved = readFavorites();
    const ids = new Set(saved.map(item => String(item.id || "")));
    const keys = new Set(saved.map(favoriteKey));
    const star = window.HUB_ICONS?.svg?.("star", 16) || "";
    document.querySelectorAll("[data-favorite-toggle]").forEach(button => {
      const snap = snapshotFromButton(button);
      const active = ids.has(String(snap.id || "")) || keys.has(favoriteKey(snap));
      button.classList.toggle("active", active);
      if (star && !button.querySelector("svg")) button.innerHTML = star;
      button.setAttribute("aria-pressed", active ? "true" : "false");
      button.setAttribute("aria-label", active ? "Remover dos favoritos" : "Adicionar aos favoritos");
      button.title = active ? "Remover dos favoritos" : "Adicionar aos favoritos";
    });
  }

  function renderFavorites() {
    if (hasSharedSidebar()) {
      window.HUB_SHARED_SIDEBAR?.refresh?.();
      syncFavoriteButtons();
      return;
    }
    const list = document.getElementById("sidebarFavoritesList");
    const count = document.getElementById("sidebarFavoritesCount");
    if (!list) return;
    const items = readFavorites();
    if (count) {
      count.textContent = String(items.length);
      count.setAttribute("aria-label", `${items.length} favorito${items.length === 1 ? "" : "s"}`);
    }
    if (!items.length) {
      list.innerHTML = '<p class="sidebar-empty-message">Nenhum favorito ainda. Use a estrela nos documentos, apps e resultados.</p>';
      syncFavoriteButtons();
      return;
    }
    list.innerHTML = items.map(item => {
      const href = safeHref(item.url || "#");
      return `
      <article class="sidebar-favorite-item">
        <a href="${escapeHtmlLocal(href)}"${isExternal(href) || /\.(pdf|xlsx?|docx?)($|[?#])/i.test(href) ? ' target="_blank" rel="noopener noreferrer"' : ""}>
          <span aria-hidden="true">${window.HUB_ICONS?.svg ? window.HUB_ICONS.svg(window.HUB_ICONS.forItem(item, item.kind), 15) : ""}</span>
          <span><strong>${escapeHtmlLocal(item.title)}</strong><small>${escapeHtmlLocal(item.meta || "Favorito")}</small></span>
        </a>
        <button type="button" class="sidebar-favorite-remove" data-favorite-remove="${escapeHtmlLocal(favoriteKey(item))}" aria-label="Remover ${escapeHtmlLocal(item.title)} dos favoritos" title="Remover dos favoritos">×</button>
      </article>
    `;
    }).join("");
    syncFavoriteButtons();
  }


  document.addEventListener("click", event => {
    const toggle = event.target.closest("[data-favorite-toggle]");
    if (toggle) {
      event.preventDefault();
      event.stopPropagation();
      const item = snapshotFromButton(toggle);
      if (hasSharedState()) {
        if (window.HUB_USER_STATE.hasFavorite(item.id)) window.HUB_USER_STATE.removeFavorite(item.id);
        else window.HUB_USER_STATE.addFavorite(item);
        syncFavoriteButtons();
        return;
      }
      const key = favoriteKey(item);
      const items = readFavorites();
      const index = items.findIndex(saved => favoriteKey(saved) === key);
      if (index >= 0) items.splice(index, 1);
      else items.unshift(item);
      saveFavorites(items.slice(0, 30));
      renderFavorites();
      return;
    }
    if (hasSharedSidebar()) return;
    const remove = event.target.closest("[data-favorite-remove]");
    if (remove) {
      const items = readFavorites().filter(item => favoriteKey(item) !== remove.dataset.favoriteRemove);
      saveFavorites(items);
      renderFavorites();
    }
  });

  window.addEventListener("hub:favorites-changed", syncFavoriteButtons);

  let favoriteSyncFrame = 0;
  const queueFavoriteSync = () => {
    if (favoriteSyncFrame) return;
    favoriteSyncFrame = requestAnimationFrame(() => {
      favoriteSyncFrame = 0;
      syncFavoriteButtons();
    });
  };
  const observer = new MutationObserver(queueFavoriteSync);
  observer.observe(document.body, { childList: true, subtree: true });


  const searchHelp = document.getElementById("searchHelpDialog");
  document.getElementById("searchHelpButton")?.addEventListener("click", () => {
    if (typeof searchHelp?.showModal === "function") searchHelp.showModal();
    else searchHelp?.setAttribute("open", "");
  });
  searchHelp?.addEventListener("click", event => {
    if (event.target === searchHelp) searchHelp.close?.();
  });

  if (!hasSharedSidebar()) {
    document.getElementById("resetPreferencesButton")?.addEventListener("click", () => {
      const confirmed = window.confirm("Restaurar todas as preferências do HUB e dos apps neste navegador?");
      if (!confirmed) return;
      try {
        const keys = [];
        for (let i = 0; i < localStorage.length; i += 1) keys.push(localStorage.key(i));
        keys.filter(key => key && (key.startsWith("hub") || key.startsWith("barema") || key.startsWith("fluxapp:"))).forEach(key => localStorage.removeItem(key));
      } catch (_) {}
      window.location.reload();
    });

    // Focus trap and focus return for the legacy mobile sidebar.
    const sidebar = document.getElementById("siteSidebar");
    const openButton = document.getElementById("mobileSidebarToggle");
    let lastFocus = null;
    const focusables = () => [...(sidebar?.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])') || [])].filter(el => !el.hidden && el.offsetParent !== null);
    openButton?.addEventListener("click", () => {
      window.setTimeout(() => {
        if (document.body.classList.contains("mobile-sidebar-open")) {
          lastFocus = openButton;
          focusables()[0]?.focus();
        }
      }, 30);
    });
    document.addEventListener("keydown", event => {
      if (!document.body.classList.contains("mobile-sidebar-open") || event.key !== "Tab") return;
      const items = focusables();
      if (!items.length) return;
      const first = items[0], last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    });
    new MutationObserver(() => {
      if (!document.body.classList.contains("mobile-sidebar-open") && lastFocus) {
        lastFocus.focus();
        lastFocus = null;
      }
    }).observe(document.body, { attributes: true, attributeFilter: ["class"] });
  }

  syncFavoriteButtons();
  if (!hasSharedSidebar()) renderFavorites();
})();
