(() => {
  'use strict';

  if (window.HUB_SHARED_SIDEBAR?.active) return;

  const scriptUrl = new URL(document.currentScript?.src || 'sidebar/sidebar.js', location.href);
  const rootUrl = new URL('../', scriptUrl);
  const registryUrl = new URL('hub-registry.json', scriptUrl);
  const PREF = Object.freeze({
    collapsed: 'hubSidebarCollapsed',
    width: 'hubSidebarWidth',
    apps: 'hubSidebarAppsOpen',
    favorites: 'hubSidebarFavoritesOpen',
    links: 'hubSidebarLinksOpen',
    theme: 'hubThemeMode',
    favoritesData: 'hubFavoritesV2'
  });
  const hubSvg = (name, size = 16) => window.HUB_ICONS?.svg ? window.HUB_ICONS.svg(name, size) : '';
  const ifbaBrandMarkSvg = (size = 24) => window.HUB_ICONS?.brand ? window.HUB_ICONS.brand(size) : '';
  const svgKeyForItem = (item = {}, type = '') => window.HUB_ICONS?.forItem ? window.HUB_ICONS.forItem(item, type) : 'external';
  const accentForItem = (item = {}, type = '') => window.HUB_ICONS?.tone?.(item, type) || 'emerald';
  const entryLabel = (item = {}, fb = '', compact = false) => window.HUB_REGISTRY?.label?.(item, { compact }) || String(item.title || fb);
  const canShowInSidebar = (item = {}) => !window.HUB_REGISTRY?.canShowIn || window.HUB_REGISTRY.canShowIn(item, 'sidebar');
  const sortEntries = (items = []) => window.HUB_REGISTRY?.sortByOrder ? window.HUB_REGISTRY.sortByOrder(items) : items;
  const issueReportHref = (options = {}) => window.HUB_UI?.issueUrl ? window.HUB_UI.issueUrl(options) : 'https://wa.me/5577981357782';
  const setupIssueReportButton = (button, options = {}) => window.HUB_UI?.setupReportButton?.(button, options);
  const FALLBACK_REGISTRY = Object.freeze(
    /* HUB REGISTRY FALLBACK START */
    {"apps":[{"id":"app-assistente-hub","title":"Assistente do HUB","url":"apps/assistente/","icon":"chat"},{"id":"app-media-final","title":"Média e Prova Final","url":"#media-final","icon":"calc"},{"id":"calendario","title":"Calendário Acadêmico 2027","url":"apps/calendario/","icon":"calendar"},{"id":"fluxogramas","title":"Fluxogramas Curriculares","url":"apps/fluxogramas/","icon":"flow"},{"id":"grade","title":"Montador de Grade BSI","url":"apps/grade/","icon":"table"},{"id":"protocolos","title":"Protocolos e Requerimentos","url":"apps/protocolos/","icon":"fileCheck"},{"id":"barema","title":"Barema (ACC)","url":"apps/barema/","icon":"award"},{"id":"app-tccs-bsi","title":"TCCs BSI — RI-IFBA","url":"apps/tccs/","icon":"book"}],"links":[],"externalLinks":[{"id":"portal","title":"Portal","url":"https://portal.ifba.edu.br/conquista","icon":"building"},{"id":"suap","title":"SUAP","url":"https://suap.ifba.edu.br","icon":"lock","accent":"sky"}]}
    /* HUB REGISTRY FALLBACK END */
  );

  const read = (key, fallback = '') => {
    try { return localStorage.getItem(key) ?? fallback; } catch { return fallback; }
  };
  const write = (key, value) => {
    try { localStorage.setItem(key, value); } catch {}
  };
  const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);
  const isExternal = value => window.HUB_URLS?.isExternal?.(value) ?? /^(?:https?:|mailto:|tel:)/i.test(String(value || ''));
  const linkTargetAttrs = (item = {}, href = '') => window.HUB_REGISTRY?.targetAttrs ? window.HUB_REGISTRY.targetAttrs(item, item.url || href) : (String(item.url || '').startsWith('#') ? '' : (item.openMode === 'new-tab' || isExternal(href) ? ' target="_blank" rel="noopener noreferrer"' : ''));
  const rootHref = value => window.HUB_URLS?.resolve?.(value, { root:rootUrl }) || (() => {
    const raw = String(value || '').trim();
    if (!raw) return '';
    if (isExternal(raw)) return raw;
    if (raw.startsWith('#')) return new URL(`index.html${raw}`, rootUrl).href;
    return new URL(raw.replace(/^\.\//, ''), rootUrl).href;
  })();
  const currentRelativePath = (() => {
    try { return decodeURIComponent(location.pathname).replace(decodeURIComponent(rootUrl.pathname), '').replace(/^\//, ''); }
    catch { return location.pathname; }
  })();

  let registry = window.HUB_DATA?.apps
    ? { apps: window.HUB_DATA.apps, links: window.HUB_DATA.usefulLinks || FALLBACK_REGISTRY.links, externalLinks: FALLBACK_REGISTRY.externalLinks }
    : FALLBACK_REGISTRY;
  let width = 296;

  function currentAppId() {
    const match = (registry.apps || []).find(app => {
      const target = String(app.url || '').split(/[?#]/)[0].replace(/^\.\//, '').replace(/\/$/, '');
      return target && currentRelativePath.replace(/\/$/, '').startsWith(target);
    });
    return match?.id || '';
  }

  function shellMarkup() {
    return `
      <header class="mobile-topbar">
        <a class="brand" href="${escapeHtml(rootHref('index.html#inicio'))}" aria-label="Ir para o início"><span class="brand-mark">${ifbaBrandMarkSvg()}</span><span class="brand-text"><strong>HUB SI</strong><small>IFBA · Vitória da Conquista</small></span></a>
        <span id="hubMobileNetworkStatus" class="hub-mobile-network-status" role="status" hidden></span><div class="mobile-header-actions"><button id="mobileThemeButton" class="mobile-icon-button" type="button" aria-label="Escolher tema" aria-expanded="false" aria-controls="mobileThemeMenu">${hubSvg('contrast', 17)}</button><div id="mobileThemeMenu" class="mobile-theme-menu" hidden><button type="button" data-theme-choice="auto" aria-label="Tema automático" title="Tema automático">${hubSvg('contrast', 16)}</button><button type="button" data-theme-choice="dark" aria-label="Modo escuro" title="Modo escuro">${hubSvg('moon', 16)}</button><button type="button" data-theme-choice="light" aria-label="Modo claro" title="Modo claro">${hubSvg('sun', 16)}</button></div><button id="mobileSidebarToggle" class="mobile-icon-button" type="button" aria-controls="siteSidebar" aria-expanded="false" aria-label="Abrir menu">${hubSvg('menu', 18)}</button></div>
      </header>
      <aside id="siteSidebar" class="site-sidebar" aria-label="Menu principal">
        <div class="sidebar-head"><a class="brand sidebar-brand" href="${escapeHtml(rootHref('index.html#inicio'))}" aria-label="Ir para o início"><span class="brand-mark">${ifbaBrandMarkSvg()}</span><span class="brand-text sidebar-label"><strong>HUB SI</strong><small>IFBA · Vitória da Conquista</small></span></a><button id="sidebarCollapseButton" class="sidebar-collapse" type="button" aria-label="Ocultar menu" title="Ocultar menu">${hubSvg('chevLeft', 17)}</button><button id="mobileSidebarClose" class="sidebar-mobile-close" type="button" aria-label="Fechar menu">${hubSvg('close', 17)}</button></div>
        <div class="sidebar-search-wrap">
          <form id="sidebarSearchForm" class="sidebar-search-form" role="search" aria-label="Acesso rápido no HUB"><button id="sidebarSearchButton" class="sidebar-search-submit" type="submit" aria-label="Abrir busca rápida" title="Acesso rápido (Ctrl+K)">${hubSvg('search', 15)}</button><input id="sidebarSearchInput" type="search" autocomplete="off" placeholder="Ir para..." aria-label="Acesso rápido a documentos, apps, links e contatos"><kbd class="sidebar-search-kbd" aria-hidden="true">Ctrl+K</kbd></form>
          <div id="hubNetworkStatus" class="hub-network-status" role="status" aria-live="polite" hidden></div>
        </div>
        <nav class="sidebar-nav" aria-label="Navegação principal">
          <a href="${escapeHtml(rootHref('index.html#inicio'))}" title="Início"><span class="nav-icon" data-nav-icon aria-hidden="true">${hubSvg('home', 17)}</span><span class="sidebar-label">Início</span></a>
          <a href="${escapeHtml(rootHref('index.html#acervo'))}" title="Acervo"><span class="nav-icon" data-nav-icon aria-hidden="true">${hubSvg('folder', 17)}</span><span class="sidebar-label">Acervo</span></a>
          <div class="sidebar-menu-group" data-sidebar-group="apps"><div class="sidebar-menu-row"><a id="appsSectionLink" class="sidebar-menu-link" href="${escapeHtml(rootHref('index.html#apps'))}" title="Apps"><span class="nav-icon" data-nav-icon aria-hidden="true">${hubSvg('grid', 17)}</span><span class="sidebar-label">Apps</span></a><button id="appsMenuToggle" class="sidebar-submenu-toggle" type="button" aria-expanded="true" aria-controls="appsMenu" aria-label="Mostrar ou ocultar apps"><span class="sidebar-menu-chevron" aria-hidden="true">${hubSvg('chevDown', 14)}</span></button></div><div id="appsMenu" class="sidebar-submenu sidebar-apps-list" aria-label="Aplicativos"></div></div>
          <div class="sidebar-menu-group sidebar-links-group" data-sidebar-group="links"><div class="sidebar-menu-row"><a id="linksSectionLink" class="sidebar-menu-link" href="${escapeHtml(rootHref('index.html#links'))}" title="Links"><span class="nav-icon" data-nav-icon aria-hidden="true">${hubSvg('link', 17)}</span><span class="sidebar-label">Links</span></a><button id="linksMenuToggle" class="sidebar-submenu-toggle" type="button" aria-expanded="false" aria-controls="sidebarLinksList" aria-label="Mostrar ou ocultar links"><span class="sidebar-menu-chevron" aria-hidden="true">${hubSvg('chevDown', 14)}</span></button></div><div id="sidebarLinksList" class="sidebar-submenu sidebar-links-list" aria-label="Links externos"></div></div>
          <div class="sidebar-menu-group" data-sidebar-group="favorites"><button id="favoritesMenuToggle" class="sidebar-menu-toggle" type="button" aria-expanded="false" aria-controls="sidebarFavoritesList" title="Favoritos"><span class="nav-icon" data-nav-icon aria-hidden="true">${hubSvg('star', 17)}</span><span class="sidebar-label">Favoritos</span><span id="sidebarFavoritesCount" class="sidebar-count" aria-label="0 favoritos">0</span><span class="sidebar-menu-chevron" aria-hidden="true">${hubSvg('chevDown', 14)}</span></button><div id="sidebarFavoritesList" class="sidebar-submenu sidebar-favorites-list" aria-live="polite" hidden></div></div>
        </nav>
        <div class="sidebar-bottom"><div class="sidebar-utility-actions"><a id="reportIssueButton" class="reset-preferences" href="${escapeHtml(issueReportHref({ title: document.title, context: currentAppId() || 'hub' }))}" target="_blank" rel="noopener noreferrer" aria-label="Avisar atualização ou erro" title="Avisar atualização / erro"><span class="reset-preferences-icon" aria-hidden="true">${hubSvg('flag', 15)}</span><span class="preference-label">Avisar erro</span></a><button id="resetPreferencesButton" class="reset-preferences" type="button" aria-label="Redefinir ajustes e dados locais" title="Escolher o que redefinir neste navegador (tema, sidebar, favoritos ou apps)"><span class="reset-preferences-icon" aria-hidden="true">${hubSvg('reset', 15)}</span><span class="preference-label">Redefinir</span></button></div><div class="theme-panel"><span class="theme-label">Tema</span><div class="theme-switch" role="group" aria-label="Tema do site"><button type="button" data-theme-choice="auto" aria-label="Tema automático" title="Tema automático">${hubSvg('contrast', 15)}</button><button type="button" data-theme-choice="dark" aria-label="Modo escuro" title="Modo escuro">${hubSvg('moon', 15)}</button><button type="button" data-theme-choice="light" aria-label="Modo claro" title="Modo claro">${hubSvg('sun', 15)}</button></div></div><div id="sidebarExternalLinks" class="sidebar-external-links" aria-label="Sistemas institucionais"></div></div>
        <div id="sidebarResizeHandle" class="sidebar-resize-handle" role="separator" aria-orientation="vertical" aria-label="Redimensionar menu lateral" tabindex="0"></div>
      </aside>
      <button id="sidebarReopenButton" class="sidebar-reopen" type="button" aria-label="Mostrar menu" title="Mostrar menu">${hubSvg('chevRight', 17)}</button><div id="sidebarOverlay" class="sidebar-overlay" aria-hidden="true"></div>
      <dialog id="hubResetDialog" class="hub-reset-dialog" aria-labelledby="hubResetTitle">
        <form method="dialog" id="hubResetForm">
          <header><strong id="hubResetTitle">Redefinir dados deste navegador</strong><button value="cancel" aria-label="Fechar">×</button></header>
          <p>Escolha o que deseja apagar. Nada é removido do servidor.</p>
          <label><input type="checkbox" name="interface" checked> <span><b>Interface</b><small>Tema, largura e estado da sidebar.</small></span></label>
          <label><input type="checkbox" name="favorites"> <span><b>Favoritos</b><small>Favoritos globais do HUB e do Assistente.</small></span></label>
          <label><input type="checkbox" name="assistant"> <span><b>Histórico do Assistente</b><small>Conversa e rascunho salvos em IndexedDB.</small></span></label>
          <label><input type="checkbox" name="apps"> <span><b>Dados dos apps</b><small>Preferências e progresso locais dos demais apps.</small></span></label>
          <label class="hub-reset-all"><input type="checkbox" name="all"> <span><b>Tudo</b><small>Apaga todas as opções acima.</small></span></label>
          <footer><button value="cancel">Cancelar</button><button id="hubResetConfirm" value="default" type="button">Redefinir selecionados</button></footer>
        </form>
      </dialog>`;
  }

  function ensureMount() {
    let mount = document.getElementById('hubSidebarMount');
    if (!mount) {
      mount = document.createElement('div');
      mount.id = 'hubSidebarMount';
      document.body.prepend(mount);
    }

    for (const node of document.querySelectorAll('.mobile-topbar, #siteSidebar, #sidebarReopenButton, #sidebarOverlay')) {
      if (!mount.contains(node)) node.remove();
    }
    mount.replaceChildren();
    mount.insertAdjacentHTML('afterbegin', shellMarkup());
    document.body.classList.add('hub-app-shell-ready');
    return mount;
  }

  function normalized(value = '') {
    return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  }

  function isObsoleteApp(item = {}) {
    const search = normalized([item.id, item.title, item.name, item.url].filter(Boolean).join(' '));
    return search.includes('onde resolvo');
  }

  function externalLinkKind(item = {}) {
    const search = normalized([item.id, item.title, item.name, item.url].filter(Boolean).join(' '));
    if (search.includes('suap')) return 'suap';
    if (search.includes('portal ifba') || search.includes('portal do ifba') || search.includes('portal ifba edu br')) return 'portal';
    return '';
  }

  function mergedExternalLinks() {
    const configured = Array.isArray(registry.externalLinks) ? registry.externalLinks : [];
    const byKind = new Map(configured.map(item => [externalLinkKind(item), item]).filter(([kind]) => kind));
    const result = (FALLBACK_REGISTRY.externalLinks || []).map(item => ({ ...item, ...(byKind.get(item.id) || {}), id: item.id }));
    const known = new Set(result.map(item => normalized(item.url)));
    for (const item of configured) if (!externalLinkKind(item) && !known.has(normalized(item.url))) result.push(item);
    return result;
  }

  function renderRow(item, kind, active = false) {
    const href = rootHref(item.url);
    const fb = kind === 'app' ? 'App' : 'Link';
    const full = entryLabel(item, fb, false);
    const tip = escapeHtml(item.fullTitle || (item.description ? `${full} — ${item.description}` : full));
    return `<a${active ? ' class="active"' : ''} href="${escapeHtml(href)}" title="${tip}"${linkTargetAttrs(item, href)}><span class="sidebar-sub-icon" data-nav-icon data-icon-tone="${escapeHtml(accentForItem(item, kind))}" aria-hidden="true">${hubSvg(svgKeyForItem(item, kind), 15)}</span><span class="sidebar-label">${escapeHtml(entryLabel(item, fb, true))}</span></a>`;
  }

  function renderApps() {
    const box = document.getElementById('appsMenu');
    if (!box) return;
    const current = currentAppId();
    const apps = sortEntries((Array.isArray(registry.apps) ? registry.apps : []).filter(item => !isObsoleteApp(item)).filter(canShowInSidebar));
    box.innerHTML = apps.map(item => renderRow(item, 'app', item.id === current)).join('');
  }

  function renderLinks() {
    const box = document.getElementById('sidebarLinksList');
    if (!box) return;
    let items = sortEntries((Array.isArray(registry.links) ? registry.links : []).filter(canShowInSidebar));
    try {
      const customOrder = JSON.parse(read('hubLinksCustomOrderV1', '[]'));
      if (Array.isArray(customOrder) && customOrder.length) {
        const rank = new Map(customOrder.map((id, idx) => [String(id), idx]));
        items = [...items].sort((a, b) => {
          const ra = rank.has(String(a.id)) ? rank.get(String(a.id)) : 1e6;
          const rb = rank.has(String(b.id)) ? rank.get(String(b.id)) : 1e6;
          return ra - rb;
        });
      }
    } catch {}
    box.innerHTML = items.length ? items.map(item => renderRow(item, 'link')).join('') : '<p class="sidebar-empty">Nenhum atalho cadastrado.</p>';
  }

  function readFavorites() {
    const value = window.HUB_USER_STATE?.getFavorites?.() || (() => { try { return JSON.parse(read(PREF.favoritesData, '[]')); } catch { return []; } })();
    return Array.isArray(value) ? value.filter(item => item?.kind !== 'app' || !isObsoleteApp(item)) : [];
  }

  function renderFavorites() {
    const box = document.getElementById('sidebarFavoritesList');
    const count = document.getElementById('sidebarFavoritesCount');
    if (!box) return;
    const items = readFavorites();
    if (count) { count.textContent = String(items.length); count.setAttribute('aria-label', `${items.length} favoritos`); }
    if (!items.length) {
      const toggle = document.getElementById('favoritesMenuToggle');
      if (toggle && toggle.getAttribute('aria-expanded') === 'true' && read(PREF.favorites, '0') !== '1') {
        box.hidden = true;
        toggle.setAttribute('aria-expanded', 'false');
        toggle.closest('.sidebar-menu-group')?.classList.remove('is-open');
      }
    }
    box.innerHTML = items.length ? items.slice(0, 30).map(item => {
      const fallbackAssistant = item.kind === 'answer' && item.messageId ? `apps/assistente/?favorite=${encodeURIComponent(item.messageId)}` : '';
      const href = rootHref(item.url || fallbackAssistant);
      const iconSvg = hubSvg(svgKeyForItem(item, item.kind || ''), 15);
      const tone = escapeHtml(accentForItem(item, item.kind || ''));
      const title = escapeHtml(entryLabel(item, 'Favorito'));
      const content = href
        ? `<a href="${escapeHtml(href)}" title="${title}"${linkTargetAttrs(item, href)}><span class="sidebar-sub-icon" data-nav-icon data-icon-tone="${tone}" aria-hidden="true">${iconSvg}</span><span class="sidebar-label">${title}</span></a>`
        : `<span class="sidebar-favorite-static" title="${title}"><span class="sidebar-sub-icon" data-nav-icon data-icon-tone="${tone}" aria-hidden="true">${iconSvg}</span><span class="sidebar-label">${title}</span></span>`;
      return `<div class="sidebar-favorite-row">${content}<button class="sidebar-favorite-remove" type="button" data-remove-favorite="${escapeHtml(item.id || '')}" aria-label="Remover favorito">×</button></div>`;
    }).join('') : '<p class="sidebar-empty">Nenhum favorito salvo.</p>';
  }

  function renderExternalLinks() {
    const box = document.getElementById('sidebarExternalLinks');
    if (!box) return;
    box.innerHTML = mergedExternalLinks().map(item => {
      const label = entryLabel(item, 'Link');
      const tone = escapeHtml(accentForItem(item, 'external'));
      return `<a class="campus-portal sidebar-external-link" href="${escapeHtml(rootHref(item.url))}" target="_blank" rel="noopener" title="${escapeHtml(label)}"><span data-nav-icon data-icon-tone="${tone}" aria-hidden="true">${hubSvg(svgKeyForItem(item, 'external'), 15)}</span><span class="sidebar-label">${escapeHtml(label)}</span></a>`;
    }).join('');
  }

  function setGroup(buttonId, panelId, key, defaultOpen) {
    const button = document.getElementById(buttonId);
    const panel = document.getElementById(panelId);
    if (!button || !panel || button.dataset.sharedSidebarBound) return;
    button.dataset.sharedSidebarBound = '1';
    const apply = (open, persist = true) => {
      panel.hidden = !open;
      button.setAttribute('aria-expanded', String(open));
      button.closest('.sidebar-menu-group')?.classList.toggle('is-open', open);
      if (persist) write(key, open ? '1' : '0');
    };
    apply(read(key, defaultOpen ? '1' : '0') === '1', false);
    button.addEventListener('click', () => apply(button.getAttribute('aria-expanded') !== 'true'));
  }

  function applyTheme(mode = read(PREF.theme, 'auto')) {
    const clean = ['auto', 'dark', 'light'].includes(mode) ? mode : 'auto';
    const resolved = clean === 'auto' ? (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark') : clean;
    document.documentElement.dataset.themeMode = clean;
    document.documentElement.dataset.theme = resolved;
    document.querySelectorAll('[data-theme-choice]').forEach(button => button.classList.toggle('active', button.dataset.themeChoice === clean));
    const mobile = document.getElementById('mobileThemeButton');
    if (mobile) mobile.innerHTML = hubSvg(clean === 'dark' ? 'moon' : clean === 'light' ? 'sun' : 'contrast', 17);
    write(PREF.theme, clean);
  }

  function applyWidth(value, persist = true) {
    width = Math.min(420, Math.max(58, Math.round(Number(value) || 296)));
    const compact = width <= 96;
    const effective = compact ? 58 : width;
    document.documentElement.style.setProperty('--sidebar-w', `${effective}px`);
    document.body.classList.toggle('sidebar-icons-only', compact);
    document.documentElement.classList.toggle('sidebar-icons-only-preload', compact);
    if (persist) write(PREF.width, String(effective));
    return effective;
  }

  function bind() {
    if (document.body.dataset.sharedSidebarBound) return;
    document.body.dataset.sharedSidebarBound = '1';
    applyWidth(read(PREF.width, '296'), false);
    document.body.classList.toggle('sidebar-collapsed', read(PREF.collapsed, '0') === '1');
    setGroup('appsMenuToggle', 'appsMenu', PREF.apps, true);
    setGroup('linksMenuToggle', 'sidebarLinksList', PREF.links, false);
    const hasFavorites = readFavorites().length > 0;
    if (!hasFavorites) write(PREF.favorites, '0');
    setGroup('favoritesMenuToggle', 'sidebarFavoritesList', PREF.favorites, hasFavorites);
    applyTheme();

    const setCollapsed = value => { document.body.classList.toggle('sidebar-collapsed', value); write(PREF.collapsed, value ? '1' : '0'); };
    let mobileFocusOrigin = null;
    let mobileInertNodes = [];
    const mobileFocusable = () => [...(document.getElementById('siteSidebar')?.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])') || [])]
      .filter(node => !node.hidden && node.getClientRects().length);
    const setMobileOpen = open => {
      const sidebar = document.getElementById('siteSidebar');
      const toggle = document.getElementById('mobileSidebarToggle');
      document.body.classList.toggle('mobile-sidebar-open', open);
      toggle?.setAttribute('aria-expanded', String(open));
      document.getElementById('sidebarOverlay')?.setAttribute('aria-hidden', String(!open));
      if (open) {
        mobileFocusOrigin = document.activeElement instanceof HTMLElement ? document.activeElement : toggle;
        mobileInertNodes = [...document.body.children].filter(node => node !== sidebar && node.id !== 'sidebarOverlay' && !node.contains(sidebar));
        for (const node of mobileInertNodes) { try { node.inert = true; } catch {} }
        const focusFirst = () => mobileFocusable()[0]?.focus({ preventScroll:true });
        focusFirst();
        requestAnimationFrame(() => { if (!document.activeElement?.closest?.('#siteSidebar')) focusFirst(); });
      } else {
        for (const node of mobileInertNodes) { try { node.inert = false; } catch {} }
        mobileInertNodes = [];
        const origin = mobileFocusOrigin; mobileFocusOrigin = null;
        if (origin?.isConnected) {
          const restoreFocus = () => origin.focus({ preventScroll:true });
          restoreFocus();
          requestAnimationFrame(() => { if (document.activeElement !== origin) restoreFocus(); });
        }
      }
    };
    document.querySelectorAll('#siteSidebar .brand-mark, .mobile-topbar .brand-mark').forEach(node => {
      window.HUB_PIXEL?.bindLogoTrigger?.(node);
    });
    document.getElementById('sidebarCollapseButton')?.addEventListener('click', () => setCollapsed(true));
    document.getElementById('sidebarReopenButton')?.addEventListener('click', () => setCollapsed(false));
    document.getElementById('mobileSidebarToggle')?.addEventListener('click', () => setMobileOpen(!document.body.classList.contains('mobile-sidebar-open')));
    document.getElementById('mobileSidebarClose')?.addEventListener('click', () => setMobileOpen(false));
    document.getElementById('sidebarOverlay')?.addEventListener('click', () => setMobileOpen(false));
    document.getElementById('siteSidebar')?.addEventListener('click', event => { if (event.target.closest('a') && matchMedia('(max-width:920px)').matches) setMobileOpen(false); });
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && document.body.classList.contains('mobile-sidebar-open')) { event.preventDefault(); setMobileOpen(false); return; }
      if (event.key !== 'Tab' || !document.body.classList.contains('mobile-sidebar-open')) return;
      const focusable = mobileFocusable(); if (!focusable.length) return;
      const first=focusable[0], last=focusable.at(-1);
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    });

    const mobileThemeButton = document.getElementById('mobileThemeButton');
    const mobileThemeMenu = document.getElementById('mobileThemeMenu');
    mobileThemeButton?.addEventListener('click', event => { event.stopPropagation(); const open = Boolean(mobileThemeMenu?.hidden); if (mobileThemeMenu) mobileThemeMenu.hidden = !open; mobileThemeButton.setAttribute('aria-expanded', String(open)); });
    document.querySelectorAll('[data-theme-choice]').forEach(button => button.addEventListener('click', () => { applyTheme(button.dataset.themeChoice); if (mobileThemeMenu) mobileThemeMenu.hidden = true; mobileThemeButton?.setAttribute('aria-expanded', 'false'); }));
    document.addEventListener('click', event => { if (!event.target.closest('#mobileThemeMenu, #mobileThemeButton')) { if (mobileThemeMenu) mobileThemeMenu.hidden = true; mobileThemeButton?.setAttribute('aria-expanded', 'false'); } });

    const resetDialog = document.getElementById('hubResetDialog');
    const resetForm = document.getElementById('hubResetForm');
    document.getElementById('resetPreferencesButton')?.addEventListener('click', () => {
      if (resetDialog?.showModal) resetDialog.showModal();
      else if (confirm('Redefinir todos os dados locais do HUB neste navegador?')) window.HUB_USER_STATE?.reset?.({ all:true }).then(() => location.reload());
    });
    resetForm?.querySelector('input[name="all"]')?.addEventListener('change', event => {
      resetForm.querySelectorAll('input[type="checkbox"]:not([name="all"])').forEach(input => { input.checked = event.currentTarget.checked; input.disabled = event.currentTarget.checked; });
    });
    document.getElementById('hubResetConfirm')?.addEventListener('click', async () => {
      const data = new FormData(resetForm);
      const selection = { interface:data.has('interface'), favorites:data.has('favorites'), assistant:data.has('assistant'), apps:data.has('apps'), all:data.has('all') };
      if (!Object.values(selection).some(Boolean)) return;
      await window.HUB_USER_STATE?.reset?.(selection);
      resetDialog?.close();
      location.reload();
    });
    setupIssueReportButton(document.getElementById('reportIssueButton'), { title: document.title, context: currentAppId() || 'hub' });
    document.addEventListener('click', event => {
      const button = event.target.closest('[data-remove-favorite]');
      if (!button) return;
      if (window.HUB_USER_STATE?.removeFavorite) window.HUB_USER_STATE.removeFavorite(button.dataset.removeFavorite);
      else {
        const items = readFavorites().filter(item => String(item.id || '') !== button.dataset.removeFavorite);
        write(PREF.favoritesData, JSON.stringify(items));
      }
      renderFavorites();
    });
    document.addEventListener('click', () => setTimeout(renderFavorites, 0), { passive:true });

    const resize = document.getElementById('sidebarResizeHandle');
    if (resize) {
      let dragging = false;
      resize.addEventListener('pointerdown', event => { if (matchMedia('(max-width:920px)').matches) return; dragging = true; resize.setPointerCapture(event.pointerId); document.body.classList.add('sidebar-resizing'); event.preventDefault(); });
      resize.addEventListener('pointermove', event => { if (dragging) applyWidth(event.clientX, false); });
      const finish = event => { if (!dragging) return; dragging = false; document.body.classList.remove('sidebar-resizing'); write(PREF.width, String(width)); try { resize.releasePointerCapture(event.pointerId); } catch {} };
      resize.addEventListener('pointerup', finish);
      resize.addEventListener('pointercancel', finish);
      resize.addEventListener('dblclick', () => applyWidth(296, true));
      resize.addEventListener('keydown', event => { if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return; event.preventDefault(); if (event.key === 'Home') applyWidth(58, true); else if (event.key === 'End') applyWidth(420, true); else applyWidth(width + (event.key === 'ArrowRight' ? 10 : -10), true); });
    }

    matchMedia('(prefers-color-scheme: light)').addEventListener?.('change', () => { if (read(PREF.theme, 'auto') === 'auto') applyTheme('auto'); });
    window.addEventListener('storage', event => { if (event.key === PREF.theme) applyTheme(event.newValue || 'auto'); if (event.key === PREF.favoritesData) renderFavorites(); if (event.key === PREF.width) applyWidth(event.newValue || 296, false); });
    window.addEventListener('hub:favorites-changed', renderFavorites);
  }

  function refresh() {
    renderApps();
    renderLinks();
    renderFavorites();
    renderExternalLinks();
    document.dispatchEvent(new CustomEvent('hub:sidebar-ready'));
  }

  async function loadRegistry() {
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort('timeout'), 7000) : 0;
    try {
      const response = await fetch(registryUrl, { cache: 'no-store', signal: controller?.signal });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const parsed = await response.json();
      if (parsed && Array.isArray(parsed.apps)) registry = parsed;
    } catch (error) {
      console.warn('Registro compartilhado da sidebar indisponível:', error);
    } finally {
      if (timer) clearTimeout(timer);
    }
    refresh();
  }

  function init() {
    ensureMount();
    bind();
    refresh();
    loadRegistry();
  }

  window.HUB_SHARED_SIDEBAR = { active: true, refresh, renderLinks, rootUrl: rootUrl.href };
  window.HUB_SHARED_SIDEBAR_ACTIVE = true;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
