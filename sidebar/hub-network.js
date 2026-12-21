(() => {
  'use strict';

  if (window.HUB_NETWORK?.active) return;
  const scriptUrl = new URL(document.currentScript?.src || 'sidebar/hub-network.js', location.href);
  const rootUrl = new URL('../', scriptUrl);
  const offlineUrl = new URL('../apps/assistente/offline-data.json', scriptUrl);
  const UPDATED_KEY = 'hubOfflineContentUpdatedAtV1';
  const CHECKED_AT_KEY = 'hubOfflineContentCheckedAtV1';
  const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;
  let updatedAt = '';
  let previousOnline = navigator.onLine !== false;
  let bannerDismissed = false;
  let toastTimer = 0;

  function readStore(key) {
    try { return localStorage.getItem(key) || ''; } catch { return ''; }
  }
  function saveStore(key, value) {
    try { localStorage.setItem(key, String(value)); } catch {}
  }
  function saveUpdated(value) {
    updatedAt = String(value || '').trim();
    if (!updatedAt) return;
    saveStore(UPDATED_KEY, updatedAt);
    saveStore(CHECKED_AT_KEY, String(Date.now()));
  }
  function displayDate(value) {
    const raw = String(value || '').trim();
    if (!raw) return '';
    if (/^\d{2}\/\d{2}\/\d{4}$/u.test(raw)) return raw.slice(0, 5);
    const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})/u);
    return match ? `${match[3]}/${match[2]}` : raw.slice(0, 10);
  }
  function connectionInfo() {
    const connection = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    const effectiveType = String(connection?.effectiveType || '');
    const downlink = Number(connection?.downlink || 0);
    const rtt = Number(connection?.rtt || 0);
    const slow = ['slow-2g', '2g'].includes(effectiveType) || (downlink > 0 && downlink < 1) || rtt >= 800;
    return { connection, effectiveType, downlink, rtt, slow };
  }
  function ensureToast() {
    let toast = document.getElementById('hubNetworkToast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'hubNetworkToast';
      toast.className = 'hub-network-toast';
      toast.hidden = true;
      toast.setAttribute('role', 'status');
      toast.setAttribute('aria-live', 'polite');
      document.body.append(toast);
    }
    return toast;
  }
  function showToast(text, tone = 'online', duration = 3800) {
    const toast = ensureToast();
    toast.dataset.tone = tone;
    toast.textContent = text;
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toast.hidden = true; }, duration);
  }
  function statusText() {
    const online = navigator.onLine !== false;
    if (!online) {
      const date = displayDate(updatedAt || readStore(UPDATED_KEY));
      return { visible: true, state: 'offline', text: date ? `Offline · Conteúdo salvo até ${date}` : 'Offline · Conteúdo local disponível' };
    }
    const info = connectionInfo();
    if (info.slow) return { visible: true, state: 'slow', text: 'Conexão lenta · Conteúdo local disponível' };
    return { visible: false, state: 'online', text: 'Online' };
  }
  function ensureOfflineBanner() {
    let bar = document.getElementById('hubOfflineBanner');
    if (bar) return bar;
    bar = document.createElement('div');
    bar.id = 'hubOfflineBanner';
    bar.className = 'hub-offline-banner';
    bar.setAttribute('role', 'status');
    bar.setAttribute('aria-live', 'polite');
    bar.hidden = true;
    bar.innerHTML =
      '<div class="hub-offline-banner-copy">' +
      '<strong>Modo offline</strong>' +
      '<span>Busca local, Assistente offline, Grade, Calendário, Barema, Fluxograma, Protocolos e Média continuam funcionando.</span>' +
      '</div>' +
      '<div class="hub-offline-banner-actions">' +
      '<button type="button" class="hub-button hub-button--primary hub-button--sm" data-launch-runner>Jogar offline</button>' +
      '<button type="button" class="hub-offline-banner-close" aria-label="Ocultar aviso offline">×</button>' +
      '</div>';
    bar.querySelector('[data-launch-runner]')?.addEventListener('click', () => launchRunner());
    bar.querySelector('.hub-offline-banner-close')?.addEventListener('click', () => {
      bannerDismissed = true;
      bar.hidden = true;
    });
    document.body.prepend(bar);
    return bar;
  }
  function launchRunner(options = {}) {
    if (window.HUB_RUNNER?.open) {
      window.HUB_RUNNER.open(options);
      return Promise.resolve();
    }
    const runnerUrl = window.HUB_URLS?.resolve
      ? window.HUB_URLS.resolve('js/offline-runner.js')
      : new URL('js/offline-runner.js', rootUrl).href;
    return new Promise((resolve, reject) => {
      const existing = document.querySelector('script[data-hub-runner]');
      if (existing) {
        if (existing.dataset.loaded === '1' || window.HUB_RUNNER?.open) {
          window.HUB_RUNNER?.open?.(options);
          resolve();
          return;
        }
        existing.addEventListener('load', () => { window.HUB_RUNNER?.open?.(options); resolve(); }, { once: true });
        return;
      }
      const script = document.createElement('script');
      script.src = runnerUrl;
      script.defer = true;
      script.dataset.hubRunner = '1';
      script.onload = () => { script.dataset.loaded = '1'; window.HUB_RUNNER?.open?.(options); resolve(); };
      script.onerror = err => {
        showToast('Não foi possível abrir o jogo offline agora.', 'offline', 3400);
        reject(err);
      };
      document.head.appendChild(script);
    });
  }
  function render() {
    const status = statusText();
    for (const id of ['hubNetworkStatus', 'hubMobileNetworkStatus']) {
      const element = document.getElementById(id);
      if (!element) continue;
      element.hidden = !status.visible;
      element.dataset.state = status.state;
      element.textContent = status.text;
    }
    document.documentElement.dataset.hubNetwork = status.state;
    const onOfflinePage = /\/offline\.html$/i.test(location.pathname);
    if (!onOfflinePage) {
      if (status.state === 'offline' && !bannerDismissed) {
        ensureOfflineBanner().hidden = false;
      } else {
        const bar = document.getElementById('hubOfflineBanner');
        if (bar) bar.hidden = true;
      }
    }
  }
  async function refreshContentStamp({ announce = false, force = false } = {}) {
    if (navigator.onLine === false) { render(); return; }
    const lastChecked = Number(readStore(CHECKED_AT_KEY) || 0);
    if (!force && lastChecked > 0 && Date.now() - lastChecked < CHECK_INTERVAL_MS && readStore(UPDATED_KEY)) {
      render();
      return;
    }
    try {
      const response = await fetch(offlineUrl, { cache: 'default' });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      if (data?.updatedAt) saveUpdated(data.updatedAt);
      else saveStore(CHECKED_AT_KEY, String(Date.now()));
      if (announce) showToast('HUB atualizado', 'online');
    } catch {
      // Falhar ao consultar a versão não muda a detecção física da conexão.
    }
    render();
  }
  function onOnline() {
    const wasOffline = previousOnline === false;
    previousOnline = true;
    bannerDismissed = false;
    render();
    if (wasOffline) showToast('Conexão restabelecida · HUB online', 'online', 3600);
    refreshContentStamp({ announce: false, force: wasOffline });
  }
  function onOffline() {
    previousOnline = false;
    bannerDismissed = false;
    render();
    const date = displayDate(updatedAt || readStore(UPDATED_KEY));
    showToast(date ? `Offline · Conteúdo salvo até ${date}` : 'Offline · Conteúdo local disponível', 'offline', 5000);
  }
  function bindOfflineLinkGuard() {
    document.addEventListener('click', event => {
      if (navigator.onLine !== false) return;
      const anchor = event.target?.closest?.('a[href]');
      if (!anchor) return;
      const rawHref = anchor.getAttribute('href') || '';
      if (!rawHref || rawHref.startsWith('#') || rawHref.startsWith('mailto:') || rawHref.startsWith('tel:') || rawHref.startsWith('javascript:')) return;
      let targetUrl;
      try { targetUrl = new URL(anchor.href, location.href); } catch { return; }
      if (!/^https?:$/i.test(targetUrl.protocol)) return;

      // External links cannot open offline: show clean inline notice instead of a dead tab.
      if (targetUrl.origin !== location.origin) {
        event.preventDefault();
        showToast('Link externo indisponível sem internet. Os apps e documentos salvos do HUB continuam funcionando.', 'offline', 4600);
        return;
      }

      // Local PDFs / document-viewer links: allow if already cached, otherwise warn cleanly.
      const isDoc = /\.pdf(?:$|\?)/i.test(targetUrl.pathname) || /document-viewer\.html$/i.test(targetUrl.pathname);
      if (!isDoc || typeof caches === 'undefined') return;
      const pdfParam = targetUrl.searchParams.get('file');
      const checkUrl = pdfParam ? new URL(pdfParam, rootUrl).href : targetUrl.href;
      event.preventDefault();
      caches.match(checkUrl, { ignoreSearch: true }).then(match => {
        if (match) {
          if (anchor.target === '_blank') window.open(targetUrl.href, '_blank', 'noopener');
          else location.href = targetUrl.href;
        } else {
          showToast('Documento ainda não salvo offline. Abra-o uma vez com internet para leitura sem conexão.', 'offline', 4800);
        }
      }).catch(() => {
        showToast('Documento indisponível sem internet no momento.', 'offline', 4200);
      });
    }, true);
  }
  function bindConnection() {
    const connection = connectionInfo().connection;
    connection?.addEventListener?.('change', render);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    document.addEventListener('hub:sidebar-ready', render);
    bindOfflineLinkGuard();
  }
  function init() {
    updatedAt = readStore(UPDATED_KEY);
    bindConnection();
    render();
    const idleRefresh = () => refreshContentStamp({ announce: false, force: false });
    if ('requestIdleCallback' in window) requestIdleCallback(idleRefresh, { timeout: 4000 });
    else setTimeout(idleRefresh, 2500);
  }

  window.HUB_NETWORK = Object.freeze({ active: true, render, refreshContentStamp, statusText, showToast, launchRunner });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
