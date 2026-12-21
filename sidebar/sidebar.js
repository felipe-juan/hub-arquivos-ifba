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
  const DEFAULT_EXTERNAL_LINKS = Object.freeze([
    { id: 'portal', title: 'Portal', url: 'https://portal.ifba.edu.br/conquista', emoji: '🏫' },
    { id: 'suap', title: 'SUAP', url: 'https://suap.ifba.edu.br', emoji: '🔐' }
  ]);
  const ISSUE_REPORT_WHATSAPP = '5577981357782';
  const SVG_PATHS = Object.freeze({
    home: '<path d="M3 10.5 12 3l9 7.5M5 9.5V20h5v-6h4v6h5V9.5"/>',
    folder: '<path d="M3 6.5A1.5 1.5 0 0 1 4.5 5H9l2 2h8.5A1.5 1.5 0 0 1 21 8.5v10A1.5 1.5 0 0 1 19.5 20h-15A1.5 1.5 0 0 1 3 18.5Z"/>',
    grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
    link: '<path d="M10 13a5 5 0 0 0 7.1 0l2.8-2.8a5 5 0 0 0-7.1-7.1L11 4.9M14 11a5 5 0 0 0-7.1 0L4.1 13.8a5 5 0 1 0 7.1 7.1L13 19.1"/>',
    star: '<path d="m12 3 2.8 5.7 6.3.9-4.5 4.4 1.1 6.2L12 17.3l-5.6 3 1.1-6.2L2.9 9.6l6.3-.9Z"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.8-3.8"/>',
    flag: '<path d="M5 21V4h11l-1.5 4.5L16 13H5"/>',
    reset: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8V3m0 5h5"/>',
    contrast: '<circle cx="12" cy="12" r="8"/><path d="M12 4v16a8 8 0 0 0 0-16Z" fill="currentColor" stroke="none"/>',
    moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5Z"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M5 5l1.4 1.4m11.2 11.2L19 19M2 12h2m16 0h2M5 19l1.4-1.4M17.6 6.4 19 5"/>',
    building: '<path d="M3 21h18M5 21V7l7-4 7 4v14M9 11h2m2 0h2M9 15h2m2 0h2"/>',
    lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    close: '<path d="m6 6 12 12M18 6 6 18"/>',
    chevLeft: '<path d="m15 6-6 6 6 6"/>',
    chevRight: '<path d="m9 6 6 6-6 6"/>',
    chevDown: '<path d="m6 9 6 6 6-6"/>',
    chat: '<path d="M4 5.5A1.5 1.5 0 0 1 5.5 4h13A1.5 1.5 0 0 1 20 5.5v9A1.5 1.5 0 0 1 18.5 16H9l-5 4Z"/>',
    book: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v17H6.5A2.5 2.5 0 0 0 4 22ZM8 7h8M8 11h6"/>',
    calc: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 12h2m4 0h2M8 16h2m4 0h2"/>',
    award: '<circle cx="12" cy="9" r="5"/><path d="M9.5 13.8 8 21l4-2 4 2-1.5-7.2"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>',
    flow: '<circle cx="6" cy="6" r="2.5"/><circle cx="18" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M8.5 6h7M18 8.5v7M6 8.5V15a3 3 0 0 0 3 3h6.5"/>',
    table: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M9 4v16M15 4v16"/>',
    fileCheck: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9Zm0 0v6h6m-11 6 2 2 4-4"/>',
    file: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9Zm0 0v6h6"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m4 7 8 6 8-6"/>',
    compass: '<circle cx="12" cy="12" r="9"/><path d="m16 8-2.6 5.4L8 16l2.6-5.4Z"/>',
    external: '<path d="M14 5h5v5M10 14 19 5m0 9v5H5V5h5"/>',
    gamepad: '<rect x="3" y="7" width="18" height="10" rx="4"/><path d="M8 10v4M6 12h4"/>'
  });

  function hubSvg(name, size = 16) {
    return `<svg class="hub-icon" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">${SVG_PATHS[name] || SVG_PATHS.link}</svg>`;
  }

  function ifbaBrandMarkSvg() {
    const r = (x, y) => `<rect x="${x}" y="${y}" width="5.2" height="5.2" rx="1.1" fill="var(--ifba-primary,#196b42)"/>`;
    return `<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><circle cx="5.2" cy="5.2" r="2.7" fill="var(--ifba-red,#c41e24)"/>${r(9.6,2.6)}${r(16.4,2.6)}${r(2.6,9.4)}${r(9.6,9.4)}${r(2.6,16.2)}${r(9.6,16.2)}${r(16.4,16.2)}</svg>`;
  }

  function svgKeyForItem(item = {}) {
    const s = normalized([item.id, item.title, item.name, item.url, item.category, item.kind].filter(Boolean).join(' '));
    if (s.includes('assistente') || s.includes('chat')) return 'chat';
    if (s.includes('montador de grade') || s.includes('apps grade') || s.includes('quadro de horario') || s.includes('horario')) return 'table';
    if (s.includes('protocolo') || s.includes('requerimento')) return 'fileCheck';
    if (s.includes('tcc')) return 'book';
    if (s.includes('media') || s.includes('prova final') || s.includes('calc')) return 'calc';
    if (s.includes('barema') || s.includes('certificado')) return 'award';
    if (s.includes('calendario')) return 'calendar';
    if (s.includes('fluxograma') || s.includes('matriz')) return 'flow';
    if (s.includes('doom') || s.includes('jogo')) return 'gamepad';
    if (s.includes('suap')) return 'lock';
    if (s.includes('portal ifba') || s.includes('portal')) return 'building';
    if (s.includes('mail') || s.includes('e mail') || s.includes('contato')) return 'mail';
    if (s.includes('manual') || s.includes('guia') || s.includes('onibus')) return 'compass';
    if (s.includes('document') || s.includes('biblioteca') || s.includes('pergamum')) return 'file';
    return 'external';
  }
  window.HUB_ICONS = Object.freeze({ svg: hubSvg, brand: ifbaBrandMarkSvg, forItem: svgKeyForItem });

  function compactReportText(value, limit = 520) {
    const clean = String(value || '').replace(/\s+/g, ' ').trim();
    return clean.length > limit ? `${clean.slice(0, limit - 1)}…` : clean;
  }

  function buildIssueReportMessage({ title = '', context = '' } = {}) {
    let extra = {};
    try { extra = window.HUB_REPORT_CONTEXT?.() || {}; } catch {}
    const label = compactReportText(extra.area || title || document.title || extra.context || context || currentAppId() || 'HUB SI', 100);
    const route = `${location.pathname}${location.hash || ''}`;
    const pageContext = label && !route.includes(label) ? `${label} · ${route}` : (route || label);
    const base = `Olá! Encontrei um problema no HUB Arquivos IFBA (página: ${pageContext}): `;
    const details = [
      extra.diagnosticId ? `Diagnóstico: ${compactReportText(extra.diagnosticId, 80)}` : '',
      extra.lastUserMessage ? `Última pergunta: ${compactReportText(extra.lastUserMessage, 180)}` : ''
    ].filter(Boolean);
    return details.length ? `${base}\n\n(${details.join(' | ')})` : base;
  }

  function issueReportHref(options = {}) {
    return `https://wa.me/${ISSUE_REPORT_WHATSAPP}?text=${encodeURIComponent(buildIssueReportMessage(options))}`;
  }

  function setupIssueReportButton(button, options = {}) {
    if (!button || button.dataset.whatsappIssueBound || button.dataset.hubReportReady === '1') return;
    button.dataset.whatsappIssueBound = '1';
    button.dataset.hubReportReady = '1';
    if (button.tagName === 'A') {
      const syncHref = () => { button.href = issueReportHref(options); };
      button.target = '_blank';
      button.rel = 'noopener noreferrer';
      syncHref();
      button.addEventListener('pointerenter', syncHref);
      button.addEventListener('focus', syncHref);
      button.addEventListener('click', syncHref);
    } else {
      button.addEventListener('click', () => {
        const link = document.createElement('a');
        link.href = issueReportHref(options);
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.click();
      });
    }
  }
  const FALLBACK_REGISTRY = Object.freeze(
    /* HUB REGISTRY FALLBACK START */
    {"schemaVersion":2,"version":"2.0.51","hubVersion":"0.3.26","sourceOfTruth":true,"apps":[{"id":"app-assistente-hub","title":"Assistente do HUB","url":"apps/assistente/","category":"Assistente","openMode":"new-tab","emoji":"🤖","icon":"🤖"},{"id":"app-tccs-bsi","title":"TCCs BSI — RI-IFBA","url":"apps/tccs/","category":"Acadêmico","openMode":"new-tab","emoji":"📜","icon":"📜"},{"id":"grade","title":"Montador de Grade BSI","url":"apps/grade/","category":"Matrícula e horários","openMode":"new-tab","emoji":"🗓️","icon":"🗓️"},{"id":"protocolos","title":"Protocolos e Requerimentos","url":"apps/protocolos/","category":"Protocolos e requerimentos","openMode":"new-tab","emoji":"📋","icon":"📋"},{"id":"app-media-final","title":"Média e Prova Final","url":"#media-final","category":"Calculadora e tabela","emoji":"🧮","icon":"🧮"},{"id":"barema","title":"Barema de Atividades Complementares","url":"apps/barema/","category":"Barema","openMode":"new-tab","emoji":"🎓","icon":"🎓"},{"id":"calendario","title":"Calendário Acadêmico 2027","url":"apps/calendario/","category":"Calendário","openMode":"new-tab","emoji":"📅","icon":"📅"},{"id":"fluxogramas","title":"Fluxogramas Curriculares","url":"apps/fluxogramas/","category":"Fluxogramas","openMode":"new-tab","emoji":"🗺️","icon":"🗺️"}],"links":[{"id":"link-protocolo","title":"Protocolo","url":"https://docs.google.com/forms/d/e/1FAIpQLSfLEx2SPGF76TRT7I31dQ8ZR3N8k038rKTqti36rOpWCVjynQ/viewform?pli=1","category":"Formulário","openMode":"new-tab","emoji":"📝","icon":"📝"},{"id":"link-fluxograma-atual","title":"Fluxograma atual","url":"apps/fluxogramas/#sistemas-de-informacao/matriz-2024","category":"Fluxograma","emoji":"🗺️","icon":"🗺️"},{"id":"link-fluxograma-antigo","title":"Fluxograma antigo","url":"apps/fluxogramas/#sistemas-de-informacao/matriz-2017","category":"Fluxograma","emoji":"🗺️","icon":"🗺️"},{"id":"link-quadro-horario-2026-2","title":"Quadro de horários 2027.1","url":"https://ifbaedubr-my.sharepoint.com/:x:/g/personal/rodrigobonfim_ifba_edu_br/cQrc5EAKSjEqTohwO5S8ToSiEgUD14pGiVmOs8YInZq8QwJQdQ?rtime=zEjXM4Bc30g","category":"Planilha","openMode":"new-tab","emoji":"🕒","icon":"🕒"},{"id":"link-calendario-app","title":"Calendário Acadêmico 2027","url":"apps/calendario/","category":"App","openMode":"new-tab","emoji":"📅","icon":"📅"},{"id":"link-calculadora-media-app","title":"Média e Prova Final","url":"#media-final","category":"App","emoji":"🧮","icon":"🧮"},{"id":"link-barema-app","title":"Barema de Atividades Complementares","url":"apps/barema/","category":"App","openMode":"new-tab","emoji":"🎓","icon":"🎓"},{"id":"link-barema-atual-planilha","title":"Planilha do Barema atual — PPC 2024","url":"apps/barema/docs/barema-ppc-2024.xlsx","category":"Planilha","openMode":"new-tab","emoji":"📗","icon":"📗"},{"id":"link-barema-antigo-planilha","title":"Planilha do Barema antigo — matrizes 2010–2017","url":"apps/barema/docs/barema-ppc-2010-2017.xlsx","category":"Planilha","openMode":"new-tab","emoji":"📗","icon":"📗"},{"id":"link-email-coordenacao","title":"E-mail da Coordenação","url":"mailto:csi.vdc@ifba.edu.br","category":"Contato","emoji":"✉️","icon":"✉️"},{"id":"link-instagram-bsi","title":"Instagram do curso: @bsi.vdc","url":"https://www.instagram.com/bsi.vdc/","category":"Rede social","openMode":"new-tab","emoji":"📸","icon":"📸"},{"id":"link-instagram-dasi","title":"Instagram DASI","url":"https://www.instagram.com/dasi.ifba/","category":"Rede social","openMode":"new-tab","emoji":"📸","icon":"📸"},{"id":"link-instagram-btech","title":"Instagram BTECH","url":"https://www.instagram.com/btechjr/","category":"Rede social","openMode":"new-tab","emoji":"📸","icon":"📸"},{"id":"link-instagram-sinistra","title":"Instagram SINISTRA","url":"https://www.instagram.com/sinistraifba/","category":"Rede social","openMode":"new-tab","emoji":"📸","icon":"📸"},{"id":"link-instagram-grupy","title":"Instagram GruPy-VCA","url":"https://www.instagram.com/grupy_vca/","category":"Rede social","openMode":"new-tab","emoji":"🐍","icon":"🐍"},{"id":"link-coletivo-lovelace","title":"Coletivo Lovelace","url":"https://linktr.ee/coletivo.lovelace","category":"Linktree","openMode":"new-tab","emoji":"💻","icon":"💻"},{"id":"link-instagram-enac","title":"Instagram ENAC IFBA","url":"https://www.instagram.com/enac.ifba/","category":"Rede social","openMode":"new-tab","emoji":"📸","icon":"📸"},{"id":"link-caens-estagios","title":"CAENS — Estágios","url":"https://ifbaconquista.blogspot.com/?m=1","category":"Estágios","openMode":"new-tab","emoji":"💼","icon":"💼"},{"id":"link-whatsapp-capne","title":"WhatsApp do CAPNE","url":"https://wa.me/5577998447168","category":"WhatsApp","openMode":"new-tab","emoji":"💬","icon":"💬"},{"id":"link-whatsapp-caens","title":"WhatsApp do CAENS","url":"https://wa.me/5577991318174","category":"WhatsApp","openMode":"new-tab","emoji":"💬","icon":"💬"},{"id":"link-whatsapp-cores","title":"WhatsApp da CORES","url":"https://wa.me/5577999299331","category":"WhatsApp","openMode":"new-tab","emoji":"💬","icon":"💬"},{"id":"link-whatsapp-servicos-sociais","title":"WhatsApp de Serviços Sociais","url":"https://wa.me/5577991318185","category":"WhatsApp","openMode":"new-tab","emoji":"💬","icon":"💬"},{"id":"link-linktree-dasi","title":"Linktree DASI","url":"https://linktr.ee/dasi.ifba","category":"Linktree","openMode":"new-tab","emoji":"🌳","icon":"🌳"},{"id":"link-linktree-btech","title":"Linktree BTECH","url":"https://linktr.ee/btechjr","category":"Linktree","openMode":"new-tab","emoji":"🌳","icon":"🌳"},{"id":"link-linktree-sinistra","title":"LinkMe SINISTRA","url":"https://linkme.bio/Sinistra","category":"Linktree","openMode":"new-tab","emoji":"🌳","icon":"🌳"},{"id":"link-ensalamento-professores","title":"Ensalamento dos Professores","url":"https://app.powerbi.com/view?r=eyJrIjoiN2JhMWNmYjMtOWRiNy00OTFlLTg5ODItMWU1ZWZhYzVhNWFjIiwidCI6IjZmZjM3NGY1LWUzZWItNGM2Zi1iN2I1LTUwOTE2NDA5MzdmOCJ9","category":"Power BI","openMode":"new-tab","emoji":"📊","icon":"📊"},{"id":"link-provas-atividades-passadas","title":"Provas e Atividades Passadas","url":"https://drive.google.com/drive/folders/1WC7rQ6et4OiSq_4eZ9rLbKqGNeUm37dA","category":"Drive","openMode":"new-tab","emoji":"📂","icon":"📂"},{"id":"link-tccs-ri-ifba-vca","title":"TCCs de Vitória da Conquista — RI-IFBA","url":"https://repositorio.ifba.edu.br/jspui/handle/120/114","category":"Acadêmico","openMode":"new-tab","emoji":"📜","icon":"📜"},{"id":"link-pergamum-ifba","title":"Catálogo Pergamum — Biblioteca IFBA","url":"https://biblioteca.ifba.edu.br/biblioteca/index.php","category":"Biblioteca","openMode":"new-tab","emoji":"📚","icon":"📚"},{"id":"link-certificados-eventos","title":"Certificados de Eventos — IFBA VCA","url":"http://certificados.conquista.ifba.edu.br/","category":"Certificados","openMode":"new-tab","emoji":"🏅","icon":"🏅"},{"id":"link-vodebuzu-onibus","title":"Vodebuzu — Ônibus e Integração (PMVC)","url":"https://vodebuzu.pmvc.ba.gov.br/","category":"Transporte","openMode":"new-tab","emoji":"🚌","icon":"🚌"},{"id":"link-manual-calouros-dasi","title":"Manual de Sobrevivência — DASI","url":"https://enchanting-jackfruit-c87.notion.site/Manual-de-sobreviv-ncia-universit-ria-do-DASI-1ae70489ece280a88192e254a978fad7","category":"Guia","openMode":"new-tab","emoji":"🧭","icon":"🧭"}],"externalLinks":[{"id":"portal","title":"Portal","url":"https://portal.ifba.edu.br/conquista","emoji":"🏫","icon":"🏫"},{"id":"suap","title":"SUAP","url":"https://suap.ifba.edu.br","emoji":"🔐","icon":"🔐"}]}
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
  const linkTargetAttrs = (item = {}, href = '') => {
    const raw = String(item.url || item.href || '').trim();
    if (raw.startsWith('#')) return '';
    const newTab = item.openMode === 'new-tab' || item.target === '_blank' || item.newTab === true || isExternal(href);
    return newTab ? ' target="_blank" rel="noopener noreferrer"' : '';
  };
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

  let registry = FALLBACK_REGISTRY;
  let width = 276;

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
          <form id="sidebarSearchForm" class="sidebar-search-form" role="search" aria-label="Buscar no HUB"><button id="sidebarSearchButton" class="sidebar-search-submit" type="submit" aria-label="Buscar" title="Buscar">${hubSvg('search', 15)}</button><input id="sidebarSearchInput" type="search" autocomplete="off" placeholder="Buscar no HUB..." aria-label="Buscar documentos, apps, links e contatos"></form>
          <div id="hubNetworkStatus" class="hub-network-status" role="status" aria-live="polite" hidden></div>
        </div>
        <nav class="sidebar-nav" aria-label="Navegação principal">
          <a href="${escapeHtml(rootHref('index.html#inicio'))}"><span class="nav-icon" data-nav-icon aria-hidden="true">${hubSvg('home', 15)}</span><span class="sidebar-label">Início</span></a>
          <a href="${escapeHtml(rootHref('index.html#acervo'))}"><span class="nav-icon" data-nav-icon aria-hidden="true">${hubSvg('folder', 15)}</span><span class="sidebar-label">Acervo</span></a>
          <div class="sidebar-menu-group" data-sidebar-group="apps"><div class="sidebar-menu-row"><a id="appsSectionLink" class="sidebar-menu-link" href="${escapeHtml(rootHref('index.html#apps'))}"><span class="nav-icon" data-nav-icon aria-hidden="true">${hubSvg('grid', 15)}</span><span class="sidebar-label">Apps</span></a><button id="appsMenuToggle" class="sidebar-submenu-toggle" type="button" aria-expanded="true" aria-controls="appsMenu" aria-label="Mostrar ou ocultar apps"><span class="sidebar-menu-chevron" aria-hidden="true">${hubSvg('chevDown', 14)}</span></button></div><div id="appsMenu" class="sidebar-submenu sidebar-apps-list" aria-label="Aplicativos"></div></div>
          <div class="sidebar-menu-group sidebar-links-group" data-sidebar-group="links"><div class="sidebar-menu-row"><a id="linksSectionLink" class="sidebar-menu-link" href="${escapeHtml(rootHref('index.html#links'))}"><span class="nav-icon" data-nav-icon aria-hidden="true">${hubSvg('link', 15)}</span><span class="sidebar-label">Links</span></a><button id="linksMenuToggle" class="sidebar-submenu-toggle" type="button" aria-expanded="false" aria-controls="sidebarLinksList" aria-label="Mostrar ou ocultar links"><span class="sidebar-menu-chevron" aria-hidden="true">${hubSvg('chevDown', 14)}</span></button></div><div id="sidebarLinksList" class="sidebar-submenu sidebar-links-list" aria-label="Links externos"></div></div>
          <div class="sidebar-menu-group" data-sidebar-group="favorites"><button id="favoritesMenuToggle" class="sidebar-menu-toggle" type="button" aria-expanded="true" aria-controls="sidebarFavoritesList"><span class="nav-icon" data-nav-icon aria-hidden="true">${hubSvg('star', 15)}</span><span class="sidebar-label">Favoritos</span><span id="sidebarFavoritesCount" class="sidebar-count" aria-label="0 favoritos">0</span><span class="sidebar-menu-chevron" aria-hidden="true">${hubSvg('chevDown', 14)}</span></button><div id="sidebarFavoritesList" class="sidebar-submenu sidebar-favorites-list" aria-live="polite"></div></div>
        </nav>
        <div class="sidebar-bottom"><div class="sidebar-utility-actions"><a id="reportIssueButton" class="reset-preferences" href="${escapeHtml(issueReportHref({ title: document.title, context: currentAppId() || 'hub' }))}" target="_blank" rel="noopener noreferrer" aria-label="Relatar problema" title="Relatar problema"><span class="reset-preferences-icon" aria-hidden="true">${hubSvg('flag', 15)}</span><span class="preference-label">Reportar</span></a><button id="resetPreferencesButton" class="reset-preferences" type="button" aria-label="Restaurar preferências" title="Restaurar preferências"><span class="reset-preferences-icon" aria-hidden="true">${hubSvg('reset', 15)}</span><span class="preference-label">Redefinir</span></button></div><div class="theme-panel"><span class="theme-label">Tema</span><div class="theme-switch" role="group" aria-label="Tema do site"><button type="button" data-theme-choice="auto" aria-label="Tema automático" title="Tema automático">${hubSvg('contrast', 15)}</button><button type="button" data-theme-choice="dark" aria-label="Modo escuro" title="Modo escuro">${hubSvg('moon', 15)}</button><button type="button" data-theme-choice="light" aria-label="Modo claro" title="Modo claro">${hubSvg('sun', 15)}</button></div></div><div id="sidebarExternalLinks" class="sidebar-external-links" aria-label="Sistemas institucionais"></div></div>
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

    // A sidebar compartilhada é a única implementação autorizada. Qualquer shell
    // legado presente no HTML do app é removido antes de montar o componente comum.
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
    const result = DEFAULT_EXTERNAL_LINKS.map(item => ({ ...item, ...(byKind.get(item.id) || {}), id: item.id, emoji: item.emoji }));
    const known = new Set(result.map(item => normalized(item.url)));
    for (const item of configured) if (!externalLinkKind(item) && !known.has(normalized(item.url))) result.push(item);
    return result;
  }

  function renderApps() {
    const box = document.getElementById('appsMenu');
    if (!box) return;
    const current = currentAppId();
    const apps = (Array.isArray(registry.apps) ? registry.apps : []).filter(item => !isObsoleteApp(item));
    box.innerHTML = apps.map(item => {
      const href = rootHref(item.url);
      const active = item.id === current;
      return `<a class="${active ? 'active' : ''}" href="${escapeHtml(href)}"${linkTargetAttrs(item, href)}><span class="sidebar-sub-icon" data-nav-icon aria-hidden="true">${hubSvg(svgKeyForItem(item), 14)}</span><span class="sidebar-label">${escapeHtml(item.title || 'App')}</span></a>`;
    }).join('');
  }

  function renderLinks() {
    const box = document.getElementById('sidebarLinksList');
    if (!box) return;
    const items = registry.links || [];
    box.innerHTML = items.length ? items.map(item => {
      const href = rootHref(item.url);
      return `<a href="${escapeHtml(href)}"${linkTargetAttrs(item, href)}><span class="sidebar-sub-icon" data-nav-icon aria-hidden="true">${hubSvg(svgKeyForItem(item), 14)}</span><span class="sidebar-label">${escapeHtml(item.title || 'Link')}</span></a>`;
    }).join('') : '<p class="sidebar-empty">Nenhum atalho cadastrado.</p>';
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
    box.innerHTML = items.length ? items.slice(0, 30).map(item => {
      const fallbackAssistant = item.kind === 'answer' && item.messageId ? `apps/assistente/?favorite=${encodeURIComponent(item.messageId)}` : '';
      const href = rootHref(item.url || fallbackAssistant);
      const iconSvg = hubSvg(svgKeyForItem(item), 14);
      const content = href
        ? `<a href="${escapeHtml(href)}"${linkTargetAttrs(item, href)}><span class="sidebar-sub-icon" data-nav-icon aria-hidden="true">${iconSvg}</span><span class="sidebar-label">${escapeHtml(item.title || 'Favorito')}</span></a>`
        : `<span class="sidebar-favorite-static"><span class="sidebar-sub-icon" data-nav-icon aria-hidden="true">${iconSvg}</span><span class="sidebar-label">${escapeHtml(item.title || 'Favorito')}</span></span>`;
      return `<div class="sidebar-favorite-row">${content}<button class="sidebar-favorite-remove" type="button" data-remove-favorite="${escapeHtml(item.id || '')}" aria-label="Remover favorito">×</button></div>`;
    }).join('') : '<p class="sidebar-empty">Nenhum favorito salvo.</p>';
  }

  function renderExternalLinks() {
    const box = document.getElementById('sidebarExternalLinks');
    if (!box) return;
    box.innerHTML = mergedExternalLinks().map(item => `<a class="campus-portal sidebar-external-link" href="${escapeHtml(rootHref(item.url))}" target="_blank" rel="noopener" title="${escapeHtml(item.title || '')}"><span data-nav-icon aria-hidden="true">${hubSvg(svgKeyForItem(item), 15)}</span><span class="sidebar-label">${escapeHtml(item.title || 'Link')}</span></a>`).join('');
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
    width = Math.min(420, Math.max(72, Math.round(Number(value) || 276)));
    document.documentElement.style.setProperty('--sidebar-w', `${width}px`);
    document.body.classList.toggle('sidebar-icons-only', width <= 96);
    document.documentElement.classList.toggle('sidebar-icons-only-preload', width <= 96);
    if (persist) write(PREF.width, String(width));
    return width;
  }

  function bind() {
    if (document.body.dataset.sharedSidebarBound) return;
    document.body.dataset.sharedSidebarBound = '1';
    applyWidth(read(PREF.width, '276'), false);
    document.body.classList.toggle('sidebar-collapsed', read(PREF.collapsed, '0') === '1');
    setGroup('appsMenuToggle', 'appsMenu', PREF.apps, true);
    setGroup('linksMenuToggle', 'sidebarLinksList', PREF.links, false);
    setGroup('favoritesMenuToggle', 'sidebarFavoritesList', PREF.favorites, true);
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
        // O foco síncrono torna a abertura acessível imediatamente; o RAF é só
        // um retry para browsers que recalculam a visibilidade após aplicar o drawer.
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
    // Apps legados podem gravar hubFavoritesV2 diretamente sem disparar evento.
    // Reconciliamos após cliques para manter a sidebar consistente na mesma aba.
    document.addEventListener('click', () => setTimeout(renderFavorites, 0), { passive:true });

    const resize = document.getElementById('sidebarResizeHandle');
    if (resize) {
      let dragging = false;
      resize.addEventListener('pointerdown', event => { if (matchMedia('(max-width:920px)').matches) return; dragging = true; resize.setPointerCapture(event.pointerId); document.body.classList.add('sidebar-resizing'); event.preventDefault(); });
      resize.addEventListener('pointermove', event => { if (dragging) applyWidth(event.clientX, false); });
      const finish = event => { if (!dragging) return; dragging = false; document.body.classList.remove('sidebar-resizing'); write(PREF.width, String(width)); try { resize.releasePointerCapture(event.pointerId); } catch {} };
      resize.addEventListener('pointerup', finish);
      resize.addEventListener('pointercancel', finish);
      resize.addEventListener('dblclick', () => applyWidth(276, true));
      resize.addEventListener('keydown', event => { if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return; event.preventDefault(); if (event.key === 'Home') applyWidth(72, true); else if (event.key === 'End') applyWidth(420, true); else applyWidth(width + (event.key === 'ArrowRight' ? 10 : -10), true); });
    }

    matchMedia('(prefers-color-scheme: light)').addEventListener?.('change', () => { if (read(PREF.theme, 'auto') === 'auto') applyTheme('auto'); });
    window.addEventListener('storage', event => { if (event.key === PREF.theme) applyTheme(event.newValue || 'auto'); if (event.key === PREF.favoritesData) renderFavorites(); if (event.key === PREF.width) applyWidth(event.newValue || 276, false); });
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
    try {
      const response = await fetch(registryUrl, { cache: 'no-store' });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const parsed = await response.json();
      if (parsed && Array.isArray(parsed.apps)) registry = parsed;
    } catch (error) {
      console.warn('Registro compartilhado da sidebar indisponível:', error);
    }
    refresh();
  }

  function init() {
    ensureMount();
    bind();
    refresh();
    loadRegistry();
  }

  window.HUB_SHARED_SIDEBAR = { active: true, refresh, rootUrl: rootUrl.href };
  window.HUB_SHARED_SIDEBAR_ACTIVE = true;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
