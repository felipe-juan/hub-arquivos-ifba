(() => {
  'use strict';

  const CONFIG = window.HUB_ASSISTANT_CONFIG || {};
  const FRONTEND_RELEASE = '2.0.51-ux-offline-history-v2';
  const STORAGE_KEY = 'hubAssistantStateV1';
  const SETTINGS_KEY = 'hubAssistantSettingsV1';
  const FAVORITES_KEY = 'hubFavoritesV2';
  const POPULAR_CACHE_KEY = 'hubAssistantPopularCacheV1';
  const DB_NAME = 'hubAssistantHistoryV1';
  const DB_VERSION = 3;
  const DB_STORE = 'state';
  const DB_CONVERSATIONS = 'conversations';
  const DB_MESSAGES = 'messages';
  const $ = id => document.getElementById(id);

  const POPULAR_WINDOW_KEYS = ['24h', '7d', '30d'];
  const POPULAR_LEGACY_TO_WINDOW = { today: '24h', '24h': '24h', week: '7d', '7d': '7d', month: '30d', '30d': '30d' };
  const POPULAR_WINDOW_META = {
    '24h': { heading: 'Últimas 24h', short: '24h', empty: 'Sem consultas registradas nas últimas 24h' },
    '7d': { heading: 'Últimos 7 dias', short: '7 dias', empty: 'Sem consultas registradas nos últimos 7 dias' },
    '30d': { heading: 'Últimos 30 dias', short: '30 dias', empty: 'Sem consultas registradas nos últimos 30 dias' }
  };

  function normalizePopularWindowKey(raw) {
    return POPULAR_LEGACY_TO_WINDOW[String(raw || '').trim().toLowerCase()] || '24h';
  }

  function sanitizePopularList(items, limit = 5) {
    if (!Array.isArray(items)) return [];
    return items
      .filter(item => item && typeof item === 'object' && String(item.subject || item.prompt || '').trim())
      .map(item => ({
        subject: String(item.subject || item.title || item.prompt || '').trim(),
        prompt: String(item.prompt || item.subject || item.title || '').trim(),
        count: Math.max(1, Number(item.count || 0) || 1)
      }))
      .slice(0, limit);
  }

  function normalizePopularWindows(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    return {
      '24h': sanitizePopularList(src['24h'] || src.today?.items || src.today),
      '7d': sanitizePopularList(src['7d'] || src.week?.items || src.week),
      '30d': sanitizePopularList(src['30d'] || src.month?.items || src.month)
    };
  }

  function hasAnyPopularItems(windows) {
    return POPULAR_WINDOW_KEYS.some(key => Array.isArray(windows?.[key]) && windows[key].length > 0);
  }

  function pickDefaultPopularWindow(windows, preferred = '24h') {
    const clean = normalizePopularWindowKey(preferred);
    if (Array.isArray(windows?.[clean]) && windows[clean].length > 0) return clean;
    for (const key of POPULAR_WINDOW_KEYS) {
      if (Array.isArray(windows?.[key]) && windows[key].length > 0) return key;
    }
    return clean;
  }

  function loadPopularCache() {
    try {
      const value = JSON.parse(localStorage.getItem(POPULAR_CACHE_KEY) || '{}');
      return value && typeof value === 'object' ? value : {};
    } catch { return {}; }
  }

  function savePopularCache(cache) {
    try { localStorage.setItem(POPULAR_CACHE_KEY, JSON.stringify(cache || {})); } catch {}
  }

  const storedPopularPeriod = (() => { try { return localStorage.getItem('hubPopularPeriodV1'); } catch { return null; } })();
  const initialPopularCache = loadPopularCache();
  const initialPopularWindows = normalizePopularWindows(initialPopularCache?.windows || initialPopularCache);
  const initialPopularPeriod = pickDefaultPopularWindow(initialPopularWindows, storedPopularPeriod || '24h');
  const initialPopularItems = initialPopularWindows[initialPopularPeriod] || [];
  const state = {
    conversation: null,
    conversations: [],
    currentId: '',
    view: 'home',
    sending: false,
    activeRequest: null,
    requestSerial: 0,
    localSyncQueue: Promise.resolve(),
    settings: loadSettings(),
    favorites: loadFavorites(),
    popularQuestions: initialPopularItems,
    popularWindows: initialPopularWindows,
    popularPeriod: initialPopularPeriod,
    popularUserSelected: false,
    popularLoaded: hasAnyPopularItems(initialPopularWindows),
    popularCache: initialPopularCache,
    popularStale: hasAnyPopularItems(initialPopularWindows),
    offlineCatalog: null,
    offlineAcademic: null,
    historyQuery: '',
    dialogState: null,
    toastTimer: 0,
    renderLimit: 80,
    messageFingerprints: new Map(),
    editingMessageId: '',
    feedbackMenuMessageId: '',
    feedbackDraft: { reason: '', note: '' },
    connectionStatus: navigator.onLine === false ? 'offline' : 'checking',
    healthSerial: 0,
    historyDrawerOpen: false,
    offline: navigator.onLine === false
  };
  const historyStore = {
    dbPromise: null,
    queue: Promise.resolve(),
    persistTimer: 0,
    pendingState: null,
    draftTimer: 0,
    pendingDraft: '',
    structuredReady: false
  };
  const composerGuard = {
    area: null,
    workspace: null,
    observer: null,
    resizeObserver: null
  };

  function uuid() {
    return globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  }

  function openHistoryDatabase() {
    if (!('indexedDB' in globalThis)) return Promise.resolve(null);
    if (historyStore.dbPromise) return historyStore.dbPromise;
    historyStore.dbPromise = new Promise(resolve => {
      let request;
      let settled = false;
      const finish = value => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (!value) historyStore.dbPromise = null;
        resolve(value || null);
      };
      const timer = setTimeout(() => finish(null), 1800);
      try { request = indexedDB.open(DB_NAME, DB_VERSION); } catch { finish(null); return; }
      request.onupgradeneeded = () => {
        const database = request.result;
        if (!database.objectStoreNames.contains(DB_STORE)) database.createObjectStore(DB_STORE);
        if (!database.objectStoreNames.contains(DB_CONVERSATIONS)) database.createObjectStore(DB_CONVERSATIONS, { keyPath:'id' });
        if (!database.objectStoreNames.contains(DB_MESSAGES)) {
          const messages = database.createObjectStore(DB_MESSAGES, { keyPath:'id' });
          messages.createIndex('conversationId', 'conversationId', { unique:false });
        } else {
          const messages = request.transaction.objectStore(DB_MESSAGES);
          if (!messages.indexNames.contains('conversationId')) messages.createIndex('conversationId', 'conversationId', { unique:false });
        }
      };
      request.onsuccess = () => {
        const database = request.result;
        database.onversionchange = () => { try { database.close(); } catch {} historyStore.dbPromise = null; };
        finish(database);
      };
      request.onerror = () => finish(null);
      request.onblocked = () => finish(null);
    });
    return historyStore.dbPromise;
  }

  async function databaseGet(key) {
    const database = await openHistoryDatabase();
    if (!database) return null;
    return new Promise(resolve => {
      try {
        const transaction = database.transaction(DB_STORE, 'readonly');
        const request = transaction.objectStore(DB_STORE).get(key);
        request.onsuccess = () => resolve(request.result ?? null);
        request.onerror = () => resolve(null);
        transaction.onabort = () => resolve(null);
      } catch { resolve(null); }
    });
  }

  function enqueueDatabaseWrite(operation, fallback) {
    historyStore.queue = historyStore.queue.then(async () => {
      const database = await openHistoryDatabase();
      if (!database) { fallback?.(); return; }
      await new Promise((resolve, reject) => {
        try {
          const transaction = database.transaction(DB_STORE, 'readwrite');
          operation(transaction.objectStore(DB_STORE));
          transaction.oncomplete = resolve;
          transaction.onerror = () => reject(transaction.error || new Error('Falha ao gravar no IndexedDB'));
          transaction.onabort = () => reject(transaction.error || new Error('Gravação IndexedDB abortada'));
        } catch (error) { reject(error); }
      });
    }).catch(() => fallback?.());
    return historyStore.queue;
  }

  async function databaseGetAll(storeName) {
    const database = await openHistoryDatabase();
    if (!database || !database.objectStoreNames.contains(storeName)) return [];
    return new Promise(resolve => {
      try {
        const transaction = database.transaction(storeName, 'readonly');
        const request = transaction.objectStore(storeName).getAll();
        request.onsuccess = () => resolve(Array.isArray(request.result) ? request.result : []);
        request.onerror = () => resolve([]);
        transaction.onabort = () => resolve([]);
      } catch { resolve([]); }
    });
  }

  async function loadStructuredState() {
    const database = await openHistoryDatabase();
    if (!database || !database.objectStoreNames.contains(DB_CONVERSATIONS) || !database.objectStoreNames.contains(DB_MESSAGES)) return null;
    const [meta, conversations, messages] = await Promise.all([
      databaseGet('main-v3'), databaseGetAll(DB_CONVERSATIONS), databaseGetAll(DB_MESSAGES)
    ]);
    if (!conversations.length) return null;
    const byConversation = new Map();
    for (const message of messages) {
      const id = String(message?.conversationId || '');
      if (!id) continue;
      if (!byConversation.has(id)) byConversation.set(id, []);
      byConversation.get(id).push({ ...message });
    }
    for (const list of byConversation.values()) list.sort((a,b) => Number(a.createdAt || 0) - Number(b.createdAt || 0));
    historyStore.structuredReady = true;
    return {
      currentId:String(meta?.currentId || ''),
      view:meta?.view === 'home' ? 'home' : 'conversation',
      conversations:conversations.map(item => ({ ...item, messages:byConversation.get(String(item.id || '')) || [] }))
    };
  }

  function readLocalStorageState() {
    try {
      if (window.HUB_STORAGE?.getJson) {
        const val = window.HUB_STORAGE.getJson(STORAGE_KEY, null);
        return val && typeof val === 'object' ? val : null;
      }
      const raw = localStorage.getItem(STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : null;
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch { return null; }
  }

  function writeLocalStorageState(payload) {
    try {
      const compact = {
        schemaVersion: 3,
        currentId: String(payload?.currentId || ''),
        view: payload?.view === 'home' ? 'home' : 'conversation',
        conversations: (Array.isArray(payload?.conversations) ? payload.conversations : []).slice(0, MAX_CONVERSATIONS)
      };
      if (window.HUB_STORAGE?.setJson) window.HUB_STORAGE.setJson(STORAGE_KEY, compact);
      else localStorage.setItem(STORAGE_KEY, JSON.stringify(compact));
    } catch {}
  }

  function mergeConversationLists(...lists) {
    const byId = new Map();
    for (const list of lists) {
      for (const raw of Array.isArray(list) ? list : []) {
        if (!raw || typeof raw !== 'object') continue;
        const item = normalizeConversation(raw);
        const existing = byId.get(item.id);
        if (!existing) {
          byId.set(item.id, item);
          continue;
        }
        if (item.updatedAt > existing.updatedAt || (item.updatedAt === existing.updatedAt && item.messages.length > existing.messages.length)) {
          byId.set(item.id, item);
        }
      }
    }
    return [...byId.values()];
  }

  async function loadSavedState() {
    const [structured, legacyDb] = await Promise.all([loadStructuredState(), databaseGet('main')]);
    const localSnapshot = readLocalStorageState();
    if (structured) {
      const merged = localSnapshot?.schemaVersion >= 3
        ? mergeConversationLists(structured.conversations, localSnapshot.conversations)
        : structured.conversations;
      return {
        currentId: String(structured.currentId || localSnapshot?.currentId || ''),
        view: structured.view || localSnapshot?.view || '',
        conversations: merged
      };
    }
    if (localSnapshot?.schemaVersion >= 3) {
      return {
        currentId: String(localSnapshot.currentId || ''),
        view: localSnapshot.view || '',
        conversations: mergeConversationLists(localSnapshot.conversations)
      };
    }
    const primary = legacyDb || localSnapshot || {};
    const merged = mergeConversationLists(
      legacyDb?.conversations,
      legacyDb?.conversation ? [legacyDb.conversation] : [],
      localSnapshot?.conversations,
      localSnapshot?.conversation ? [localSnapshot.conversation] : []
    );
    return {
      currentId: String(primary?.currentId || primary?.conversation?.id || ''),
      view: primary?.view || '',
      conversations: merged
    };
  }

  async function loadDraft() {
    const saved = await databaseGet('draft');
    if (typeof saved === 'string') return saved;
    try { return localStorage.getItem(`${STORAGE_KEY}:draft`) || ''; } catch { return ''; }
  }

  function conversationMetadata(conversation = {}) {
    const { messages, ...metadata } = conversation;
    return metadata;
  }

  function persistStructuredState(payload) {
    historyStore.queue = historyStore.queue.then(async () => {
      const database = await openHistoryDatabase();
      if (!database) throw new Error('IndexedDB indisponível');
      await new Promise((resolve, reject) => {
        try {
          const transaction = database.transaction([DB_STORE, DB_CONVERSATIONS, DB_MESSAGES], 'readwrite');
          const stateStore = transaction.objectStore(DB_STORE);
          const conversationStore = transaction.objectStore(DB_CONVERSATIONS);
          const messageStore = transaction.objectStore(DB_MESSAGES);
          stateStore.put({ currentId:String(payload.currentId || ''), view:payload.view === 'home' ? 'home' : 'conversation' }, 'main-v3');
          try { stateStore.delete('main'); } catch {}
          const conversations = Array.isArray(payload.conversations) ? payload.conversations : [];
          const keepConversationIds = new Set(conversations.map(item => String(item.id || '')).filter(Boolean));
          for (const conversation of conversations) conversationStore.put(conversationMetadata(conversation));
          const staleConversationCursor = conversationStore.openCursor();
          staleConversationCursor.onsuccess = event => {
            const cursor = event.target.result;
            if (!cursor) return;
            if (!keepConversationIds.has(String(cursor.key || ''))) cursor.delete();
            cursor.continue();
          };
          const staleMessageCursor = messageStore.openCursor();
          staleMessageCursor.onsuccess = event => {
            const cursor = event.target.result;
            if (!cursor) return;
            if (!keepConversationIds.has(String(cursor.value?.conversationId || ''))) cursor.delete();
            cursor.continue();
          };
          for (const conversation of conversations) {
            const keep = new Set((conversation.messages || []).map(message => String(message.id || '')));
            let cursorRequest = null;
            try { cursorRequest = messageStore.index('conversationId').openCursor(IDBKeyRange.only(conversation.id)); } catch {}
            if (cursorRequest) cursorRequest.onsuccess = event => {
              const cursor = event.target.result;
              if (!cursor) return;
              if (!keep.has(String(cursor.value?.id || ''))) cursor.delete();
              cursor.continue();
            };
            for (const message of conversation.messages || []) messageStore.put({ ...message, conversationId:conversation.id });
          }
          transaction.oncomplete = () => { historyStore.structuredReady = true; resolve(); };
          transaction.onerror = () => reject(transaction.error || new Error('Falha ao persistir histórico'));
          transaction.onabort = () => reject(transaction.error || new Error('Persistência de histórico abortada'));
        } catch (error) { reject(error); }
      });
    }).catch(() => {
      writeLocalStorageState(payload);
    });
    return historyStore.queue;
  }

  function persistSavedState(value, { immediate = false } = {}) {
    writeLocalStorageState(value);
    historyStore.pendingState = value;
    clearTimeout(historyStore.persistTimer);
    const flush = () => {
      const payload = historyStore.pendingState;
      historyStore.pendingState = null;
      if (!payload) return historyStore.queue;
      return persistStructuredState(payload);
    };
    if (immediate) return flush();
    historyStore.persistTimer = setTimeout(flush, 120);
    return historyStore.queue;
  }

  function persistDraft(value, { immediate = false } = {}) {
    historyStore.pendingDraft = String(value || '').slice(0, 3000);
    clearTimeout(historyStore.draftTimer);
    const flush = () => {
      const payload = historyStore.pendingDraft;
      return enqueueDatabaseWrite(store => store.put(payload, 'draft'), () => {
        try { localStorage.setItem(`${STORAGE_KEY}:draft`, payload); } catch {}
      });
    };
    if (immediate) return flush();
    historyStore.draftTimer = setTimeout(flush, 160);
    return historyStore.queue;
  }

  async function deleteConversationPersistence(conversationId) {
    const database = await openHistoryDatabase();
    if (!database || !conversationId) return;
    await new Promise(resolve => {
      try {
        const transaction = database.transaction([DB_CONVERSATIONS, DB_MESSAGES], 'readwrite');
        transaction.objectStore(DB_CONVERSATIONS).delete(conversationId);
        const messageStore = transaction.objectStore(DB_MESSAGES);
        const cursorRequest = messageStore.index('conversationId').openCursor(IDBKeyRange.only(conversationId));
        cursorRequest.onsuccess = event => { const cursor = event.target.result; if (!cursor) return; cursor.delete(); cursor.continue(); };
        transaction.oncomplete = resolve; transaction.onerror = resolve; transaction.onabort = resolve;
      } catch { resolve(); }
    });
  }

  async function clearSavedState() {
    clearTimeout(historyStore.persistTimer);
    clearTimeout(historyStore.draftTimer);
    historyStore.pendingState = null;
    historyStore.pendingDraft = '';
    const database = await openHistoryDatabase();
    if (database) {
      await new Promise(resolve => {
        try {
          const transaction = database.transaction([DB_STORE, DB_CONVERSATIONS, DB_MESSAGES], 'readwrite');
          transaction.objectStore(DB_STORE).clear();
          transaction.objectStore(DB_CONVERSATIONS).clear();
          transaction.objectStore(DB_MESSAGES).clear();
          transaction.oncomplete = resolve; transaction.onerror = resolve; transaction.onabort = resolve;
        } catch { resolve(); }
      });
    }
    historyStore.structuredReady = false;
    try { localStorage.removeItem(STORAGE_KEY); localStorage.removeItem(`${STORAGE_KEY}:draft`); } catch {}
  }

  function defaultSettings() {
    return { senderName: 'Estudante', anonymousMode:false };
  }

  function loadSettings() {
    try {
      const stored = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}');
      return { ...defaultSettings(), senderName: String(stored.senderName || 'Estudante').slice(0, 80), anonymousMode:Boolean(stored.anonymousMode ?? stored.testMode) };
    } catch { return defaultSettings(); }
  }

  function saveSettings() {
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(state.settings)); } catch {}
  }

  function syncAnonymousModeUi() {
    const button = $('anonymousModeToggle');
    if (!button) return;
    const active = Boolean(state.settings.anonymousMode);
    button.classList.toggle('selected', active);
    button.setAttribute('aria-pressed', String(active));
    button.setAttribute('aria-label', active ? 'Desativar modo anônimo neste dispositivo' : 'Ativar modo anônimo neste dispositivo');
    button.title = active
      ? 'Modo anônimo ativo: suas perguntas não entram em Mais perguntadas'
      : 'Modo anônimo: não incluir suas perguntas nas estatísticas públicas';
  }

  function toggleAnonymousMode() {
    state.settings.anonymousMode = !state.settings.anonymousMode;
    saveSettings();
    syncAnonymousModeUi();
    showToast(state.settings.anonymousMode
      ? 'Modo anônimo ativado: suas perguntas não entrarão em Mais perguntadas'
      : 'Modo anônimo desativado: suas próximas perguntas poderão contribuir para Mais perguntadas');
  }

  function telemetryPayload(payload = {}) {
    return state.settings.anonymousMode ? { ...payload, telemetryMode:'anonymous' } : payload;
  }

  function loadFavorites() {
    const shared = window.HUB_USER_STATE?.getFavorites?.();
    if (Array.isArray(shared)) return shared.slice(0, 100);
    try {
      const items = JSON.parse(localStorage.getItem(FAVORITES_KEY) || '[]');
      return Array.isArray(items) ? items.filter(Boolean).slice(0, 100) : [];
    } catch { return []; }
  }

  function saveFavorites() {
    if (window.HUB_USER_STATE?.setFavorites) state.favorites = window.HUB_USER_STATE.setFavorites(state.favorites);
    else { try { localStorage.setItem(FAVORITES_KEY, JSON.stringify(state.favorites.slice(0, 100))); } catch {} }
  }

  function isFavoriteMessage(message) {
    return state.favorites.some(item => item.messageId === message.id || (item.serverId && item.serverId === message.serverId));
  }

  function favoriteFromMessage(message) {
    const components = Array.isArray(message.components) ? message.components : [];
    const documentCard = components.find(item => item?.type === 'document');
    const actionCard = components.find(item => item?.type === 'hub-actions');
    const source = (Array.isArray(message.sources) ? message.sources : [])[0] || null;
    const prompt = priorUserText(message.id);
    const summary = safeText(message.text).replace(/\s+/g, ' ').trim();
    const title = documentCard?.title || actionCard?.title || summary.slice(0, 80) || 'Resposta salva';
    return {
      id: `fav-${message.serverId || message.id}` ,
      messageId: message.id,
      conversationId: currentConversation().id,
      serverId: message.serverId || '',
      kind: documentCard ? 'document' : actionCard ? 'tool' : 'answer',
      title,
      summary: documentCard?.heading || summary.slice(0, 180),
      prompt,
      url: documentCard?.url || source?.url || (actionCard?.actions || []).find(action => action?.url)?.url || `apps/assistente/?favorite=${encodeURIComponent(message.id)}`,
      createdAt: Date.now()
    };
  }

  function toggleFavoriteMessage(messageId) {
    const message = messageById(messageId);
    if (!message) return;
    const existingIndex = state.favorites.findIndex(item => item.messageId === message.id || (item.serverId && item.serverId === message.serverId));
    if (existingIndex >= 0) {
      state.favorites.splice(existingIndex, 1);
      showToast('Removido dos favoritos');
    } else {
      state.favorites.unshift(favoriteFromMessage(message));
      state.favorites = state.favorites.slice(0, 60);
      showToast('Salvo em Meus favoritos');
    }
    saveFavorites();
    render();
  }

  function renderFavoritesHome() {
    const panel = $('favoritesPanel');
    const list = $('favoritesList');
    if (!panel || !list) return;
    panel.hidden = false;
    if (!state.favorites.length) {
      list.innerHTML = '<div class="saved-empty">Você ainda não salvou nenhum favorito.</div>';
      return;
    }
    list.innerHTML = state.favorites.slice(0, 8).map(item => {
      const href = safeExternalUrl(item.url || '');
      return `
      <article class="saved-item">
        <button type="button" data-favorite-prompt="${escapeHtml(item.prompt || '')}" data-favorite-message-id="${escapeHtml(item.messageId || '')}">
          <strong>${escapeHtml(item.title || 'Favorito')}</strong>
          <span>${escapeHtml(item.summary || 'Abrir item salvo')}</span>
        </button>
        <div class="saved-item-actions">${href ? `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">Abrir</a>` : ''}<button type="button" data-remove-home-favorite="${escapeHtml(item.id || '')}" aria-label="Remover ${escapeHtml(item.title || 'favorito')} dos favoritos">Remover</button></div>
      </article>`;
    }).join('');
  }

  function conversationSearchText(conversation = {}) {
    return normalizeOffline([
      conversation.title || '',
      ...(Array.isArray(conversation.messages) ? conversation.messages.map(message => message.text || '') : [])
    ].join(' '));
  }

  function savedConversations() {
    return state.conversations
      .filter(conversation => Array.isArray(conversation?.messages) && conversation.messages.length > 0)
      .sort((a, b) => Number(b.updatedAt || 0) - Number(a.updatedAt || 0));
  }

  function openHistoryDrawer() {
    const drawer = $('conversationHistoryDrawer');
    if (!drawer) return;
    state.historyDrawerOpen = true;
    drawer.hidden = false;
    $('historyDrawerButton')?.setAttribute('aria-expanded', 'true');
    renderHomeConversationPanels();
    requestAnimationFrame(() => $('conversationHistorySearch')?.focus({ preventScroll: true }));
  }

  function closeHistoryDrawer({ restoreFocus = false } = {}) {
    const drawer = $('conversationHistoryDrawer');
    state.historyDrawerOpen = false;
    if (drawer) drawer.hidden = true;
    $('historyDrawerButton')?.setAttribute('aria-expanded', 'false');
    if (restoreFocus) $('historyDrawerButton')?.focus({ preventScroll: true });
  }

  function renderHomeConversationPanels() {
    const current = currentConversation();
    const saved = savedConversations();
    const resumeTarget = current.messages.length ? current : (saved[0] || null);
    const continueCard = $('continueConversationCard');
    const continueText = $('continueConversationText');
    if (continueCard) {
      continueCard.hidden = !resumeTarget;
      continueCard.dataset.continueConversation = resumeTarget ? resumeTarget.id : '';
      if (continueText) {
        continueText.textContent = resumeTarget
          ? conversationPreview(resumeTarget)
          : 'Retomar exatamente de onde você parou.';
      }
    }
    const badge = $('historyCountBadge');
    const trigger = $('historyDrawerButton');
    if (badge) {
      badge.hidden = saved.length === 0;
      badge.textContent = saved.length > 99 ? '99+' : String(saved.length);
    }
    if (trigger) {
      const label = saved.length ? `Conversas salvas (${saved.length})` : 'Conversas salvas';
      trigger.setAttribute('aria-label', label);
      trigger.title = label;
    }
    const panel = $('conversationHistoryPanel');
    const list = $('conversationHistoryList');
    const search = $('conversationHistorySearch');
    if (!panel || !list) return;
    if (search && document.activeElement !== search && search.value !== state.historyQuery) search.value = state.historyQuery;
    const query = normalizeOffline(state.historyQuery);
    const history = saved.filter(conversation => !query || conversationSearchText(conversation).includes(query));
    if (!history.length) {
      list.innerHTML = query
        ? `<div class="saved-empty">Não encontrei conversa com “${escapeHtml(state.historyQuery)}”. A busca verifica títulos e todas as mensagens salvas.</div>`
        : '<div class="saved-empty">Ainda não há conversas salvas. Envie uma pergunta para iniciar seu histórico local.</div>';
      return;
    }
    list.innerHTML = history.map(conversation => {
      const isCurrent = conversation.id === current.id;
      const actionLabel = isCurrent ? 'Continuar' : 'Abrir';
      return `
      <article class="conversation-card${isCurrent ? ' current' : ''}" data-conversation-row="${escapeHtml(conversation.id)}">
        <div class="conversation-card-copy">
          <div class="conversation-card-title-row">
            <strong class="conversation-card-title">${escapeHtml(conversation.title || 'Conversa')}</strong>
            ${isCurrent ? '<span class="conversation-current-badge">Atual</span>' : ''}
          </div>
          <span class="conversation-card-preview">${escapeHtml(conversationPreview(conversation))}</span>
        </div>
        <div class="conversation-card-actions">
          <button type="button" class="conversation-open-button" data-conversation-id="${escapeHtml(conversation.id)}">${actionLabel}</button>
          <details class="conversation-actions-menu">
            <summary aria-label="Mais opções para ${escapeHtml(conversation.title || 'conversa')}" title="Mais opções"><span aria-hidden="true">⋯</span></summary>
            <div class="conversation-actions-popover">
              <button type="button" data-rename-conversation="${escapeHtml(conversation.id)}">Renomear</button>
              <button type="button" class="danger" data-delete-conversation="${escapeHtml(conversation.id)}">Excluir</button>
            </div>
          </details>
        </div>
      </article>`;
    }).join('');
  }

  async function renameConversation(conversationId) {
    const conversation = state.conversations.find(item => item.id === conversationId);
    if (!conversation) return;
    const title = await askAssistantText({ title:'Renomear conversa', message:'Escolha um título curto para localizar esta conversa depois.', value:conversation.title || '', placeholder:'Título da conversa', confirmLabel:'Salvar' });
    if (!title) return;
    conversation.title = title.slice(0,100);
    conversation.updatedAt = Date.now();
    await saveState({ immediate:true });
    renderHomeConversationPanels();
    showToast('Conversa renomeada');
  }

  async function deleteConversation(conversationId) {
    const conversation = state.conversations.find(item => item.id === conversationId);
    if (!conversation) return;
    const confirmed = await confirmAssistantAction({ title:'Excluir conversa', message:`Excluir “${conversation.title || 'Conversa'}”? Esta ação remove as mensagens salvas neste dispositivo.`, confirmLabel:'Excluir' });
    if (!confirmed) return;
    const wasCurrent = conversation.id === state.currentId;
    state.conversations = state.conversations.filter(item => item.id !== conversation.id);
    await deleteConversationPersistence(conversation.id);
    if (!state.conversations.length) state.conversations = [freshConversation()];
    if (wasCurrent) {
      const next = state.conversations[0];
      state.currentId = next.id;
      state.conversation = next;
      state.view = next.messages.length ? 'conversation' : 'home';
    }
    await saveState({ immediate:true });
    render();
    showToast('Conversa excluída');
  }

  function renderPopularWindowRows(windowKey, items) {
    const meta = POPULAR_WINDOW_META[windowKey] || POPULAR_WINDOW_META['24h'];
    if (!Array.isArray(items) || !items.length) {
      return `<p class="popular-window-empty">${escapeHtml(meta.empty)}</p>`;
    }
    return items.slice(0, 3).map((item, index) => {
      const count = Math.max(1, Number(item.count || 0) || 1);
      const countLabel = count === 1 ? 'consulta' : 'consultas';
      const subject = item.subject || item.prompt || 'Pergunta';
      const prompt = item.prompt || item.subject || '';
      return `<button type="button" class="popular-row" data-popular-prompt="${escapeHtml(prompt)}" aria-label="${escapeHtml(`${index + 1}. ${subject}. ${count} ${countLabel} (${meta.heading}).`)}">
        <span class="popular-rank" aria-hidden="true">${index + 1}</span>
        <span class="popular-row-label">${escapeHtml(subject)}</span>
        <span class="popular-count" aria-hidden="true">${count}×</span>
      </button>`;
    }).join('');
  }

  function renderPopularQuestions() {
    const section = $('popularCuriosity');
    const grid = $('popularCuriosityGrid');
    if (!section || !grid) return;
    const windows = state.popularWindows || { '24h': [], '7d': [], '30d': [] };
    const hasItems = hasAnyPopularItems(windows);
    const showSection = state.popularLoaded && (hasItems || !state.offline);
    section.hidden = !showSection;
    if (!showSection) {
      grid.innerHTML = '';
      return;
    }
    if (!state.popularUserSelected) {
      state.popularPeriod = pickDefaultPopularWindow(windows, state.popularPeriod);
    }
    const activeWindow = normalizePopularWindowKey(state.popularPeriod);
    state.popularPeriod = activeWindow;
    state.popularQuestions = windows[activeWindow] || [];

    section.querySelectorAll('[data-popular-period]').forEach(button => {
      const active = normalizePopularWindowKey(button.dataset.popularPeriod) === activeWindow;
      button.classList.toggle('active', active);
      button.setAttribute('aria-selected', String(active));
    });

    grid.innerHTML = POPULAR_WINDOW_KEYS.map(key => {
      const meta = POPULAR_WINDOW_META[key];
      const active = key === activeWindow;
      return `<div class="popular-window-col${active ? ' is-active' : ''}" data-popular-window="${key}" role="tabpanel" aria-label="${escapeHtml(meta.heading)}">
        <h3 class="popular-window-label">${escapeHtml(meta.heading)}</h3>
        <div class="popular-window-list">${renderPopularWindowRows(key, windows[key])}</div>
      </div>`;
    }).join('');
  }

  function setPopularPeriod(period) {
    const clean = normalizePopularWindowKey(period);
    state.popularUserSelected = true;
    if (state.popularPeriod === clean) return;
    state.popularPeriod = clean;
    try { localStorage.setItem('hubPopularPeriodV1', clean); } catch {}
    state.popularQuestions = state.popularWindows?.[clean] || [];
    renderPopularQuestions();
  }

  function renderPinnedAnswer() {
    const container = $('pinnedAnswer');
    if (!container) return;
    if (state.view === 'home') { container.hidden = true; container.innerHTML = ''; return; }
    const pinnedId = currentConversation().pinnedMessageId || '';
    const message = pinnedId ? messageById(pinnedId) : null;
    container.hidden = !message;
    if (!message) { container.innerHTML = ''; return; }
    const text = safeText(message.text).replace(/\s+/g, ' ').trim();
    const pinIco = window.HUB_ICONS?.svg ? window.HUB_ICONS.svg('pin', 13) : '';
    container.innerHTML = `<div class="pinned-answer-card"><span>${pinIco} Resposta fixada</span><strong>${escapeHtml(text.slice(0, 180) || 'Resposta salva')}</strong><div class="pinned-answer-actions"><button type="button" data-scroll-message="${escapeHtml(message.id)}">Ir para a resposta</button><button type="button" data-pin-message="${escapeHtml(message.id)}">Desafixar</button></div></div>`;
  }

  async function loadPopularQuestions() {
    if (!$('popularCuriosity')) return;
    const cachedWindows = normalizePopularWindows(state.popularCache?.windows || state.popularCache);
    if (!CONFIG.apiBaseUrl || navigator.onLine === false) {
      if (hasAnyPopularItems(cachedWindows)) {
        state.popularWindows = cachedWindows;
        state.popularLoaded = true;
        state.popularStale = true;
      } else {
        state.popularLoaded = false;
        state.popularStale = false;
      }
      renderPopularQuestions();
      return;
    }
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort('timeout'), 6000) : 0;
    try {
      const response = await fetch(apiUrl('/api/assistant/popular?window=all'), { cache:'no-store', signal: controller ? controller.signal : undefined });
      if (!response.ok) throw new Error(`Popular HTTP ${response.status}`);
      const data = await response.json().catch(() => null);
      if (!data || typeof data !== 'object' || (typeof data.windows !== 'object' && !Array.isArray(data.items))) {
        throw new Error('Invalid popular payload');
      }
      const nextWindows = data.windows && typeof data.windows === 'object'
        ? normalizePopularWindows(data.windows)
        : normalizePopularWindows({ [normalizePopularWindowKey(data.window || data.period)]: data.items || [] });
      state.popularWindows = nextWindows;
      state.popularLoaded = true;
      state.popularStale = false;
      state.popularCache = {
        windows: nextWindows,
        fetchedAt: Date.now(),
        generatedAt: String(data.generatedAt || ''),
        series: String(data.series || 'human_question_v3')
      };
      savePopularCache(state.popularCache);
      renderPopularQuestions();
    } catch {
      if (hasAnyPopularItems(cachedWindows)) {
        state.popularWindows = cachedWindows;
        state.popularLoaded = true;
        state.popularStale = true;
      } else {
        state.popularLoaded = false;
        state.popularStale = false;
      }
      renderPopularQuestions();
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  function togglePinMessage(messageId) {
    const conversation = currentConversation();
    conversation.pinnedMessageId = conversation.pinnedMessageId === messageId ? '' : messageId;
    saveState({ immediate:true });
    render();
    showToast(conversation.pinnedMessageId ? 'Resposta fixada no topo da conversa' : 'Resposta desafixada');
  }

  async function sendCorrectionForMessage(messageId) {
    const note = await askAssistantText({ title:'Informar correção', message:'Descreva em poucas palavras o que deveria estar correto.', placeholder:'Ex.: a sala correta é H204', confirmLabel:'Enviar correção' });
    if (!note) return;
    await sendFeedback(messageId, 'not-helpful', `Correção sugerida: ${safeText(note).trim().slice(0, 280)}`);
  }

  function normalizeOptions(options) {
    const source = Array.isArray(options) ? options : [];
    const normalized = source
      .filter(option => option && typeof option === 'object')
      .map((option, index) => ({
        id: String(option.id || `option-${index + 1}`),
        label: String(option.label || `Opção ${index + 1}`),
        value: String(option.value ?? index + 1),
        kind: String(option.kind || 'choice')
      }));
    if (normalized.length && !normalized.some(option => option.kind === 'exit' || /^(?:sair|cancelar|0|n)$/i.test(option.value))) {
      normalized.push({ id: 'exit-menu', label: 'Sair e fazer outra pergunta', value: 'sair', kind: 'exit' });
    }
    return normalized;
  }

  const MAX_CONVERSATIONS = 30;

  function freshConversation() {
    return {
      id: `conversation-${uuid()}`,
      sessionId: uuid().replace(/-/g, ''),
      title: 'Nova conversa',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      pinnedMessageId: '',
      contextClearedAt: 0,
      messages: []
    };
  }

  function normalizeConversation(value) {
    if (!value || typeof value !== 'object') return freshConversation();
    return {
      id: String(value.id || `conversation-${uuid()}`),
      sessionId: String(value.sessionId || uuid().replace(/-/g, '')),
      title: String(value.title || 'Nova conversa').slice(0, 100),
      createdAt: Number(value.createdAt || Date.now()),
      updatedAt: Number(value.updatedAt || Date.now()),
      pinnedMessageId: String(value.pinnedMessageId || ''),
      contextClearedAt: Number(value.contextClearedAt || 0),
      messages: Array.isArray(value.messages)
        ? value.messages.slice(-Number(CONFIG.maxMessagesPerConversation || 250)).map(message => ({
            ...message,
            options: normalizeOptions(message.options)
          }))
        : []
    };
  }

  function trimConversations(items, currentId = '') {
    const normalized = [...items]
      .filter(Boolean)
      .sort((a, b) => Number(b.updatedAt || 0) - Number(a.updatedAt || 0));
    const current = normalized.find(item => item.id === currentId);
    const kept = normalized.filter(item => item.id !== currentId).slice(0, Math.max(0, MAX_CONVERSATIONS - (current ? 1 : 0)));
    return current ? [current, ...kept] : kept.slice(0, MAX_CONVERSATIONS);
  }

  async function loadState() {
    const saved = await loadSavedState();
    const candidates = Array.isArray(saved?.conversations) && saved.conversations.length
      ? saved.conversations
      : (saved?.conversation ? [saved.conversation] : []);
    state.conversations = candidates.map(normalizeConversation);
    if (!state.conversations.length) state.conversations = [freshConversation()];
    const requestedId = String(saved?.currentId || saved?.conversation?.id || '');
    state.currentId = state.conversations.some(item => item.id === requestedId) ? requestedId : state.conversations[0].id;
    state.conversations = trimConversations(state.conversations, state.currentId);
    state.conversation = state.conversations.find(item => item.id === state.currentId) || state.conversations[0];
    const savedView = saved?.view === 'home' || saved?.view === 'conversation' ? saved.view : '';
    state.view = savedView || (state.conversation.messages.length ? 'conversation' : 'home');
    if (!historyStore.structuredReady && candidates.length) await saveState({ immediate:true });
  }

  function saveState(options = {}) {
    const current = currentConversation();
    state.conversation = current;
    state.conversations = trimConversations(state.conversations, current.id);
    return persistSavedState({
      conversation: current,
      conversations: state.conversations,
      currentId: current.id,
      view: state.view
    }, options);
  }

  function currentConversation() {
    let conversation = state.conversations.find(item => item.id === state.currentId);
    if (!conversation) {
      conversation = state.conversation ? normalizeConversation(state.conversation) : freshConversation();
      state.conversations.unshift(conversation);
      state.currentId = conversation.id;
    }
    state.conversation = conversation;
    return conversation;
  }

  window.HUB_REPORT_CONTEXT = () => {
    const conversation = currentConversation();
    const messages = (conversation?.messages || []).filter(message => !message.streaming && message.text);
    const lastUser = [...messages].reverse().find(message => message.role === 'user');
    const lastAssistant = [...messages].reverse().find(message => message.role === 'assistant');
    const meta = lastAssistant?.meta && typeof lastAssistant.meta === 'object' ? lastAssistant.meta : {};
    const entity = [meta.entityType, meta.entityKey].filter(Boolean).join(':');
    return {
      area:'Assistente do HUB', context:'assistente',
      version:String(meta.oneClickVersion ? `one-click ${meta.oneClickVersion} / assistente ${meta.version || ''}` : FRONTEND_RELEASE),
      diagnosticId:String(meta.diagnosticId || ''),
      mode:String(meta.mode || ''),
      detectedIntent:String(meta.intent || ''),
      entity,
      conversationTitle:String(conversation?.title || ''),
      lastUserMessage:String(lastUser?.text || ''),
      lastAssistantMessage:String(lastAssistant?.text || '')
    };
  };

  function findConversationContainingMessage(messageId) {
    if (!messageId) return null;
    return state.conversations.find(conversation => conversation.messages.some(message => message.id === messageId || message.serverId === messageId)) || null;
  }

  function conversationPreview(conversation) {
    const messages = Array.isArray(conversation?.messages) ? conversation.messages : [];
    const lastUser = [...messages].reverse().find(message => message.role === 'user');
    const lastAny = messages[messages.length - 1];
    return safeText(lastUser?.text || lastAny?.text || 'Conversa sem mensagens').replace(/\s+/g, ' ').trim().slice(0, 120);
  }

  function smartConversationTitle(text, context = null) {
    const query = normalizeOffline(text);
    const ctx = context && typeof context === 'object' ? context : {};
    const discipline = String(ctx.discipline || ctx.lastDiscipline || '').trim();
    const professor = String(ctx.professor || ctx.lastProfessor || '').trim();
    const semester = Number(ctx.semester || 0);
    if (/\b(?:auxilio|auxilios|paae|assistencia estudantil)\b/u.test(query)) return 'Auxílios estudantis';
    if (/\bcalendario\b/u.test(query)) return 'Calendário acadêmico';
    if (/\bbarema\b/u.test(query)) return 'Barema de atividades complementares';
    if (/\bppc\b|projeto pedagogico/u.test(query)) return 'PPC do BSI';
    if (/\bsuap\b/u.test(query)) return 'SUAP';
    if (professor) return `Professor ${professor.split(' ').slice(0,2).join(' ')}`.slice(0,100);
    if (discipline && /\bsala\b/u.test(query)) return `Sala de ${discipline}`.slice(0,100);
    if (discipline && /\b(?:professor|professora|quem da)\b/u.test(query)) return `Professor de ${discipline}`.slice(0,100);
    if (discipline) return `Horários de ${discipline}`.slice(0,100);
    if (semester) return `Horários do ${semester}º semestre`;
    const localProfessor = state.offlineAcademic ? localProfessorFor(query) : null;
    const titleAcademicCue = hasLocalAcademicCue(query);
    if (localProfessor && titleAcademicCue) return `Professor ${localProfessor.name.split(' ').slice(0,2).join(' ')}`.slice(0,100);
    const localDiscipline = state.offlineAcademic ? localDisciplineFor(query) : null;
    if (localDiscipline && titleAcademicCue) return (/\b(?:sala|classroom)\b/u.test(query) ? `Sala de ${localDiscipline}` : `Horários de ${localDiscipline}`).slice(0,100);
    const localSemester = localSemesterFor(query);
    if (localSemester && /\b(?:horario|horarios|aula|aulas|semestre)\b/u.test(query)) return `Horários do ${localSemester}º semestre`;
    return safeText(text).replace(/\s+/g,' ').trim().slice(0,72) || 'Nova conversa';
  }

  function refineConversationTitle(text, context = null, hint = '') {
    const conversation = currentConversation();
    if (!conversation.messages.some(message => message.role === 'user')) return;
    const next = String(hint || smartConversationTitle(text, context)).trim().slice(0,100);
    if (next && (conversation.title === 'Nova conversa' || conversation.messages.filter(message=>message.role==='user').length <= 1 || conversation.title.length <= 12)) {
      conversation.title = next;
      conversation.updatedAt = Date.now();
    }
  }

  function activeContextFromConversation() {
    const conversation = currentConversation();
    const clearedAt = Number(conversation.contextClearedAt || 0);
    for (let index=conversation.messages.length-1; index>=0; index-=1) {
      const message=conversation.messages[index];
      if (Number(message.createdAt || 0) <= clearedAt) break;
      const context=message.context;
      if (!context || typeof context !== 'object') continue;
      const label=String(context.discipline || context.lastDiscipline || context.professor || context.lastProfessor || context.title || context.summary || '').trim();
      if (label) return { label, context };
    }
    return null;
  }

  function syncActiveContextUi() {
    const bar=$('activeContextBar');
    const text=$('activeContextText');
    if (!bar || !text) return;
    const active=state.view === 'conversation' ? activeContextFromConversation() : null;
    bar.hidden=!active;
    text.textContent=active ? `Contexto: ${active.label}` : '';
  }

  async function clearActiveContext() {
    const conversation=currentConversation();
    conversation.contextClearedAt=Date.now();
    await clearRemoteContext(conversation.sessionId);
    await saveState({immediate:true});
    syncActiveContextUi();
    showToast('Contexto limpo; a conversa foi preservada');
  }

  function markLocalContextBoundary(conversation = currentConversation(), at = Date.now()) {
    if (!conversation) return;
    conversation.contextClearedAt=Math.max(Number(conversation.contextClearedAt || 0), Number(at || Date.now()));
  }

  function responseClosesContext(data = null) {
    if (!data || typeof data !== 'object' || !Object.prototype.hasOwnProperty.call(data,'context')) return false;
    return !data.context && !Boolean(data.meta?.usedPriorContext);
  }

  function syncViewUi() {
    const home = state.view === 'home';
    $('homeViewButton')?.classList.toggle('selected', home);
    $('homeViewButton')?.setAttribute('aria-pressed', String(home));
    document.querySelectorAll('[data-assistant-home]').forEach(button => button.classList.toggle('active', home));
  }

  function showHome({ persist = true } = {}) {
    state.view = 'home';
    state.editingMessageId = '';
    state.feedbackMenuMessageId = '';
    if (persist) saveState();
    render();
    requestAnimationFrame(() => { if ($('messageScroll')) $('messageScroll').scrollTop = 0; });
  }

  function showConversation(conversationId = state.currentId, { persist = true, messageId = '' } = {}) {
    closeHistoryDrawer();
    const target = state.conversations.find(item => item.id === conversationId) || currentConversation();
    state.currentId = target.id;
    state.conversation = target;
    state.view = target.messages.length ? 'conversation' : 'home';
    state.editingMessageId = '';
    state.feedbackMenuMessageId = '';
    if (persist) saveState();
    render();
    requestAnimationFrame(() => {
      if (messageId) document.querySelector(`[data-message-id="${CSS.escape(messageId)}"]`)?.scrollIntoView({ behavior:'smooth', block:'center' });
      else if (state.view === 'conversation') scrollToBottom(false);
    });
  }

  async function startNewConversation() {
    if (state.sending) return;
    closeHistoryDrawer();
    const conversation = freshConversation();
    state.conversations.unshift(conversation);
    state.currentId = conversation.id;
    state.conversation = conversation;
    state.view = 'home';
    state.renderLimit = 80;
    state.editingMessageId = '';
    state.feedbackMenuMessageId = '';
    state.messageFingerprints.clear();
    const input = $('messageInput');
    if (input) input.value = '';
    await persistDraft('', { immediate:true });
    await saveState({ immediate:true });
    render();
    showToast('Nova conversa criada');
    requestAnimationFrame(() => $('messageInput')?.focus({ preventScroll:true }));
  }

  function apiUrl(path) {
    return `${String(CONFIG.apiBaseUrl || '').replace(/\/$/, '')}${path}`;
  }

  function safeText(value) { return String(value || ''); }


  function updateComposerMetrics() {
    const area = composerGuard.area || $('composerArea');
    if (!area?.isConnected) return;
    const height = Math.max(58, Math.ceil(area.getBoundingClientRect().height || area.offsetHeight || 0));
    document.documentElement.style.setProperty('--assistant-composer-height', `${height}px`);
  }

  function ensureComposerAttached() {
    const workspace = composerGuard.workspace || document.querySelector('.assistant-workspace');
    const area = composerGuard.area || $('composerArea');
    if (!workspace || !area) return false;
    composerGuard.workspace = workspace;
    composerGuard.area = area;
    if (!area.isConnected || area.parentElement !== workspace) workspace.append(area);
    updateComposerMetrics();
    return true;
  }

  function bindComposerGuard() {
    composerGuard.workspace = document.querySelector('.assistant-workspace');
    composerGuard.area = $('composerArea');
    ensureComposerAttached();
    if (typeof MutationObserver === 'function' && composerGuard.workspace) {
      composerGuard.observer = new MutationObserver(records => {
        if (records.some(record => record.type === 'childList' && !composerGuard.area?.isConnected)) {
          ensureComposerAttached();
        }
      });
      composerGuard.observer.observe(composerGuard.workspace, { childList: true });
    }
    if (typeof ResizeObserver === 'function' && composerGuard.area) {
      composerGuard.resizeObserver = new ResizeObserver(updateComposerMetrics);
      composerGuard.resizeObserver.observe(composerGuard.area);
    }
  }

  function escapeHtml(value) {
    return safeText(value).replace(/[&<>'"]/g, char => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;'
    })[char]);
  }

  function renderInline(text) {
    // URLs precisam ser protegidas ANTES do parser de ênfase. Caso contrário,
    // underscores em nomes reais de arquivos (ex.: calendario_2026.pdf) são
    // interpretados como <em> e o endereço exibido/destino fica corrompido.
    const urlLinks = [];
    let rawValue = safeText(text).replace(/https?:\/\/[^\s<`]+/g, raw => {
      const clean = raw.replace(/[),.;!?]+$/, '');
      const suffix = raw.slice(clean.length);
      const token = `HUBURLTOKEN${urlLinks.length}END`;
      urlLinks.push(clean);
      return `${token}${suffix}`;
    });

    let value = escapeHtml(rawValue);
    const emailLinks = [];
    value = value.replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, email => {
      const token = `HUBMAILTOKEN${emailLinks.length}END`;
      emailLinks.push(`<a href="mailto:${email}">${email}</a>`);
      return token;
    });
    const codeSnippets = [];
    value = value.replace(/`([^`\n]+)`/g, (_, inner) => {
      const token = `HUBCODETOKEN${codeSnippets.length}END`;
      codeSnippets.push(`<code>${inner}</code>`);
      return token;
    });
    value = value
      .replace(/\*\*([^*\n]+?)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|[^\w*])\*([^\s*\n](?:[^*\n]*?[^\s*\n])?)\*(?=[^\w*]|$)/g, '$1<strong>$2</strong>')
      .replace(/(^|[^\w_])_([^\s_\n](?:[^_\n]*?[^\s_\n])?)_(?=[^\w_]|$)/g, '$1<em>$2</em>');
    value = value.replace(/HUBCODETOKEN(\d+)END/g, (_, index) => codeSnippets[Number(index)] || '');
    value = value.replace(/HUBURLTOKEN(\d+)END/g, (_, index) => {
      const url = urlLinks[Number(index)] || '';
      if (!url) return '';
      const escaped = escapeHtml(url);
      return `<a href="${escaped}" target="_blank" rel="noopener noreferrer">${escaped}</a>`;
    });
    value = value.replace(/HUBMAILTOKEN(\d+)END/g, (_, index) => emailLinks[Number(index)] || '');
    return value;
  }

  function isStandaloneHeadingLine(trimmed = '') {
    if (!trimmed) return false;
    return /^(?:[\p{Extended_Pictographic}\uFE0F\u200D]+\s+)?(?:\*\*[^*\n]+?\*\*|\*[^*\n]+?\*)$/u.test(trimmed);
  }

  function formatMessage(text) {
    const lines = safeText(text).split(/\r?\n/);
    const out = [];
    let listType = '';
    let listItems = [];
    const flush = () => {
      if (!listItems.length) return;
      const html = listItems.map(item => {
        const sub = item.sub.length
          ? `<ul class="message-sublist">${item.sub.map(subText => `<li>${renderInline(subText)}</li>`).join('')}</ul>`
          : '';
        return `<li>${renderInline(item.text)}${sub}</li>`;
      }).join('');
      out.push(`<${listType}>${html}</${listType}>`);
      listItems = [];
      listType = '';
    };
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      const trimmed = line.trim();
      if (!trimmed) {
        flush();
        continue;
      }
      const subBullet = line.match(/^\s{2,}[•*\-–]\s+(.+)/);
      if (subBullet && (listType === 'ul' || listType === 'ol') && listItems.length) {
        listItems[listItems.length - 1].sub.push(subBullet[1]);
        continue;
      }
      const bullet = line.match(/^\s*[•*-]\s+(.+)/);
      if (bullet) {
        if (listType && listType !== 'ul') flush();
        listType = 'ul';
        listItems.push({ text: bullet[1], sub: [] });
        continue;
      }
      const ordered = line.match(/^\s*\d+\.\s+(.+)/);
      if (ordered) {
        if (listType && listType !== 'ol') flush();
        listType = 'ol';
        listItems.push({ text: ordered[1], sub: [] });
        continue;
      }
      flush();
      const mdHeading = trimmed.match(/^#{1,4}\s+(.+)/);
      if (mdHeading) {
        out.push(`<h4 class="message-heading">${renderInline(mdHeading[1])}</h4>`);
        continue;
      }
      if (/^⚠️\s*/u.test(trimmed)) {
        out.push(`<div class="message-callout">${renderInline(trimmed)}</div>`);
        continue;
      }
      const nextTrimmed = String(lines[i + 1] || '').trim();
      const nextIsList = /^(?:[•*-]|\d+\.)\s+/.test(nextTrimmed);
      if (isStandaloneHeadingLine(trimmed)) {
        out.push(`<h4 class="message-heading">${renderInline(trimmed)}</h4>`);
        continue;
      }
      if (nextIsList && /^(?:\*\*[^*\n]+?\*\*|\*[^*\n]+?\*)/.test(trimmed)) {
        out.push(`<p class="message-item-title">${renderInline(trimmed)}</p>`);
        continue;
      }
      out.push(`<p>${renderInline(trimmed)}</p>`);
    }
    flush();
    return out.join('');
  }

  function addMessage(role, text, extras = {}) {
    const conversation = currentConversation();
    const message = {
      id: uuid(),
      serverId: String(extras.serverId || ''),
      role,
      text: safeText(text),
      createdAt: Date.now(),
      options: normalizeOptions(extras.options),
      attachment: extras.attachment || null,
      error: Boolean(extras.error),
      feedback: String(extras.feedback || ''),
      feedbackReason: String(extras.feedbackReason || ''),
      copied: Boolean(extras.copied),
      streaming: Boolean(extras.streaming),
      interrupted: Boolean(extras.interrupted),
      interruptedPrompt: String(extras.interruptedPrompt || ''),
      components: Array.isArray(extras.components) ? extras.components : [],
      sources: Array.isArray(extras.sources) ? extras.sources : [],
      context: extras.context && typeof extras.context === 'object' ? extras.context : null,
      ambiguity: extras.ambiguity && typeof extras.ambiguity === 'object' ? extras.ambiguity : null,
      knowledge: extras.knowledge && typeof extras.knowledge === 'object' ? extras.knowledge : null,
      citation: extras.citation && typeof extras.citation === 'object' ? extras.citation : null,
      presentation: extras.presentation && typeof extras.presentation === 'object' ? extras.presentation : null,
      meta: extras.meta && typeof extras.meta === 'object' ? extras.meta : null
    };
    const firstUserMessage = role === 'user' && !conversation.messages.some(item => item.role === 'user');
    conversation.messages.push(message);
    if (firstUserMessage) conversation.title = smartConversationTitle(text);
    conversation.messages = conversation.messages.slice(-Number(CONFIG.maxMessagesPerConversation || 250));
    conversation.updatedAt = Date.now();
    saveState();
    return message;
  }

  function toolbarIcon(name) {
    const common = 'viewBox="0 0 24 24" aria-hidden="true" focusable="false"';
    const paths = {
      copy: '<rect x="4" y="4" width="10" height="10" rx="1.5"></rect><rect x="10" y="10" width="10" height="10" rx="1.5"></rect>',
      retry: '<path d="M20 6v5h-5"></path><path d="M19 11a7 7 0 1 0 1.2 5.2"></path>',
      star: '<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3 6.4 20.2 7.5 14 3 9.6l6.2-.9L12 3Z"></path>',
      pin: '<path d="M9 3h6l-.8 4 3.3 3.3-3.2 1.2-1.1 6.5-2.4-5.2-4.3-1.3 3.3-3.3L9 3Z"></path><path d="M7.5 19.5 11 16"></path>',
      up: '<path d="M7 10v10H4V10h3Z"></path><path d="M7 18h9.2a2 2 0 0 0 1.9-1.4l1.6-5A2 2 0 0 0 17.8 9H14l.7-3.1A2.3 2.3 0 0 0 12.5 3L7 10v8Z"></path>',
      down: '<path d="M7 14V4H4v10h3Z"></path><path d="M7 6h9.2a2 2 0 0 1 1.9 1.4l1.6 5a2 2 0 0 1-1.9 2.6H14l.7 3.1a2.3 2.3 0 0 1-2.2 2.9L7 14V6Z"></path>',
      document: '<path d="M6 3h8l4 4v14H6V3Z"></path><path d="M14 3v5h5"></path><path d="M9 12h6M9 16h6"></path>'
    };
    return `<svg ${common}>${paths[name] || ''}</svg>`;
  }

  function assistantActions(message) {
    const feedbackLabel = message.copied
      ? 'Resposta copiada'
      : message.feedback === 'helpful'
        ? 'Marcada como útil'
        : message.feedback === 'not-helpful'
          ? (message.feedbackReason || 'Problema registrado')
          : '';
    const copiedClass = message.copied ? 'selected copied' : '';
    const helpfulClass = message.feedback === 'helpful' ? 'selected helpful' : '';
    const negativeClass = message.feedback === 'not-helpful' ? 'selected negative' : '';
    const favoriteClass = isFavoriteMessage(message) ? 'selected favorite' : '';
    const pinnedClass = currentConversation().pinnedMessageId === message.id ? 'selected pinned' : '';
    const selectedReason = state.feedbackMenuMessageId === message.id ? String(state.feedbackDraft?.reason || '') : '';
    const draftNote = state.feedbackMenuMessageId === message.id ? String(state.feedbackDraft?.note || '') : '';
    const canSubmitFeedback = Boolean(selectedReason || draftNote.trim());
    const feedbackMenu = state.feedbackMenuMessageId === message.id ? `
      <div class="feedback-reasons" role="region" aria-label="O que deu errado?">
        <div class="feedback-reasons-head">
          <strong>O que deu errado?</strong>
          <small>Selecione um motivo e/ou escreva os detalhes para enviar no WhatsApp.</small>
        </div>
        <div class="feedback-chips" role="group" aria-label="Motivos do problema">
          ${FEEDBACK_CHIPS.map(([value, label]) => {
            const active = selectedReason === value;
            return `<button type="button" class="feedback-chip${active ? ' selected' : ''}" data-feedback-reason="${value}" data-message="${escapeHtml(message.id)}" aria-pressed="${active}">${label}</button>`;
          }).join('')}
        </div>
        <textarea class="feedback-note-input" data-feedback-note="${escapeHtml(message.id)}" rows="2" maxlength="500" placeholder="Descreva o problema ou informe a correção (opcional)..." aria-label="Descreva o problema ou informe a correção">${escapeHtml(draftNote)}</textarea>
        <div class="feedback-popover-actions">
          <button type="button" class="feedback-cancel-btn" data-feedback-cancel="${escapeHtml(message.id)}">Cancelar</button>
          <button type="button" class="feedback-radar-btn" data-feedback-radar="${escapeHtml(message.id)}"${canSubmitFeedback ? '' : ' disabled'}>Registrar anônimo</button>
          <button type="button" class="feedback-whatsapp-btn" data-feedback-submit="${escapeHtml(message.id)}"${canSubmitFeedback ? '' : ' disabled'}>Enviar no WhatsApp</button>
        </div>
      </div>` : '';
    return `
      <div class="message-toolbar" aria-label="Ações da resposta">
        <button type="button" data-copy-message="${escapeHtml(message.id)}" class="copy-action-btn ${copiedClass}" title="${copiedClass ? 'Resposta copiada' : 'Copiar resposta'}" aria-label="${copiedClass ? 'Copiado' : 'Copiar resposta'}">${toolbarIcon('copy')}<span>${copiedClass ? 'Copiado' : 'Copiar'}</span></button>
        <button type="button" data-regenerate-message="${escapeHtml(message.id)}" title="Gerar a resposta novamente" aria-label="Tentar novamente">${toolbarIcon('retry')}</button>
        <button type="button" data-favorite-message="${escapeHtml(message.id)}" class="favorite ${favoriteClass}" title="Salvar em Meus favoritos" aria-label="Salvar em Meus favoritos" aria-pressed="${isFavoriteMessage(message)}">${toolbarIcon('star')}</button>
        <button type="button" data-pin-message="${escapeHtml(message.id)}" class="pinned ${pinnedClass}" title="Fixar no topo desta conversa" aria-label="Fixar no topo desta conversa" aria-pressed="${currentConversation().pinnedMessageId === message.id}">${toolbarIcon('pin')}</button>
        <button type="button" data-feedback="helpful" data-message="${escapeHtml(message.id)}" class="${helpfulClass}" title="Resposta útil" aria-label="Resposta útil" aria-pressed="${message.feedback === 'helpful'}">${toolbarIcon('up')}</button>
        <button type="button" data-feedback="not-helpful" data-message="${escapeHtml(message.id)}" class="${negativeClass}" title="Há um problema nesta resposta" aria-label="Há um problema nesta resposta" aria-pressed="${message.feedback === 'not-helpful'}">${toolbarIcon('down')}</button>
        ${message.error ? `<button type="button" data-retry-message="${escapeHtml(message.id)}">Tentar novamente</button>` : ''}
        ${feedbackLabel ? `<span class="message-action-status" role="status" aria-live="polite">${escapeHtml(feedbackLabel)}</span>` : ''}
      </div>${feedbackMenu}`;
  }

  function showToast(text, { duration = 2200 } = {}) {
    const toast = $('actionToast');
    if (!toast) return;
    clearTimeout(state.toastTimer);
    toast.textContent = text;
    toast.hidden = false;
    state.toastTimer = setTimeout(() => { toast.hidden = true; }, Math.max(800, Number(duration || 2200)));
  }

  function closeAssistantDialog(result = null) {
    const overlay = $('assistantDialog');
    const pending = state.dialogState;
    state.dialogState = null;
    if (overlay) overlay.hidden = true;
    const returnEl = pending?.returnFocus;
    pending?.resolve?.(result);
    if (returnEl && typeof returnEl.focus === 'function' && document.contains(returnEl)) {
      requestAnimationFrame(() => returnEl.focus());
    }
  }

  function openAssistantDialog({ title = 'Confirmar', message = '', input = false, value = '', placeholder = '', confirmLabel = 'Confirmar' } = {}) {
    if (state.dialogState) closeAssistantDialog(null);
    const overlay = $('assistantDialog');
    const titleEl = $('assistantDialogTitle');
    const messageEl = $('assistantDialogMessage');
    const inputEl = $('assistantDialogInput');
    const confirm = $('assistantDialogConfirm');
    if (!overlay || !titleEl || !messageEl || !inputEl || !confirm) return Promise.resolve(null);
    const returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    titleEl.textContent = title;
    messageEl.textContent = message;
    inputEl.hidden = !input;
    inputEl.value = input ? String(value || '').slice(0,280) : '';
    inputEl.placeholder = placeholder;
    confirm.textContent = confirmLabel;
    overlay.hidden = false;
    return new Promise(resolve => {
      state.dialogState = { resolve, input, returnFocus };
      requestAnimationFrame(() => (input ? inputEl : confirm)?.focus());
    });
  }

  async function confirmAssistantAction(options = {}) {
    return Boolean(await openAssistantDialog({ ...options, input:false }));
  }

  async function askAssistantText(options = {}) {
    const result = await openAssistantDialog({ ...options, input:true });
    return typeof result === 'string' ? result.trim() : '';
  }

  function safeExternalUrl(value = '') {
    const resolved = window.HUB_URLS?.resolve?.(value, { root:window.HUB_URLS.root });
    if (resolved) return resolved;
    const raw = String(value || '').trim();
    if (!raw) return '';
    try {
      const url = new URL(raw, location.href);
      return ['http:', 'https:', 'mailto:', 'tel:'].includes(url.protocol) ? url.href : '';
    } catch { return ''; }
  }

  function isAssistantSelfUrl(value = '') {
    const href = safeExternalUrl(value);
    return Boolean(href && (window.HUB_URLS?.sameDocument?.(href, location.href) || (() => {
      try { const current = new URL(location.href); const candidate = new URL(href); return candidate.origin === current.origin && candidate.pathname === current.pathname; }
      catch { return false; }
    })()));
  }

  function actionHtml(action = {}) {
    const label = escapeHtml(action.label || action.title || 'Abrir');
    const icon = escapeHtml(action.icon || '↗');
    if (action.kind === 'open-url' && action.url) {
      const href = safeExternalUrl(action.url);
      return href ? `<a class="hub-action-link" href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${icon} ${label}</a>` : '';
    }
    const value = action.value || action.message || '';
    return value ? `<button type="button" data-option-value="${escapeHtml(value)}">${icon} ${label}</button>` : '';
  }

  function renderComponents(message) {
    const components = Array.isArray(message.components) ? message.components.filter(Boolean) : [];
    if (!components.length) return '';
    const rendered = components.map(component => {
      const type = escapeHtml(component.type || 'information');
      if (component.type === 'hub-actions') {
        const actions = (Array.isArray(component.actions) ? component.actions : []).map(actionHtml).filter(Boolean).join('');
        return actions ? `<section class="structured-card hub-actions-card" data-component="${type}"><strong>${escapeHtml(component.title || 'Abrir no HUB')}</strong><div class="hub-action-grid">${actions}</div></section>` : '';
      }
      if (component.type === 'hub-results') {
        const items = (Array.isArray(component.items) ? component.items : []).map(item => {
          const href = safeExternalUrl(item.url || '');
          if (!href) return '';
          const rowIcon = window.HUB_ICONS?.svg ? window.HUB_ICONS.svg(item.kind === 'app' ? 'grid' : 'external', 14) : '↗';
          return `<a class="hub-result-row" href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer"><span>${rowIcon} ${escapeHtml(item.title || 'Recurso')}</span>${item.summary ? `<small>${escapeHtml(item.summary)}</small>` : ''}</a>`;
        }).filter(Boolean).join('');
        return items ? `<section class="structured-card" data-component="${type}"><strong>${escapeHtml(component.title || 'Encontrado no HUB')}</strong>${items}</section>` : '';
      }
      if (component.type === 'tcc-results') {
        const generic = new Set(['assunto','assuntos','titulo','titulos','autor','autores','colaborador','colaboradores','tipo de documento']);
        const cards = (Array.isArray(component.results) ? component.results : []).slice(0, 5).map(item => {
          const rawTitle = safeText(item?.title || '').replace(/\s+/g, ' ').trim();
          const title = rawTitle && !generic.has(normalizeOffline(rawTitle)) ? rawTitle : 'Título não recuperado do RI-IFBA';
          const recordUrl = safeExternalUrl(item?.recordUrl || '');
          const pdfUrl = safeExternalUrl(item?.pdfUrl || '');
          const subjects = (Array.isArray(item?.subjects) ? item.subjects : []).filter(Boolean).slice(0, 3)
            .map(subject => `<span class="tcc-component-chip">${escapeHtml(subject)}</span>`).join('');
          const status = item?.bsiConfirmed ? '✓ BSI/VC confirmado' : 'Conferir curso';
          const links = [
            recordUrl ? `<a href="${escapeHtml(recordUrl)}" target="_blank" rel="noopener noreferrer">Registro oficial</a>` : '',
            pdfUrl ? `<a href="${escapeHtml(pdfUrl)}" target="_blank" rel="noopener noreferrer">PDF</a>` : ''
          ].filter(Boolean).join('');
          return `<article class="tcc-component-item"><div class="tcc-component-head"><span class="tcc-component-status${item?.bsiConfirmed ? ' confirmed' : ''}">${status}</span>${item?.year ? `<small>${escapeHtml(item.year)}</small>` : ''}</div><strong>${escapeHtml(title)}</strong><span><b>Aluno:</b> ${escapeHtml(item?.author || 'não informado')}</span>${item?.advisor ? `<span><b>Orientador:</b> ${escapeHtml(item.advisor)}</span>` : ''}${subjects ? `<div class="tcc-component-topics">${subjects}</div>` : ''}${links ? `<div class="tcc-component-actions">${links}</div>` : ''}</article>`;
        }).join('');
        const searchUrl = safeExternalUrl(component.searchUrl || '');
        return cards ? `<section class="structured-card tcc-results-card" data-component="${type}"><div class="tcc-results-title"><strong>${escapeHtml(component.title || 'TCCs BSI — RI-IFBA')}</strong>${searchUrl ? `<a href="${escapeHtml(searchUrl)}" target="_blank" rel="noopener noreferrer">Refinar no RI-IFBA ↗</a>` : ''}</div><div class="tcc-component-grid">${cards}</div></section>` : '';
      }
      if (component.type === 'document') {
        const candidateSources = Array.isArray(message.sources) ? message.sources : [];
        const matchingSource = candidateSources.find(source => {
          if (!source) return false;
          if (component.docId && source.docId && component.docId === source.docId) return true;
          return String(source.title || '').trim() === String(component.title || '').trim() && Number(source.page || 0) === Number(component.page || 0);
        }) || candidateSources[0] || null;
        const href = sourceHref({ ...(matchingSource || {}), ...component, url:component.url || matchingSource?.url || '', pdfUrl:component.pdfUrl || matchingSource?.pdfUrl || '' });
        return `<section class="structured-card document-card" data-component="${type}"><div class="document-card-body"><span class="document-card-label">Documento</span><strong class="document-card-title">${escapeHtml(component.title || matchingSource?.title || 'Documento')}</strong>${component.heading ? `<span class="document-card-heading">${escapeHtml(component.heading)}</span>` : ''}${component.page ? `<small class="document-card-page">Página ${escapeHtml(component.page)}</small>` : ''}</div>${href ? `<div class="document-card-actions"><a class="inline-open-button" href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">Abrir PDF</a></div>` : ''}</section>`;
      }
      if (component.type === 'composite-summary' || component.type === 'summary') {
        const rows = (Array.isArray(component.rows) ? component.rows : []).map(row => `<li>${escapeHtml(row)}</li>`).join('');
        return `<section class="structured-card summary-card" data-component="${type}"><strong>${escapeHtml(component.title || 'Resumo')}</strong>${component.professor ? `<span><b>Professor:</b> ${escapeHtml(component.professor)}</span>` : ''}${component.room ? `<span><b>Sala:</b> ${escapeHtml(component.room)}</span>` : ''}${component.date ? `<span><b>Data:</b> ${escapeHtml(component.date)}</span>` : ''}${rows ? `<ul class="summary-list">${rows}</ul>` : ''}</section>`;
      }
      return '';
    }).filter(Boolean);
    return rendered.length ? `<div class="structured-components">${rendered.join('')}</div>` : '';
  }

  function pdfFileFromSource(source = {}) {
    return window.HUB_URLS?.pdfFrom?.(source.pdfUrl || source.url || '', { root:window.HUB_URLS.root }) || (() => {
      try {
        const viewer = new URL(String(source.url || source.pdfUrl || ''), location.href);
        const raw = viewer.searchParams.get('file') || source.pdfUrl || (viewer.pathname.toLowerCase().endsWith('.pdf') ? viewer.href : '');
        if (!raw) return '';
        const pdf = new URL(raw, location.href);
        return ['http:', 'https:'].includes(pdf.protocol) && pdf.pathname.toLowerCase().endsWith('.pdf') ? pdf.href : '';
      } catch { return ''; }
    })();
  }

  function sourceHref(source = {}) {
    const candidates = [source.url, source.pdfUrl].map(value => String(value || '').trim()).filter(Boolean);
    let raw = '';
    let rawOriginal = '';
    for (const candidate of candidates) {
      const href = safeExternalUrl(candidate);
      if (!href || isAssistantSelfUrl(href)) continue;
      raw = href;
      rawOriginal = candidate;
      break;
    }
    if (!raw) return '';
    const page = Number(source.page || 0);
    // Route local HUB PDFs with page citations straight to document-viewer.html (subpath-safe & offline-ready)
    try {
      const parsed = new URL(raw, location.href);
      if (parsed.origin === location.origin && /\.pdf$/iu.test(parsed.pathname) && page > 0) {
        const rootUrl = new URL(window.HUB_URLS?.root || '../../', location.href);
        const relFile = parsed.pathname.startsWith(rootUrl.pathname)
          ? decodeURIComponent(parsed.pathname.slice(rootUrl.pathname.length))
          : rawOriginal.replace(/^\.?\//, '');
        if (relFile && !/^https?:/i.test(relFile)) {
          const viewer = new URL('document-viewer.html', rootUrl);
          viewer.searchParams.set('file', relFile);
          viewer.searchParams.set('page', String(page));
          if (source.title) viewer.searchParams.set('title', String(source.title).slice(0, 120));
          return viewer.href;
        }
      }
    } catch {}
    if (!page) return raw;
    if (window.HUB_URLS?.withPage) return window.HUB_URLS.withPage(raw, page, { root:window.HUB_URLS.root });
    try {
      const url = new URL(raw, location.href);
      if (url.pathname.toLowerCase().endsWith('.pdf')) url.hash = `page=${page}`;
      else if (/document-viewer\.html$/iu.test(url.pathname)) url.searchParams.set('page', String(page));
      return url.href;
    } catch { return raw; }
  }

  function uniqueSources(sources = []) {
    const seen = new Set();
    const unique = [];
    for (const source of Array.isArray(sources) ? sources : []) {
      if (!source) continue;
      const href = sourceHref(source);
      const rawUrl = String(source.url || source.pdfUrl || '').trim();
      if (rawUrl && !href) continue;
      const title = String(source.title || 'Documento').trim();
      const page = Number(source.page || 0);
      const key = href
        ? `${href.replace(/\/$/, '').toLowerCase()}|${page}`
        : `|${title.toLocaleLowerCase('pt-BR')}|${page}`;
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(source);
    }
    return unique;
  }

  function renderSources(message) {
    let sources = uniqueSources(Array.isArray(message.sources) ? message.sources.filter(Boolean) : []);
    if (!sources.length && message.knowledge?.source?.title) {
      const source = message.knowledge.source;
      sources = [{
        title:source.title, page:Number(source.page || 1), url:source.url || '', pdfUrl:source.url || '',
        status:source.status || '', verification:{ verified:Boolean(source.verified) }
      }];
    }
    sources = uniqueSources(sources);
    if (!sources.length) return '';
    const rows = sources.slice(0, 3).map(source => {
      const href = sourceHref(source);
      const verified = Boolean(source.verification?.verified || (message.citation?.verified && source === sources[0]) || message.knowledge?.source?.verified);
      const label = `${verified ? '✓ Fonte verificada' : 'Fonte'} · ${escapeHtml(source.title || 'Documento')}${source.page ? ` · pág. ${escapeHtml(source.page)}` : ''}`;
      return href
        ? `<a class="integrated-source" href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer"><span>${label}</span></a>`
        : `<span class="integrated-source"><span>${label}</span></span>`;
    }).join('');
    const first = sources[0];
    const pdf = pdfFileFromSource(first);
    const page = Number(first.page || 0);
    const openHref = sourceHref(first) || pdf;
    const attachmentName = String(message.attachment?.fileName || message.attachment?.url || '');
    const hasImageAttachment = Boolean(message.attachment && (
      message.attachment.kind === 'image' || message.attachment.kind === 'gif' ||
      /^image\//iu.test(message.attachment.mime || '') || /\.(?:png|jpe?g|gif|webp|svg)(?:[?#].*)?$/iu.test(attachmentName)
    ));
    let embeddedPreview = '';
    if (pdf && page && !hasImageAttachment) {
      try {
        const pdfUrl = new URL(pdf, location.href);
        if (pdfUrl.origin === location.origin) {
          embeddedPreview = `<a class="pdf-page-preview" href="${escapeHtml(openHref)}" target="_blank" rel="noopener noreferrer" aria-label="Abrir ${escapeHtml(first.title || 'documento')} na página ${escapeHtml(page)}"><iframe src="${escapeHtml(`${pdfUrl.href}#page=${page}&view=FitH&toolbar=0&navpanes=0`)}" loading="lazy" title="Prévia da página ${escapeHtml(page)}" tabindex="-1"></iframe><span>Prévia · página ${escapeHtml(page)}</span></a>`;
        } else if (openHref) {
          embeddedPreview = `<a class="pdf-preview-fallback" href="${escapeHtml(openHref)}" target="_blank" rel="noopener noreferrer"><span class="pdf-preview-fallback-icon" aria-hidden="true">${toolbarIcon('document')}</span><span><strong>Abrir página ${escapeHtml(page)}</strong><small>Este PDF é externo ao HUB e não permite prévia embutida confiável.</small></span></a>`;
        }
      } catch {}
    }
    const knowledge = message.knowledge || {};
    const sourceMeta = knowledge.source || first || {};
    const details = [];
    if (knowledge.validity && knowledge.validity !== 'não informada') details.push(`<span><strong>Validade:</strong> ${escapeHtml(knowledge.validity)}</span>`);
    if (sourceMeta.status) details.push(`<span><strong>Status:</strong> ${escapeHtml(sourceMeta.status)}</span>`);
    if (knowledge.lastReviewedAt) details.push(`<span><strong>Revisado:</strong> ${escapeHtml(knowledge.lastReviewedAt)}${knowledge.responsible ? ` · ${escapeHtml(knowledge.responsible)}` : ''}</span>`);
    if (knowledge.warning) details.push(`<span class="freshness-warning">${escapeHtml(knowledge.warning)}</span>`);
    if (knowledge.conflictNotice) details.push(`<span>${escapeHtml(knowledge.conflictNotice)}</span>`);
    const detailsHtml = details.length ? `<details class="source-details"><summary>Detalhes da fonte</summary><div class="source-details-body">${details.join('')}</div></details>` : '';
    return `<section class="integrated-sources"><div class="source-list">${rows}</div>${detailsHtml}${embeddedPreview}</section>`;
  }

  function renderContext(message) {
    const context = message.context;
    if (!context?.usedPrior) return '';
    const label = context.discipline || context.lastDiscipline || context.professor || context.lastProfessor || context.title || context.summary || '';
    return label ? `<div class="context-chip">↳ sobre ${escapeHtml(label)}</div>` : '';
  }

  function renderAmbiguity(message) {
    const item = message.ambiguity;
    if (!item) return '';
    const candidates = Array.isArray(item.candidates) ? item.candidates : [];
    return `<section class="ambiguity-card"><strong>${escapeHtml(item.title || 'Encontrei mais de uma possibilidade.')}</strong><p>${escapeHtml(item.explanation || '')}</p>${candidates.length ? `<ol>${candidates.map(candidate => `<li>${escapeHtml(candidate.label)}</li>`).join('')}</ol>` : ''}</section>`;
  }

  function renderKnowledge(message) {
    // Metadados de fonte ficam consolidados em renderSources(). Este bloco só
    // aparece quando existe um aviso sem nenhuma fonte renderizável.
    if (uniqueSources(message.sources || []).length || message.knowledge?.source?.title) return '';
    const item = message.knowledge;
    if (!item) return '';
    const rows = [];
    if (item.warning) rows.push(`<span class="freshness-warning">${escapeHtml(item.warning)}</span>`);
    if (item.conflictNotice) rows.push(`<span>${escapeHtml(item.conflictNotice)}</span>`);
    return rows.length ? `<section class="knowledge-meta knowledge-warning">${rows.join('')}</section>` : '';
  }

  function renderMessageBody(message) {
    const presentation = message.presentation;
    if (!presentation?.progressive) return formatMessage(message.text);
    const hasIntegratedSource = uniqueSources(message.sources || []).length > 0 || Boolean(message.knowledge?.source?.title);
    const sourceDetails = !hasIntegratedSource && presentation.source
      ? `<details><summary>Fonte</summary><div class="progressive-source">${formatMessage(presentation.source)}</div></details>`
      : '';
    return `<section class="progressive-answer"><div class="progressive-summary">${formatMessage(presentation.summary || message.text)}</div>${presentation.details ? `<details><summary>Detalhes</summary><div class="progressive-details">${formatMessage(presentation.details)}</div></details>` : ''}${sourceDetails}</section>`;
  }

  function renderInterrupted(message) {
    if (!message.interrupted) return '';
    return `<section class="interrupted-state"><strong>Resposta interrompida</strong><span>A conexão ou a geração terminou antes da resposta ser concluída.</span><div class="interrupted-actions"><button type="button" data-retry-message="${escapeHtml(message.id)}">Tentar novamente</button></div></section>`;
  }

  function patchStreamingMessage(message) {
    const article = document.querySelector(`[data-message-id="${CSS.escape(message.id)}"]`);
    if (!article) { renderMessages(); return; }
    const body = article.querySelector('[data-assistant-text]');
    if (body) body.innerHTML = renderMessageBody(message);
    article.classList.toggle('streaming-message', Boolean(message.streaming));
    let caret = article.querySelector('.stream-caret');
    if (message.streaming && !caret) {
      caret = document.createElement('span'); caret.className='stream-caret'; caret.setAttribute('aria-hidden','true');
      body?.insertAdjacentElement('afterend', caret);
    } else if (!message.streaming && caret) caret.remove();
    if (isNearBottom()) scrollToBottom(false);
  }

  function isNearBottom(viewport = $('messageScroll'), threshold = 120) {
    if (!viewport) return true;
    return viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight <= threshold;
  }

  function scrollToBottom(smooth = true) {
    const viewport = $('messageScroll');
    if (!viewport) return;
    const top = Math.max(0, viewport.scrollHeight - viewport.clientHeight);
    try {
      viewport.scrollTo({ top, behavior: smooth && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'auto' });
    } catch { viewport.scrollTop = top; }
  }

  function messageFingerprint(message) {
    return JSON.stringify([
      message.role, message.text, message.error, message.feedback, message.feedbackReason, message.copied, message.streaming, message.interrupted, message.interruptedPrompt,
      message.attachment, message.options, message.components, message.sources, message.context, message.ambiguity,
      message.knowledge, message.citation, message.presentation, message.meta, state.editingMessageId, state.feedbackMenuMessageId,
      currentConversation().pinnedMessageId, state.favorites.map(item => item.messageId || item.serverId || '').join('|')
    ]);
  }

  function messageHtml(message) {
    if (message.role === 'user') {
      if (state.editingMessageId === message.id) {
        return `<article class="message-row user editing" data-message-id="${escapeHtml(message.id)}"><div class="message-content user-edit-card"><textarea data-edit-input="${escapeHtml(message.id)}" maxlength="3000">${escapeHtml(message.text)}</textarea><div class="user-edit-actions"><button type="button" data-edit-cancel="${escapeHtml(message.id)}">Cancelar</button><button type="button" data-edit-save="${escapeHtml(message.id)}">Salvar e reenviar</button></div></div></article>`;
      }
      const editIco = window.HUB_ICONS?.svg ? window.HUB_ICONS.svg('edit', 13) : '';
      return `<article class="message-row user" data-message-id="${escapeHtml(message.id)}"><div class="message-content">${escapeHtml(message.text)}<div class="user-message-toolbar"><button type="button" data-edit-message="${escapeHtml(message.id)}" title="Editar pergunta" aria-label="Editar pergunta">${editIco} Editar</button></div></div></article>`;
    }
    const attachmentUrl = message.attachment ? safeExternalUrl(message.attachment.url) : '';
    const attachmentName = String(message.attachment?.fileName || message.attachment?.url || '');
    const attachmentIsImage = Boolean(message.attachment && (
      message.attachment.kind === 'image' ||
      message.attachment.kind === 'gif' ||
      /^image\//i.test(message.attachment.mime || '') ||
      /\.(?:png|jpe?g|gif|webp|svg)(?:[?#].*)?$/i.test(attachmentName)
    ));
    const attachmentIsGif = Boolean(message.attachment && (
      message.attachment.kind === 'gif' ||
      /image\/gif/i.test(message.attachment.mime || message.attachment.mimeType || '') ||
      /\.gif(?:[?#].*)?$/i.test(attachmentName)
    ));
    const attachmentActionBar = (() => {
      if (!message.attachment || (!message.attachment.primaryAction && !message.attachment.secondaryAction)) return '';
      const primary = message.attachment.primaryAction;
      const secondary = message.attachment.secondaryAction;
      const primaryHref = primary?.url ? safeExternalUrl(primary.url) : '';
      const secondaryHref = secondary?.url ? safeExternalUrl(secondary.url) : '';
      const extIco = window.HUB_ICONS?.svg ? window.HUB_ICONS.svg('external', 14) : '↗';
      const buttons = [
        primaryHref ? `<a class="attachment-primary-btn" href="${escapeHtml(primaryHref)}" target="_blank" rel="noopener noreferrer">${escapeHtml(primary.label || 'Abrir')} ${extIco}</a>` : '',
        secondaryHref ? `<a class="attachment-secondary-btn" href="${escapeHtml(secondaryHref)}" target="_blank" rel="noopener noreferrer">${escapeHtml(secondary.label || 'Abrir imagem em tela cheia')}</a>` : ''
      ].filter(Boolean).join('');
      return buttons ? `<div class="attachment-action-bar">${buttons}</div>` : '';
    })();
    const attachment = message.attachment && attachmentUrl
      ? (attachmentIsImage
          ? `<figure class="attachment-preview" data-media-kind="${attachmentIsGif ? 'gif' : 'image'}"><a class="attachment-media-link" href="${escapeHtml(attachmentUrl)}" target="_blank" rel="noopener noreferrer" title="Abrir imagem em tela cheia"><img src="${escapeHtml(attachmentUrl)}" alt="${escapeHtml(message.attachment.alt || message.attachment.fileName || 'Imagem anexada à resposta')}" loading="eager"></a>${attachmentActionBar}</figure>`
          : `<a class="attachment-link" href="${escapeHtml(attachmentUrl)}" target="_blank" rel="noopener noreferrer">${window.HUB_ICONS?.svg ? window.HUB_ICONS.svg('clip', 14) : ''} ${escapeHtml(message.attachment.fileName || 'Abrir anexo')}</a>`)
      : '';
    const existingActionUrls = new Set(
      (Array.isArray(message.components) ? message.components : [])
        .flatMap(c => Array.isArray(c?.actions) ? c.actions : [])
        .map(a => String(a?.url || '').replace(/^\.?\//, '').replace(/\/$/, '').toLowerCase())
    );
    const enrichedDeepLinks = (!message.streaming && !message.error && !message.ambiguity && window.HUB_ASSISTANT_CORE?.buildContextualDeepLinks)
      ? window.HUB_ASSISTANT_CORE.buildContextualDeepLinks({
          intent: message.meta?.intent || message.intent || '',
          cardId: message.meta?.cardId || message.cardId || '',
          subject: message.subject || message.context?.title || '',
          text: message.text || ''
        }).filter(a => !existingActionUrls.has(String(a.url || '').replace(/^\.?\//, '').replace(/\/$/, '').toLowerCase()))
      : [];
    const deepLinkStrip = enrichedDeepLinks.length
      ? renderComponents({
          ...message,
          components: [{ type: 'hub-actions', title: 'Atalho direto no HUB', actions: enrichedDeepLinks }]
        })
      : '';
    const effectiveOptions = (Array.isArray(message.options) && message.options.length)
      ? message.options
      : ((!message.streaming && !message.error && !message.ambiguity && window.HUB_ASSISTANT_CORE?.buildNextStepChips)
          ? window.HUB_ASSISTANT_CORE.buildNextStepChips({
              intent: message.meta?.intent || message.intent || '',
              cardId: message.meta?.cardId || message.cardId || '',
              context: message.context,
              subject: message.subject || ''
            })
          : []);
    const options = effectiveOptions.length
      ? `<div class="message-actions">${effectiveOptions.map(option => `<button type="button" class="${option.kind === 'exit' ? 'exit-option' : ''}" data-option-kind="${escapeHtml(option.kind)}" data-option-value="${escapeHtml(option.value)}">${escapeHtml(option.label)}</button>`).join('')}</div>`
      : '';
    const streamingClass = message.streaming ? ' streaming-message' : '';
    const avatarSvg = window.HUB_ICONS?.svg ? window.HUB_ICONS.svg('chat', 18) : '';
    return `<article class="message-row assistant${streamingClass}" data-message-id="${escapeHtml(message.id)}"><div class="assistant-avatar" aria-hidden="true">${avatarSvg}</div><div class="message-content ${message.error ? 'error-card' : ''}">${attachment}${renderContext(message)}<div class="assistant-response-text" data-assistant-text>${renderMessageBody(message)}</div>${message.streaming ? '<span class="stream-caret" aria-hidden="true"></span>' : ''}${renderInterrupted(message)}${renderAmbiguity(message)}${renderComponents(message)}${deepLinkStrip}${renderSources(message)}${renderKnowledge(message)}${options}${assistantActions(message)}</div></article>`;
  }

  function createNodeFromHtml(html) {
    const template = document.createElement('template');
    template.innerHTML = html.trim();
    return template.content.firstElementChild;
  }

  function renderMessages() {
    ensureComposerAttached();
    const conversation = currentConversation();
    const container = $('messages');
    const viewport = $('messageScroll');
    const keepBottom = isNearBottom(viewport);
    const home = state.view === 'home';
    $('welcome').hidden = !home;
    container.hidden = home;
    renderFavoritesHome();
    renderPopularQuestions();
    renderHomeConversationPanels();
    renderPinnedAnswer();
    syncViewUi();
    syncActiveContextUi();

    const visible = conversation.messages.slice(-state.renderLimit);
    const visibleIds = new Set(visible.map(message => message.id));
    container.querySelectorAll('[data-message-id]').forEach(node => {
      if (!visibleIds.has(node.dataset.messageId)) {
        state.messageFingerprints.delete(node.dataset.messageId);
        node.remove();
      }
    });

    let loadEarlier = container.querySelector('[data-load-earlier]');
    const hiddenCount = Math.max(0, conversation.messages.length - visible.length);
    if (hiddenCount > 0) {
      if (!loadEarlier) {
        loadEarlier = document.createElement('button');
        loadEarlier.type = 'button';
        loadEarlier.className = 'load-earlier-messages';
        loadEarlier.dataset.loadEarlier = 'true';
        container.prepend(loadEarlier);
      }
      loadEarlier.textContent = `Mostrar ${Math.min(80, hiddenCount)} mensagem(ns) anterior(es)`;
    } else if (loadEarlier) loadEarlier.remove();

    const typing = container.querySelector('[data-typing="true"]');
    for (const message of visible) {
      const fingerprint = messageFingerprint(message);
      let node = container.querySelector(`[data-message-id="${CSS.escape(message.id)}"]`);
      if (!node) {
        node = createNodeFromHtml(messageHtml(message));
      } else if (state.messageFingerprints.get(message.id) !== fingerprint) {
        const replacement = createNodeFromHtml(messageHtml(message));
        node.replaceWith(replacement);
        node = replacement;
      }
      state.messageFingerprints.set(message.id, fingerprint);
      container.insertBefore(node, typing || null);
    }

    if (state.sending) showTyping();
    else hideTyping();
    requestAnimationFrame(() => {
      ensureComposerAttached();
      if (keepBottom) scrollToBottom(false);
    });
  }

  function render() {
    ensureComposerAttached();
    syncAnonymousModeUi();
    ensureAssistantSidebarNav();
    renderMessages();
    syncSendingUi();
    ensureComposerAttached();
  }

  function hideTyping() {
    document.querySelectorAll('[data-typing="true"]').forEach(element => element.remove());
    $('messageScroll')?.setAttribute('aria-busy', 'false');
  }

  function syncSendingUi() {
    state.sending = Boolean(state.activeRequest);
    const input = $('messageInput');
    const sendButton = $('sendMessage');
    if (!state.sending) hideTyping();
    if (input && sendButton) {
      const hasDraft = Boolean(input.value.trim());
      const stopping = state.sending && !hasDraft;
      const replacing = state.sending && hasDraft;
      sendButton.disabled = !state.sending && !hasDraft;
      sendButton.dataset.mode = replacing ? 'replace' : (stopping ? 'stop' : 'send');
      sendButton.setAttribute('aria-busy', state.sending ? 'true' : 'false');
      sendButton.setAttribute('aria-label', replacing ? 'Interromper e enviar nova mensagem' : (stopping ? 'Interromper resposta' : 'Enviar mensagem'));
      sendButton.title = replacing ? 'Interromper resposta atual e enviar' : (stopping ? 'Interromper resposta' : 'Enviar');
      const icon = sendButton.querySelector('[aria-hidden="true"]');
      if (icon) icon.textContent = stopping ? '■' : '↑';
    }
    $('messageScroll')?.setAttribute('aria-busy', state.sending ? 'true' : 'false');
    const hint = $('composerHint');
    if (hint) hint.textContent = state.sending
      ? 'Digite outra pergunta e envie para substituir a resposta atual, ou deixe o campo vazio e use ■ para interromper.'
      : 'Enter envia · Shift + Enter quebra a linha';
    document.querySelectorAll('[data-prompt], [data-option-value]').forEach(button => { button.disabled = state.sending; });
    ensureComposerAttached();
  }

  function showTyping() {
    if (!state.activeRequest || document.querySelector('[data-typing="true"]')) return;
    $('messages').append($('typingTemplate').content.cloneNode(true));
    $('messageScroll')?.setAttribute('aria-busy', 'true');
    if (isNearBottom()) scrollToBottom(false);
  }

  function armMessageRequestTimeout(active, timeoutMs, reason = 'timeout') {
    clearTimeout(active?.timer);
    if (!active) return;
    active.timer = setTimeout(() => {
      if (state.activeRequest?.id !== active.id) return;
      active.reason = reason;
      active.controller.abort(reason);
    }, Math.max(1000, Number(timeoutMs || 25000)));
  }

  function touchMessageRequest(id, timeoutMs = Number(CONFIG.streamIdleTimeoutMs || 30000)) {
    const active = state.activeRequest;
    if (!active || active.id !== id) return false;
    armMessageRequestTimeout(active, timeoutMs, 'idle-timeout');
    return true;
  }

  function beginMessageRequest(timeoutMs = Number(CONFIG.requestStartTimeoutMs || CONFIG.requestTimeoutMs || 10000)) {
    abortMessageRequest('superseded');
    const id = ++state.requestSerial;
    const controller = new AbortController();
    const active = { id, controller, reason: '', timer: 0 };
    state.activeRequest = active;
    armMessageRequestTimeout(active, timeoutMs, 'start-timeout');
    syncSendingUi();
    showTyping();
    return active;
  }

  function finishMessageRequest(id) {
    const active = state.activeRequest;
    if (!active || active.id !== id) return false;
    clearTimeout(active.timer);
    state.activeRequest = null;
    syncSendingUi();
    return true;
  }

  function abortMessageRequest(reason = 'cancelled') {
    const active = state.activeRequest;
    if (!active) return false;
    active.reason = reason;
    clearTimeout(active.timer);
    try { active.controller.abort(reason); } catch {}
    state.activeRequest = null;
    syncSendingUi();
    return true;
  }

  function resolveConnectionState(status, label = '', { online = navigator.onLine !== false } = {}) {
    const clean = ['checking', 'online', 'degraded', 'offline'].includes(status) ? status : 'offline';
    if (!online && clean !== 'offline') {
      return { status: 'offline', label: 'Modo offline disponível', showBanner: true };
    }
    const defaultLabels = {
      checking: 'Verificando conexão',
      online: 'Conectado',
      degraded: 'Assistente indisponível',
      offline: 'Modo offline disponível'
    };
    return {
      status: clean,
      label: String(label || defaultLabels[clean] || defaultLabels.offline),
      showBanner: clean === 'offline' || clean === 'degraded'
    };
  }

  function setConnection(status, label) {
    const resolved = resolveConnectionState(status, label);
    state.connectionStatus = resolved.status;
    state.offline = resolved.status !== 'online';
    const banner = $('offlineBanner');
    if (banner) {
      banner.hidden = !resolved.showBanner;
      if (resolved.showBanner) {
        const msg = resolved.status === 'degraded'
          ? 'O Assistente está temporariamente indisponível, mas documentos e ferramentas do HUB continuam funcionando.'
          : 'Você está offline. Ainda consigo responder consultas acadêmicas essenciais e abrir conteúdo salvo localmente no HUB.';
        banner.innerHTML = `<span>${escapeHtml(msg)}</span> <button type="button" class="inline-runner-btn" data-launch-runner>Jogar offline</button>`;
        banner.querySelector('[data-launch-runner]')?.addEventListener('click', () => {
          window.HUB_NETWORK?.launchRunner?.();
        });
      } else {
        banner.innerHTML = '';
      }
    }
    const element = $('connectionState');
    if (!element) return;
    element.dataset.state = resolved.status;
    const textNode = [...element.childNodes].find(node => node.nodeType === Node.TEXT_NODE);
    if (textNode) textNode.textContent = ` ${resolved.label}`;
    else element.append(document.createTextNode(` ${resolved.label}`));
  }

  async function request(path, payload, options = {}) {
    if (!CONFIG.apiBaseUrl) throw new Error('A API do Assistente não está configurada nesta versão.');
    const normalized = typeof options === 'number' ? { timeoutMs: options } : (options || {});
    const timeoutMs = Number(normalized.timeoutMs || CONFIG.requestTimeoutMs || 10000);
    const ownController = normalized.signal ? null : new AbortController();
    const signal = normalized.signal || ownController.signal;
    const timer = ownController ? setTimeout(() => ownController.abort('timeout'), timeoutMs) : 0;
    try {
      const response = await fetch(apiUrl(path), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(telemetryPayload(payload)),
        signal
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error((data && typeof data.error === 'string' && data.error) || `Erro HTTP ${response.status}`);
      if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Resposta inválida do servidor.');
      return data;
    } finally { if (timer) clearTimeout(timer); }
  }

  async function requestStream(path, payload, { signal, onActivity, onEnvelope, onReplyStart, onDelta, onReplyEnd } = {}) {
    if (!CONFIG.apiBaseUrl) throw new Error('A API do Assistente não está configurada nesta versão.');
    const response = await fetch(apiUrl(path), {
      method:'POST',
      headers:{ 'content-type':'application/json', 'accept':'application/x-ndjson, application/json' },
      body:JSON.stringify(telemetryPayload(payload)),
      signal
    });
    const contentType = String(response.headers.get('content-type') || '');
    if (!response.ok) {
      const errorPayload = /json/iu.test(contentType) ? await response.json().catch(() => ({})) : {};
      throw new Error(errorPayload?.error || `Erro HTTP ${response.status}`);
    }
    if (!/application\/x-ndjson/iu.test(contentType) || !response.body?.getReader) {
      const jsonData = await response.json().catch(() => null);
      if (!jsonData || typeof jsonData !== 'object' || Array.isArray(jsonData)) {
        throw new Error('Resposta JSON inválida do servidor.');
      }
      if (window.HUB_ASSISTANT_CORE?.validateWorkerResponse) {
        const check = window.HUB_ASSISTANT_CORE.validateWorkerResponse(jsonData);
        if (!check.ok) throw new Error(check.reason || 'Resposta inválida do servidor.');
      }
      return { streamed:false, data:jsonData };
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let envelope = null;
    const consume = line => {
      if (!line.trim()) return;
      let event;
      try { event = JSON.parse(line); } catch { return; }
      if (!event || typeof event !== 'object') return;
      onActivity?.();
      if (event.type === 'envelope') { envelope = event.payload || {}; onEnvelope?.(envelope); }
      else if (event.type === 'reply-start') onReplyStart?.(event.reply || {});
      else if (event.type === 'reply-delta') onDelta?.(String(event.id || ''), String(event.delta || ''));
      else if (event.type === 'reply-end') onReplyEnd?.(String(event.id || ''));
    };
    while (true) {
      const { value, done } = await reader.read();
      buffer += decoder.decode(value || new Uint8Array(), { stream:!done });
      let newline = buffer.indexOf('\n');
      while (newline >= 0) {
        const line = buffer.slice(0, newline); buffer = buffer.slice(newline + 1); consume(line);
        newline = buffer.indexOf('\n');
      }
      if (done) break;
    }
    if (buffer.trim()) consume(buffer);
    return { streamed:true, data:envelope || {} };
  }

  async function checkHealth() {
    const serial = ++state.healthSerial;
    if (navigator.onLine === false) {
      setConnection('offline', 'Modo offline disponível');
      return false;
    }
    if (!CONFIG.apiBaseUrl) {
      setConnection('offline', 'API não configurada');
      return false;
    }
    if (location.protocol === 'https:' && String(CONFIG.apiBaseUrl).startsWith('http:')) {
      setConnection('offline', 'API HTTP bloqueada em página HTTPS');
      return false;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    try {
      const response = await fetch(apiUrl(CONFIG.healthPath || '/health'), { cache: 'no-store', signal: controller.signal });
      if (!response.ok) throw new Error();
      if (serial !== state.healthSerial) return false;
      setConnection('online', 'Conectado');
      return true;
    } catch {
      if (serial !== state.healthSerial) return false;
      if (navigator.onLine === false) setConnection('offline', 'Modo offline disponível');
      else setConnection('degraded', 'Assistente indisponível');
      return false;
    } finally { clearTimeout(timer); }
  }

  async function loadOfflineCatalog() {
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort('timeout'), 6000) : 0;
    try {
      const response = await fetch(CONFIG.offlineCatalogPath || 'offline-data.json', { cache: 'default', signal: controller ? controller.signal : undefined });
      if (!response.ok) throw new Error();
      const data = await response.json();
      state.offlineCatalog = data && typeof data === 'object' ? data : null;
    } catch { state.offlineCatalog = null; }
    finally { if (timer) clearTimeout(timer); }
  }

  async function loadOfflineAcademic() {
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort('timeout'), 6000) : 0;
    try {
      const response = await fetch(CONFIG.offlineAcademicPath || 'offline-academic.json', { cache:'default', signal: controller ? controller.signal : undefined });
      if (!response.ok) throw new Error();
      const data = await response.json();
      state.offlineAcademic = data && typeof data === 'object' ? data : null;
    } catch { state.offlineAcademic = null; }
    finally { if (timer) clearTimeout(timer); }
  }

  function normalizeOffline(value = '') {
    if (window.HUB_ASSISTANT_CORE?.normalizeQuery) return window.HUB_ASSISTANT_CORE.normalizeQuery(value);
    return safeText(value)
      .replace(/\[assar\b/gi, 'passar')
      .replace(/(\d+)\s*[ª]/g, '$1a')
      .replace(/(\d+)\s*[º°]/g, '$1o')
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
      .replace(/\btranacamento\b/g,'trancamento').replace(/\btrancamneto\b/g,'trancamento').replace(/\btrancmento\b/g,'trancamento')
      .replace(/\bmatricual\b/g,'matricula').replace(/\bmatriucula\b/g,'matricula')
      .replace(/\bcauculo\b/g,'calculo').replace(/\bcrecencio\b/g,'crescencio')
      .replace(/\bcaledario\b/g,'calendario').replace(/\bfluxogama\b/g,'fluxograma')
      .replace(/\b(?:estajio|estgio)\b/g,'estagio')
      .replace(/\b(?:atestdo|atestad)\b/g,'atestado')
      .replace(/\b(?:protcolo|protoclo)\b/g,'protocolo')
      .replace(/\b(?:auxilo|auxiilio)\b/g,'auxilio')
      .replace(/\b(?:bandejao|bandeco)\b/g,'refeitorio')
      .replace(/\bbusu\b/g,'buzu')
      .replace(/\bwi[\s-]?fi\b/g,'eduroam wifi')
      .replace(/\bhj\b/g,'hoje').replace(/\b(?:amnh|amnha)\b/g,'amanha')
      .replace(/\bsab\b/g,'sabado').replace(/\b(?:zap|wpp|whats)\b/g,'whatsapp')
      .replace(/\b(?:qnt|qnto|qto)\b/g,'quanto').replace(/\b(?:qts|qtas|qtos)\b/g,'quantas')
      .replace(/\b(?:discp|diciplina|mteria)\b/g,'disciplina')
      .replace(/\b(?:diciplinas|mterias)\b/g,'disciplinas')
      .replace(/\bprofa\b/g,'professora')
      .replace(/\bprereq(?:uisito)?s?\b/g,'pre requisito')
      .replace(/\bpre\s+req\b/g,'pre requisito')
      .replace(/\bq\s+aulas\b/g,'quais aulas').replace(/\bq\s+aula\b/g,'qual aula')
      .replace(/[^a-z0-9]+/g, ' ').trim();
  }

  function containsNormalizedPhrase(query, phrase) {
    if (window.HUB_ASSISTANT_CORE?.containsPhrase) return window.HUB_ASSISTANT_CORE.containsPhrase(query, phrase);
    const clean = normalizeOffline(phrase);
    if (!clean) return false;
    return (` ${query} `).includes(` ${clean} `);
  }

  function localProfessorFor(query) {
    const data = state.offlineAcademic;
    if (!data) return null;
    let best = null;
    for (const professor of data.professors || []) {
      const aliases = [professor.identifier, professor.name, ...(data.professorAliases?.[professor.name] || [])]
        .map(normalizeOffline).filter(Boolean).sort((a,b) => b.length-a.length);
      const queryTokens = query.split(/\s+/u).filter(Boolean);
      const professorCue = /\b(?:prof|professor|professora|docente|sala|horario|horarios|aula|classroom|contato|email)\b/u.test(query);
      const matched = aliases.find(alias => {
        if (!containsNormalizedPhrase(query, alias)) return false;
        if (alias.length <= 4 && queryTokens.length > 3 && !professorCue) return false;
        return true;
      });
      if (matched && (!best || matched.length > best.alias.length)) best = { professor, alias:matched };
    }
    return best?.professor || null;
  }

  const LOCAL_AMBIGUOUS_SHORT_ALIASES = new Set(['so', 'si', 'ma', 'es', 'ca', 'dc', 'pe', 'ed', 'bd']);
  function isSafeLocalDisciplineAlias(query, alias, { allowShortStandalone = false } = {}) {
    if (!containsNormalizedPhrase(query, alias)) return false;
    if (alias.length > 2) return true;
    if (alias === 'si' && /\b(?:curso\s+de\s+si|hub\s+si|bsi|si\s+ifba|si\s+vca)\b/u.test(query)) return false;
    if (alias === 'so' && /\bso\s+(?:quero|queria|preciso|precisa|tem|ha|na|no|para|pra|hoje|amanha|um|uma|que|se|o|a|os|as|nao|com|sem|pra)\b/u.test(query)) return false;
    if (alias === 'pe' && /\b(?:a\s+pe|de\s+pe|pe\s+de)\b/u.test(query)) return false;
    if (allowShortStandalone && query === alias) return true;
    if (LOCAL_AMBIGUOUS_SHORT_ALIASES.has(alias)) {
      return new RegExp(`(?:^|\\s)(?:horario|horarios|sala|salas|aula|aulas|professor|professora|prof|disciplina|materia|turma|pre\\s+requisito|carga\\s+horaria)\\s+(?:de\\s+|da\\s+|do\\s+)?${alias}(?:\\s|$)|(?:^|\\s)${alias}\\s+(?:horario|horarios|sala|salas|professor|aula|aulas|t3|t4)(?:\\s|$)`, 'u').test(query);
    }
    return true;
  }

  function localDisciplineFor(query, { allowShortStandalone = false } = {}) {
    const data = state.offlineAcademic;
    if (!data) return null;
    let best = null;
    const aliasesMap = data.disciplineAliases || {};
    for (const discipline of Object.keys(aliasesMap)) {
      const aliases = [discipline, data.disciplineCodes?.[discipline], ...(aliasesMap[discipline] || [])]
        .map(normalizeOffline).filter(Boolean).sort((a,b) => b.length-a.length);
      const matched = aliases.find(alias => isSafeLocalDisciplineAlias(query, alias, { allowShortStandalone }));
      if (matched && (!best || matched.length > best.alias.length)) best = { discipline, alias:matched };
    }
    if (best) return best.discipline;
    if (containsNormalizedPhrase(query, 'probabilidade e estatistica') || containsNormalizedPhrase(query, 'estatistica')) {
      return 'Probabilidade e Estatística';
    }
    return null;
  }

  function localSemesterFor(query, { allowBareNumber = false } = {}) {
    // Nunca trate um número solto como semestre. "aula dia 4" é uma data,
    // não uma consulta ao 4º semestre.
    const direct = query.match(/(?:^|\s)(?:semestre|periodo)\s*([1-8])(?:\s|$)|(?:^|\s)([1-8])\s*(?:o\s*)?(?:semestre|sem|periodo)(?:\s|$)/u);
    const directNumber = Number(direct?.[1] || direct?.[2] || 0);
    if (directNumber >= 1 && directNumber <= 8) return directNumber;
    const words = { primeiro:1, segundo:2, terceiro:3, quarto:4, quinto:5, sexto:6, setimo:7, oitavo:8, i:1, ii:2, iii:3, iv:4, v:5, vi:6, vii:7, viii:8 };
    for (const [word, number] of Object.entries(words)) {
      if (containsNormalizedPhrase(query, `${word} semestre`) || containsNormalizedPhrase(query, `semestre ${word}`)) return number;
      if (allowBareNumber && word.length > 2 && query === word) return number;
    }
    if (allowBareNumber) {
      const bare = query.match(/^([1-8])\s*o?$/u);
      if (bare) return Number(bare[1]);
    }
    return 0;
  }

  const LOCAL_WEEKDAY_MAP = [
    ['segunda','segunda-feira','seg'],
    ['terca','terça-feira','ter'],
    ['quarta','quarta-feira','qua'],
    ['quinta','quinta-feira','qui'],
    ['sexta','sexta-feira','sex'],
    ['sabado','sábado','sab'],
    ['domingo','domingo','dom']
  ];

  function localDayFor(query) {
    const hasDayCue = /\b(?:aula|aulas|horario|horarios|tem|quais|dia|grade|disciplina|disciplinas)\b/u.test(query);
    for (const [key, label, abbr] of LOCAL_WEEKDAY_MAP) {
      if (containsNormalizedPhrase(query, key) || containsNormalizedPhrase(query, `${key} feira`)) return label;
      if (hasDayCue && abbr !== 'sab' && containsNormalizedPhrase(query, abbr)) return label;
    }
    return '';
  }

  function resolveLocalBahiaDate(offsetDays = 0, nowMs = Date.now()) {
    const target = new Date(nowMs + offsetDays * 86400000);
    try {
      const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone:'America/Bahia', year:'numeric', month:'2-digit', day:'2-digit', weekday:'long'
      }).formatToParts(target);
      const get = t => parts.find(p => p.type === t)?.value || '';
      const yyyy = get('year'), mm = get('month'), dd = get('day');
      const enToPt = { monday:'segunda-feira', tuesday:'terça-feira', wednesday:'quarta-feira', thursday:'quinta-feira', friday:'sexta-feira', saturday:'sábado', sunday:'domingo' };
      return { iso:`${yyyy}-${mm}-${dd}`, ddmmyyyy:`${dd}/${mm}/${yyyy}`, ddmm:`${dd}/${mm}`, year:Number(yyyy), day:enToPt[get('weekday').toLowerCase()] || '' };
    } catch { return { iso:'', ddmmyyyy:'', ddmm:'', year:0, day:'' }; }
  }

  function localCalendarNoteForDate(info, data = state.offlineAcademic) {
    const cal = data?.calendar2027;
    if (!cal || !info?.iso) return { holiday:'', periodNote:'' };
    let holiday = '';
    if (info.year === 2027 && Array.isArray(cal.feriados)) {
      const hit = cal.feriados.find(f => String(f).startsWith(info.ddmm));
      if (hit) holiday = hit;
    }
    let periodNote = '';
    if (info.iso < '2027-03-01') {
      periodNote = 'Pelo Calendário 2027, as aulas de **2027.1** começam em **01/03/2027** (os horários abaixo seguem a prévia 2027.1).';
    } else if (info.iso >= '2027-03-25' && info.iso <= '2027-03-27') {
      periodNote = 'Data no período de recesso da **Semana Santa** (25/03 a 27/03/2027).';
    } else if (info.iso >= '2027-06-21' && info.iso <= '2027-06-26') {
      periodNote = 'Data no recesso de **São João** (21/06 a 26/06/2027).';
    } else if (info.iso >= '2027-07-15' && info.iso <= '2027-08-08') {
      periodNote = 'Data entre o encerramento de **2027.1** (14/07) e o início de **2027.2** (09/08/2027).';
    }
    return { holiday, periodNote };
  }

  function localTemporalFor(query, data = state.offlineAcademic, nowMs = Date.now()) {
    const explicit = localDayFor(query);
    if (explicit) {
      return { day:explicit, explicitWeekday:true, isRelative:false, temporalWord:explicit, dateLabel:'', isSunday:explicit==='domingo', holiday:'', periodNote:'' };
    }
    const hasAmanha = /\bamanha\b/u.test(query);
    const hasHoje = /\bhoje\b/u.test(query);
    const hasOntem = /\bontem\b/u.test(query);
    const hasAgora = /\b(?:agora|proxima\s+aula|proximas\s+aulas)\b/u.test(query);
    if (!hasAmanha && !hasHoje && !hasOntem && !hasAgora) return null;
    const offset = hasAmanha ? 1 : hasOntem ? -1 : 0;
    const temporalWord = hasAmanha ? 'amanhã' : hasOntem ? 'ontem' : 'hoje';
    const info = resolveLocalBahiaDate(offset, nowMs);
    const { holiday, periodNote } = localCalendarNoteForDate(info, data);
    return { day:info.day, explicitWeekday:false, isRelative:true, temporalWord, dateLabel:info.ddmmyyyy, isSunday:info.day==='domingo', holiday, periodNote };
  }

  function localScheduleAppComponents(data = state.offlineAcademic) {
    const scheduleUrl = String(data?.source?.url || data?.shortcuts?.schedule?.url || '').trim();
    const actions = [{ id:'open-grade-app', label:'Montador de Grade BSI', kind:'open-url', url:'apps/grade/' }];
    if (scheduleUrl) actions.push({ id:'open-schedule-sheet', label:'Quadro de Horários 2027.1 (Planilha)', kind:'open-url', url:scheduleUrl });
    return [{ type:'hub-actions', title:'Ferramentas de horários', actions }];
  }

  function buildLocalScheduleClarification(data, { temporal = null, customIntro = '' } = {}) {
    const periodLabel = localSchedulePeriodLabel(data);
    const hasActiveDay = Boolean(temporal?.day && !temporal?.isSunday);
    const dayCap = hasActiveDay ? capitalizeLabel(temporal.day) : '';
    const notes = [];
    if (customIntro) notes.push(customIntro);
    else if (temporal?.isSunday) {
      const whenText = temporal.dateLabel ? `${capitalizeLabel(temporal.temporalWord)} (${temporal.dateLabel}) é **domingo**` : '**Domingo**';
      notes.push(`${whenText} — não há aulas regulares aos domingos no BSI.`);
    } else if (temporal?.isRelative && temporal?.day) {
      const whenText = temporal.dateLabel ? `${capitalizeLabel(temporal.temporalWord)} (${temporal.dateLabel}) é **${temporal.day}**` : `${capitalizeLabel(temporal.temporalWord)} é **${temporal.day}**`;
      notes.push(`${whenText}.`);
    } else {
      notes.push(`Consulte os horários da prévia **BSI ${periodLabel}**.`);
    }
    if (temporal?.holiday) notes.push(`Feriado no Calendário 2027: **${temporal.holiday}**.`);
    if (temporal?.periodNote) notes.push(temporal.periodNote);
    notes.push('Para mostrar exatamente as suas aulas, informe o **semestre**, a **disciplina** ou o **professor(a)** — ou escolha um semestre abaixo:');
    const options = [1,2,3,4,5,6,7,8].map(n => ({
      id:`sem-${n}`,
      label:hasActiveDay ? `${n}º sem. (${dayCap.split('-')[0]})` : `${n}º semestre`,
      value:hasActiveDay ? `Aulas de ${temporal.day} do ${n}º semestre` : `Horários do ${n}º semestre 2027.1`,
      kind:'choice'
    }));
    return {
      text:`**Qual semestre, disciplina ou professor(a)?**\n\n${notes.join('\n\n')}`,
      intent:'clarification', cardId:'schedule-clarification',
      options, components:localScheduleAppComponents(data), sources:localScheduleSources(data),
      context:{ kind:'pending-schedule', day:hasActiveDay ? temporal.day : '', temporalWord:temporal?.temporalWord || '', dateLabel:temporal?.dateLabel || '', title:hasActiveDay ? `Aulas de ${temporal.day}` : 'Horários 2027.1' },
      titleHint:hasActiveDay ? `Aulas de ${temporal.day}` : 'Horários 2027.1', sync:true,
      subject:hasActiveDay ? `Aulas de ${temporal.day}` : 'Consultar horários 2027.1'
    };
  }

  function localClassroomCodeForRow(row = {}) {
    const data = state.offlineAcademic || {};
    if (data.period && data.period !== '2026.2') return '';
    const byDiscipline = data.classroomCodes20262 || {};
    return String(byDiscipline[row.discipline] || '').trim();
  }

  function localSchedulePeriodLabel(data = {}) {
    const period = data.period || '2027.1';
    if (data.isPreliminary || data.scheduleStatus === 'preliminar') {
      const raw = String(data.source?.version || 'Prévia 16/12/2026').replace(/\(([^)]+)\)/g, '$1').replace(/\s+/g, ' ').trim();
      return `${period} (${raw})`;
    }
    return period;
  }

  function localPreliminaryNotice(data = {}) {
    if (!data.isPreliminary && data.scheduleStatus !== 'preliminar') return '';
    const raw = String(data.source?.version || 'Prévia 16/12/2026').replace(/\(([^)]+)\)/g, '$1').replace(/\s+/g, ' ').trim();
    return `\n\n⚠️ **${raw}:** salas ainda não informadas; horários e salas podem sofrer ajustes antes do início das aulas.`;
  }

  function capitalizeLabel(value = '') {
    const text = safeText(value).trim();
    return text ? `${text.charAt(0).toUpperCase()}${text.slice(1)}` : '';
  }

  function formatRoomValue(room = '') {
    const clean = safeText(room).trim();
    if (!clean || /^sala\s+n[aã]o\s+informada$/i.test(clean) || /^n[aã]o\s+informada$/i.test(clean)) return 'Não informada';
    return clean.replace(/^sala\s+/i, '');
  }

  function formatCreditsLabel(credits) {
    const n = Number(credits || 0);
    if (!n) return '';
    return `${n} ${n === 1 ? 'crédito' : 'créditos'}`;
  }

  function groupScheduleRowsByOffer(rows = []) {
    const grouped = [];
    const byKey = new Map();
    for (const row of rows) {
      const key = row.offerCode ? `${row.offerCode}|${row.hours}` : `${row.discipline}|${row.semester}|${row.professor}|${row.hours}|${row.day}`;
      const existing = byKey.get(key);
      if (existing) {
        if (row.day && !existing._days.includes(row.day)) existing._days.push(row.day);
      } else {
        const clone = { ...row, _days: row.day ? [row.day] : [] };
        byKey.set(key, clone);
        grouped.push(clone);
      }
    }
    return grouped.map(item => ({ ...item, day: item._days.join(' e ') || item.day || '' }));
  }

  function formatLocalScheduleRows(rows = [], { includeClassroom = false, includeProfessor = true, includeSemester = true, groupMultiDay = true } = {}) {
    const list = groupMultiDay ? groupScheduleRowsByOffer(rows) : rows;
    return list.map(row => {
      const code = includeClassroom ? localClassroomCodeForRow(row) : '';
      const credits = formatCreditsLabel(row.credits);
      const offerLine = row.offerCode
        ? `- Oferta: \`${row.offerCode}\`${credits ? ` · ${credits}` : ''}`
        : (credits ? `- Carga: ${credits}` : '');
      const dayText = capitalizeLabel(row.day);
      const timeText = [dayText, safeText(row.hours).trim()].filter(Boolean).join(', ');
      const lines = [
        `**${row.discipline}**${includeSemester && row.semester ? ` (${row.semester})` : ''}`,
        offerLine,
        includeProfessor && row.professor ? `- Professor: ${row.professor}` : '',
        timeText ? `- Horário: ${timeText}` : '',
        `- Sala: ${formatRoomValue(row.room)}`,
        code ? `- Classroom: \`${code}\`` : ''
      ].filter(Boolean);
      return lines.join('\n');
    }).join('\n\n');
  }

  function matchLocalOptativas(query = '') {
    if (!/\boptativas?\b/u.test(query)) return [];
    const letters = new Set();
    const multiRe = /\boptativas?\s+([a-d])(?:\s*(?:e|ou)\s+(?:optativa\s+)?([a-d]))+/gu;
    let m;
    while ((m = multiRe.exec(query)) !== null) {
      const seg = m[0].replace(/\boptativas?\b/gu, ' ');
      for (const hit of seg.matchAll(/\b([a-d])\b/gu)) letters.add(hit[1].toUpperCase());
    }
    for (const hit of query.matchAll(/\boptativa\s*([a-d])\b/gu)) {
      letters.add(hit[1].toUpperCase());
    }
    return [...letters].map(l => `Optativa ${l}`);
  }

  const LOCAL_OPTATIVA_TITLE_NOTE = '\n\nℹ️ **Sobre o nome específico das optativas:** na prévia 2027.1 as turmas aparecem apenas como _Optativa A / C / D_; os títulos específicos são definidos pelo Colegiado do BSI (após consulta de oferta) antes da matrícula. Confira o catálogo oficial de optativas do PPC 2024 no app **Fluxogramas**.';

  function isLocalSubjectiveRankingQuery(query = '') {
    return /\b(?:professor(?:es|as?)?|docentes?|materias?|disciplinas?|cadeiras?|aulas?)\b.*\b(?:mais\s+(?:dificil|dificeis|facil|faceis|puxad[oa]s?|pesad[oa]s?|chat[oa]s?|legais?|legal|boas?|bons?)|pior(?:es)?|melhor(?:es)?|carrasco|carrascos|reprova\s+mais)\b/u.test(query)
      || /\b(?:mais\s+(?:dificil|dificeis|facil|faceis|puxad[oa]s?|pesad[oa]s?)|pior(?:es)?|melhor(?:es)?|carrasco|carrascos)\b.*\b(?:professor(?:es|as?)?|docentes?|materias?|disciplinas?|cadeiras?)\b/u.test(query);
  }

  function isLocalCalculusHumorRequest(query = '') {
    const q = normalizeOffline(query);
    return /\b(?:como|dicas?|jeito|forma|segredo)\b[\s\S]{0,90}\b(?:passar|assar|aprovar|aprovado|aprovada)\b[\s\S]{0,70}\b(?:calculo|calc)\b/u.test(q)
      || /\b(?:calculo|calc)\b[\s\S]{0,70}\b(?:como|dicas?|jeito|forma|segredo)\b[\s\S]{0,90}\b(?:passar|assar|aprovar|aprovado|aprovada)\b/u.test(q);
  }

  function isSimpleLocalSuapRequest(query = '') {
    return /^(?:suap|abrir suap|abre suap|acessar suap|acesso ao suap|link do suap|qual o link do suap|onde entro no suap)$/u.test(query);
  }

  function isSimpleLocalBaremaRequest(query = '') {
    if (!/\bbarema\b/u.test(query)) return false;
    if (/\b(?:atual|novo|antigo|anterior|2010|2017|2024|ppc|matriz|comprovante|comprovacao|comprovação|classificar|encaixar|item)\b/u.test(query)) return false;
    return /^(?:barema|abrir barema|abre o barema|quero o barema|link do barema|planilha do barema)$/u.test(query);
  }

  function isSimpleLocalPpcRequest(query = '') {
    return /^(?:ppc|ppc do bsi|abrir ppc|abre o ppc|quero o ppc|link do ppc|projeto pedagogico|projeto pedagogico do curso|me mostre o ppc)$/u.test(query);
  }

  function isSimpleLocalCalendarRequest(query = '') {
    if (!/\bcalendario\b/u.test(query)) return false;
    if (/\b(?:trancar|trancamento|matricula|rematricula|estagio|tcc|barema|auxilio|paae|protocolo|jubilamento|requisito|equivalencia|aproveitamento)\b/u.test(query)) return false;
    return /^(?:calendario|calendario academico|calendario letivo|calendario do ifba|abrir calendario|abre o calendario|link do calendario|qual o calendario|onde esta o calendario|me mostre o calendario(?: academico)?|calendario 2026|calendario 2026 2|calendario 2027|calendario 2027 1|calendario 2027 2)$/u.test(query);
  }

  function isSimpleLocalAssistanceRequest(query = '') {
    if (/\b(?:whatsapp|contato|email|e\s+mail|telefone|ramal|instagram)\b.*\b(?:servico\s+social|assistente\s+social)\b/u.test(query)) return false;
    return /^(?:auxilio|auxilios|auxilio estudantil|auxilios estudantis|assistencia estudantil|paae|quais auxilios|quais auxilios estudantis|como pedir auxilio|como pedir auxilio estudantil)$/u.test(query)
      || /\b(?:paae|auxilio\s+(?:transporte|moradia|alimentacao|oculos|copia|impressao|aquisicoes|estudantil|permanencia)|bolsa\s+(?:estudo|pina|paae))\b/u.test(query)
      || /\b(?:como|onde|quais|valor|valores|solicitar|pedir|funciona|edital|inscrever)\b.*\b(?:auxilio|auxilios|assistencia\s+estudantil)\b/u.test(query);
  }

  function hasLocalAcademicCue(query = '') {
    return /\b(?:sala|salas|classroom|horario|horarios|aula|aulas|dia|dias|prof|professor|professora|quem da|quem ensina|email|e mail|contato|segunda|terca|quarta|quinta|sexta|sabado|domingo|hoje|amanha)\b/u.test(query);
  }

  function isLocalReligiousExemptionQuery(query = '') {
    return /\b(?:guarda\s+religiosa|crenca\s+religiosa|motivo\s+religioso|por\s+religiao|prestacao\s+alternativa|adventista|sabatista)\b/u.test(query)
      || (/\b(?:religiao|religioso|religiosa|crenca)\b/u.test(query) && /\b(?:sabado|aula|prova|falta|faltar|abono|dispensa)\b/u.test(query));
  }

  function isLocalTccSearchQuery(query = '') {
    if (/\b(?:regras?|regulamento|etapas?|prazo|prazos|notas?|horario|horarios|sala|sup42|sisv34|sisv35)\b/u.test(query)) return false;
    return /\b(?:ver|buscar|pesquisar|procurar|encontrar|consultar|listar|exemplos?\s+de)\b.*\b(?:tccs?|monografias?|trabalhos?\s+de\s+conclusao)\b/u.test(query)
      || /\b(?:tccs?|monografias?)\b.*\b(?:publicados?|defendidos?|anteriores?|antigos?|sobre|ri\s*ifba|repositorio)\b/u.test(query);
  }

  function matchLocalFaqGuide(query = '', data = null) {
    const guides = [...(Array.isArray(data?.faqGuides) ? data.faqGuides : [])]
      .sort((a, b) => Number(b?.priority || 0) - Number(a?.priority || 0));
    for (const guide of guides) {
      const excludes = Array.isArray(guide?.exclude) ? guide.exclude : [];
      const excluded = excludes.some(raw => {
        try { return new RegExp(raw, 'iu').test(query); } catch { return false; }
      });
      if (excluded) continue;
      const patterns = Array.isArray(guide?.patterns) ? guide.patterns : [];
      for (const rawPattern of patterns) {
        try {
          if (new RegExp(rawPattern, 'iu').test(query)) return guide;
        } catch {}
      }
    }
    return null;
  }

  function localCalendarSubAnswer(query = '', data = null, localAction = null) {
    const cal = data?.calendar2027;
    if (!cal) return null;
    const s1 = cal.semesters?.['2027.1'];
    const s2 = cal.semesters?.['2027.2'];
    const rec = cal.recessosEventos || {};
    if (!s1 || !s2) return null;
    if (isLocalReligiousExemptionQuery(query) || isLocalTccSearchQuery(query)) return null;
    const isFaqPriority = /\b(?:quanto\s+preciso\s+(?:tirar\s+)?(?:na\s+final|pra\s+passar|para\s+passar)|quanto\s+tira\s+na\s+final|nota\s+p(?:ra|ara)\s+passar|passar\s+na\s+final|nota\s+na\s+final|media\s+final|media\s+minima|reprovacao\s+direta|quantas?\s+faltas?|teto\s+de\s+faltas?|segunda\s+chamada|2a\s+chamada|revisao\s+de\s+(?:prova|exame|nota)|atestado\s+medico|atestado\b.*\b(?:final|falta|protocolo)|exercicios?\s+domiciliares?|atendimento\s+domiciliar|regime\s+domiciliar|quebra\s+de\s+pre|sem\s+pre\s*requisito|co\s*requisito|declaracao\s+de\s+(?:matricula|vinculo)|atestado\s+de\s+matricula|comprovante\s+de\s+(?:matricula|vinculo)|como\s+funciona|onde\s+ver|onde\s+abrir|como\s+pedir|como\s+emitir|aproveitamento|reaproveitamento|conhecimentos?\s+previos?|\bacp\b|dispensa\s+de\s+(?:disciplina|materia|componente)|transferencia\s+(?:interna|externa)|portador\s+de\s+diploma|jubilamento|jubilad[oa]|jubilar|prazo\s+maximo\s+(?:de\s+integralizacao|para\s+(?:formar|concluir))|tempo\s+maximo|integralizacao\s+curricular|perda\s+de\s+matricula|cancelamento\s+de\s+matricula|trancamento\s+(?:total|parcial)|posso\s+trancar|quantos?\s+(?:semestres?|anos?|vezes?)\s+.*\b(?:trancar|trancamento|formar|concluir)|destrancar|provas?\s+(?:passadas?|antigas?|anteriores?)|atividades?\s+(?:passadas?|antigas?)|ementa|ementas|ementario|plano\s+de\s+ensino|caracterizacao\s+de\s+experiencia|aproveitamento\s+profissional|convalida\w*\s+(?:de\s+)?estagio|termo\s+de\s+compromisso|grupos?\s+de\s+estagio|vagas?\s+de\s+estagio|lei\s+do\s+estagio|11\.?788|recesso\s+(?:remunerado|do\s+estagio)|10\s+estagiarios|(?:quero|onde|achar|encontrar|procurar|buscar|conseguir|vagas?|grupos?|documentos?|como\s+fazer|regras?)\b[^?!]{0,40}\bestagio|estagio\b[^?!]{0,40}\b(?:vaga|vagas|grupo|grupos|whatsapp|iel|ciee|nube|solides|obrigatorio|nao\s+obrigatorio|clt|trabalho|emprego|autonomo|orientador|convenio|termo|documentos?|regras?|prorrogacao|2024|onde|achar|encontrar)|(?:quero|como|preciso)\s+fazer\s+(?:o\s+)?(?:tcc|pfc|acex|extensao)|termo\s+de\s+aceite|sumula\s+de\s+projeto|trocar\s+(?:de\s+)?orientador|banca\s+de\s+tcc|coeficiente\s+de\s+(?:rendimento|aproveitamento)|\bcre\b|\bcap\b|prioridade\s+(?:de\s+|na\s+)?matricula|turma\s+lotada|choque\s+de\s+horario|minimo\s+de\s+disciplinas|capne|napne|acessibilidade|neurodivergent\w*|libras|nome\s+social|ausencia\s+docente|reposicao\s+de\s+aulas?|repor\s+aulas?|btech|b\s+tech|empresa\s+junior|sinistra|atletica|grupy(?:\s*vca)?|comunidade\s+python|coletivo\s+lovelace|lovelace|\benac\b|colegiado|representante\s+discente|\bnde\b|caac|\bacc\b|pesquisa\s+publica\s+sei|acompanhar\s+(?:o\s+)?(?:processo|protocolo)|consultar\s+(?:o\s+)?(?:processo|protocolo)|protocolo|protocolar|requerimento|certificados?\s+(?:de|do|da|dos|das)\s+(?:eventos?|week\s*it|sactec|grupy|minicursos?|palestras?|participacao|ifba)|portal\s+(?:de|dos?)\s+certificados?|site\s+(?:de|dos?)\s+certificados?|emitir\s+certificados?|baixar\s+certificados?|certificados\s+conquista|email\s+institucional|e\s+mail\s+institucional|conta\s+institucional|beneficios?\s+(?:do\s+email|estudantis?|de\s+estudante)|github\s+(?:student|education|pack)|jetbrains|office\s*365|microsoft\s*365|azure\s+for\s+students|canva\s+(?:pro|education)|figma\s+education|notion\s+education|eduroam|sem\s+internet|sem\s+conexao|modo\s+offline|funciona\s+offline|usar\s+offline|onibus|buzu|busao|vodebuzu|cittamobi|atuv|\bcie\b|12\.?933|passe\s+estudantil|carteirinha|\bdne\b|meia\s+entrada|refeitorio|cantina|\bru\b|catraca|biometria|quantas?\s+optativas?|grupos?\s+de\s+optativas?|manual\s+(?:de\s+)?sobrevivencia|guia\s+d[eo]s?\s+calouros?|dicas?\s+(?:para|pra)\s+calouros?|manual\s+do\s+dasi|sou\s+calour[oa]|matematica\s+para\s+gente\s+grande|(?:videoaulas?|canal|youtube)\s+(?:do\s+)?(?:prof(?:essor)?\s+)?allan|khan\s+academy|professor\s+ferretto|ferretto|papre|regulamento\s+discente|86\/2022|saude\s+mental|apoio\s+psicologico|atendimento\s+psicologico|nuppsi|caps\s*ii|caps[\s-]*ad|\bcvv\b|\b188\b|telefones?\s+(?:de\s+)?emergencia|numeros?\s+(?:de\s+)?emergencia|samu|bombeiros|defesa\s+civil|\b190\b|\b192\b|\b193\b|\b197\b|\b199\b|\b180\b|disque\s+100|endereco\s+do\s+(?:ifba|campus)|zabele|45\.?078[\s-]?900|bloco\s+c|bloco\s+cvt|h408|\bgae\b|pibic|pibiti|polo\s+de\s+inovacao|residencia\s+em\s+tic|arinter|lingoquest|proex|monitoria|canais?\s+de\s+estudo|turno\s+noturno|estudar\s+a\s+noite)\b/u.test(query);
    if (isFaqPriority && !/\bcalendario\b/u.test(query)) return null;
    const hasCalCue = /\b(?:calendario|feriado|feriados|ferias|recesso|carnaval|semana\s+santa|sao\s+joao|sactec|novembro\s+negro|colacao|formatura|diploma|trancamento|trancar|reintegracao|provas?\s+finais|renovacao|rematricula|reajuste|acolhimento|sabados?\s+letivos?|2028)\b/u.test(query)
      || /\b(?:inicio|comeca|comecam|comeco|termino|termina|fim|volta|voltam|retorno)\b.*\b(?:semestre|aulas|ano\s+letivo)\b/u.test(query)
      || /\b(?:quando|datas?|prazo)\b.*\b(?:matricula|aulas|provas?\s+finais|ferias)\b/u.test(query)
      || /\b(?:ate\s+que\s+dia|quando|prazo|limite|ultimo\s+dia)\b.*\b(?:notas?|resultados?\s+parciais?|media\s+parcial)\b/u.test(query)
      || /\b(?:passar|lancar|postar|divulgar|publicar|entregar|sair|saem)\b.*\b(?:notas?|resultados?)\b/u.test(query)
      || /\b(?:notas?|pfc|tcc)\b.*\b(?:suap|prazo|limite|2026\s*2|antes\s+da\s+final)\b/u.test(query)
      || /\b(?:prazo|limite)\b.*\b(?:notas?|pfc|tcc)\b/u.test(query);
    if (!hasCalCue) return null;
    const item = data.shortcuts?.calendar || {};
    const appUrl = String(item.url || 'apps/calendario/').trim();
    const pdfUrl = String(item.pdfUrl || '').trim();
    const sourceTitle = String(item.sourceTitle || `Calendário Acadêmico IFBA VCA 2027 — Graduação (Processo SEI ${cal.processoSei})`).trim();
    const components = appUrl && localAction ? [localAction('Calendário Acadêmico 2027', appUrl, 'Abrir Calendário Acadêmico')] : [];
    const sources = localCalendarSources(data);
    const knowledge = localSourceKnowledge({ title: sourceTitle, url: pdfUrl || appUrl, verifiedAt: item.verifiedAt || data.updatedAt });
    const wrap = (cardId, subject, text, extra = {}) => ({ text, cardId, intent:'calendar', components, sources, knowledge, context:null, clearsContext:true, titleHint:subject, sync:true, subject, ...extra });

    if (/\b(?:sabados?\s+letivos?)\b/u.test(query)) {
      return wrap('calendar-sabados', 'Sábados letivos 2027', `**Sábados Letivos — Graduação 2027**\nProcesso SEI \`${cal.processoSei}\`\n\n- **2027.1:** **${s1.sabadosLetivos} sábados letivos** (${s1.diasLetivos} dias letivos, de ${s1.inicio} a ${s1.termino})\n- **2027.2:** **${s2.sabadosLetivos} sábados letivos** (${s2.diasLetivos} dias letivos, de ${s2.inicio} a ${s2.termino})\n\nPara consultar as disciplinas com aula aos sábados na prévia 2027.1, pergunte _"aulas de sábado"_.`);
    }
    if (/\b(?:feriado|feriados)\b/u.test(query)) {
      return wrap('calendar-feriados', 'Feriados 2027', `**Feriados — Calendário Acadêmico 2027**\n\n${(cal.feriados || []).map(f => `- ${f}`).join('\n')}`);
    }
    if (/\b(?:ferias|recesso|carnaval|semana\s+santa|sao\s+joao|sactec|novembro\s+negro)\b/u.test(query)) {
      return wrap('calendar-recessos', 'Recessos e eventos 2027', `**Recessos, Férias Docentes e Eventos — 2027**\n\n- Férias docentes (1ª parcela): ${rec.feriasDocentes1}\n- Férias docentes (2ª parcela): ${rec.feriasDocentes2}\n- Carnaval: ${rec.carnaval}\n- Semana Santa: ${rec.semanaSanta}\n- São João: ${rec.saoJoao}\n- SACTEC: ${rec.sactec}\n- Novembro Negro: ${rec.novembroNegro}\n- Previsão de início de 2028.1: **${rec.previsaoInicio2028_1}**`);
    }
    if (/\b(?:trancamento|trancar|reintegracao)\b/u.test(query)) {
      return wrap('calendar-trancamento', 'Prazos de trancamento 2027', `**Prazos de Trancamento, ACP e Reintegração — 2027**\nProcesso SEI \`${cal.processoSei}\`\n\n**2027.1**\n- Trancamento (25%) e Conhecimentos Prévios: até **${s1.limiteTrancamento25}**\n- Guarda religiosa: até **${s1.limiteGuardaReligiosa}**\n\n**2027.2**\n- Trancamento (25%) e Conhecimentos Prévios: até **${s2.limiteTrancamento25}**\n- Guarda religiosa: até **${s2.limiteGuardaReligiosa}**\n\n**Reintegração de curso**\n- Para 2027.2: até **18/06/2027**\n- Para 2028.1: até **26/11/2027**`);
    }
    if (/\b(?:colacao|formatura|diploma)\b/u.test(query)) {
      return wrap('calendar-colacao', 'Colação de Grau 2027', `**Colação de Grau Ordinária — Graduação 2027**\n\n- **1ª Colação de Grau:** **${s1.colacaoGrauOrdinaria}** (requerimento até ${s1.requerimentoColacaoGrau})\n- **2ª Colação de Grau:** **${s2.colacaoGrauOrdinaria}** (requerimento até ${s2.requerimentoColacaoGrau})`);
    }
    if (/\b(?:prova\s+final|provas\s+finais|notas\s+suap|resultado|resultados|pfc)\b/u.test(query)
      || /\b(?:passar|lancar|postar|divulgar|publicar|entregar|sair|saem|ate\s+que\s+dia|prazo|limite)\b.*\b(?:notas?|resultados?\s+parciais?)\b/u.test(query)
      || (/\b(?:notas?|resultados?)\b/u.test(query) && /\b(?:antes\s+da\s+final|parciais?|suap|final)\b/u.test(query))
      || (/\btcc\b/u.test(query) && /\b(?:nota|notas|prazo|limite)\b/u.test(query))) {
      return wrap('calendar-provas-finais', 'Provas finais e notas 2027', `**Provas Finais, Resultados e Notas — 2027**\n\n**2027.1**\n- Resultados parciais (antes da final): **${s1.resultadosParciais}**\n- Provas finais: **${s1.provasFinais}**\n- Resultados finais e SUAP: **${s1.resultadosFinais}**\n\n**2027.2**\n- Resultados parciais (antes da final): **${s2.resultadosParciais}**\n- Provas finais: **${s2.provasFinais}**\n- Resultados finais: **${s2.resultadosFinais}**\n- Último dia de notas no SUAP: **${s2.ultimoDiaNotasSuap}**\n\n**Limite de notas de PFC / TCC**\n- 2026.2: até **${s1.limiteNotasPfcTccAnterior2026_2}**\n- 2027.1: até **${s1.limiteNotasPfcTcc}**\n- 2027.2: até **${s2.limiteNotasPfcTcc}**`);
    }
    if (/\b(?:renovacao|rematricula|reajuste|acolhimento)\b/u.test(query) || (/\bmatricula\b/u.test(query) && /\b(?:quando|data|datas|prazo|2027)\b/u.test(query))) {
      return wrap('calendar-matriculas', 'Matrículas 2027', `**Matrículas e Acolhimento — Graduação 2027**\n\n**2027.1**\n- Renovação de matrícula: **${s1.renovacaoMatricula}**\n- Reajustes: **${s1.reajustesMatricula}**\n- Orientação da coordenação: ${s1.orientacaoCoordenacao}\n- Acolhimento de ingressantes: ${s1.acolhimentoIngressantes}\n\n**2027.2**\n- Renovação de matrícula: **${s2.renovacaoMatricula}**\n- Reajustes: **${s2.reajustesMatricula}**\n- Orientação da coordenação: ${s2.orientacaoCoordenacao}\n- Acolhimento de ingressantes: ${s2.acolhimentoIngressantes}`);
    }
    return wrap('calendar-geral', 'Calendário Acadêmico 2027', `**Calendário Acadêmico 2027 — Graduação (IFBA VCA)**\nProcesso SEI \`${cal.processoSei}\`\n\n**2027.1** (${s1.diasLetivos} dias letivos)\n- Renovação de matrícula: ${s1.renovacaoMatricula}\n- Reajustes: ${s1.reajustesMatricula}\n- Período de aulas: **${s1.inicio}** a **${s1.termino}**\n- Trancamento (25%) e Conhecimentos Prévios: até **${s1.limiteTrancamento25}**\n- Provas finais: ${s1.provasFinais}\n- Resultados finais e SUAP: ${s1.resultadosFinais}\n- 1ª Colação de Grau: ${s1.colacaoGrauOrdinaria} (requerimento até ${s1.requerimentoColacaoGrau})\n\n**2027.2** (${s2.diasLetivos} dias letivos)\n- Renovação de matrícula: ${s2.renovacaoMatricula}\n- Reajustes: ${s2.reajustesMatricula}\n- Período de aulas: **${s2.inicio}** a **${s2.termino}**\n- Trancamento (25%) e Conhecimentos Prévios: até **${s2.limiteTrancamento25}**\n- Provas finais: ${s2.provasFinais}\n- Resultados finais: ${s2.resultadosFinais} (SUAP até ${s2.ultimoDiaNotasSuap})\n- 2ª Colação de Grau: ${s2.colacaoGrauOrdinaria} (requerimento até ${s2.requerimentoColacaoGrau})\n\n**Recessos e eventos**\n- Férias docentes: ${rec.feriasDocentes1} e ${rec.feriasDocentes2}\n- Carnaval: ${rec.carnaval}\n- Semana Santa: ${rec.semanaSanta}\n- São João: ${rec.saoJoao}\n- SACTEC: ${rec.sactec}\n- Novembro Negro: ${rec.novembroNegro}\n- Previsão de início de 2028.1: **${rec.previsaoInicio2028_1}**`, {
      attachment: {
        kind:'image', mime:'image/png', mimeType:'image/png',
        fileName:'calendario-academico-2027.png',
        alt:'Calendário Acadêmico IFBA Vitória da Conquista 2027 — Graduação',
        url:'apps/assistente/assets/calendario-academico-2027.png',
        primaryAction:{ label:'Abrir Calendário Acadêmico', url:appUrl },
        secondaryAction:{ label:'Abrir imagem em tela cheia', url:'apps/assistente/assets/calendario-academico-2027.png' }
      }
    });
  }

  function dedupeLocalSources(items = [], limit = 3) {
    const seen = new Set();
    const out = [];
    for (const item of Array.isArray(items) ? items : []) {
      if (!item || !item.url) continue;
      const rawUrl = String(item.url).trim();
      if (!rawUrl || /^apps\/assistente\/?$/i.test(rawUrl)) continue;
      const key = `${rawUrl.replace(/\/$/, '').toLowerCase()}|${Number(item.page || 0)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        title: String(item.title || 'Fonte oficial').trim(),
        url: rawUrl,
        ...(item.pdfUrl ? { pdfUrl: String(item.pdfUrl).trim() } : {}),
        ...(item.page ? { page: Number(item.page) } : {}),
        kind: item.kind || (/\.pdf$/i.test(rawUrl) ? 'document' : /^apps\//i.test(rawUrl) ? 'app' : 'link'),
        verification: item.verification || { verified: true }
      });
      if (out.length >= limit) break;
    }
    return out;
  }

  function localScheduleSources(data = state.offlineAcademic) {
    const url = String(data?.source?.url || data?.shortcuts?.schedule?.url || '').trim();
    const title = String(data?.source?.title || data?.shortcuts?.schedule?.title || 'Quadro de Horários BSI 2027.1').trim();
    return url ? dedupeLocalSources([{ title, url, kind: 'spreadsheet', verification: { verified: true } }], 1) : [];
  }

  function localCalendarSources(data = state.offlineAcademic) {
    const item = data?.shortcuts?.calendar || {};
    const cal = data?.calendar2027 || {};
    const pdfUrl = String(item.pdfUrl || 'apps/calendario/docs/calendario-academico-ifba-vca-2027.pdf').trim();
    const appUrl = String(item.url || 'apps/calendario/').trim();
    const sourceTitle = String(item.sourceTitle || `Calendário Acadêmico IFBA VCA 2027 — Graduação (Processo SEI ${cal.processoSei || '23281.008223/2026-59'})`).trim();
    return dedupeLocalSources([
      pdfUrl ? { title: sourceTitle, url: pdfUrl, pdfUrl, kind: 'document', verification: { verified: true } } : null,
      appUrl ? { title: 'App Calendário Acadêmico 2027', url: appUrl, kind: 'app', verification: { verified: true } } : null
    ], 2);
  }

  function localFaqSources(guide) {
    const list = [];
    if (guide?.source?.title && guide?.source?.url) {
      list.push({
        title: guide.source.title,
        url: guide.source.url,
        kind: /\.pdf$/i.test(guide.source.url) ? 'document' : /^apps\//i.test(guide.source.url) ? 'app' : 'link',
        verification: { verified: true }
      });
    }
    for (const extra of Array.isArray(guide?.extraSources) ? guide.extraSources : []) {
      if (extra?.title && extra?.url) {
        list.push({
          title: extra.title,
          url: extra.url,
          kind: extra.kind || (/\.pdf$/i.test(extra.url) ? 'document' : /^apps\//i.test(extra.url) ? 'app' : 'link'),
          verification: { verified: true }
        });
      }
    }
    return dedupeLocalSources(list, 3);
  }

  function localSourceKnowledge({ title = '', url = '', verifiedAt = '', status = 'vigente' } = {}) {
    if (!title) return null;
    return { source:{ title, url, verified:true, status }, lastReviewedAt:verifiedAt || state.offlineAcademic?.updatedAt || '', validity:'vigente' };
  }

  function isLocalGreetingQuery(query = '') {
    return /^(?:oi|ola|bom\s+dia|boa\s+tarde|boa\s+noite|eae|e\s+ai|salve|hello|hi|tudo\s+bem|obrigado|obrigada|valeu|vlw|tchau|ate\s+mais|perfeito|beleza|blz|ok|okay|certo|entendi|show|massa|legal)$/u.test(query);
  }

  function isLocalHelpOverviewQuery(query = '') {
    return /^(?:ajuda|help|menu|comandos|o\s+que\s+(?:voce|vc)\s+faz|como\s+funciona|como\s+usar|o\s+que\s+posso\s+perguntar|(?:sobre\s+o\s+)?curso(?:\s+de\s+(?:si|bsi|sistemas(?:\s+de\s+informacao)?))?|bsi|sistemas\s+de\s+informacao)$/u.test(query);
  }

  function localTopicDisambiguationOrClass(query = '', data = null) {
    if (!data || isLocalReligiousExemptionQuery(query) || isLocalTccSearchQuery(query)) return null;
    const rows = data.scheduleEntries || [];
    const periodLabel = localSchedulePeriodLabel(data);
    const prelimNote = localPreliminaryNotice(data);
    const day = localDayFor(query);
    const scheduleCue = /\b(?:horario|horarios|sala|salas|aula|aulas|dia|dias|prof|professor|professora|docente|quem\s+da|quem\s+ensina|disciplina|disciplinas|turma|turmas|creditos|oferta)\b/u.test(query);

    const isBaremaEstagio = /\b(?:barema|hora\s+complementar|horas\s+complementares|atividade\s+complementar|atividades\s+complementares)\b/u.test(query);
    if (!isBaremaEstagio && (/\bestagios?\b/u.test(query) || /\bsisv80\b/u.test(query))) {
      const hasGeneralEstagioCue = /\b(?:vaga|vagas|oportunidade|oportunidades|grupo|grupos|whatsapp|iel|ciee|nube|solides|caens|tce|termo|plano|relatorio|60|obrigatorio|nao\s+obrigatorio|regulamento|regras?|documentos?|como\s+(?:funciona|fazer|conseguir|arrumar|achar|encontrar)|quero|onde\s+(?:encontrar|achar|procurar|buscar)|convalida\w*|caracterizacao|clt|mei|pj|trabalho|emprego|autonomo|convenio|prorrogacao)\b/u.test(query);
      const isEstagioClass = /\bsisv80\b/u.test(query) || (scheduleCue && !hasGeneralEstagioCue);
      if (isEstagioClass) {
        const discRows = rows.filter(row => row.discipline === 'Estágio Supervisionado' && (!day || row.day === day));
        if (discRows.length) {
          const formatted = formatLocalScheduleRows(discRows, { includeClassroom: false, groupMultiDay: !day });
          return {
            text: `**Estágio Supervisionado — ${periodLabel}**\n\n${formatted}${prelimNote}`,
            intent: 'schedule',
            cardId: 'schedule-discipline',
            options: [
              { id: 'estagio-regras-grupos', label: '💼 Regras, documentos e grupos de estágio', value: 'Regras, documentos e onde encontrar estágio', kind: 'choice' }
            ],
            sources: localScheduleSources(data),
            context: { kind: 'discipline', discipline: 'Estágio Supervisionado', lastDiscipline: 'Estágio Supervisionado', title: 'Estágio Supervisionado' },
            titleHint: 'Horários de Estágio Supervisionado',
            sync: true,
            subject: 'Estágio Supervisionado'
          };
        }
      }
      if (/^(?:estagio|estagios|estagio\s+bsi|sobre\s+estagio|estagio\s+supervisionado|duvida\s+(?:sobre\s+)?estagio)$/u.test(query)) {
        return {
          text: [
            '**Estágio — o que você procura?**',
            '',
            'Escolha uma das opções abaixo para ir direto ao ponto:',
            '- **Regras, documentos e vagas:** grupos de WhatsApp de estágio, plataformas (IEL, CIEE, Nube, Sólides), CAENS, requisito de 60%, TCE e convalidação',
            '- **Horário da disciplina:** turma de **Estágio Supervisionado** (`SISV80`, 7º sem. / 2027.1)'
          ].join('\n'),
          intent: 'disambiguation',
          cardId: 'estagio-disambiguation',
          options: [
            { id: 'estagio-geral', label: 'Regras, documentos e onde encontrar estágio (grupos/vagas)', value: 'Regras, documentos e onde encontrar estágio', kind: 'choice' },
            { id: 'estagio-horario', label: 'Horário de Estágio Supervisionado (7º sem. / 2027.1)', value: 'Horário da disciplina Estágio Supervisionado', kind: 'choice' }
          ],
          sources: [],
          context: null,
          clearsContext: true,
          titleHint: 'Estágio',
          sync: true,
          subject: 'Estágio — escolher assunto'
        };
      }
    }

    const isTccDeadlineCal = /\b(?:prazo|limite|quando|data|datas)\b/u.test(query) && /\b(?:nota|notas|suap|2026\s*2|2027)\b/u.test(query);
    if (!isTccDeadlineCal && /\b(?:tcc|pfc|trabalho\s+de\s+conclusao|sup42|sisv34|sisv35)\b/u.test(query)) {
      const hasGeneralTccCue = /\b(?:como\s+(?:funciona|fazer)|quero\s+fazer|preciso\s+fazer|regras?|regulamento|etapas?|prazos?|banca|defesa|deposito|orientador|termo\s+de\s+aceite|sumula|monografia|artigo|cep|trocar)\b/u.test(query);
      const hasTccCode = /\b(?:sup42|sisv34|sisv35)\b/u.test(query);
      const isTcc1 = /\b(?:tcc\s*(?:i|1)|tcci|tcc1|trabalho\s+de\s+conclusao\s+de\s+curso\s*(?:i|1)|sup42|sisv34)\b/u.test(query);
      const isTcc2 = /\b(?:tcc\s*(?:ii|2)|tccii|tcc2|trabalho\s+de\s+conclusao\s+de\s+curso\s*(?:ii|2)|sisv35)\b/u.test(query);
      if (hasTccCode || (scheduleCue && !hasGeneralTccCue)) {
        let discNames = [];
        if (isTcc1) discNames.push('Trabalho de Conclusão de Curso I');
        if (isTcc2) discNames.push('Trabalho de Conclusão de Curso II');
        if (!discNames.length) discNames = ['Trabalho de Conclusão de Curso I', 'Trabalho de Conclusão de Curso II'];
        let discRows = rows.filter(row => discNames.includes(row.discipline) && (!day || row.day === day));
        if (discRows.length > 1) {
          const byOfferCode = discRows.filter(row => row.code && containsNormalizedPhrase(query, row.code));
          if (byOfferCode.length && byOfferCode.length < discRows.length) discRows = byOfferCode;
        }
        if (discRows.length) {
          const heading = discNames.length === 1 ? discNames[0] : 'TCC I e TCC II';
          const formatted = formatLocalScheduleRows(discRows, { includeClassroom: false, groupMultiDay: !day });
          return {
            text: `**${heading} — ${periodLabel}**\n\n${formatted}${prelimNote}`,
            intent: 'schedule',
            cardId: 'schedule-discipline',
            options: [
              { id: 'tcc-regras', label: '📜 Regras, etapas e prazos do TCC', value: 'Regras e prazos do TCC', kind: 'choice' }
            ],
            sources: localScheduleSources(data),
            context: { kind: 'discipline', discipline: heading, lastDiscipline: heading, title: heading },
            titleHint: `Horários de ${heading}`,
            sync: true,
            subject: heading
          };
        }
      }
      if (/^(?:tcc|pfc|trabalho\s+de\s+conclusao(?:\s+de\s+curso)?|sobre\s+tcc|duvida\s+(?:sobre\s+)?tcc)$/u.test(query)) {
        return {
          text: [
            '**TCC / PFC — o que você procura?**',
            '',
            'Escolha uma opção abaixo:',
            '- **Regras, matrícula e prazos:** Termo de Aceite, Súmula, banca, cálculo da nota e prazos 2027',
            '- **Buscar TCCs publicados:** consultar monografias do BSI no Repositório Institucional (RI-IFBA)',
            '- **Horários das disciplinas:** turmas de **TCC I** (`SUP42` / `SISV34`) e **TCC II** (`SISV35`) em 2027.1'
          ].join('\n'),
          intent: 'disambiguation',
          cardId: 'tcc-disambiguation',
          options: [
            { id: 'tcc-regras', label: 'Regras, matrícula, banca e prazos do TCC', value: 'Regras e prazos do TCC', kind: 'choice' },
            { id: 'tcc-publicados', label: 'Buscar TCCs publicados do BSI (RI-IFBA)', value: 'Ver TCCs publicados', kind: 'choice' },
            { id: 'tcc-horarios', label: 'Horários de TCC I e TCC II (2027.1)', value: 'Horário de TCC I e TCC II', kind: 'choice' }
          ],
          sources: [],
          context: null,
          clearsContext: true,
          titleHint: 'TCC / PFC',
          sync: true,
          subject: 'TCC / PFC — escolher assunto'
        };
      }
    }

    const isBaremaAcex = /\b(?:barema|hora\s+complementar|horas\s+complementares|atividade\s+complementar|atividades\s+complementares)\b/u.test(query);
    if (!isBaremaAcex && /\b(?:acex|extensao|curricularizacao|ext25|ext32|ext39|ext45)\b/u.test(query)) {
      const hasGeneralAcexCue = /\b(?:como\s+(?:funciona|fazer)|quero\s+fazer|preciso\s+fazer|regras?|regulamento|o\s+que\s+e|horas?\s+de|comunidade\s+externa|obrigatori\w*)\b/u.test(query);
      const hasAcexCode = /\b(?:ext25|ext32|ext39|ext45)\b/u.test(query);
      const acexTargets = [];
      if (/\b(?:acex\s*(?:i|1)|ace\s*(?:i|1)|extensao\s*(?:i|1)|ext25)\b/u.test(query) && !/\b(?:acex\s*i\s+a\s+iv)\b/u.test(query)) acexTargets.push('Atividades Curriculares de Extensão I');
      if (/\b(?:acex\s*(?:ii|2)|ace\s*(?:ii|2)|extensao\s*(?:ii|2)|ext32)\b/u.test(query)) acexTargets.push('Atividades Curriculares de Extensão II');
      if (/\b(?:acex\s*(?:iii|3)|ace\s*(?:iii|3)|extensao\s*(?:iii|3)|ext39)\b/u.test(query)) acexTargets.push('Atividades Curriculares de Extensão III');
      if (/\b(?:acex\s*(?:iv|4)|ace\s*(?:iv|4)|extensao\s*(?:iv|4)|ext45)\b/u.test(query) && !/\b(?:acex\s*i\s+a\s+iv)\b/u.test(query)) acexTargets.push('Atividades Curriculares de Extensão IV');
      if (hasAcexCode || (scheduleCue && !hasGeneralAcexCue)) {
        const targetNames = acexTargets.length
          ? acexTargets
          : [
              'Atividades Curriculares de Extensão I',
              'Atividades Curriculares de Extensão II',
              'Atividades Curriculares de Extensão III',
              'Atividades Curriculares de Extensão IV'
            ];
        const discRows = rows.filter(row => targetNames.includes(row.discipline) && (!day || row.day === day));
        if (discRows.length) {
          const heading = targetNames.length === 1 ? targetNames[0] : 'ACEX I–IV (Extensão)';
          const formatted = formatLocalScheduleRows(discRows, { includeClassroom: false, groupMultiDay: !day });
          return {
            text: `**${heading} — ${periodLabel}**\n\n${formatted}${prelimNote}`,
            intent: 'schedule',
            cardId: 'schedule-discipline',
            options: [
              { id: 'acex-regras', label: '🤝 Regras da ACEX / Extensão', value: 'Como funciona ACEX / extensão?', kind: 'choice' }
            ],
            sources: localScheduleSources(data),
            context: { kind: 'discipline', discipline: heading, lastDiscipline: heading, title: heading },
            titleHint: `Horários de ${heading}`,
            sync: true,
            subject: heading
          };
        }
      }
      if (/^(?:acex|extensao|curricularizacao|atividades?\s+curriculares?\s+de\s+extensao|sobre\s+(?:acex|extensao))$/u.test(query)) {
        return {
          text: [
            '**ACEX / Extensão — o que você procura?**',
            '',
            'Escolha uma opção abaixo:',
            '- **Regras da ACEX / Extensão:** como funciona a curricularização obrigatória, comunidade externa e relação com o Barema',
            '- **Horários das disciplinas:** turmas de **ACEX I, II, III e IV** na prévia 2027.1'
          ].join('\n'),
          intent: 'disambiguation',
          cardId: 'acex-disambiguation',
          options: [
            { id: 'acex-regras', label: 'Regras da ACEX / Curricularização da Extensão', value: 'Como funciona ACEX / extensão?', kind: 'choice' },
            { id: 'acex-horarios', label: 'Horários de ACEX I–IV (2027.1)', value: 'Horários de ACEX I a IV', kind: 'choice' }
          ],
          sources: [],
          context: null,
          clearsContext: true,
          titleHint: 'ACEX / Extensão',
          sync: true,
          subject: 'ACEX / Extensão — escolher assunto'
        };
      }
    }

    if (/^(?:horas|horas\s+complementares\s+ou\s+extensao|carga\s+horaria\s+complementar)$/u.test(query)) {
      return {
        text: '**Horas no BSI — qual categoria você quer consultar?**\n\nEscolha uma opção abaixo:',
        intent: 'disambiguation', cardId: 'horas-disambiguation',
        options: [
          { id: 'hrs-acc', label: 'Atividades Complementares / Barema (110h / 200h)', value: 'Como funciona o barema e atividades complementares?', kind: 'choice' },
          { id: 'hrs-acex', label: 'ACEX — Extensão Curricular (330h)', value: 'Como funciona ACEX / extensão?', kind: 'choice' },
          { id: 'hrs-60', label: 'Regra dos 60% (Estágio / Barema)', value: 'Regras, documentos e onde encontrar estágio', kind: 'choice' }
        ],
        sources: [], context: null, clearsContext: true, titleHint: 'Horas e Barema', sync: true, subject: 'Horas — escolher assunto'
      };
    }

    if (/^(?:fluxograma|matriz|matriz\s+curricular|grade\s+curricular)$/u.test(query)) {
      return {
        text: '**Fluxograma e Matriz Curricular — o que você procura?**\n\nEscolha uma opção abaixo:',
        intent: 'disambiguation', cardId: 'fluxograma-disambiguation',
        options: [
          { id: 'flx-mat', label: 'Fluxograma interativo (PPC 2024 / 2017)', value: 'Diferença entre matriz 2024 e 2017 e optativas', kind: 'choice' },
          { id: 'flx-pre', label: 'Pré-requisitos de uma disciplina', value: 'Qual o pré-requisito?', kind: 'choice' },
          { id: 'flx-grd', label: 'Montador de Grade 2027.1', value: 'grade', kind: 'choice' }
        ],
        sources: [], context: null, clearsContext: true, titleHint: 'Fluxograma e Matriz', sync: true, subject: 'Fluxograma — escolher assunto'
      };
    }

    if (/^(?:bolsa|bolsas|bolsas?\s+ifba|bolsas?\s+e\s+auxilios?)$/u.test(query)) {
      return {
        text: '**Bolsas e Auxílios — qual modalidade você procura?**\n\nEscolha uma opção abaixo:',
        intent: 'disambiguation', cardId: 'bolsa-disambiguation',
        options: [
          { id: 'bls-paae', label: 'Auxílios PAAE / Bolsa Estudo (Serviço Social)', value: 'Quais auxílios estudantis existem no PAAE?', kind: 'choice' },
          { id: 'bls-pesq', label: 'PIBIC, PIBITI, Monitoria e Polo de Inovação', value: 'Como participar de PIBIC, PIBITI e monitoria?', kind: 'choice' },
          { id: 'bls-est', label: 'Estágio remunerado e vagas', value: 'Regras, documentos e onde encontrar estágio', kind: 'choice' }
        ],
        sources: [], context: null, clearsContext: true, titleHint: 'Bolsas e Auxílios', sync: true, subject: 'Bolsas — escolher assunto'
      };
    }

    if (/^(?:carteirinha|carteirinhas|carteirinha\s+estudantil|carteirinha\s+de\s+estudante)$/u.test(query)) {
      return {
        text: '**Carteirinha e Meia-Entrada — qual documento você precisa?**\n\nEscolha uma opção abaixo:',
        intent: 'disambiguation', cardId: 'carteirinha-disambiguation',
        options: [
          { id: 'crt-atuv', label: 'Cartão de ônibus estudantil (ATUV / VoDeBuzu)', value: 'Como funciona o cartão estudantil ATUV e VoDeBuzu?', kind: 'choice' },
          { id: 'crt-cie', label: 'CIE / Meia-entrada (Lei 12.933)', value: 'Como emitir carteirinha CIE meia entrada?', kind: 'choice' },
          { id: 'crt-suap', label: 'Declaração de Matrícula (SUAP)', value: 'Como emitir declaração de matrícula no SUAP?', kind: 'choice' }
        ],
        sources: [], context: null, clearsContext: true, titleHint: 'Carteirinha estudantil', sync: true, subject: 'Carteirinha — escolher assunto'
      };
    }

    if (/^(?:trancamento|trancar|trancar\s+matricula|trancar\s+disciplina)$/u.test(query)) {
      return {
        text: '**Trancamento — o que você quer consultar?**\n\nEscolha uma opção abaixo:',
        intent: 'disambiguation', cardId: 'trancamento-disambiguation',
        options: [
          { id: 'trn-prazos', label: 'Prazos de trancamento no Calendário 2027', value: 'Qual o prazo de trancamento 2027?', kind: 'choice' },
          { id: 'trn-regras', label: 'Regras (total, parcial, 1º semestre)', value: 'Como funciona trancamento total e parcial?', kind: 'choice' },
          { id: 'trn-prot', label: 'Abrir Protocolo oficial', value: 'Como abrir protocolo?', kind: 'choice' }
        ],
        sources: [], context: null, clearsContext: true, titleHint: 'Trancamento', sync: true, subject: 'Trancamento — escolher assunto'
      };
    }

    if (/^(?:biblioteca|livros?)$/u.test(query)) {
      return {
        text: '**Biblioteca e Acervos — o que você procura?**\n\nEscolha uma opção abaixo:',
        intent: 'disambiguation', cardId: 'biblioteca-disambiguation',
        options: [
          { id: 'bib-perg', label: 'Biblioteca física e Pergamum', value: 'Como funciona o empréstimo na biblioteca Pergamum?', kind: 'choice' },
          { id: 'bib-tcc', label: 'Buscar TCCs publicados (RI-IFBA)', value: 'Ver TCCs publicados', kind: 'choice' },
          { id: 'bib-not', label: 'Repositório BSI 2.0 e provas passadas', value: 'Onde encontro provas passadas do BSI?', kind: 'choice' }
        ],
        sources: [], context: null, clearsContext: true, titleHint: 'Biblioteca e Acervos', sync: true, subject: 'Biblioteca — escolher assunto'
      };
    }

    if (/^(?:dp|reprovacao|reprovei|peguei\s+dp|ficar\s+de\s+dp|final|prova\s+final|nota|notas)$/u.test(query)) {
      return {
        text: '**Notas, Prova Final e Reprovação (DP) — o que você precisa ver?**\n\nEscolha uma opção abaixo:',
        intent: 'disambiguation', cardId: 'prova-disambiguation',
        options: [
          { id: 'nt-calc', label: 'Quanto preciso tirar na final?', value: 'Quanto preciso tirar na final?', kind: 'choice' },
          { id: 'nt-datas', label: 'Datas das provas finais 2027', value: 'Quando são as provas finais 2027?', kind: 'choice' },
          { id: 'nt-rev', label: 'Segunda chamada e revisão de nota', value: 'Como pedir revisão de nota ou segunda chamada?', kind: 'choice' },
          { id: 'nt-cap', label: 'Limite de faltas (75%) e CAP', value: 'Como funciona o limite de faltas e o CAP?', kind: 'choice' }
        ],
        sources: [], context: null, clearsContext: true, titleHint: 'Notas e Provas', sync: true, subject: 'Notas e Provas — escolher assunto'
      };
    }

    if (/^(?:cola|colar)$/u.test(query)) {
      return {
        text: '**Você quis dizer Colação de Grau ou regras disciplinares (PAPRE)?**\n\nEscolha uma opção abaixo:',
        intent: 'disambiguation', cardId: 'cola-disambiguation',
        options: [
          { id: 'cl-grau', label: 'Datas de Colação de Grau 2027', value: 'Quando é a colação de grau 2027?', kind: 'choice' },
          { id: 'cl-papre', label: 'PAPRE / Regulamento Discente (Res. 86/2022)', value: 'O que é PAPRE no regulamento discente 86/2022?', kind: 'choice' }
        ],
        sources: [], context: null, clearsContext: true, titleHint: 'Colação ou PAPRE', sync: true, subject: 'Esclarecer assunto'
      };
    }

    return null;
  }

  function localUnderspecifiedOrMeta(query, data) {
    if (!query) return null;
    if (/^(?:grade|montar\s+grade|montador\s+de\s+grade|montar\s+horario|montar\s+minha\s+grade|grade\s+bsi)$/u.test(query)) {
      return {
        text:'**Montador de Grade BSI — 2027.1**\n\nMonte sua grade semanal sem choque de horários, marque no fluxograma as disciplinas já cursadas para liberar apenas o que você pode cursar e acompanhe carga horária e teto de faltas diretamente no app **Montador de Grade BSI**.',
        intent:'schedule', cardId:'montador-grade',
        components:localScheduleAppComponents(data),
        options:[1,2,3,4,5,6,7,8].map(n => ({ id:`grade-sem-${n}`, label:`Horários ${n}º sem.`, value:`Horários do ${n}º semestre 2027.1`, kind:'choice' })),
        sources:dedupeLocalSources([{ title:'App Montador de Grade BSI', url:'apps/grade/', kind:'app' }, ...localScheduleSources(data)], 2),
        context:null, clearsContext:true, titleHint:'Montador de Grade BSI', sync:true, subject:'Montador de Grade BSI 2027.1'
      };
    }
    if (/^(?:horario|horarios|aula|aulas|minha\s+aula|minhas\s+aulas|qual\s+(?:a\s+)?aula|quais\s+aulas|tem\s+aula|sala|salas|qual\s+a\s+sala|onde\s+e\s+a\s+aula|ensalamento|turma|turmas)$/u.test(query)) {
      return buildLocalScheduleClarification(data);
    }
    if (/^(?:email|e\s+mail|qual\s+o\s+email|contato|contatos|setor|setores|whatsapp|telefone|prof|professor|professora|professores|docente|docentes|email\s+(?:do|da|de)\s+professor[ae]?|contato\s+(?:do|da|de)\s+professor[ae]?|sala\s+(?:do|da|de)\s+professor[ae]?|horario\s+(?:do|da|de)\s+professor[ae]?)$/u.test(query)) {
      const wantsRoom = /\bsala\b/u.test(query);
      return {
        text: wantsRoom
          ? '**De qual professor(a) você quer ver a sala ou os horários?**\n\nDigite o nome ou sobrenome do docente (ex.: _"Allan"_, _"Aline"_, _"Luís Paulo"_).'
          : '**De qual professor(a) ou setor você precisa do contato?**\n\nDigite o nome do docente ou escolha um setor oficial abaixo:',
        intent:'clarification', cardId:'contact-clarification',
        options:[
          { id:'ctx-coord', label:'Coordenação BSI', value:'E-mail da coordenação', kind:'choice' },
          { id:'ctx-cores', label:'CORES (Secretaria)', value:'Contato da CORES', kind:'choice' },
          { id:'ctx-caens', label:'CAENS (Estágios)', value:'Como funciona o estágio supervisionado e o CAENS?', kind:'choice' },
          { id:'ctx-capne', label:'CAPNE', value:'WhatsApp do CAPNE', kind:'choice' },
          { id:'ctx-ss', label:'Serviço Social', value:'Contato do serviço social', kind:'choice' }
        ],
        sources:[],
        context:{ kind:'pending-contact', wantsRoom, title:wantsRoom ? 'Sala de docente' : 'Contato / E-mail' },
        titleHint:wantsRoom ? 'Sala de docente' : 'Contato / E-mail', sync:true, subject:wantsRoom ? 'Consultar sala ou horário de docente' : 'Consultar contato ou e-mail'
      };
    }
    if (/^(?:pre\s+requisito|pre\s+requisitos|qual\s+(?:e\s+)?o\s+pre\s+requisito|quais\s+(?:sao\s+)?os\s+pre\s+requisitos|requisito|requisitos|carga\s+horaria|creditos)$/u.test(query)) {
      return {
        text:'**De qual disciplina você quer consultar o pré-requisito ou a carga horária?**\n\nOs pré-requisitos mudam conforme a matriz (**PPC 2024** vs. **PPC 2017**). Digite o nome da disciplina ou confira o mapa interativo no app **Fluxogramas**.',
        intent:'clarification', cardId:'prereq-clarification',
        components:[{ type:'hub-actions', title:'Matriz e pré-requisitos', actions:[
          { id:'pre-flux', label:'Abrir Fluxogramas (PPC 2024 / 2017)', kind:'open-url', url:'apps/fluxogramas/#sistemas-de-informacao/matriz-2024' },
          { id:'pre-grade', label:'Montador de Grade BSI', kind:'open-url', url:'apps/grade/' }
        ]}],
        sources:dedupeLocalSources([{ title:'App Fluxogramas BSI', url:'apps/fluxogramas/', kind:'app' }], 1),
        context:{ kind:'pending-prereq', title:'Pré-requisitos' },
        titleHint:'Pré-requisitos', sync:true, subject:'Pré-requisitos e carga horária'
      };
    }
    if (/^(?:prova|provas|avaliacao|avaliacoes)$/u.test(query)) {
      return {
        text:[
          '**Provas — o que você procura?**',
          '',
          'Escolha uma opção abaixo:',
          '- **Datas das provas finais 2027:** calendário oficial de 2027.1 e 2027.2',
          '- **Nota na final e média:** fórmula `MF = (2 × MP + PF) / 3` e média mínima',
          '- **Segunda chamada e revisão:** prazos de protocolo e atestado',
          '- **Provas passadas:** acervo do Google Drive com avaliações anteriores'
        ].join('\n'),
        intent:'disambiguation', cardId:'prova-disambiguation',
        options:[
          { id:'prv-datas', label:'Datas das provas finais 2027', value:'Quando são as provas finais 2027?', kind:'choice' },
          { id:'prv-nota', label:'Quanto preciso na final?', value:'Quanto preciso tirar na final?', kind:'choice' },
          { id:'prv-2ch', label:'Segunda chamada e revisão', value:'Perdi a prova, posso fazer segunda chamada?', kind:'choice' },
          { id:'prv-drive', label:'Provas passadas (Drive)', value:'Onde encontro provas passadas do BSI?', kind:'choice' }
        ],
        sources:[], context:null, clearsContext:true, titleHint:'Provas', sync:true, subject:'Provas — escolher assunto'
      };
    }
    if (/^(?:sim|nao|talvez|n|s|documentos?|links?|apps?|ferramentas?|site|portal)$/u.test(query)) {
      return {
        text:'Qual assunto você quer consultar agora? Você pode escolher uma opção rápida abaixo ou digitar o nome de um **professor**, **disciplina**, **semestre** ou **regulamento**.',
        intent:'clarification', cardId:'generic-clarification',
        options:[
          { id:'gen-hor', label:'Horários 2027.1', value:'Quero consultar salas e horários 2027.1', kind:'choice' },
          { id:'gen-cal', label:'Calendário 2027', value:'Calendário acadêmico 2027', kind:'choice' },
          { id:'gen-est', label:'Estágio e vagas', value:'Regras, documentos e onde encontrar estágio', kind:'choice' },
          { id:'gen-pro', label:'Protocolo e setores', value:'Onde abrir protocolo e contatos dos setores?', kind:'choice' }
        ],
        sources:[], context:null, titleHint:'Assistente do HUB', sync:true, subject:'Escolher assunto'
      };
    }
    return null;
  }

  function formatLocalPrereqResponse(disc, data, { usedPrior = false } = {}) {
    const rows = data.scheduleEntries || [];
    const discRows = rows.filter(r => r.discipline === disc);
    const semInfo = discRows[0]?.semester ? ` (${discRows[0].semester})` : '';
    const codeInfo = discRows[0]?.code ? ` · \`${discRows[0].code}\`` : '';
    const prereqsMap = data.prerequisites || {};
    const lookupPrereqs = (matrixKey) => {
      const map = prereqsMap[matrixKey] || {};
      if (Array.isArray(map[disc])) return map[disc];
      const targetNorm = normalizeOffline(disc).replace(/\balgoritmo\b/, 'algoritmos');
      for (const [k, v] of Object.entries(map)) {
        if (normalizeOffline(k).replace(/\balgoritmo\b/, 'algoritmos') === targetNorm) return v;
      }
      return null;
    };
    const p2024 = lookupPrereqs('2024');
    const p2017 = lookupPrereqs('2017');
    const formatList = (list) => (list === null ? 'Não consta nesta matriz' : list.length ? list.map(n => `**${n}**`).join(', ') : 'Nenhum (sem pré-requisito)');
    return {
      text:[
        `**Pré-requisitos — ${disc}**${semInfo}${codeInfo}`,
        '',
        `- **PPC 2024 (matriz atual):** ${formatList(p2024)}`,
        `- **PPC 2017 (matriz anterior):** ${formatList(p2017)}`,
        '',
        'Confira a árvore completa no app **Fluxogramas** ou filtre automaticamente as disciplinas liberadas no **Montador de Grade BSI**.'
      ].join('\n'),
      intent:'faq', cardId:'prereq-discipline',
      components:[{ type:'hub-actions', title:'Consultar pré-requisitos', actions:[
        { id:'pre-flux-d', label:'Abrir Fluxogramas (PPC 2024 / 2017)', kind:'open-url', url:'apps/fluxogramas/#sistemas-de-informacao/matriz-2024' },
        { id:'pre-grade-d', label:'Montador de Grade BSI', kind:'open-url', url:'apps/grade/' }
      ]}],
      sources:dedupeLocalSources([
        { title:'App Fluxogramas BSI', url:'apps/fluxogramas/', kind:'app' },
        { title:'PPC BSI 2024 (PDF)', url:'documents/01_ppc/ifba-vca_bsi_ppc_2024.pdf', kind:'document' }
      ], 2),
      context:{ kind:'discipline', discipline:disc, lastDiscipline:disc, title:disc, ...(usedPrior ? { usedPrior:true } : {}) },
      titleHint:`Pré-requisitos — ${disc}`, sync:true, subject:`Pré-requisitos — ${disc}`
    };
  }

  function localResolveWithContext(query, priorContext, data) {
    if (!priorContext || typeof priorContext !== 'object' || !query || query.length > 90) return null;
    const rows = data.scheduleEntries || [];
    const periodLabel = localSchedulePeriodLabel(data);
    const prelimNote = localPreliminaryNotice(data);
    const rowHasProfessor = (row, name) => (Array.isArray(row.professors) && row.professors.includes(name)) || row.professor === name;
    const rowMatchesDiscipline = (row, target) => row.discipline === target || (target === 'Probabilidade e Estatística' && String(row.discipline || '').startsWith('Probabilidade e Estatística'));

    if (priorContext.kind === 'pending-schedule') {
      const dayFilter = String(priorContext.day || '').trim();
      const semNum = localSemesterFor(query, { allowBareNumber:true });
      if (semNum) {
        const allSemRows = rows.filter(r => Number(r.semesterNumber) === semNum);
        const semRows = dayFilter ? allSemRows.filter(r => r.day === dayFilter) : allSemRows;
        if (dayFilter && !semRows.length) {
          return {
            text:`**Aulas de ${dayFilter} — ${semNum}º semestre · ${periodLabel}**\n\nNão há aulas do **${semNum}º semestre** em **${dayFilter}** nesta prévia.\n\nUse o botão abaixo para ver todas as turmas da semana do ${semNum}º semestre.${prelimNote}`,
            intent:'schedule', cardId:'schedule-semester',
            options:[{ id:`all-sem-${semNum}`, label:`Ver semana completa do ${semNum}º semestre`, value:`Horários do ${semNum}º semestre 2027.1`, kind:'choice' }],
            sources:localScheduleSources(data),
            context:{ kind:'semester', semester:semNum, title:`${semNum}º semestre`, usedPrior:true },
            titleHint:`Horários do ${semNum}º semestre`, sync:true, subject:`Aulas de ${dayFilter} — ${semNum}º semestre`
          };
        }
        const heading = dayFilter ? `**Aulas de ${dayFilter} — ${semNum}º semestre · ${periodLabel}**` : `**${semNum}º semestre — Horários ${periodLabel}**`;
        return {
          text:`${heading}\n\n${formatLocalScheduleRows(semRows, { includeSemester:false, groupMultiDay:!dayFilter })}${prelimNote}`,
          intent:'schedule', cardId:'schedule-semester', sources:localScheduleSources(data),
          context:{ kind:'semester', semester:semNum, title:`${semNum}º semestre`, usedPrior:true },
          titleHint:`Horários do ${semNum}º semestre`, sync:true, subject:`Horários ${semNum}º semestre`
        };
      }
      const disc = localDisciplineFor(query, { allowShortStandalone:true });
      if (disc) {
        const allDiscRows = rows.filter(r => rowMatchesDiscipline(r, disc));
        const discRows = dayFilter ? allDiscRows.filter(r => r.day === dayFilter) : allDiscRows;
        if (allDiscRows.length) {
          const formatted = formatLocalScheduleRows(discRows.length ? discRows : allDiscRows, { groupMultiDay:!discRows.length || !dayFilter });
          const note = dayFilter && !discRows.length ? `**${disc}** não tem aula em **${dayFilter}**. Veja o horário regular em ${periodLabel}:\n\n` : '';
          return {
            text:`**${disc} — ${periodLabel}**\n\n${note}${formatted}${prelimNote}`,
            intent:'schedule', cardId:'schedule-discipline', sources:localScheduleSources(data),
            context:{ kind:'discipline', discipline:disc, lastDiscipline:disc, title:disc, usedPrior:true },
            titleHint:`Horários de ${disc}`, sync:true, subject:disc
          };
        }
      }
      const prof = localProfessorFor(query);
      if (prof) {
        const allProfRows = rows.filter(r => rowHasProfessor(r, prof.name));
        const pRows = dayFilter ? allProfRows.filter(r => r.day === dayFilter) : allProfRows;
        const formatted = formatLocalScheduleRows(pRows.length ? pRows : allProfRows, { includeProfessor:false, groupMultiDay:!pRows.length || !dayFilter });
        const note = dayFilter && !pRows.length ? `Não encontrei aulas de **${prof.name}** em **${dayFilter}**. Turmas semanais em ${periodLabel}:\n\n` : '';
        return {
          text:`**${prof.name}**\n- E-mail: ${prof.email || 'Não informado'}\n\n**Horários — ${periodLabel}**\n\n${note}${formatted}${prelimNote}`,
          intent:'professor', cardId:'professor', sources:localScheduleSources(data),
          context:{ kind:'professor', professor:prof.name, lastProfessor:prof.name, title:prof.name, usedPrior:true },
          titleHint:`Professor ${prof.name.split(' ')[0]}`, sync:true, subject:prof.name
        };
      }
    }

    if (priorContext.kind === 'pending-contact') {
      const prof = localProfessorFor(query);
      if (prof) {
        const allProfRows = rows.filter(r => rowHasProfessor(r, prof.name));
        let body = `**${prof.name}**\n- E-mail: ${prof.email || 'Não informado'}`;
        if (priorContext.wantsRoom && allProfRows.length) {
          body = `${body}\n\n**Salas e horários — ${periodLabel}**\n\n${formatLocalScheduleRows(allProfRows, { includeProfessor:false, groupMultiDay:true })}${prelimNote}`;
        }
        return {
          text:body, intent:'professor', cardId:'professor', sources:localScheduleSources(data),
          context:{ kind:'professor', professor:prof.name, lastProfessor:prof.name, title:prof.name, usedPrior:true },
          titleHint:`Professor ${prof.name.split(' ')[0]}`, sync:true, subject:prof.name
        };
      }
      if (/\b(?:cores|coordenacao|coordenador|secretaria|dasi|servico\s+social)\b/u.test(query)) {
        const guide = matchLocalFaqGuide(`contato ${query}`, data);
        if (guide) return { text:guide.text, intent:'faq', cardId:guide.id, sources:localFaqSources(guide), context:null, clearsContext:true, sync:true, subject:guide.subject || guide.title };
      }
      if (/\bcaens\b/u.test(query)) {
        const guide = matchLocalFaqGuide('como funciona estagio caens', data);
        if (guide) return { text:guide.text, intent:'faq', cardId:guide.id, sources:localFaqSources(guide), context:null, clearsContext:true, sync:true, subject:guide.subject || guide.title };
      }
      if (/\bcapne\b/u.test(query)) {
        const guide = matchLocalFaqGuide('whatsapp do capne', data);
        if (guide) return { text:guide.text, intent:'faq', cardId:guide.id, sources:localFaqSources(guide), context:null, clearsContext:true, sync:true, subject:guide.subject || guide.title };
      }
    }

    if (priorContext.kind === 'pending-prereq') {
      const disc = localDisciplineFor(query, { allowShortStandalone:true });
      if (disc) return formatLocalPrereqResponse(disc, data, { usedPrior:true });
    }

    const isNameFollowUp = /^(?:e\s+)?(?:(?:qual|quais)\s+(?:e\s+|seria\s+|serao\s+|sao\s+)?)?(?:o\s+|a\s+|os\s+|as\s+)?(?:nome|nomes|titulo|titulos|ementa|assunto)(?:\s+(?:dela|delas|dele|disso|das\s+optativas?|da\s+disciplina))?$/u.test(query);
    if (isNameFollowUp) {
      const activeDisc = String(priorContext.discipline || priorContext.lastDiscipline || '').trim();
      const activeProf = String(priorContext.professor || priorContext.lastProfessor || '').trim();
      if (priorContext.isOptativa || /\boptativa\b/i.test(activeDisc)) {
        return {
          text: [
            `**Nomes das disciplinas optativas (${activeDisc || 'Optativas 2027.1'})**`,
            '',
            'Na planilha de prévia **2027.1**, as ofertas constam apenas como **Optativa A**, **Optativa C** e **Optativa D** — os títulos específicos ainda não foram divulgados nesta prévia e dependem da definição/consulta de oferta pelo **Colegiado do BSI** antes da matrícula.',
            '',
            'Você pode consultar todas as optativas previstas no PPC 2024 no PDF oficial abaixo ou falar com a Coordenação (`csi.vdc@ifba.edu.br`).'
          ].join('\n'),
          intent: 'faq',
          cardId: 'optativas-nomes-colegiado',
          components: [{
            type: 'hub-actions',
            title: 'Optativas BSI',
            actions: [
              { id: 'opt-name-pdf', label: 'Matriz de Optativas 2024 (PDF)', kind: 'open-url', url: 'documents/02_matrizes_curriculares/ifba-vca_bsi_matriz-curricular_optativas_2024.pdf' },
              { id: 'opt-name-flux', label: 'Abrir Fluxogramas BSI', kind: 'open-url', url: 'apps/fluxogramas/#sistemas-de-informacao/matriz-2024' }
            ]
          }],
          sources: dedupeLocalSources([
            { title: 'Matriz Curricular de Optativas 2024 (PDF)', url: 'documents/02_matrizes_curriculares/ifba-vca_bsi_matriz-curricular_optativas_2024.pdf', kind: 'document' },
            ...localScheduleSources(data)
          ], 2),
          context: { ...priorContext, usedPrior: true },
          titleHint: 'Nomes das Optativas 2027.1',
          sync: true,
          subject: 'Nomes das Optativas 2027.1'
        };
      }
      if (activeDisc) {
        const code = data.disciplineCodes?.[activeDisc] || '';
        return {
          text: `A disciplina consultada é **${activeDisc}**${code ? ` (\`${code}\`)` : ''}. Para consultar a ementa completa, abra o **Ementário oficial BSI 2024** no app **Fluxogramas**.`,
          intent: 'schedule',
          cardId: 'discipline-name-followup',
          sources: localScheduleSources(data),
          context: { ...priorContext, usedPrior: true },
          titleHint: activeDisc,
          sync: true,
          subject: activeDisc
        };
      }
      if (activeProf) {
        const pObj = (data.professors || []).find(p => p.name === activeProf);
        return {
          text: `**${activeProf}**\n- E-mail: ${pObj?.email || 'Não informado'}`,
          intent: 'professor',
          cardId: 'professor',
          sources: localScheduleSources(data),
          context: { ...priorContext, usedPrior: true, turnAge: Number(priorContext.turnAge || 0) + 1 },
          titleHint: `Professor ${activeProf.split(' ')[0]}`,
          sync: true,
          subject: activeProf
        };
      }
    }

    const turnAge = Number(priorContext.turnAge || 0);
    if (turnAge < 2) {
      const activeDisc = String(priorContext.discipline || priorContext.lastDiscipline || '').trim();
      const activeProf = String(priorContext.professor || priorContext.lastProfessor || '').trim();
      const activeSem = Number(priorContext.semester || 0);
      const nextAge = turnAge + 1;

      if (activeDisc && window.HUB_ASSISTANT_CORE?.isFollowUpPrereqQuery?.(query)) {
        const res = formatLocalPrereqResponse(activeDisc, data, { usedPrior: true });
        if (res) return { ...res, context: { ...(res.context || {}), usedPrior: true, turnAge: nextAge } };
      }

      if (window.HUB_ASSISTANT_CORE?.isFollowUpDeadlineOrHowQuery?.(query)) {
        const topic = String(priorContext.topic || priorContext.title || priorContext.discipline || '').trim();
        if (topic) {
          const guide = matchLocalFaqGuide(`${query} ${topic}`, data);
          if (guide) {
            return {
              text: guide.text,
              intent: 'faq',
              cardId: guide.id,
              sources: localFaqSources(guide),
              context: { ...priorContext, usedPrior: true, turnAge: nextAge },
              sync: true,
              subject: guide.subject || guide.title
            };
          }
        }
      }

      const isFollowUp = /^(?:e\s+)?(?:(?:qual|quais)\s+)?(?:o\s+|a\s+|os\s+|as\s+)?(?:sala|salas|horario|horarios|email|e\s+mail|contato|professor|professora|hoje|amanha|segunda|terca|quarta|quinta|sexta|sabado|domingo)\b/u.test(query);
      if (isFollowUp) {
        if (activeProf) {
          const res = localAcademicAnswer(`${query} professor ${activeProf}`, { allowShortcuts: false, context: {} });
          if (res) return { ...res, context: { ...(res.context || {}), usedPrior: true, turnAge: nextAge } };
        } else if (activeDisc) {
          const res = localAcademicAnswer(`${query} ${activeDisc}`, { allowShortcuts: false, context: {} });
          if (res) return { ...res, context: { ...(res.context || {}), usedPrior: true, turnAge: nextAge } };
        } else if (activeSem) {
          const res = localAcademicAnswer(`${query} ${activeSem}o semestre`, { allowShortcuts: false, context: {} });
          if (res) return { ...res, context: { ...(res.context || {}), usedPrior: true, turnAge: nextAge } };
        }
      }
    }
    return null;
  }

  function localAcademicAnswer(text, { allowShortcuts = true, context: explicitContext = null, nowMs = Date.now() } = {}) {
    const data = state.offlineAcademic;
    if (!data) return null;
    const query = normalizeOffline(text);
    if (!query || query.length > 220 || /\b(?:compare|analise|explique por que|opiniao|interprete|resuma detalhadamente)\b/u.test(query)) return null;
    const has = (...terms) => terms.some(term => containsNormalizedPhrase(query, term));
    const localAction = (title, url, label = 'Abrir') => ({ type:'hub-actions', title, actions:[{ id:`local-${normalizeOffline(title).replace(/\s+/g,'-')}`, label, kind:'open-url', url }] });

    if (allowShortcuts && isLocalGreetingQuery(query)) {
      const isThanks = /^(?:obrigado|obrigada|valeu|vlw|perfeito|beleza|blz|ok|okay|certo|entendi|show|massa|legal|tchau|ate\s+mais)$/u.test(query);
      return {
        text: isThanks
          ? 'De nada! Se precisar consultar **horários 2027.1**, **calendário acadêmico**, **estágio**, **TCC**, **Barema**, **protocolo** ou **professores**, é só mandar aqui.'
          : 'Olá! Como posso ajudar hoje? Você pode perguntar sobre **horários 2027.1**, **calendário acadêmico**, **estágio**, **TCC**, **Barema**, **protocolo**, **professores** ou **regulamentos do BSI**.',
        intent: 'greeting',
        cardId: 'greeting',
        sources: [],
        options: [],
        context: null,
        clearsContext: true,
        titleHint: 'Conversa no Assistente',
        sync: true,
        subject: 'Saudação'
      };
    }

    if (allowShortcuts && isLocalHelpOverviewQuery(query)) {
      return {
        text: [
          '**O que posso responder sobre o BSI — IFBA Vitória da Conquista**',
          '',
          '- **Horários e professores (2027.1):** turmas por semestre, dia da semana, disciplina ou e-mail de docentes',
          '- **Calendário Acadêmico 2027:** datas de matrícula, reajuste, trancamento, feriados, provas finais e colação',
          '- **Regras e procedimentos:** estágio e vagas, TCC I/II, Barema (ACC), ACEX, segunda chamada, notas e frequência',
          '- **Serviços do campus:** Protocolo e SEI, SUAP, auxílios do PAAE, certificados, biblioteca e ônibus (Vodebuzu)'
        ].join('\n'),
        intent: 'greeting',
        cardId: 'help-overview',
        options: [
          { id: 'help-cal', label: 'Calendário 2027', value: 'Calendário acadêmico 2027', kind: 'choice' },
          { id: 'help-hor', label: 'Horários 2027.1', value: 'Quero consultar salas e horários 2027.1', kind: 'choice' },
          { id: 'help-est', label: 'Estágio e vagas', value: 'Regras, documentos e onde encontrar estágio', kind: 'choice' },
          { id: 'help-pro', label: 'Protocolo e setores', value: 'Onde abrir protocolo e contatos dos setores?', kind: 'choice' }
        ],
        sources: [],
        context: null,
        clearsContext: true,
        titleHint: 'Como usar o Assistente',
        sync: true,
        subject: 'Como usar o Assistente do HUB'
      };
    }

    if (allowShortcuts && isLocalSubjectiveRankingQuery(query)) {
      return {
        text: [
          '**Sobre dificuldade de matérias e docentes**',
          '',
          'O Assistente do HUB não faz ranking de professores ou disciplinas, porque a dificuldade varia bastante conforme a base prévia e a rotina de cada estudante.',
          '',
          'Para se planejar melhor no BSI:',
          '- **Pré-requisitos e encadeamento:** veja no app **Fluxogramas** quais matérias travam os semestres seguintes (como _Algoritmos → LP I → LP II / ED_ e _MD I → Cálculo_)',
          '- **Provas passadas e resumos:** consulte o **Repositório BSI 2.0 (Notion)** e o acervo de provas anteriores',
          '- **Apoio acadêmico:** acompanhe editais de **monitoria** e canais gratuitos de revisão de Matemática e Cálculo'
        ].join('\n'),
        intent: 'faq',
        cardId: 'orientacao-dificuldade',
        components: [{
          type: 'hub-actions',
          title: 'Recursos para se planejar',
          actions: [
            { id: 'dif-flux', label: 'Abrir Fluxogramas BSI', kind: 'open-url', url: 'apps/fluxogramas/#sistemas-de-informacao/matriz-2024' },
            { id: 'dif-grade', label: 'Montador de Grade BSI', kind: 'open-url', url: 'apps/grade/' },
            { id: 'dif-notion', label: 'Repositório BSI 2.0 (Notion)', kind: 'open-url', url: 'https://app.notion.com/p/felipejuan/Reposit-rio-BSI-2-0-2d71fedecab280bfb1d6e2a466724fb4' }
          ]
        }],
        options: [
          { id: 'dif-mat', label: 'Canais gratuitos de Cálculo / Matemática', value: 'Onde estudar matemática básica e cálculo?', kind: 'choice' },
          { id: 'dif-provas', label: 'Provas passadas do BSI', value: 'Onde encontro provas passadas do BSI?', kind: 'choice' }
        ],
        sources: dedupeLocalSources([
          { title: 'App Fluxogramas BSI', url: 'apps/fluxogramas/', kind: 'app' },
          { title: 'Repositório BSI 2.0 (Notion)', url: 'https://app.notion.com/p/felipejuan/Reposit-rio-BSI-2-0-2d71fedecab280bfb1d6e2a466724fb4', kind: 'link' }
        ], 2),
        context: null,
        clearsContext: true,
        titleHint: 'Dificuldade de disciplinas e estudo',
        sync: true,
        subject: 'Dificuldade de disciplinas e estudo'
      };
    }

    if (allowShortcuts && isLocalCalculusHumorRequest(query)) {
      const notionUrl = 'https://app.notion.com/p/felipejuan/Reposit-rio-BSI-2-0-2d71fedecab280bfb1d6e2a466724fb4';
      return {
        text:`Depende da sua religião:\n- Se católico, apele para todos os santos;\n- Se evangélico, faça jejum e campanha de oração;\n- Se for umbanda/candomblé, faça despacho pras entidades e pros orixás;\n- Se for ateu, apenas lamento.\n\nMas se estiver sério, acesse o repositório abaixo para dicas e provas anteriores:\n${notionUrl}`,
        intent:'humor', cardId:'calculo-humor',
        attachment:{ kind:'gif', mime:'image/gif', mimeType:'image/gif', fileName:'d9luxe-cry.gif', alt:'GIF de humor sobre como passar em Cálculo', url:'https://media1.tenor.com/m/BCrME2FPFTYAAAAd/d9luxe-cry.gif' },
        sources:[{ title:'Repositório BSI 2.0 (Notion)', url:notionUrl, verified:true }], context:null, clearsContext:true, titleHint:'Como passar em Cálculo?', sync:true, subject:'Como Passar em Cálculo?'
      };
    }

    if (allowShortcuts && isSimpleLocalAssistanceRequest(query)) {
      const a = data.assistance || {};
      const sources = dedupeLocalSources([
        a.sourceUrl ? { title: a.sourceTitle || 'Serviço Social — IFBA Vitória da Conquista', url: a.sourceUrl, kind: 'link' } : null,
        a.extraSourceUrl ? { title: a.extraSourceTitle || 'Política de Assistência Estudantil (PDF)', url: a.extraSourceUrl, kind: 'document' } : null
      ], 2);
      return { text:a.text || 'Consulte o PAAE e o Serviço Social do campus.', intent:'assistance', cardId:'auxilios-paae', components:a.sourceUrl ? [localAction('Assistência estudantil', a.sourceUrl, 'Abrir página oficial')] : [], sources, knowledge:localSourceKnowledge({title:a.sourceTitle,url:a.sourceUrl,verifiedAt:a.verifiedAt}), context:null, clearsContext:true, titleHint:'Auxílios estudantis', sync:true, subject:'Auxílios estudantis' };
    }
    if (allowShortcuts && isSimpleLocalSuapRequest(query)) {
      const item=data.shortcuts?.suap || {};
      const suapUrl=String(item.url || '').trim();
      const sources = suapUrl ? dedupeLocalSources([{ title: 'Portal SUAP — IFBA', url: suapUrl, kind: 'link' }], 1) : [];
      return { text:'O SUAP é o sistema acadêmico do IFBA. Você pode abrir o portal diretamente pelo botão abaixo.', intent:'faq', cardId:'suap-acessos', components:suapUrl ? [localAction('SUAP', suapUrl, 'Abrir SUAP')] : [], sources, context:null, clearsContext:true, titleHint:'SUAP', sync:true, subject:'SUAP' };
    }
    if (allowShortcuts && isSimpleLocalBaremaRequest(query)) {
      const item=data.shortcuts?.barema || {};
      const baremaUrl=String(item.url || '').trim();
      const officialUrl=String(item.officialUrl || '').trim();
      const spreadsheetUrl=String(item.officialSpreadsheetUrl || '').trim();
      const components=[];
      if (baremaUrl) components.push(localAction('Barema de Atividades Complementares', baremaUrl, 'Abrir Barema'));
      if (spreadsheetUrl) components.push(localAction('Planilha oficial do Barema', spreadsheetUrl, 'Abrir planilha oficial'));
      else if (officialUrl) components.push(localAction('Regulamento oficial de Atividades Complementares', officialUrl, 'Abrir regulamento oficial'));
      const baremaGuide = (data.faqGuides || []).find(g => g.id === 'barema-atividades-complementares');
      const sources = dedupeLocalSources([
        baremaGuide?.source?.url ? { title: baremaGuide.source.title, url: baremaGuide.source.url, kind: 'document' } : null,
        baremaUrl ? { title: 'App Barema de Atividades Complementares', url: baremaUrl, kind: 'app' } : null
      ], 2);
      const text=spreadsheetUrl
        ? 'Você pode abrir o app do Barema no HUB e também a planilha oficial.'
        : 'Você pode abrir o app do Barema no HUB. A URL de uma planilha oficial separada ainda não está cadastrada neste pacote; por isso, o Assistente mostra o regulamento oficial da matriz atual em vez de inventar um link.';
      return { text, intent:'faq', cardId:'barema-atividades-complementares', components, sources, context:null, clearsContext:true, titleHint:'Barema de atividades complementares', sync:true, subject:'Barema' };
    }
    if (allowShortcuts && isSimpleLocalPpcRequest(query)) {
      const matches=findOfflineItems('PPC BSI',3).filter(item=>item.kind==='document');
      const first=matches[0];
      if (first) return { text:`Encontrei **${first.title}** no conteúdo local do HUB.`, intent:'catalog', cardId:'ppc-bsi', components:[{type:'document',title:first.title,url:first.url,page:Number(first.page||0),heading:first.summary||''}], sources: first.url ? dedupeLocalSources([{ title: first.title, url: first.url, kind: 'document' }], 1) : [], context:null, clearsContext:true, titleHint:'PPC do BSI', sync:true, subject:`Documento — ${first.title}` };
    }
    if (allowShortcuts && isSimpleLocalCalendarRequest(query)) {
      const item=data.shortcuts?.calendar || {};
      const cal=data.calendar2027 || null;
      const pdfUrl=String(item.pdfUrl || '').trim();
      const appUrl=String(item.url || '').trim();
      const sourceTitle=String(item.sourceTitle || 'Calendário Acadêmico IFBA VCA 2027 — Graduação (Processo SEI 23281.008223/2026-59)').trim();
      const source=pdfUrl ? { title:sourceTitle, page:1, url:pdfUrl, pdfUrl, status:'vigente', verification:{verified:true} } : null;
      const components=[];
      if (source) components.push({type:'document',docId:'canonical-calendar',title:source.title,url:pdfUrl,pdfUrl,page:1,heading:'Calendário Acadêmico 2027'});
      if (appUrl) components.push(localAction('Calendário Acadêmico 2027', appUrl, 'Abrir Calendário Acadêmico'));
      const s1=cal?.semesters?.['2027.1'];
      const s2=cal?.semesters?.['2027.2'];
      const rec=cal?.recessosEventos;
      const summaryText = (s1 && s2)
        ? `**Calendário Acadêmico 2027 — Graduação (IFBA VCA)**\nAprovado pelo Conselho de Campus · Processo SEI \`${cal.processoSei}\`\n\n**2027.1** (${s1.diasLetivos} dias letivos)\n- Renovação de matrícula: ${s1.renovacaoMatricula}\n- Reajustes: ${s1.reajustesMatricula}\n- Período de aulas: **${s1.inicio}** a **${s1.termino}**\n- Trancamento (25%) e Conhecimentos Prévios: até **${s1.limiteTrancamento25}**\n- Provas finais: ${s1.provasFinais}\n- Resultados finais e SUAP: ${s1.resultadosFinais}\n- 1ª Colação de Grau: ${s1.colacaoGrauOrdinaria} (requerimento até ${s1.requerimentoColacaoGrau})\n\n**2027.2** (${s2.diasLetivos} dias letivos)\n- Renovação de matrícula: ${s2.renovacaoMatricula}\n- Reajustes: ${s2.reajustesMatricula}\n- Período de aulas: **${s2.inicio}** a **${s2.termino}**\n- Trancamento (25%) e Conhecimentos Prévios: até **${s2.limiteTrancamento25}**\n- Provas finais: ${s2.provasFinais}\n- Resultados finais: ${s2.resultadosFinais} (SUAP até ${s2.ultimoDiaNotasSuap})\n- 2ª Colação de Grau: ${s2.colacaoGrauOrdinaria} (requerimento até ${s2.requerimentoColacaoGrau})\n\n**Recessos e eventos**\n- Férias docentes: ${rec?.feriasDocentes1} e ${rec?.feriasDocentes2}\n- Carnaval: ${rec?.carnaval}\n- Semana Santa: ${rec?.semanaSanta}\n- São João: ${rec?.saoJoao}\n- SACTEC: ${rec?.sactec}\n- Novembro Negro: ${rec?.novembroNegro}\n- Previsão de início de 2028.1: **${rec?.previsaoInicio2028_1}**\n\nAbra o app de calendário acima ou abaixo para consultar todas as datas por mês ou exportar em \`.ics\`.`
        : `**Calendário Acadêmico 2027**\n\nO calendário de 2027 está disponível no app de calendário do HUB para consulta de datas específicas.`;
      return {
        text: summaryText,
        intent:'calendar', cardId:'calendar-geral',
        attachment:{
          kind:'image', mime:'image/png', mimeType:'image/png',
          fileName:'calendario-academico-2027.png',
          alt:'Calendário Acadêmico IFBA Vitória da Conquista 2027 — Graduação',
          url:'apps/assistente/assets/calendario-academico-2027.png',
          primaryAction:{ label:'Abrir Calendário Acadêmico', url:appUrl || 'apps/calendario/' },
          secondaryAction:{ label:'Abrir imagem em tela cheia', url:'apps/assistente/assets/calendario-academico-2027.png' }
        },
        components,
        sources: localCalendarSources(data), knowledge:localSourceKnowledge({title:sourceTitle,url:pdfUrl || appUrl,verifiedAt:item.verifiedAt || data.updatedAt}),
        context:null, clearsContext:true, titleHint:'Calendário acadêmico 2027', sync:true, subject:'Calendário acadêmico'
      };
    }

    if (allowShortcuts) {
      const topicMatch = localTopicDisambiguationOrClass(query, data);
      if (topicMatch) return topicMatch;
      const calSub = localCalendarSubAnswer(query, data, localAction);
      if (calSub) return calSub;
    }

    const priorContext = explicitContext !== null ? explicitContext : (activeContextFromConversation()?.context || null);
    const contextResolved = localResolveWithContext(query, priorContext, data);
    if (contextResolved) return contextResolved;

    if (/\bpre\s+requisitos?\b/u.test(query) && !/\bquebra\b/u.test(query)) {
      const prereqDisc = localDisciplineFor(query, { allowShortStandalone:true });
      if (prereqDisc) return formatLocalPrereqResponse(prereqDisc, data);
    }

    const blockedScheduleQuery = isLocalReligiousExemptionQuery(query)
      || isLocalTccSearchQuery(query)
      || /\b(?:trancar|trancamento|jubilamento|jubilad[oa]|jubilar|integralizacao|perda\s+de\s+matricula|cancelamento\s+de\s+matricula|reintegracao|segunda\s+chamada|2a\s+chamada|revisao\s+de\s+(?:prova|exame|nota)|atestado\s+medico|atestado\b.*\b(?:final|falta|protocolo)|exercicios?\s+domiciliares?|atendimento\s+domiciliar|regime\s+domiciliar|abono\s+de\s+faltas?|justificar\s+faltas?|limite\s+de\s+faltas?|teto\s+de\s+faltas?|quantas?\s+faltas?|reprovado\s+por\s+falta|reprovacao\s+direta|frequencia\s+minima|media\s+minima|nota\s+p(?:ra|ara)\s+passar|passar\s+na\s+final|quanto\s+preciso\s+(?:tirar\s+)?(?:na\s+final|pra\s+passar|para\s+passar)|media\s+final|barema|caac|\bacc\b|hora\s+complementar|horas\s+complementares|atividade\s+complementar|sabados?\s+letivos?|provas?\s+(?:passadas?|antigas?|anteriores?)|atividades?\s+(?:passadas?|antigas?)|banco\s+de\s+provas?|ementa|ementas|ementario|plano\s+de\s+ensino|aproveitamento|reaproveitamento|conhecimentos?\s+previos?|\bacp\b|dispensa\s+de\s+(?:disciplina|materia|componente)|transferencia\s+(?:interna|externa)|portador\s+de\s+diploma|caracterizacao\s+de\s+experiencia|convalida\w*\s+(?:de\s+)?estagio|termo\s+de\s+compromisso|grupos?\s+de\s+estagio|vagas?\s+de\s+estagio|lei\s+do\s+estagio|11\.?788|recesso\s+(?:remunerado|do\s+estagio)|10\s+estagiarios|(?:quero|onde|achar|encontrar|procurar|buscar|conseguir|vagas?|grupos?|documentos?|como\s+fazer|regras?)\b[^?!]{0,40}\bestagio|estagio\b[^?!]{0,40}\b(?:vaga|vagas|grupo|grupos|whatsapp|iel|ciee|nube|solides|obrigatorio|nao\s+obrigatorio|clt|trabalho|emprego|autonomo|orientador|convenio|termo|documentos?|regras?|prorrogacao|2024|onde|achar|encontrar)|(?:quero|como|preciso)\s+fazer\s+(?:o\s+)?(?:tcc|pfc|acex|extensao)|termo\s+de\s+aceite|sumula\s+de\s+projeto|trocar\s+(?:de\s+)?orientador|coeficiente\s+de\s+(?:rendimento|aproveitamento)|\bcre\b|\bcap\b|prioridade\s+(?:de\s+|na\s+)?matricula|turma\s+lotada|choque\s+de\s+horario|minimo\s+de\s+disciplinas|co\s*requisito|quebra\s+de\s+pre|capne|napne|acessibilidade|neurodivergent\w*|libras|nome\s+social|ausencia\s+docente|reposicao\s+de\s+aulas?|repor\s+aulas?|professor\s+faltou|docente\s+faltou|btech|b\s+tech|empresa\s+junior|sinistra|atletica|grupy(?:\s*vca)?|comunidade\s+python|coletivo\s+lovelace|lovelace|\benac\b|colegiado|representante\s+discente|\bnde\b|pesquisa\s+publica\s+sei|acompanhar\s+(?:o\s+)?(?:processo|protocolo)|consultar\s+(?:o\s+)?(?:processo|protocolo)|protocolo|protocolar|requerimento|certificados?\s+(?:de|do|da|dos|das)\s+(?:eventos?|week\s*it|sactec|grupy|minicursos?|palestras?|participacao|ifba)|portal\s+(?:de|dos?)\s+certificados?|site\s+(?:de|dos?)\s+certificados?|emitir\s+certificados?|baixar\s+certificados?|certificados\s+conquista|email\s+institucional|e\s+mail\s+institucional|conta\s+institucional|beneficios?\s+(?:do\s+email|estudantis?|de\s+estudante)|github\s+(?:student|education|pack)|jetbrains|office\s*365|microsoft\s*365|azure\s+for\s+students|canva\s+(?:pro|education)|figma\s+education|notion\s+education|eduroam|sem\s+internet|sem\s+conexao|modo\s+offline|funciona\s+offline|usar\s+offline|onibus|buzu|busao|vodebuzu|cittamobi|atuv|\bcie\b|12\.?933|passe\s+estudantil|carteirinha|\bdne\b|meia\s+entrada|refeitorio|cantina|\bru\b|catraca|biometria|quantas?\s+optativas?|grupos?\s+de\s+optativas?|manual\s+(?:de\s+)?sobrevivencia|guia\s+d[eo]s?\s+calouros?|dicas?\s+(?:para|pra)\s+calouros?|manual\s+do\s+dasi|sou\s+calour[oa]|matematica\s+para\s+gente\s+grande|(?:videoaulas?|canal|youtube)\s+(?:do\s+)?(?:prof(?:essor)?\s+)?allan|khan\s+academy|professor\s+ferretto|ferretto|(?:onde\s+estudar|materiais?\s+de\s+estudo|dicas?\s+de\s+estudo|revisar)\b[^?!]{0,40}\b(?:matematica\s+basica|pre\s*calculo|calculo|matematica\s+discreta|mdi|mdii)|papre|regulamento\s+discente|86\/2022|saude\s+mental|apoio\s+psicologico|atendimento\s+psicologico|nuppsi|caps\s*ii|caps[\s-]*ad|\bcvv\b|\b188\b|telefones?\s+(?:de\s+)?emergencia|numeros?\s+(?:de\s+)?emergencia|samu|bombeiros|defesa\s+civil|\b190\b|\b192\b|\b193\b|\b197\b|\b199\b|\b180\b|disque\s+100|endereco\s+do\s+(?:ifba|campus)|zabele|45\.?078[\s-]?900|bloco\s+c|bloco\s+cvt|h408|\bgae\b|pibic|pibiti|polo\s+de\s+inovacao|residencia\s+em\s+tic|arinter|lingoquest|proex|monitoria|canais?\s+de\s+estudo|turno\s+noturno|estudar\s+a\s+noite)\b/u.test(query);

    let professor=blockedScheduleQuery ? null : localProfessorFor(query);
    let discipline=blockedScheduleQuery ? null : localDisciplineFor(query);
    let semester=blockedScheduleQuery ? 0 : localSemesterFor(query);
    const temporal=blockedScheduleQuery ? null : localTemporalFor(query, data, nowMs);
    const day=temporal && !temporal.isSunday ? temporal.day : '';
    const asksRuleNotSchedule = /\b(?:como\s+funciona|regras?|regulamento|banca|defesa|etapas?|requisitos?|tce|caens|convalidar|comunidade\s+externa)\b/u.test(query)
      && !/\b(?:horario|horarios|sala|salas|dia|dias|sup42|sisv34|sisv35|ext25|ext32|ext39|ext45|sisv80)\b/u.test(query);
    if (discipline && asksRuleNotSchedule) discipline = null;
    const wantsClassroom=has('classroom','google classroom','codigo do classroom');
    const asksWhere=has('onde fica','onde encontro','onde acho','localizacao','local de atendimento','gabinete');
    const wantsRoom=wantsClassroom || has('sala','salas','local da aula');
    const wantsSchedule=has('horario','horarios','aula','aulas','dias','quando','tem','quais','qual','grade','turma','turmas','disciplina','disciplinas','materia','materias');
    const wantsProfessor=has('prof','professor','professora','quem da','quem ensina');
    const wantsContact=has('email','e mail','contato');
    const localFollowup = query.length <= 80 && /^(?:e\s+)?(?:(?:qual|quais)\s+)?(?:a\s+|o\s+|os\s+|as\s+)?(?:sala|salas|classroom|horario|horarios|professor|professora|email|contato|hoje|amanha|segunda|terca|quarta|quinta|sexta|sabado|domingo)\b/u.test(query);
    if (localFollowup && !blockedScheduleQuery && !professor && !discipline && !semester) {
      const active=priorContext || {};
      const activeProfessor=String(active.professor || active.lastProfessor || '').trim();
      const activeDiscipline=String(active.discipline || active.lastDiscipline || '').trim();
      if (activeProfessor) professor=(data.professors || []).find(item=>item.name===activeProfessor) || null;
      if (!professor && activeDiscipline && (data.disciplineAliases || {})[activeDiscipline]) discipline=activeDiscipline;
      if (!professor && !discipline && Number(active.semester || 0)) semester=Number(active.semester || 0);
    }
    const rows=data.scheduleEntries || [];
    const disciplineWantsRoom=Boolean(discipline) && (wantsRoom || asksWhere);
    const hasAcademicCue=Boolean(wantsRoom || wantsSchedule || wantsProfessor || wantsContact || day || temporal || localFollowup || disciplineWantsRoom);
    const standaloneProfessorMatch=Boolean(professor && allowShortcuts && !asksWhere && query.split(/\s+/u).length <= 4);

    // O cache local é uma aceleração, não um segundo interpretador geral. Se a
    // frase só menciona uma entidade ("ementa de IHM", "Liojes é
    // coordenador?", "quero trancar Cálculo"), deixe o backend/catálogo
    // canônico decidir. Isso evita a resposta instantânea errada de sala.
    if ((professor || discipline) && !hasAcademicCue && !allowShortcuts) return null;
    // "onde fica Liojes" é localização de atendimento do professor, não sala
    // da aula. O backend possui uma resposta própria para isso.
    if (professor && asksWhere && !wantsRoom && !has('aula','turma')) return null;

    const periodLabel = localSchedulePeriodLabel(data);
    const prelimNote = localPreliminaryNotice(data);
    const rowHasProfessor = (row, name) => (Array.isArray(row.professors) && row.professors.includes(name)) || row.professor === name;
    const rowMatchesDiscipline = (row, target) => {
      if (row.discipline === target) return true;
      if (target === 'Probabilidade e Estatística' && String(row.discipline || '').startsWith('Probabilidade e Estatística')) return true;
      return false;
    };

    if (professor && (hasAcademicCue || standaloneProfessorMatch)) {
      const allProfRows = rows.filter(row => rowHasProfessor(row, professor.name));
      const professorRows = day ? allProfRows.filter(row => row.day === day) : allProfRows;
      const formatted=formatLocalScheduleRows(professorRows, { includeClassroom:wantsRoom, includeProfessor:false, groupMultiDay:!day });
      const infoLines=[`**${professor.name}**`, `- E-mail: ${professor.email || 'Não informado'}`];
      let body='';
      if (wantsContact && !wantsSchedule && !wantsRoom && !temporal) {
        body=infoLines.join('\n');
      } else {
        const sectionHeading=wantsRoom
          ? `**Salas — ${periodLabel}**`
          : `**Horários — ${periodLabel}**`;
        if (temporal?.isSunday) {
          const regular=formatLocalScheduleRows(allProfRows, { includeClassroom:wantsRoom, includeProfessor:false, groupMultiDay:true });
          body=`${infoLines.join('\n')}\n\nNão há aulas regulares aos domingos.\n\n${sectionHeading}\n\n${regular}${prelimNote}`;
        } else if (professorRows.length) {
          const extra = [temporal?.holiday ? `Feriado no Calendário 2027: **${temporal.holiday}**.` : '', temporal?.periodNote || ''].filter(Boolean).join(' ');
          body=`${infoLines.join('\n')}${extra ? `\n\n${extra}` : ''}\n\n${sectionHeading}\n\n${formatted}${prelimNote}`;
        } else if (day) {
          const regular=formatLocalScheduleRows(allProfRows, { includeClassroom:wantsRoom, includeProfessor:false, groupMultiDay:true });
          body=`${infoLines.join('\n')}\n\n${sectionHeading}\n\nNão encontrei aulas de **${professor.name}** em **${day}** em ${periodLabel}.${regular ? `\n\n**Turmas semanais de ${professor.name}**\n\n${regular}` : ''}`;
        } else {
          body=`${infoLines.join('\n')}\n\n${sectionHeading}\n\nNão encontrei aulas de ${professor.name} em ${periodLabel}.`;
        }
      }
      return { text:body, intent:'professor', cardId:'professor', sources:localScheduleSources(data), context:{kind:'professor',professor:professor.name,lastProfessor:professor.name,title:professor.name,usedPrior:Boolean(localFollowup)}, titleHint:`Professor ${professor.name.split(' ')[0]}`, sync:true, subject:`Professor — ${professor.name}` };
    }

    const matchedOptativas = blockedScheduleQuery ? [] : matchLocalOptativas(query);
    if (matchedOptativas.length >= 2) {
      const optRows = rows.filter(row => matchedOptativas.includes(row.discipline) && (!day || row.day === day));
      if (optRows.length) {
        const heading = matchedOptativas.join(' e ');
        const formatted = formatLocalScheduleRows(optRows, { includeClassroom:wantsClassroom || wantsRoom, groupMultiDay:!day });
        return {
          text:`**${heading} — ${periodLabel}**\n\n${formatted}${LOCAL_OPTATIVA_TITLE_NOTE}${prelimNote}`,
          intent:'schedule', cardId:'schedule-discipline',
          components:[{
            type:'hub-actions',
            title:'Optativas e Matriz',
            actions:[
              { id:'opt-flux', label:'Abrir Fluxogramas (PPC 2024)', kind:'open-url', url:'apps/fluxogramas/#sistemas-de-informacao/matriz-2024' },
              { id:'opt-pdf', label:'Matriz de Optativas 2024 (PDF)', kind:'open-url', url:'documents/02_matrizes_curriculares/ifba-vca_bsi_matriz-curricular_optativas_2024.pdf' }
            ]
          }],
          sources:localScheduleSources(data),
          context:{ kind:'discipline', discipline:heading, lastDiscipline:matchedOptativas[0], isOptativa:true, title:heading },
          titleHint:`Horários de ${heading}`, sync:true, subject:heading
        };
      }
    }

    if (discipline && hasAcademicCue) {
      let allDiscRows=rows.filter(row => rowMatchesDiscipline(row, discipline));
      if (allDiscRows.length > 1) {
        const byOfferCode = allDiscRows.filter(row => row.code && containsNormalizedPhrase(query, row.code));
        if (byOfferCode.length && byOfferCode.length < allDiscRows.length) allDiscRows = byOfferCode;
      }
      if (!allDiscRows.length) return null;
      const isOptativa = /^Optativa\s+[A-D]$/i.test(discipline);
      const optNote = isOptativa ? LOCAL_OPTATIVA_TITLE_NOTE : '';
      const redes2Note = discipline === 'Projeto e Administração de Redes' && /\bredes\s*(?:ii|2)\b/i.test(query)
        ? '_(No BSI, a sequência de Redes de Computadores é **Projeto e Administração de Redes** — `SISV65`, 5º semestre.)_\n\n'
        : '';
      const disciplineRows = day ? allDiscRows.filter(row => row.day === day) : allDiscRows;
      if (temporal?.isSunday || (day && !disciplineRows.length)) {
        const regular=formatLocalScheduleRows(allDiscRows, { includeClassroom:wantsClassroom || wantsRoom, groupMultiDay:true });
        const reason = temporal?.isSunday
          ? 'Não há aulas regulares aos domingos.'
          : `**${discipline}** não tem aula em **${day}** na prévia ${periodLabel}.`;
        return { text:`**${discipline} — ${periodLabel}**\n\n${redes2Note}${reason}\n\n${regular}${optNote}${prelimNote}`, intent:'schedule', cardId:'schedule-discipline', sources:localScheduleSources(data), context:{kind:'discipline',discipline,lastDiscipline:discipline,isOptativa,title:discipline,usedPrior:Boolean(localFollowup)}, titleHint:`Horários de ${discipline}`, sync:true, subject:`Horários — ${discipline}` };
      }
      const formatted=formatLocalScheduleRows(disciplineRows, { includeClassroom:wantsClassroom || wantsRoom, groupMultiDay:!day });
      const extra = [temporal?.holiday ? `Feriado no Calendário 2027: **${temporal.holiday}**.` : '', temporal?.periodNote || ''].filter(Boolean).join(' ');
      let body='';
      if (wantsProfessor) {
        const names=[...new Set(disciplineRows.map(row=>row.professor))];
        body=`**Professor${names.length>1?'es':''} de ${discipline} — ${periodLabel}**\n\n${redes2Note}${names.map(name=>`- ${name}`).join('\n')}${optNote}${prelimNote}`;
      } else if (disciplineWantsRoom) body=`**Sala de ${discipline} — ${periodLabel}**${extra ? `\n\n${extra}` : ''}\n\n${redes2Note}${formatted}${optNote}${prelimNote}`;
      else body=`**${discipline} — ${periodLabel}**${extra ? `\n\n${extra}` : ''}\n\n${redes2Note}${formatted}${optNote}${prelimNote}`;
      return { text:body, intent:'schedule', cardId:'schedule-discipline', sources:localScheduleSources(data), context:{kind:'discipline',discipline,lastDiscipline:discipline,isOptativa,title:discipline,usedPrior:Boolean(localFollowup)}, titleHint:disciplineWantsRoom?`Sala de ${discipline}`:wantsProfessor?`Professor de ${discipline}`:`Horários de ${discipline}`, sync:true, subject:disciplineWantsRoom?`Sala — ${discipline}`:`Horários — ${discipline}` };
    }

    if (semester && (wantsSchedule || has('semestre','sem','hoje','amanha','ontem'))) {
      const allSemRows=rows.filter(row => Number(row.semesterNumber)===semester);
      if (!allSemRows.length) return null;
      if (temporal?.isSunday) {
        return { text:`**${semester}º semestre — Horários ${periodLabel}**\n\nNão há aulas regulares aos domingos.\n\n${formatLocalScheduleRows(allSemRows, { includeSemester:false, groupMultiDay:true })}${prelimNote}`, intent:'schedule', cardId:'schedule-semester', sources:localScheduleSources(data), context:{kind:'semester',semester,title:`${semester}º semestre`}, titleHint:`Horários do ${semester}º semestre`, sync:true, subject:`Horários — ${semester}º semestre` };
      }
      const semesterRows = day ? allSemRows.filter(row => row.day===day) : allSemRows;
      if (day && !semesterRows.length) {
        return { text:`**Aulas de ${day} — ${semester}º semestre · ${periodLabel}**\n\nNão há aulas do **${semester}º semestre** cadastradas para **${day}** nesta prévia.\n\nUse o botão abaixo para ver todas as turmas do ${semester}º semestre.${prelimNote}`, intent:'schedule', cardId:'schedule-semester', options:[{ id:`all-sem-${semester}`, label:`Ver semana completa do ${semester}º semestre`, value:`Horários do ${semester}º semestre 2027.1`, kind:'choice' }], sources:localScheduleSources(data), context:{kind:'semester',semester,title:`${semester}º semestre`}, titleHint:`Aulas de ${day} — ${semester}º semestre`, sync:true, subject:`Aulas de ${day} — ${semester}º semestre` };
      }
      const title=day ? `Aulas de ${day} — ${semester}º semestre` : `Horários — ${semester}º semestre`;
      const heading=day
        ? `**Aulas de ${day} — ${semester}º semestre · ${periodLabel}**`
        : `**${semester}º semestre — Horários ${periodLabel}**`;
      const extra = [temporal?.holiday ? `Feriado no Calendário 2027: **${temporal.holiday}**.` : '', temporal?.periodNote || ''].filter(Boolean).join(' ');
      return { text:`${heading}${extra ? `\n\n${extra}` : ''}\n\n${formatLocalScheduleRows(semesterRows, { includeSemester:false, groupMultiDay:!day })}${prelimNote}`, intent:'schedule', cardId:'schedule-semester', sources:localScheduleSources(data), context:{kind:'semester',semester,title:`${semester}º semestre`,usedPrior:Boolean(localFollowup)}, titleHint:day?`Aulas de ${day} — ${semester}º semestre`:`Horários do ${semester}º semestre`, sync:true, subject:title };
    }

    const isBareWeekdayClarify = Boolean(temporal && temporal.explicitWeekday && temporal.day !== 'sábado' && /^(?:(?:tem|qual)\s+)?aula\s+(?:de\s+|na\s+)?(?:segunda|terca|quarta|quinta|sexta)(?:\s+feira)?$/u.test(query));
    if (temporal && (temporal.isRelative || temporal.isSunday || isBareWeekdayClarify) && !blockedScheduleQuery && wantsSchedule) {
      const wantsAllClasses = /\b(?:todas\s+as\s+aulas|todos\s+os\s+semestres|quadro\s+completo|curso\s+inteiro)\b/u.test(query);
      if (!wantsAllClasses || temporal.isSunday) {
        return buildLocalScheduleClarification(data, { temporal });
      }
    }

    if (day && !blockedScheduleQuery && (wantsSchedule || has('tem','quais','disciplina','disciplinas'))) {
      const dayRows=rows.filter(row => row.day === day);
      if (dayRows.length) {
        return { text:`**Aulas de ${day} — BSI ${periodLabel}**\n\n${formatLocalScheduleRows(dayRows, { groupMultiDay:false })}${prelimNote}`, intent:'schedule', cardId:'schedule-day', sources:localScheduleSources(data), context:{kind:'day',day,title:`Aulas de ${day}`}, titleHint:`Aulas de ${day}`, sync:true, subject:`Aulas de ${day}` };
      }
    }

    if (allowShortcuts) {
      const guide = matchLocalFaqGuide(query, data);
      if (guide) {
        const actions = Array.isArray(guide.actions) ? guide.actions.filter(item => item?.url) : [];
        const components = actions.length
          ? [{ type:'hub-actions', title:guide.title || 'Atalhos relacionados', actions:actions.map((item, idx) => ({ id:`faq-${guide.id}-${idx}`, label:item.label || 'Abrir', kind:'open-url', url:item.url })) }]
          : [];
        const sources = guide.id === 'horarios-visao-geral' ? localScheduleSources(data) : localFaqSources(guide);
        const src = guide.source?.title ? localSourceKnowledge({ title:guide.source.title, url:guide.source.url || '', verifiedAt:data.updatedAt }) : null;
        return {
          text: guide.text,
          intent: guide.id === 'horarios-visao-geral' ? 'schedule' : 'faq',
          cardId: guide.id,
          components,
          sources,
          options: Array.isArray(guide.options) ? guide.options : [],
          knowledge: src,
          context: null,
          clearsContext: true,
          titleHint: guide.title || guide.subject || 'Guia do HUB',
          sync: true,
          subject: guide.subject || guide.title || 'Guia do HUB'
        };
      }
      const underspecified = localUnderspecifiedOrMeta(query, data);
      if (underspecified) return underspecified;
    }
    return null;
  }

  function syncLocalAnswerWithServer(text, local) {
    if (!local?.sync || navigator.onLine === false || !CONFIG.apiBaseUrl) return Promise.resolve();
    const conversationId=currentConversation().id;
    state.localSyncQueue = state.localSyncQueue.then(async () => {
      if (navigator.onLine === false || !CONFIG.apiBaseUrl) return;
      const conversation=state.conversations.find(item=>item.id===conversationId);
      if (!conversation) return;
      const startedAt=Date.now();
      try {
        const data=await request(CONFIG.messagePath || '/api/assistant/message', { sessionId:conversation.sessionId, message:text, senderName:state.settings.senderName }, { timeoutMs:12000 });
        if (data?.sessionId) conversation.sessionId=data.sessionId;
        if (responseClosesContext(data)) markLocalContextBoundary(conversation);
        const last=[...conversation.messages].reverse().find(message=>message.role==='assistant' && message.meta?.localInstant && !message.meta?.localSynced);
        const clearedDuringSync=Number(conversation.contextClearedAt || 0) >= startedAt;
        if (clearedDuringSync) await clearRemoteContext(conversation.sessionId);
        else if (last) {
          const replies=Array.isArray(data?.replies) ? data.replies.filter(Boolean) : [];
          const canonical=replies[0] || null;
          if (canonical) {
            last.text=String(canonical.text || last.text || '');
            last.attachment=canonical.attachment || null;
            last.presentation=canonical.presentation || data?.presentation || last.presentation || null;
          }
          last.options=normalizeOptions(data?.options || data?.suggestions || []);
          last.components=Array.isArray(data?.components) ? data.components : [];
          last.sources=Array.isArray(data?.sources) ? data.sources : [];
          last.context=data?.context && typeof data.context==='object' ? data.context : null;
          last.ambiguity=data?.ambiguity && typeof data.ambiguity==='object' ? data.ambiguity : null;
          last.knowledge=data?.knowledge && typeof data.knowledge==='object' ? data.knowledge : null;
          last.citation=data?.citation && typeof data.citation==='object' ? data.citation : null;
        }
        if (last) { last.meta={...(last.meta||{}), localSynced:true}; renderMessages(); saveState(); }
        saveState();
        if (conversation.id===state.currentId) syncActiveContextUi();
      } catch {}
    }).catch(() => {});
    return state.localSyncQueue;
  }

  const OFFLINE_STOP = new Set(['a','o','as','os','e','em','de','da','do','das','dos','na','no','nas','nos','ao','aos','um','uma','para','por','com','sem','mais','menos','ate','dia','pode','antes','nome','link','que','se','quero','manda','abre','mostra','qual','quais','como','onde']);
  const OFFLINE_PREFIX = new Set(['pre','pos','co','sub','semi','anti','auto','inter','vice','e']);
  function extractOfflineTerms(text) {
    const raw = String(text || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9\s-]/g, ' ').replace(/-{2,}/g, ' ').trim();
    const parts = raw.split(/\s+/).map(t => t.replace(/^-+|-+$/g, '')).filter(Boolean);
    const out = [];
    for (let i = 0; i < parts.length; i += 1) {
      const t = parts[i];
      if (t.includes('-')) { const segs = t.split('-').filter(Boolean); if (segs.length >= 2) { out.push(segs.join('-')); continue; } }
      if (i < parts.length - 1 && OFFLINE_PREFIX.has(t) && !OFFLINE_STOP.has(parts[i + 1]) && parts[i + 1].length >= 4) { out.push(`${t}-${parts[i + 1]}`); i += 1; continue; }
      if (OFFLINE_STOP.has(t)) continue;
      if (t.length >= 3 || ['si','ti','ia','ru','bd','lp','so'].includes(t)) out.push(t);
    }
    return [...new Set(out)];
  }
  function offlineTermMatches(hayNorm, term) {
    const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (term.includes('-')) {
      const [p, s] = term.split('-');
      const stem = s.length >= 5 && s.endsWith('s') ? `${esc(s.slice(0, -1))}s?` : `${esc(s)}s?`;
      return new RegExp(`(?:^| )(?:${esc(p)} ?${stem}|${esc(p)}${stem})(?: |$)`).test(hayNorm);
    }
    const base = term.length >= 5 && term.endsWith('s') ? term.slice(0, -1) : term;
    return new RegExp(`(?:^| )${esc(base)}s?(?: |$)`).test(hayNorm);
  }

  function findOfflineItems(text, limit = 3) {
    const catalog = state.offlineCatalog;
    if (!catalog) return [];
    const query = normalizeOffline(text);
    const terms = extractOfflineTerms(text);
    if (!terms.length) return [];
    const scored = (catalog.items || [])
      .filter(item => !/^apps\/assistente\/?$/i.test(String(item?.url || '').trim()) && item?.id !== 'app-assistente-hub')
      .map(item => {
        const snippetText = (item.snippets || []).map(chunk => `${chunk.heading || ''} ${chunk.text || ''}`).join(' ');
        const titleNorm = normalizeOffline(item.title);
        const hay = normalizeOffline([item.title,item.summary,item.category,...(item.tags||[]),snippetText].join(' '));
        let matched = 0;
        let score = 0;
        for (const term of terms) {
          if (offlineTermMatches(titleNorm, term)) { matched += 1; score += 6; }
          else if (offlineTermMatches(hay, term)) { matched += 1; score += 3; }
        }
        if (!matched) return { ...item, score: 0, matched: 0 };
        if (query && new RegExp(`(?:^| )${query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?: |$)`).test(hay)) score += 12;
        if (matched === terms.length) score += 8;
        return { ...item, score, matched };
      }).filter(item => item.score > 0);
    const byUrl = new Map();
    const deduped = [];
    for (const item of scored) {
      const key = String(item.url || '').trim().replace(/^\.?\//, '').replace(/\/$/, '').toLowerCase() || `title:${normalizeOffline(item.title)}`;
      const existing = byUrl.get(key);
      if (!existing) { byUrl.set(key, item); deduped.push(item); }
      else if (item.score > existing.score) { existing.score = item.score; existing.matched = Math.max(existing.matched, item.matched); }
    }
    const strict = terms.length >= 2 ? deduped.filter(i => i.matched === terms.length) : deduped;
    const fallbackPool = terms.length >= 2 ? deduped.filter(i => i.matched >= 2 || i.score >= 8) : deduped;
    const pool = strict.length ? strict : fallbackPool;
    return pool.sort((a,b) => (b.matched - a.matched) || (b.score - a.score)).slice(0, limit);
  }

  function bestOfflineSnippet(item, text) {
    const queryTerms = extractOfflineTerms(text);
    return (item?.snippets || []).map(chunk => {
      const hay = normalizeOffline(`${chunk.heading || ''} ${chunk.text || ''}`);
      const score = queryTerms.reduce((sum, term) => sum + (offlineTermMatches(hay, term) ? 1 : 0), 0);
      return { ...chunk, score };
    }).sort((a,b) => b.score - a.score)[0] || null;
  }

  function offlineAnswer(text, { apiUnavailable = false } = {}) {
    const updated = state.offlineCatalog?.updatedAt || '';
    const items = findOfflineItems(text, 3);
    const unavailableLead = 'O Assistente está temporariamente indisponível, mas documentos e ferramentas do HUB continuam funcionando.';
    if (!items.length) {
      return {
        text: apiUnavailable
          ? `${unavailableLead} Não encontrei esse assunto no conteúdo local.${updated ? `\n\nConteúdo local atualizado em ${updated}.` : ''}`
          : `Estou offline. Não encontrei esse assunto no catálogo local, mas ainda posso abrir documentos, apps e links que já estão armazenados no HUB.${updated ? `\n\nCatálogo local atualizado em ${updated}.` : ''}`,
        components:[], sources:[], knowledge:null, presentation:null
      };
    }
    const first = items[0];
    const snippet = first.kind === 'document' ? bestOfflineSnippet(first, text) : null;
    const page = Number(snippet?.page || first.page || 0);
    const pageUrl = first.url && page ? `${String(first.url).split('#')[0]}#page=${page}` : first.url;
    const components = [{ type:'hub-results', title:apiUnavailable ? 'Enquanto isso, disponível no HUB' : 'Disponível offline no HUB', items:items.map(item => ({ title:item.title, summary:item.summary, url:item.url, kind:item.kind })) }];
    if (first.kind === 'document') components.unshift({ type:'document', title:first.title, page, url:pageUrl, heading:snippet?.heading || first.summary || '' });
    const sources = dedupeLocalSources(items.filter(item => item.url).map(item => ({ title:item.title, url:item.url, kind:item.kind })), 3);
    const excerpt = snippet?.text ? `\n\n${safeText(snippet.text).slice(0, 900)}` : (first.summary ? `\n\n${first.summary}` : '');
    return {
      text: apiUnavailable
        ? `${unavailableLead}\n\nEnquanto isso, encontrei **${first.title}** no conteúdo local do HUB.${excerpt}${page ? `\n\n- Trecho local: página ${page}` : ''}${updated ? `\n- Dados locais atualizados em: ${updated}` : ''}`
        : `Estou offline, mas encontrei **${first.title}** no catálogo local do HUB.${excerpt}${page ? `\n\n- Trecho local: página ${page}` : ''}${updated ? `\n- Dados locais atualizados em: ${updated}` : ''}`,
      components, sources, knowledge:first.knowledge || null, presentation:null
    };
  }

  function openOrSendAction(value) {
    const raw = String(value || '').trim();
    if (!/^(?:https?:\/\/|mailto:)/i.test(raw)) return false;
    const href = safeExternalUrl(raw);
    if (!href) return false;
    window.open(href, '_blank', 'noopener,noreferrer');
    return true;
  }

  function applyEnvelopeToLastMessage(data, streamedMessages = []) {
    const last = streamedMessages.at(-1);
    if (!last) return;
    if (responseClosesContext(data)) markLocalContextBoundary();
    last.options = normalizeOptions(data.options || data.suggestions || []);
    last.components = Array.isArray(data.components) ? data.components : [];
    last.sources = Array.isArray(data.sources) ? data.sources : [];
    last.context = data.context && typeof data.context === 'object' ? data.context : null;
    last.ambiguity = data.ambiguity && typeof data.ambiguity === 'object' ? data.ambiguity : null;
    last.knowledge = data.knowledge && typeof data.knowledge === 'object' ? data.knowledge : null;
    last.citation = data.citation && typeof data.citation === 'object' ? data.citation : null;
    last.meta = data.meta && typeof data.meta === 'object' ? data.meta : null;
  }

  function appendJsonResponse(data) {
    if (responseClosesContext(data)) markLocalContextBoundary();
    const replies = Array.isArray(data.replies) ? data.replies : [];
    if (!replies.length) {
      addMessage('assistant', 'Não encontrei uma resposta para essa mensagem. Tente reformular em uma frase curta.', { error:true });
      return [];
    }
    return replies.map((reply, index) => addMessage('assistant', reply.text, {
      serverId:reply.id,
      attachment:reply.attachment,
      options:index === replies.length - 1 ? (data.options || data.suggestions || []) : [],
      components:index === replies.length - 1 ? (data.components || []) : [],
      sources:index === replies.length - 1 ? (data.sources || []) : [],
      context:index === replies.length - 1 ? data.context : null,
      ambiguity:index === replies.length - 1 ? data.ambiguity : null,
      knowledge:index === replies.length - 1 ? data.knowledge : null,
      citation:index === replies.length - 1 ? data.citation : null,
      presentation:reply.presentation || (index === replies.length - 1 ? data.presentation : null),
      meta:index === replies.length - 1 ? data.meta : null
    }));
  }

  async function send(text, { appendUser = true, bypassLocal = false } = {}) {
    text = safeText(text).trim();
    if (!text) return;
    state.view = 'conversation';
    if (state.activeRequest) abortMessageRequest('superseded');
    if (appendUser) addMessage('user', text);
    const input = $('messageInput');
    if (input) input.value = '';
    persistDraft('', { immediate:true });
    resizeInput();

    // Online, o backend é a única autoridade de interpretação. O cache local
    // fica reservado ao modo offline (ou ao fallback após falha da API), evitando
    // que duas camadas respondam intenções diferentes para a mesma mensagem.
    const local = (!bypassLocal && navigator.onLine === false) ? localAcademicAnswer(text) : null;
    if (local) {
      if (local.clearsContext) markLocalContextBoundary();
      const message = addMessage('assistant', local.text, {
        attachment:local.attachment || null, options:local.options || [], components:local.components || [], sources:local.sources || [], context:local.context || null,
        knowledge:local.knowledge || null, presentation:local.presentation || null,
        meta:{ localInstant:true, localSynced:false, subject:local.subject || '' }
      });
      refineConversationTitle(text, local.context, local.titleHint);
      saveState({ immediate:true });
      renderMessages();
      setConnection(navigator.onLine === false ? 'offline' : 'online', navigator.onLine === false ? 'Resposta local · offline' : 'Resposta local instantânea');
      syncLocalAnswerWithServer(text, local).then(() => {
        if (message.context) { refineConversationTitle(text, message.context, local.titleHint); saveState(); }
      });
      return;
    }

    const active = beginMessageRequest();
    renderMessages();
    const streamedMessages = [];
    try {
      const conversation = currentConversation();
      const priorContext = activeContextFromConversation()?.context || null;
      const route = `${location.pathname}${location.hash || ''}`.slice(0, 160);
      const dataVersion = String(window.HUB_UI?.dataVersion || CONFIG.version || '').slice(0, 48);
      const result = await requestStream(CONFIG.messagePath || '/api/assistant/message', {
        sessionId:conversation.sessionId,
        message:text,
        senderName:state.settings.senderName,
        route,
        data_version:dataVersion,
        ...(priorContext ? { context: priorContext } : {})
      }, {
        signal:active.controller.signal,
        onActivity:() => touchMessageRequest(active.id),
        onEnvelope:data => { if (data.sessionId) conversation.sessionId = data.sessionId; },
        onReplyStart:reply => {
          if (state.activeRequest?.id !== active.id) return;
          hideTyping();
          const message = addMessage('assistant', '', {
            serverId:reply.id, attachment:reply.attachment, presentation:reply.presentation, streaming:true,
            interruptedPrompt:text
          });
          streamedMessages.push(message);
          renderMessages();
        },
        onDelta:(serverId, delta) => {
          if (state.activeRequest?.id !== active.id) return;
          const message = streamedMessages.find(item => item.serverId === serverId) || streamedMessages.at(-1);
          if (!message) return;
          message.text += delta;
          patchStreamingMessage(message);
        },
        onReplyEnd:serverId => {
          const message = streamedMessages.find(item => item.serverId === serverId) || streamedMessages.at(-1);
          if (message) { message.streaming = false; message.interrupted = false; }
          if (message) patchStreamingMessage(message);
        }
      });
      if (state.activeRequest?.id !== active.id) return;
      const data = result.data || {};
      if (data.sessionId) conversation.sessionId = data.sessionId;
      if (result.streamed) {
        if (!streamedMessages.length) appendJsonResponse(data);
        else applyEnvelopeToLastMessage(data, streamedMessages);
      } else appendJsonResponse(data);
      refineConversationTitle(text, data.context || streamedMessages.at(-1)?.context || null);
      syncActiveContextUi();
      setConnection('online', 'Conectado');
    } catch (error) {
      if (state.activeRequest?.id !== active.id) return;
      const reason = active.reason || (error.name === 'AbortError' ? 'aborted' : 'error');
      if (reason === 'superseded' || reason === 'reset' || reason === 'unload') return;
      const partial = streamedMessages.filter(message => safeText(message.text).trim());
      for (const message of streamedMessages) {
        message.streaming = false;
        if (safeText(message.text).trim()) { message.interrupted = true; message.interruptedPrompt = text; }
      }
      if (!partial.length) {
        const academic = localAcademicAnswer(text);
        if (academic) addMessage('assistant', academic.text, { attachment:academic.attachment || null, options:academic.options || [], components:academic.components || [], sources:academic.sources || [], context:academic.context || null, knowledge:academic.knowledge || null, meta:{ localInstant:true, fallback:true } });
        else {
          const apiUnavailable = navigator.onLine !== false;
          const offline = offlineAnswer(text, { apiUnavailable });
          addMessage('assistant', offline.text, { components:offline.components, sources:offline.sources || [], knowledge:offline.knowledge, presentation:offline.presentation, error:false });
        }
      }
      const apiUnavailable = navigator.onLine !== false;
      setConnection(apiUnavailable ? 'degraded' : 'offline', apiUnavailable ? 'Assistente indisponível' : 'Modo offline');
    } finally {
      for (const message of streamedMessages) message.streaming = false;
      const finishedHere = finishMessageRequest(active.id);
      if (finishedHere || streamedMessages.length) {
        saveState({ immediate:true });
        renderMessages();
      }
      if (finishedHere && matchMedia('(pointer: fine)').matches && document.activeElement !== $('messageInput')) $('messageInput')?.focus({ preventScroll:true });
    }
  }


  function resizeInput() {
    ensureComposerAttached();
    const input = $('messageInput');
    if (!input) return;
    input.style.height = 'auto';
    input.style.height = `${Math.min(180, input.scrollHeight)}px`;
    updateComposerMetrics();
    syncSendingUi();
  }

  async function resetCurrent() {
    const previous = currentConversation();
    abortMessageRequest('reset');
    try { await request(CONFIG.resetPath || '/api/assistant/reset', { sessionId: previous.sessionId }, 8000); } catch {}
    const cleared = freshConversation();
    cleared.id = previous.id;
    cleared.createdAt = previous.createdAt;
    state.conversations = state.conversations.map(item => item.id === previous.id ? cleared : item);
    state.currentId = cleared.id;
    state.conversation = cleared;
    state.view = 'home';
    state.renderLimit = 80;
    state.editingMessageId = '';
    state.feedbackMenuMessageId = '';
    state.messageFingerprints.clear();
    const input = $('messageInput');
    if (input) input.value = '';
    await persistDraft('', { immediate:true });
    await saveState({ immediate:true });
    render();
  }


  function messageById(id) {
    return currentConversation().messages.find(message => message.id === id) || null;
  }

  function priorUserText(messageId) {
    const messages = currentConversation().messages;
    const index = messages.findIndex(message => message.id === messageId);
    for (let cursor = index - 1; cursor >= 0; cursor -= 1) {
      if (messages[cursor].role === 'user') return messages[cursor].text;
    }
    return '';
  }

  async function copyMessage(id) {
    const message = messageById(id);
    if (!message) return;
    try {
      await navigator.clipboard.writeText(message.text);
      message.copied = true;
      saveState();
      renderMessages();
      showToast('Resposta copiada');
      setTimeout(() => { message.copied = false; saveState(); renderMessages(); }, 1800);
    } catch {
      const area = document.createElement('textarea');
      area.value = message.text;
      document.body.append(area);
      area.select();
      document.execCommand('copy');
      area.remove();
      message.copied = true;
      saveState();
      renderMessages();
      showToast('Resposta copiada');
      setTimeout(() => { message.copied = false; saveState(); renderMessages(); }, 1800);
    }
  }

  const FEEDBACK_WHATSAPP_NUMBER = '5577981357782';
  const FEEDBACK_CHIPS = Object.freeze([
    ['wrong-information', 'Informação errada'],
    ['misunderstood', 'Não entendeu a pergunta'],
    ['incomplete', 'Resposta incompleta'],
    ['wrong-source', 'Link/fonte errada'],
    ['outdated', 'Desatualizada'],
    ['other', 'Outro problema']
  ]);
  const FEEDBACK_REASONS = Object.freeze({
    'wrong-information':'Informação errada',
    'misunderstood':'Não entendeu a pergunta',
    'incomplete':'Resposta incompleta',
    'wrong-source':'Link/fonte errada',
    'wrong-link':'Link/fonte errada',
    'outdated':'Desatualizada',
    'confusing':'Outro problema',
    'other':'Outro problema',
    'correction':'Correção sugerida'
  });

  function buildFeedbackWhatsAppUrl({ reasonLabel = '', question = '', note = '' } = {}) {
    const lines = ['Olá! Encontrei um problema no Assistente do HUB Arquivos IFBA.'];
    const cleanReason = safeText(reasonLabel).trim();
    if (cleanReason) lines.push(`Motivo: ${cleanReason}`);
    const cleanQuestion = safeText(question).replace(/\s+/g, ' ').trim();
    if (cleanQuestion) {
      const trimmedQuestion = cleanQuestion.length > 240 ? `${cleanQuestion.slice(0, 237)}...` : cleanQuestion;
      lines.push(`Pergunta: ${trimmedQuestion}`);
    }
    const cleanNote = safeText(note).replace(/\r\n?/g, '\n').trim();
    if (cleanNote) {
      const trimmedNote = cleanNote.length > 500 ? `${cleanNote.slice(0, 497)}...` : cleanNote;
      lines.push(`Detalhes: ${trimmedNote}`);
    }
    return `https://wa.me/${FEEDBACK_WHATSAPP_NUMBER}?text=${encodeURIComponent(lines.join('\n'))}`;
  }

  function syncFeedbackPopoverControls(messageId) {
    const container = document.querySelector(`[data-message-id="${CSS.escape(messageId)}"] .feedback-reasons`);
    if (!container) return;
    const selected = String(state.feedbackDraft?.reason || '');
    const note = safeText(state.feedbackDraft?.note || '').trim();
    container.querySelectorAll('[data-feedback-reason]').forEach(btn => {
      const active = btn.dataset.feedbackReason === selected;
      btn.classList.toggle('selected', active);
      btn.setAttribute('aria-pressed', String(active));
    });
    const submitBtn = container.querySelector('[data-feedback-submit]');
    if (submitBtn) submitBtn.disabled = !(selected || note);
    const radarBtn = container.querySelector('[data-feedback-radar]');
    if (radarBtn) radarBtn.disabled = !(selected || note);
  }

  function toggleFeedbackReasonChip(messageId, reasonCode) {
    if (state.feedbackMenuMessageId !== messageId) return;
    const next = state.feedbackDraft.reason === reasonCode ? '' : reasonCode;
    state.feedbackDraft = { ...state.feedbackDraft, reason: next };
    syncFeedbackPopoverControls(messageId);
  }

  function closeNegativeFeedbackMenu() {
    state.feedbackMenuMessageId = '';
    state.feedbackDraft = { reason: '', note: '' };
    renderMessages();
  }

  async function submitNegativeFeedbackRadar(messageId) {
    const message = messageById(messageId);
    if (!message) return;
    const noteInput = document.querySelector(`[data-feedback-note="${CSS.escape(messageId)}"]`);
    const note = safeText(noteInput ? noteInput.value : state.feedbackDraft?.note).trim();
    const reasonCode = String(state.feedbackDraft?.reason || '');
    const reasonLabel = reasonCode ? (FEEDBACK_REASONS[reasonCode] || '') : '';
    if (!reasonLabel && !note) {
      showToast('Selecione um motivo ou escreva os detalhes antes de registrar.');
      return;
    }
    message.feedback = 'not-helpful';
    message.feedbackReason = reasonLabel || 'Registrado anonimamente';
    state.feedbackMenuMessageId = '';
    state.feedbackDraft = { reason: '', note: '' };
    saveState();
    renderMessages();
    try {
      await postFeedbackPayload(message, 'not-helpful', reasonCode || 'other', note || reasonLabel);
      showToast('Feedback anônimo registrado no radar.');
    } catch {
      showToast('Feedback salvo neste dispositivo.');
    }
  }

  async function submitNegativeFeedbackWhatsApp(messageId) {
    const message = messageById(messageId);
    if (!message) return;
    const noteInput = document.querySelector(`[data-feedback-note="${CSS.escape(messageId)}"]`);
    const note = safeText(noteInput ? noteInput.value : state.feedbackDraft?.note).trim();
    const reasonCode = String(state.feedbackDraft?.reason || '');
    const reasonLabel = reasonCode ? (FEEDBACK_REASONS[reasonCode] || '') : '';
    if (!reasonLabel && !note) {
      showToast('Selecione um motivo ou escreva os detalhes antes de enviar.');
      return;
    }
    const question = priorUserText(messageId);
    const whatsappUrl = buildFeedbackWhatsAppUrl({ reasonLabel, question, note });
    const anchor = document.createElement('a');
    anchor.href = whatsappUrl;
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    document.body.append(anchor);
    anchor.click();
    anchor.remove();

    message.feedback = 'not-helpful';
    message.feedbackReason = reasonLabel || 'Relato enviado no WhatsApp';
    state.feedbackMenuMessageId = '';
    state.feedbackDraft = { reason: '', note: '' };
    saveState();
    renderMessages();
    showToast('Abrindo WhatsApp para enviar o relato');
    try {
      await postFeedbackPayload(message, 'not-helpful', reasonCode || 'other', note || reasonLabel);
    } catch {}
  }

  async function sendFeedback(messageId, value, reason = '') {
    const message = messageById(messageId);
    if (!message) return;
    const reasonLabel = reason ? (FEEDBACK_REASONS[reason] || safeText(reason).slice(0, 120)) : '';
    const nextValue = message.feedback === value && (!reason || message.feedbackReason === reasonLabel) ? '' : value;
    message.feedback = nextValue;
    message.feedbackReason = nextValue === 'not-helpful' ? reasonLabel : '';
    state.feedbackMenuMessageId = '';
    state.feedbackDraft = { reason: '', note: '' };
    saveState();
    renderMessages();
    showToast(nextValue === 'helpful' ? 'Salvo como útil' : nextValue === 'not-helpful' ? `${reasonLabel || 'Problema'} registrado` : 'Feedback removido');
    if (!nextValue) return;
    try {
      const knownReasonCode = Object.prototype.hasOwnProperty.call(FEEDBACK_REASONS, reason) ? reason : (String(reason || '').startsWith('Correção sugerida:') ? 'correction' : '');
      await postFeedbackPayload(message, nextValue, knownReasonCode, reasonLabel);
    } catch {
      showToast('Feedback salvo neste dispositivo');
    }
  }

  async function postFeedbackPayload(message, value, reasonCode = '', comment = '') {
    // Only downvotes (not-helpful) send anonymous query context to the D1 feedback radar; upvotes never record query/PII
    const isDownvote = value === 'not-helpful';
    const isAnonymous = Boolean(state.settings.anonymousMode);
    const query = isDownvote && !isAnonymous ? safeText(priorUserText(message.id)).trim().slice(0, 320) : '';
    const matched = message.meta?.intent !== 'fallback';
    const route = `${location.pathname}${location.hash || ''}`.slice(0, 160);
    const itemRef = String(message.meta?.cardId || message.meta?.intent || '').slice(0, 120);
    const dataVersion = String(window.HUB_UI?.dataVersion || CONFIG.version || '').slice(0, 48);
    await request(CONFIG.feedbackPath || '/api/assistant/feedback', {
      sessionId: currentConversation().sessionId,
      messageId: message.serverId || message.id,
      value,
      reasonCode,
      reason_chip: reasonCode,
      route,
      item_ref: itemRef,
      data_version: dataVersion,
      comment: safeText(comment).slice(0, 500),
      ...(isDownvote && query ? { query, matched } : {})
    }, 5500);
  }

  function toggleNegativeFeedbackMenu(messageId) {
    const message = messageById(messageId);
    if (!message) return;
    const opening = state.feedbackMenuMessageId !== messageId;
    state.feedbackMenuMessageId = opening ? messageId : '';
    state.feedbackDraft = { reason: '', note: '' };
    renderMessages();
  }

  function startEditMessage(messageId) {
    const message = messageById(messageId);
    if (!message || message.role !== 'user' || state.sending) return;
    state.editingMessageId = messageId;
    state.feedbackMenuMessageId = '';
    renderMessages();
    requestAnimationFrame(() => {
      const editor = document.querySelector(`[data-edit-input="${CSS.escape(messageId)}"]`);
      editor?.focus();
      if (editor) editor.setSelectionRange(editor.value.length, editor.value.length);
    });
  }

  function cancelEditMessage() {
    state.editingMessageId = '';
    renderMessages();
  }

  async function clearRemoteContext(sessionId = currentConversation().sessionId) {
    try {
      await request('/api/assistant/context/clear', { sessionId }, 6000);
    } catch {}
  }

  async function saveEditedMessage(messageId) {
    if (state.sending) return;
    const editor = document.querySelector(`[data-edit-input="${CSS.escape(messageId)}"]`);
    const text = safeText(editor?.value).trim();
    if (!text) { showToast('A pergunta não pode ficar vazia.'); return; }
    const conversation = currentConversation();
    const index = conversation.messages.findIndex(message => message.id === messageId && message.role === 'user');
    if (index < 0) return;
    abortMessageRequest('superseded');
    conversation.messages.splice(index);
    conversation.updatedAt = Date.now();
    state.editingMessageId = '';
    state.feedbackMenuMessageId = '';
    await saveState({ immediate:true });
    renderMessages();
    await clearRemoteContext();
    await send(text, { appendUser:true });
  }

  async function regenerateMessage(messageId) {
    if (state.sending) return;
    const conversation = currentConversation();
    const assistantIndex = conversation.messages.findIndex(message => message.id === messageId && message.role === 'assistant');
    if (assistantIndex < 0) return;
    let userIndex = -1;
    for (let cursor = assistantIndex - 1; cursor >= 0; cursor -= 1) {
      if (conversation.messages[cursor].role === 'user') { userIndex = cursor; break; }
    }
    if (userIndex < 0) return;
    const text = safeText(conversation.messages[userIndex].text).trim();
    if (!text) return;
    conversation.messages.splice(userIndex + 1);
    conversation.updatedAt = Date.now();
    state.feedbackMenuMessageId = '';
    await saveState({ immediate:true });
    renderMessages();
    await clearRemoteContext();
    await send(text, { appendUser:false });
  }


  function stopCurrentResponse() {
    const conversation = currentConversation();
    const activeStreaming = [...conversation.messages].reverse().find(message => message.role === 'assistant' && message.streaming);
    if (activeStreaming && safeText(activeStreaming.text).trim()) {
      activeStreaming.streaming = false;
      activeStreaming.interrupted = true;
      activeStreaming.interruptedPrompt = activeStreaming.interruptedPrompt || priorUserText(activeStreaming.id);
    }
    if (!abortMessageRequest('user-stop')) return false;
    saveState({ immediate: true });
    renderMessages();
    hideTyping();
    showToast('Resposta interrompida. Tente novamente quando quiser.');
    requestAnimationFrame(() => $('messageInput')?.focus({ preventScroll: true }));
    return true;
  }

  function ensureAssistantSidebarNav() {
    if ($('assistantSidebarNav')) return;
    const nav = document.querySelector('#siteSidebar .sidebar-nav');
    const search = $('sidebarSearchForm');
    if (!nav && !search) return;
    const group = document.createElement('div');
    group.id = 'assistantSidebarNav';
    group.className = 'assistant-local-nav';
    group.setAttribute('aria-label', 'Navegação do Assistente');
    group.innerHTML = `
      <button type="button" data-assistant-home><span class="nav-icon" aria-hidden="true">⌂</span><span class="sidebar-label">Início do Assistente</span></button>
      <button type="button" data-assistant-new><span class="nav-icon" aria-hidden="true">＋</span><span class="sidebar-label">Nova conversa</span></button>`;
    if (nav) nav.prepend(group);
    else search.insertAdjacentElement('afterend', group);
    syncViewUi();
  }

  function bind() {
    document.addEventListener('click', event => {
      const homeButton = event.target.closest('[data-assistant-home]');
      const newButton = event.target.closest('[data-assistant-new]');
      const historyButton = event.target.closest('[data-assistant-history]');
      if (homeButton) { event.preventDefault(); closeHistoryDrawer(); showHome(); }
      else if (newButton) { event.preventDefault(); startNewConversation(); }
      else if (historyButton) {
        event.preventDefault();
        if (state.historyDrawerOpen) closeHistoryDrawer({ restoreFocus: true });
        else openHistoryDrawer();
      }
    });
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && state.dialogState) { event.preventDefault(); closeAssistantDialog(null); return; }
      if (event.key === 'Escape' && state.historyDrawerOpen) { event.preventDefault(); closeHistoryDrawer({ restoreFocus: true }); return; }
      if (event.key === 'Escape' && state.feedbackMenuMessageId) { event.preventDefault(); closeNegativeFeedbackMenu(); return; }
      if (event.altKey && !event.ctrlKey && !event.metaKey && String(event.key).toLowerCase() === 'h') {
        event.preventDefault();
        closeHistoryDrawer();
        showHome();
      }
    });
    $('sendMessage').addEventListener('click', () => {
      const draft = $('messageInput').value;
      if (state.activeRequest && !draft.trim()) stopCurrentResponse();
      else send(draft);
    });
    $('messageInput').addEventListener('input', event => { resizeInput(); persistDraft(event.currentTarget.value); });
    $('messageInput').addEventListener('keydown', event => {
      if (event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault();
        send(event.currentTarget.value);
      }
    });
    $('welcome')?.addEventListener('click', event => {
      const button = event.target.closest('[data-prompt]');
      const favorite = event.target.closest('[data-favorite-prompt]');
      const popular = event.target.closest('[data-popular-prompt]');
      const popularPeriod = event.target.closest('[data-popular-period]');
      const removeFavorite = event.target.closest('[data-remove-home-favorite]');
      const continueConversation = event.target.closest('[data-continue-conversation]');
      const historyConversation = event.target.closest('[data-conversation-id]');
      const renameHistory = event.target.closest('[data-rename-conversation]');
      const deleteHistory = event.target.closest('[data-delete-conversation]');
      if (popularPeriod) setPopularPeriod(popularPeriod.dataset.popularPeriod);
      else if (removeFavorite) {
        const id = removeFavorite.dataset.removeHomeFavorite;
        if (window.HUB_USER_STATE?.removeFavorite) window.HUB_USER_STATE.removeFavorite(id);
        else { state.favorites = state.favorites.filter(item => String(item.id || '') !== id); saveFavorites(); render(); }
        showToast('Removido dos favoritos');
      } else if (continueConversation) showConversation(continueConversation.dataset.continueConversation || state.currentId);
      else if (renameHistory) renameConversation(renameHistory.dataset.renameConversation);
      else if (deleteHistory) deleteConversation(deleteHistory.dataset.deleteConversation);
      else if (historyConversation) showConversation(historyConversation.dataset.conversationId);
      else if (button && !state.sending) send(button.dataset.prompt);
      else if (favorite && !state.sending) {
        if (favorite.dataset.favoriteMessageId) {
          const conversation = findConversationContainingMessage(favorite.dataset.favoriteMessageId);
          if (conversation) showConversation(conversation.id, { messageId:favorite.dataset.favoriteMessageId });
          else if (favorite.dataset.favoritePrompt) send(favorite.dataset.favoritePrompt);
        } else if (favorite.dataset.favoritePrompt) send(favorite.dataset.favoritePrompt);
      } else if (popular && !state.sending) send(popular.dataset.popularPrompt);
    });
    $('pinnedAnswer')?.addEventListener('click', event => {
      const pin = event.target.closest('[data-pin-message]');
      const scrollMessage = event.target.closest('[data-scroll-message]');
      if (pin) togglePinMessage(pin.dataset.pinMessage);
      else if (scrollMessage) { document.querySelector(`[data-message-id="${CSS.escape(scrollMessage.dataset.scrollMessage)}"]`)?.scrollIntoView({ behavior:'smooth', block:'center' }); }
    });
    $('messages').addEventListener('click', event => {
      const option = event.target.closest('[data-option-value]');
      const copy = event.target.closest('[data-copy-message]');
      const feedback = event.target.closest('[data-feedback]');
      const feedbackReason = event.target.closest('[data-feedback-reason]');
      const feedbackRadar = event.target.closest('[data-feedback-radar]');
      const feedbackSubmit = event.target.closest('[data-feedback-submit]');
      const feedbackCancel = event.target.closest('[data-feedback-cancel]');
      const regenerate = event.target.closest('[data-regenerate-message]');
      const favorite = event.target.closest('[data-favorite-message]');
      const pin = event.target.closest('[data-pin-message]');
      const correction = event.target.closest('[data-correction-message]');
      const scrollMessage = event.target.closest('[data-scroll-message]');
      const retry = event.target.closest('[data-retry-message]');
      const edit = event.target.closest('[data-edit-message]');
      const editSave = event.target.closest('[data-edit-save]');
      const editCancel = event.target.closest('[data-edit-cancel]');
      const loadEarlier = event.target.closest('[data-load-earlier]');
      if (loadEarlier) {
        const viewport = $('messageScroll');
        const previousHeight = viewport?.scrollHeight || 0;
        state.renderLimit += 80;
        renderMessages();
        requestAnimationFrame(() => { if (viewport) viewport.scrollTop += viewport.scrollHeight - previousHeight; });
      } else if (option) {
        if (!state.sending && !openOrSendAction(option.dataset.optionValue)) send(option.dataset.optionValue);
      }
      else if (copy) copyMessage(copy.dataset.copyMessage);
      else if (feedbackReason) toggleFeedbackReasonChip(feedbackReason.dataset.message, feedbackReason.dataset.feedbackReason);
      else if (feedbackRadar) submitNegativeFeedbackRadar(feedbackRadar.dataset.feedbackRadar);
      else if (feedbackSubmit) submitNegativeFeedbackWhatsApp(feedbackSubmit.dataset.feedbackSubmit);
      else if (feedbackCancel) closeNegativeFeedbackMenu();
      else if (correction) sendCorrectionForMessage(correction.dataset.correctionMessage);
      else if (favorite) toggleFavoriteMessage(favorite.dataset.favoriteMessage);
      else if (pin) togglePinMessage(pin.dataset.pinMessage);
      else if (scrollMessage) { document.querySelector(`[data-message-id="${CSS.escape(scrollMessage.dataset.scrollMessage)}"]`)?.scrollIntoView({ behavior:'smooth', block:'center' }); }
      else if (feedback?.dataset.feedback === 'not-helpful') toggleNegativeFeedbackMenu(feedback.dataset.message);
      else if (feedback) sendFeedback(feedback.dataset.message, feedback.dataset.feedback);
      else if (regenerate) regenerateMessage(regenerate.dataset.regenerateMessage);
      else if (edit) startEditMessage(edit.dataset.editMessage);
      else if (editSave) saveEditedMessage(editSave.dataset.editSave);
      else if (editCancel) cancelEditMessage();
      else if (retry) {
        const text = priorUserText(retry.dataset.retryMessage);
        if (text) send(text, { appendUser:false, bypassLocal:true });
      }
    });
    $('messages').addEventListener('input', event => {
      const noteInput = event.target.closest?.('[data-feedback-note]');
      if (!noteInput) return;
      state.feedbackDraft = { ...state.feedbackDraft, note: safeText(noteInput.value).slice(0, 500) };
      syncFeedbackPopoverControls(noteInput.dataset.feedbackNote);
    });
    $('messages').addEventListener('keydown', event => {
      const noteInput = event.target.closest?.('[data-feedback-note]');
      if (noteInput) {
        if (event.key === 'Escape') { event.preventDefault(); closeNegativeFeedbackMenu(); }
        return;
      }
      const editor = event.target.closest?.('[data-edit-input]');
      if (!editor) return;
      if (event.key === 'Escape') { event.preventDefault(); cancelEditMessage(); }
      else if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); saveEditedMessage(editor.dataset.editInput); }
    });
    $('anonymousModeToggle')?.addEventListener('click', toggleAnonymousMode);
    $('clearActiveContext')?.addEventListener('click', clearActiveContext);
    $('conversationHistorySearch')?.addEventListener('input', event => { state.historyQuery = String(event.currentTarget.value || '').slice(0,120); renderHomeConversationPanels(); });
    $('closeHistoryDrawer')?.addEventListener('click', () => closeHistoryDrawer({ restoreFocus: true }));
    $('conversationHistoryDrawer')?.addEventListener('click', event => {
      if (event.target === $('conversationHistoryDrawer')) { closeHistoryDrawer({ restoreFocus: true }); return; }
      const renameHistory = event.target.closest('[data-rename-conversation]');
      const deleteHistory = event.target.closest('[data-delete-conversation]');
      const historyConversation = event.target.closest('[data-conversation-id]');
      if (renameHistory) renameConversation(renameHistory.dataset.renameConversation);
      else if (deleteHistory) deleteConversation(deleteHistory.dataset.deleteConversation);
      else if (historyConversation) showConversation(historyConversation.dataset.conversationId);
    });
    $('assistantDialogClose')?.addEventListener('click', () => closeAssistantDialog(null));
    $('assistantDialogCancel')?.addEventListener('click', () => closeAssistantDialog(null));
    $('assistantDialogConfirm')?.addEventListener('click', () => {
      const value = state.dialogState?.input ? String($('assistantDialogInput')?.value || '').trim() : true;
      if (state.dialogState?.input && !value) { showToast('Preencha o campo antes de continuar.'); return; }
      closeAssistantDialog(value);
    });
    $('assistantDialog')?.addEventListener('click', event => { if (event.target === $('assistantDialog')) closeAssistantDialog(null); });
    $('assistantDialogInput')?.addEventListener('keydown', event => {
      if (event.key === 'Escape') { event.preventDefault(); closeAssistantDialog(null); }
      else if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); $('assistantDialogConfirm')?.click(); }
    });
    window.addEventListener('hub:favorites-changed', () => { state.favorites = loadFavorites(); render(); });
    document.addEventListener('hub:sidebar-ready', ensureAssistantSidebarNav);
    $('clearConversation').addEventListener('click', async () => {
      if (state.sending) return;
      const confirmed = await confirmAssistantAction({ title:'Limpar conversa', message:'Remover todas as mensagens desta conversa? Favoritos globais e outras conversas serão preservados.', confirmLabel:'Limpar conversa' });
      if (confirmed) resetCurrent();
    });
    window.addEventListener('online', () => {
      checkHealth();
      if (!state.offlineCatalog) loadOfflineCatalog();
      if (!state.offlineAcademic) loadOfflineAcademic();
      loadPopularQuestions();
    });
    window.addEventListener('offline', () => { state.healthSerial += 1; setConnection('offline', 'Modo offline disponível'); renderPopularQuestions(); });
    window.addEventListener('pageshow', () => {
      ensureComposerAttached();
      syncSendingUi();
      renderMessages();
    });
    document.addEventListener('focusin', event => {
      if (event.target === $('messageInput')) ensureComposerAttached();
    });
    document.addEventListener('focusout', () => setTimeout(ensureComposerAttached, 80));
  }

  let viewportSyncTimer = 0;
  let viewportBaselineHeight = 0;

  function syncViewportHeight() {
    const viewport = globalThis.visualViewport;
    const layoutHeight = Number(globalThis.innerHeight || document.documentElement.clientHeight || 0);
    const visualHeight = Number(viewport?.height || 0);
    const visualTop = Math.max(0, Number(viewport?.offsetTop || 0));
    // Samsung Internet pode "panear" o visual viewport durante a animação do
    // teclado. Mover o body por offsetTop cria um vão branco abaixo do composer.
    // Mantemos o app ancorado no topo e usamos o fundo visível real
    // (height + offsetTop) como altura disponível.
    const visibleBottom = visualHeight > 0 ? visualHeight + visualTop : layoutHeight;
    const height = Math.max(180, Math.round(visibleBottom || layoutHeight));
    const inputFocused = document.activeElement === $('messageInput');
    if (!inputFocused && height > viewportBaselineHeight) viewportBaselineHeight = height;
    const keyboardOpen = inputFocused && viewportBaselineHeight > 0 && height < viewportBaselineHeight - 120;
    document.documentElement.style.setProperty('--assistant-window-height', `${height}px`);
    document.body?.classList.toggle('assistant-compact-height', height < 300);
    document.body?.classList.toggle('assistant-keyboard-open', keyboardOpen);
    if (inputFocused && visualTop > 0 && (globalThis.scrollX || globalThis.scrollY)) {
      globalThis.scrollTo(0, 0);
    }
    ensureComposerAttached();
  }

  function scheduleViewportSync(delay = 0) {
    clearTimeout(viewportSyncTimer);
    viewportSyncTimer = setTimeout(() => {
      syncViewportHeight();
      ensureComposerAttached();
      requestAnimationFrame(() => {
        updateComposerMetrics();
        scrollToBottom(false);
      });
    }, delay);
  }

  function settleKeyboardViewport() {
    for (const delay of [0, 60, 180, 360]) setTimeout(() => scheduleViewportSync(0), delay);
  }

  function bindViewport() {
    syncViewportHeight();
    globalThis.visualViewport?.addEventListener('resize', () => scheduleViewportSync(16));
    globalThis.visualViewport?.addEventListener('scroll', () => scheduleViewportSync(16));
    globalThis.addEventListener('resize', () => scheduleViewportSync(16));
    globalThis.addEventListener('orientationchange', () => { viewportBaselineHeight = 0; scheduleViewportSync(160); });
    $('messageInput')?.addEventListener('focus', settleKeyboardViewport);
    $('messageInput')?.addEventListener('blur', () => {
      for (const delay of [0, 100, 260]) setTimeout(() => scheduleViewportSync(0), delay);
    });
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) {
        ensureComposerAttached();
        syncSendingUi();
        scheduleViewportSync(0);
      }
    });
    window.addEventListener('pagehide', () => {
      if (historyStore.pendingState) persistSavedState(historyStore.pendingState, { immediate: true });
      persistDraft($('messageInput')?.value || '', { immediate: true });
    });
  }

  async function bootstrap() {
    bindComposerGuard();
    bindViewport();
    const offlineAssetsPromise = Promise.all([loadOfflineCatalog(), loadOfflineAcademic()]);
    const [, draft] = await Promise.all([loadState(), loadDraft()]);
    bind();
    if ($('popularCuriosity')) {
      renderPopularQuestions();
      loadPopularQuestions();
      if (!state.popularRefreshTimer) {
        state.popularRefreshTimer = setInterval(() => { if (!document.hidden && navigator.onLine !== false) loadPopularQuestions(); }, 60_000);
      }
    }
    const input = $('messageInput');
    if (input && draft) input.value = String(draft).slice(0, 3000);
    ensureComposerAttached();
    syncSendingUi();
    render();
    resizeInput();
    setConnection(navigator.onLine === false ? 'offline' : 'checking', navigator.onLine === false ? 'Modo offline disponível' : 'Verificando conexão');
    checkHealth();
    const searchParams = new URLSearchParams(location.search);
    const favoriteMessageId = searchParams.get('favorite');
    if (favoriteMessageId) {
      const conversation = findConversationContainingMessage(favoriteMessageId);
      if (conversation) showConversation(conversation.id, { persist:false, messageId:favoriteMessageId });
    }
    const sharedSearchPrompt = safeText(searchParams.get('q') || '').trim().slice(0, 3000);
    if (sharedSearchPrompt && !state.sending) {
      searchParams.delete('q');
      const cleanQuery = searchParams.toString();
      history.replaceState(null, '', `${location.pathname}${cleanQuery ? `?${cleanQuery}` : ''}${location.hash}`);
      offlineAssetsPromise.finally(() => requestAnimationFrame(() => send(sharedSearchPrompt)));
    } else if (matchMedia('(pointer: fine)').matches) input?.focus({ preventScroll: true });
  }

  bootstrap().catch(error => {
    console.error('Falha ao iniciar o Assistente:', error);
    state.conversation = freshConversation();
    ensureComposerAttached();
    syncSendingUi();
    render();
  });
})();
