#!/usr/bin/env python3
from __future__ import annotations

import ast
import importlib.util
import json
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path

root = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else Path.cwd()
release_file = root / "scripts" / "hub-assistente-release.json"
assert release_file.is_file(), "manifesto de release ausente"
release_meta = json.loads(release_file.read_text(encoding="utf-8"))
APP_VERSION = str(release_meta["assistant"])
HUB_VERSION = str(release_meta["hub"])
app = root / "apps" / "assistente"
required_modules = ("config.js", "app.js")
for name in ("index.html", "app.css", "offline-data.json", "offline-academic.json", *required_modules):
    assert (app / name).is_file(), f"arquivo ausente: apps/assistente/{name}"

html = (app / "index.html").read_text(encoding="utf-8")
css = (app / "app.css").read_text(encoding="utf-8")
app_js = (app / "app.js").read_text(encoding="utf-8")
config_js = (app / "config.js").read_text(encoding="utf-8")
tcc_app = root / "apps" / "tccs"
for name in ("index.html", "app.css", "app.js"):
    assert (tcc_app / name).is_file(), f"arquivo ausente: apps/tccs/{name}"
tcc_html = (tcc_app / "index.html").read_text(encoding="utf-8")
tcc_js = (tcc_app / "app.js").read_text(encoding="utf-8")
tcc_css = (tcc_app / "app.css").read_text(encoding="utf-8")
for marker in ("/api/assistant/tccs", "advisor", "author", "year", "BSI/VC confirmado", "Conferir curso"):
    assert marker in tcc_js or marker in tcc_html, f"busca de TCC sem contrato: {marker}"
assert "../assistente/config.js" in tcc_html, "app de TCC deve reutilizar a configuração canônica do Assistente"
assert "fetch('https://repositorio.ifba.edu.br" not in tcc_js and 'fetch("https://repositorio.ifba.edu.br' not in tcc_js, "frontend não deve consultar RI diretamente"

# Regressão principal: o fluxo funcional da v1.4.4 voltou a ser monolítico.
legacy_split_modules = (
    "api-client.js", "history-store.js", "offline-search.js", "chat-controller.js",
    "composer-controller.js", "message-renderer.js", "response-actions.js",
)
for name in legacy_split_modules:
    assert not (app / name).exists(), f"módulo regressivo ainda instalado: {name}"
    assert name not in html, f"HTML ainda carrega módulo regressivo: {name}"
for asset in required_modules:
    assert f'{asset}?v={APP_VERSION}' in html, f'asset sem cache-busting: {asset}'
assert f'app.css?v={APP_VERSION}' in html
assert f'offline-data.json?v={APP_VERSION}' in config_js
assert html.index(f'config.js?v={APP_VERSION}') < html.index(f'app.js?v={APP_VERSION}')
assert f'version: "{APP_VERSION}"' in config_js

for identifier in ("chatApp", "messages", "messageScroll", "composerArea", "messageInput", "sendMessage", "typingTemplate", "clearConversation"):
    assert f'id="{identifier}"' in html, identifier
for removed in ("chatSidebar", "conversationList", "newChat", "openSidebar", "activeContext", "clearContext", "settingsDialog", "openSettings"):
    assert f'id="{removed}"' not in html, removed
assert '../../sidebar/sidebar.css' in html and '../../sidebar/sidebar.js' in html
assert 'app-shell.css' not in html and 'app-shell.js' not in html
assert 'assistant-header-avatar' in html and 'hub-icon' in html and "🧭" not in html

# O caminho que funcionava na v1.4.4 deve permanecer direto e observável.
for marker in (
    'async function send(text, { appendUser = true',
    'bypassLocal = false',
    'const active = beginMessageRequest()',
    "if (state.activeRequest) abortMessageRequest('superseded')",
    "const result = await requestStream(CONFIG.messagePath || '/api/assistant/message'",
    'if (state.activeRequest?.id !== active.id) return',
    'finishMessageRequest(active.id)',
    'function showTyping()',
    'function hideTyping()',
    'function stopCurrentResponse()',
    "if (state.activeRequest && !draft.trim()) stopCurrentResponse()",
    "sendButton.dataset.mode = replacing ? 'replace' : (stopping ? 'stop' : 'send')",
    'Interromper resposta atual e enviar',
):
    assert marker in app_js, marker
assert 'class ChatController' not in app_js
assert 'window.HUBAssistant' not in app_js

# Composer e histórico continuam no mesmo arquivo funcional antigo.
for marker in (
    'grid-template-rows: auto minmax(0, 1fr) auto', '.chat-viewport', '.composer-area',
    'min-height: 0', 'overflow-y: auto', '100dvh',
):
    assert marker in css, f"layout estrutural ausente: {marker}"
assert 'MutationObserver' in app_js
assert "const STORAGE_KEY = 'hubAssistantTimelineV1';" in app_js
assert "indexedDB.open(LEGACY_DB_NAME)" in app_js
assert "cleanupLegacyMultiThreadStorage()" in app_js
assert 'loadDraft()' in app_js and 'persistDraft(' in app_js
assert 'loadOfflineCatalog()' in app_js and 'offlineAnswer(text,' in app_js
assert 'renderComponents(message)' in app_js and 'renderKnowledge(message)' in app_js
assert "toolbarIcon('up')" in app_js and "toolbarIcon('down')" in app_js
assert 'data-feedback="helpful"' in app_js and 'data-feedback="not-helpful"' in app_js
assert "postFeedbackPayload(message, 'not-helpful'," in app_js and "sessionId: currentConversation().sessionId" in app_js, "thumbs down deve enviar feedback único deduplicado com sessionId"
assert 'streamIdleTimeoutMs' in config_js and 'requestStartTimeoutMs' in config_js
assert 'touchMessageRequest(active.id)' in app_js and 'onActivity?.()' in app_js
assert 'data-continue-interrupted' not in app_js and 'Continuar resposta' not in app_js
assert "tx.onabort = () => res(" in app_js and "req.onerror = () => res(" in app_js
assert 'data-feedback[^>]*>👍' not in app_js and 'data-feedback[^>]*>👎' not in app_js
assert '.message-toolbar button.helpful.selected' in css
assert '.message-toolbar button.negative.selected' in css
assert "message.feedback = 'not-helpful'" in app_js and "state.feedbackMenuMessageId = opening ? messageId : ''" in app_js
assert 'interactive-widget=resizes-content' in html
assert '--assistant-viewport-top' not in css
assert "visualViewport?.addEventListener('scroll'" in app_js
assert 'const visibleBottom = visualHeight > 0 ? visualHeight + visualTop : layoutHeight' in app_js
assert 'mailto:${email}' in app_js
assert 'HUBMAIL' in app_js
assert 'HUBURLTOKEN' in app_js
url_protection_marker = 'let rawValue = safeText(text).replace(/https?:'
underscore_emphasis_marker = r".replace(/(^|[^\w_])_([^\s_\n](?:[^_\n]*?[^\s_\n])?)_(?=[^\w_]|$)/g"
assert url_protection_marker in app_js, 'proteção de URLs ausente no parser inline'
assert underscore_emphasis_marker in app_js, 'regra de ênfase por underscore com borda ausente no parser inline'
assert app_js.index(url_protection_marker) < app_js.index(underscore_emphasis_marker), 'URLs devem ser protegidas antes da ênfase por underscore'
assert 'attachment-action-bar' in app_js and '.attachment-action-bar' in css, 'barra visual-first de anexo ausente'
assert 'attachment-primary-btn' in app_js and '.attachment-primary-btn' in css, 'botão primário visual-first de anexo ausente'
assert "if (!raw) return '';" in app_js, 'URL vazia não pode virar a própria página do Assistente'
assert 'function isAssistantSelfUrl' in app_js
assert 'function uniqueSources' in app_js
assert 'document-card-actions' in app_js and '.document-card-actions' in css
assert 'component.pdfUrl || matchingSource?.pdfUrl' in app_js

# v1.6.0 / v2.1.0 — UX integrada: streaming, edição/regeneração, fontes, cards, contexto, timeline única e offline.
for identifier in ("offlineBanner", "promptGrid", "homeViewButton", "clearConversation", "continueConversationCard"):
    assert f'id="{identifier}"' in html, identifier
for removed_multi in ("historyDrawerButton", "conversationHistoryDrawer", "newConversationButton", "conversationHistorySearch"):
    assert f'id="{removed_multi}"' not in html, f"Controle multi-conversa não deve permanecer no HTML: {removed_multi}"
starter_buttons = re.findall(r'<button\b[^>]*\bdata-prompt="[^"]+"', html)
assert 4 <= len(starter_buttons) <= 6, f"Home deve ter entre 4 e 6 atalhos consolidados (encontrado: {len(starter_buttons)})"
for label in ("Horários e grade 2027.1", "Aulas de hoje e docentes", "Calendário e matrícula", "Protocolos, SUAP e estágio", "Notas, faltas e Barema", "Matriz, optativas e TCC"):
    assert label in html, label
for removed_home_block in ('id="favoritesPanel"', 'id="popularPanel"', 'class="welcome-examples"'):
    assert removed_home_block not in html, f"Bloco de ruído deve permanecer fora da Home do Assistente: {removed_home_block}"
for marker in (
    "application/x-ndjson", "requestStream(", "reply-delta", "stream-caret",
    "data-edit-message", "data-regenerate-message", "data-feedback-reason",
    "data-feedback-note", "data-feedback-submit", "data-feedback-cancel",
    "Informação errada", "Não entendeu a pergunta", "Resposta incompleta",
    "Link/fonte errada", "Desatualizada", "Outro problema",
    "Enviar no WhatsApp", "5577981357782", "buildFeedbackWhatsAppUrl",
    "renderSources(message)", "pdf-page-preview", "integrated-source", "context-chip",
    "hub-actions", "hub-results", "schedule-mini-table", "bestOfflineSnippet",
    "Modo offline disponível", f"FRONTEND_RELEASE = '{APP_VERSION}-single-timeline'",
):
    assert marker in app_js or marker in css, marker
for marker in ("feedback-reasons", "feedback-chips", "feedback-note-input", "feedback-whatsapp-btn", "visual-card", "integrated-sources", "pdf-page-preview", "offline-banner"):
    assert f'.{marker}' in css, marker

# Visualizador PDF: viewport real, contínuo por padrão, roda/trackpad, teclado e acessibilidade.
viewer_path = root / "document-viewer.html"
assert viewer_path.is_file(), "document-viewer.html ausente"
pdf_viewer = viewer_path.read_text(encoding="utf-8")
for marker in (
    'height:100dvh',
    'grid-template-rows:auto minmax(0,1fr)',
    'tabindex="0" aria-label="Visualização do PDF"',
    'let viewMode = "continuous";',
    'safeGet(VIEW_MODE_KEY, "continuous")',
    'explicitMode === "page" || explicitMode === "continuous"',
    'stage.addEventListener("wheel", event => {',
    '{ passive: false }',
    'event.ctrlKey || event.metaKey',
    'wheelPageAccumulator',
    'wheelNavigationLockedUntil',
    'performance.now() + 320',
    'event.key === "PageDown"',
    'event.key === "PageUp"',
    'event.key === "Home"',
    'event.key === "End"',
    '.viewer.continuous-mode .stage{display:block;overflow:auto;touch-action:pan-y pinch-zoom',
):
    assert marker in pdf_viewer, f"PDF viewer sem correção: {marker}"
assert 'safeGet(VIEW_MODE_KEY, "page")' not in pdf_viewer, "modo página ainda é fallback padrão"
assert 'let viewMode = "page";' not in pdf_viewer, "modo página ainda é estado inicial"
subprocess.run([sys.executable, str(root / "scripts" / "test_pdf_viewer_patch.py")], check=True)

# Sidebar canônica única em todo o HUB.
sidebar = root / "sidebar"
for name in ("sidebar.js", "sidebar.css", "hub-url-resolver.js", "hub-user-state.js", "hub-search.js", "hub-network.js", "hub-academic-search.json", "hub-registry.json", "apps-registry.json"):
    assert (sidebar / name).is_file(), name
registry = json.loads((sidebar / "hub-registry.json").read_text(encoding="utf-8"))
assert registry.get("sourceOfTruth") is True
assert (sidebar / "apps-registry.json").read_text(encoding="utf-8") == (sidebar / "hub-registry.json").read_text(encoding="utf-8")
assert registry.get("apps") and registry["apps"][0].get("title") == "Assistente do HUB"
assert registry["apps"][0].get("emoji") == "🤖"
expected_sidebar_icons = {
    "app-assistente-hub": ("🤖", "chat", "emerald"),
    "app-media-final": ("🧮", "calc", "blue"),
    "app-tccs-bsi": ("📜", "book", "sky"),
    "barema": ("🎓", "award", "gold"),
    "calendario": ("📅", "calendar", "coral"),
    "fluxogramas": ("🗺️", "flow", "teal"),
}
for item in registry["apps"]:
    if item.get("id") in expected_sidebar_icons:
        exp_emoji, exp_icon, exp_accent = expected_sidebar_icons[item["id"]]
        assert item.get("emoji") == exp_emoji
        assert item.get("icon") == exp_icon
        assert item.get("accent") == exp_accent
assert all("onde resolvo" not in f"{item.get('id','')} {item.get('title','')} {item.get('url','')}".casefold() for item in registry["apps"])
assert len(registry.get("externalLinks", [])) == 2
external_by_id = {item.get("id"): item for item in registry.get("externalLinks", [])}
assert external_by_id.get("portal", {}).get("url") == "https://portal.ifba.edu.br/conquista"
assert external_by_id.get("portal", {}).get("emoji") == "🏫"
assert external_by_id.get("portal", {}).get("title") == "Portal"
assert external_by_id.get("suap", {}).get("url") == "https://suap.ifba.edu.br"
assert external_by_id.get("suap", {}).get("emoji") == "🔐"
assert not (root / "apps" / "app-shell.js").exists()
assert not (root / "apps" / "app-shell.css").exists()
sidebar_js = (sidebar / "sidebar.js").read_text(encoding="utf-8")
assert "mount.replaceChildren()" in sidebar_js
assert "hubFavoritesV2" in sidebar_js
assert "hub-registry.json" in sidebar_js
assert "HUB REGISTRY FALLBACK START" in sidebar_js
assert (sidebar / "hub-url-resolver.js").is_file() and (sidebar / "hub-user-state.js").is_file()
assert (sidebar / "hub-search.js").is_file() and (sidebar / "hub-network.js").is_file() and (sidebar / "hub-academic-search.json").is_file()
search_js=(sidebar / "hub-search.js").read_text(encoding="utf-8")
for marker in ('indexPartial','lastLoadedAt','loadIndex({ force:true })','.finally(() => { loading = null; })'):
    assert marker in search_js, marker
for marker in ('mobileFocusOrigin','mobileInertNodes','node.inert = true',"event.key !== 'Tab'"):
    assert marker in sidebar_js, marker
sw=(root / 'service-worker.js').read_text(encoding='utf-8')
assert re.search(r"\^apps\\/\([^)]*assistente[^)]*tccs[^)]*\)", sw), 'Assistente/TCCs ausentes do navigation fallback offline'

home = (root / "index.html").read_text(encoding="utf-8")
assert 'id="hubSidebarMount"' in home
assert 'sidebar/sidebar.css' in home and 'sidebar/sidebar.js' in home
assert 'sidebar/hub-url-resolver.js' in home and 'sidebar/hub-user-state.js' in home
assert 'sidebar/hub-search.js' in home and 'sidebar/hub-network.js' in home
assert 'sidebar-quick-search.js' not in home
assert '<aside id="siteSidebar"' not in home
for page in sorted((root / "apps").glob("*/index.html")):
    text = page.read_text(encoding="utf-8")
    assert '../../sidebar/sidebar.css' in text, f"CSS compartilhado ausente: {page}"
    assert '../../sidebar/sidebar.js' in text, f"JS compartilhado ausente: {page}"
    assert '../../sidebar/hub-url-resolver.js' in text and '../../sidebar/hub-user-state.js' in text, f"Estado/URLs compartilhados ausentes: {page}"
    assert '../../sidebar/hub-search.js' in text and '../../sidebar/hub-network.js' in text, f"Busca/rede globais ausentes: {page}"
    assert 'sidebar-quick-search.js' not in text, f"Busca legada ainda carregada: {page}"
    assert 'app-shell.css' not in text and 'app-shell.js' not in text, f"shell antigo ainda referenciado: {page}"

raw = (root / "data.js").read_text(encoding="utf-8").strip()
prefix = "window.HUB_DATA = "
assert raw.startswith(prefix) and raw.endswith(';')
data = json.loads(raw[len(prefix):-1])
assert data.get("apps") and data["apps"][0].get("title") == "Assistente do HUB"
assert data["apps"][0].get("emoji") == "🤖"
assert all(item.get("emoji") and item.get("icon") and item.get("accent") for item in data["apps"])
assert all("onde resolvo" not in f"{item.get('id','')} {item.get('title','')} {item.get('url','')}".casefold() for item in data["apps"])

# Offline vem somente do catálogo central gerado.
offline = json.loads((app / "offline-data.json").read_text(encoding="utf-8"))
assert offline.get("sourcePolicy") == "hub-registry-and-document-metadata"
assert int(offline.get("schemaVersion") or 0) >= 3
assert offline.get("version") == APP_VERSION
assert "generatedAt" not in offline
assert all(item.get("source") in {"hub-registry", "document-metadata"} for item in offline.get("items", []))
assert all(not str(item.get("url") or "").startswith("../../") for item in offline.get("items", []))
for forbidden in ("offline-suap", "offline-calendar", "offline-help", "portal.ifba.edu.br"):
    assert forbidden not in app_js, forbidden

# Manifestos e metadados usam política conservadora.
metadata_path = root / "documents" / "document-metadata.json"
if metadata_path.is_file():
    metadata = json.loads(metadata_path.read_text(encoding="utf-8"))
    for document in metadata.get("documents", []):
        assert document.get("status") in {"vigente", "revogado", "histórico", "unknown"}
        if not document.get("metadataComplete"):
            assert document.get("citationPolicy") == "related-only"
for relative in ("documents/manifest.json", "documents/manifest-summary.json", "documents/search-index.json"):
    path = root / relative
    if path.is_file():
        parsed = json.loads(path.read_text(encoding="utf-8"))
        serialized = json.dumps(parsed, ensure_ascii=False, sort_keys=True, separators=(",", ":")) + "\n"
        assert path.read_text(encoding="utf-8") == serialized, f"JSON não canônico: {relative}"
        for volatile in ("generatedAt", "generated_at", "buildTimestamp", "builtAt", "generationTime"):
            assert f'"{volatile}"' not in serialized, f"campo volátil: {relative}:{volatile}"

# Instalador determinístico: sem regex estrutural, scripts canônicos e verificação em duas execuções.
scripts = root / "scripts"
installer = (scripts / "install_assistente_web.py").read_text(encoding="utf-8")
assert "import re" not in installer and "re." not in installer
assert "splitlines(keepends=True)" in installer
assert "GENERIC_APP_ICONS" in installer and "APP_EMOJI_RULES" in installer
assert "DEFAULT_EXTERNAL_LINKS" in installer and "is_obsolete_app" in installer
assert "NORMALIZED_OBSOLETE_APP_IDS" in installer
assert "Os demais links úteis continuam em ``registry.links``" in installer
assert "Sequência de inicialização da sidebar não reconhecida" not in installer
assert "def sync_version" not in installer
assert "text.replace(old_version, TARGET_VERSION)" not in installer
assert "hub-assistente-release.json" in installer

# A publicação do backend (Cloudflare Workers) e do GitHub Pages ocorre na
# camada de deploy, não no patcher Python do HUB. Quando HUB_ONECLICK_ROOT for
# fornecido, validamos apenas a existência dos marcadores básicos de rollback
# do script de publicação legado.
oneclick_root_raw = os.environ.get("HUB_ONECLICK_ROOT", "").strip()
if oneclick_root_raw:
    oneclick_root = Path(oneclick_root_raw).resolve()
    deploy_script_path = oneclick_root / "instalar.sh"
    assert deploy_script_path.is_file(), f"instalar.sh ausente: {deploy_script_path}"
    deploy_script = deploy_script_path.read_text(encoding="utf-8")
    for marker in ('rollback_github', 'GITHUB_PUSHED=1', '--force-with-lease'):
        assert marker in deploy_script, marker
    pages_pos = deploy_script.index('Aguardando o GitHub Pages')
    assert pages_pos < deploy_script.index('TRANSACTION_COMMITTED=1', pages_pos)
assert "sync_hub_release_markers.py" in installer
assert (scripts / "sync_hub_release_markers.py").is_file()
assert "isObsoleteApp" in sidebar_js and ".filter(item => !isObsoleteApp(item))" in sidebar_js
assert "const linkTargetAttrs" in sidebar_js
assert "item.openMode === 'new-tab'" in sidebar_js
assert "${linkTargetAttrs(item, href)}" in sidebar_js

# Normalização real da sidebar sobre uma base com ícones genéricos e links ausentes.
spec = importlib.util.spec_from_file_location("hub_assistente_installer_test", scripts / "install_assistente_web.py")
assert spec and spec.loader
installer_module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(installer_module)
with tempfile.TemporaryDirectory(prefix="hub-sidebar-registry-") as temp_dir:
    fixture = Path(temp_dir)
    (fixture / "sidebar").mkdir()
    (fixture / "apps").mkdir()
    (fixture / "sidebar" / "sidebar.js").write_text((sidebar / "sidebar.js").read_text(encoding="utf-8"), encoding="utf-8")
    fixture_data = {
        "apps": [
            {"id": "app-media-final", "title": "Média e Prova Final", "url": "#media-final", "emoji": "💼"},
            {"id": "barema", "title": "Barema de Atividades Complementares", "url": "apps/barema/", "icon": "💼"},
            {"id": "calendario", "title": "Calendário Acadêmico 2027", "url": "apps/calendario/", "emoji": "💼"},
            {"id": "fluxogramas", "title": "Fluxogramas Curriculares", "url": "apps/fluxogramas/", "emoji": "💼"},
            {"id": "onde-resolvo-isso", "title": "Onde resolvo isso?", "url": "apps/onde-resolvo-isso/", "emoji": "💼"},
            {"id": "app-personalizado", "title": "Ferramenta personalizada", "url": "apps/personalizado/", "emoji": "🌟"},
            {"id": "planilha-mal-classificada", "title": "Planilha antiga como ferramenta", "url": "apps/barema/docs/planilha-legada.xlsx", "emoji": "🧰", "category": "Ferramentas"},
        ],
        "usefulLinks": [
            {"title": "Biblioteca", "url": "https://example.invalid/biblioteca"},
            {"id": "link-quadro-horario-2026-2", "title": "Quadro de horário 2026.2", "url": "https://example.invalid/quadro-antigo", "category": "Horários"},
            {"id": "link-barema-atual-planilha", "title": "Planilha do Barema atual", "url": "apps/barema/docs/barema-ppc-2024.xlsx", "category": "Ferramenta", "tags": ["google sheets", "barema"]},
            {"id": "link-barema-antigo-planilha", "title": "Planilha do Barema antigo", "url": "apps/barema/docs/barema-ppc-2010-2017.xlsx", "category": "Ferramenta do HUB", "tags": ["google sheets", "barema"]},
            {"id": "documento-local", "title": "Documento local", "url": "docs/exemplo.pdf", "category": "Link"},
        ],
        "conceptMap": {"contato": ["contato"]},
    }
    (fixture / "data.js").write_text(
        installer_module.DATA_PREFIX + json.dumps(fixture_data, ensure_ascii=False) + ";\n",
        encoding="utf-8",
    )
    installer_module.ROOT = fixture
    installer_module.update_data_and_registry()
    normalized_data = installer_module.load_hub_data(fixture / "data.js")
    emoji_by_id = {item["id"]: item["emoji"] for item in normalized_data["apps"]}
    assert emoji_by_id["app-assistente-hub"] == "🤖"
    assert emoji_by_id["app-media-final"] == "🧮"
    assert emoji_by_id["app-tccs-bsi"] == "📜"
    assert next(item for item in normalized_data["apps"] if item["id"] == "app-tccs-bsi")["url"] == "apps/tccs/"
    assert emoji_by_id["barema"] == "🎓"
    assert emoji_by_id["calendario"] == "📅"
    assert emoji_by_id["fluxogramas"] == "🗺️"
    assert emoji_by_id["app-personalizado"] == "🌟"
    assert "onde-resolvo-isso" not in emoji_by_id
    generated_registry = json.loads((fixture / "sidebar" / "hub-registry.json").read_text(encoding="utf-8"))
    assert generated_registry.get("sourceOfTruth") is True
    assert (fixture / "sidebar" / "apps-registry.json").read_text(encoding="utf-8") == (fixture / "sidebar" / "hub-registry.json").read_text(encoding="utf-8")
    embedded_sidebar = (fixture / "sidebar" / "sidebar.js").read_text(encoding="utf-8")
    assert "app-personalizado" in embedded_sidebar and "HUB REGISTRY FALLBACK START" in embedded_sidebar
    assert [item["id"] for item in generated_registry["externalLinks"]] == ["portal", "suap"]
    assert generated_registry["externalLinks"][0]["url"] == "https://portal.ifba.edu.br/conquista"
    assert generated_registry["externalLinks"][0]["title"] == "Portal"
    assert generated_registry["externalLinks"][1]["url"] == "https://suap.ifba.edu.br"
    schedule_link = next(item for item in generated_registry["links"] if item.get("id") == installer_module.OFFICIAL_SCHEDULE_LINK_ID)
    assert schedule_link["url"] == installer_module.OFFICIAL_SCHEDULE_URL
    assert schedule_link["title"] == installer_module.OFFICIAL_SCHEDULE_TITLE
    assert schedule_link["category"] == "Planilha"
    assert schedule_link["format"] == "XLSX"
    assert schedule_link["openMode"] == "new-tab"
    current_barema = next(item for item in generated_registry["links"] if item.get("id") == installer_module.BAREMA_CURRENT_LINK_ID)
    legacy_barema = next(item for item in generated_registry["links"] if item.get("id") == installer_module.BAREMA_LEGACY_LINK_ID)
    for barema_link in (current_barema, legacy_barema):
        assert barema_link["category"] == "Planilha"
        assert barema_link["format"] == "XLSX"
        assert barema_link["openMode"] == "new-tab"
        assert "google sheets" not in {str(tag).casefold() for tag in barema_link.get("tags", [])}
        assert "xlsx" in {str(tag).casefold() for tag in barema_link.get("tags", [])}
    assert current_barema["url"] == installer_module.BAREMA_CURRENT_URL
    assert legacy_barema["url"] == installer_module.BAREMA_LEGACY_URL
    tcc_link = next(item for item in generated_registry["links"] if item.get("id") == installer_module.TCC_RI_LINK_ID)
    pergamum_link = next(item for item in generated_registry["links"] if item.get("id") == installer_module.PERGAMUM_LINK_ID)
    assert tcc_link["url"] == installer_module.TCC_RI_URL
    assert "Sistemas de Informação" in tcc_link["description"]
    assert tcc_link["openMode"] == "new-tab"
    assert pergamum_link["url"] == installer_module.PERGAMUM_URL
    assert pergamum_link["openMode"] == "new-tab"
    pdf_link = next(item for item in generated_registry["links"] if item.get("id") == "documento-local")
    assert pdf_link["category"] == "Documento" and pdf_link["openMode"] == "new-tab"
    assert all(not str(item.get("url") or "").endswith(".xlsx") for item in generated_registry["apps"])
    migrated_sheet = next(item for item in generated_registry["links"] if item.get("id") == "planilha-mal-classificada")
    assert migrated_sheet["category"] == "Planilha" and migrated_sheet["openMode"] == "new-tab"
    assert schedule_link["url"] == installer_module.OFFICIAL_SCHEDULE_URL_2026_2
    assert "example.invalid/quadro-antigo" not in json.dumps(generated_registry, ensure_ascii=False)
    assert normalized_data["conceptMap"]["liojes"] == ["liojes", "liojenes", "liogenes", "liorges", "lioges"]
    assert "mterias" in normalized_data["conceptMap"]["materia"]
    assert "conato" in normalized_data["conceptMap"]["contato"]
    # Depois da migração inicial, alterações divergentes em data.js não podem
    # voltar a ser fonte de verdade: o registry canônico é preservado.
    divergent = installer_module.load_hub_data(fixture / "data.js")
    divergent["apps"].append({"id":"nao-importar","title":"App divergente","url":"apps/divergente/","emoji":"❌"})
    installer_module.save_hub_data(fixture / "data.js", divergent)
    installer_module.update_data_and_registry(generated_registry)
    registry_second = json.loads((fixture / "sidebar" / "hub-registry.json").read_text(encoding="utf-8"))
    assert "app-personalizado" in {item["id"] for item in registry_second["apps"]}
    assert "app-tccs-bsi" in {item["id"] for item in registry_second["apps"]}
    assert "nao-importar" not in {item["id"] for item in registry_second["apps"]}
    assert next(item for item in registry_second["links"] if item.get("id") == installer_module.OFFICIAL_SCHEDULE_LINK_ID)["url"] == installer_module.OFFICIAL_SCHEDULE_URL_2026_2
    assert next(item for item in registry_second["links"] if item.get("id") == installer_module.TCC_RI_LINK_ID)["url"] == installer_module.TCC_RI_URL
    assert next(item for item in registry_second["links"] if item.get("id") == installer_module.PERGAMUM_LINK_ID)["url"] == installer_module.PERGAMUM_URL
for name in ("normalize_document_manifests.py", "verify_document_generation.py", "build_and_validate_hub.py"):
    assert (scripts / name).is_file(), name
verify_text = (scripts / "verify_document_generation.py").read_text(encoding="utf-8")
assert "time.sleep(2)" in verify_text
assert "first != second" in verify_text
normalize_text = (scripts / "normalize_document_manifests.py").read_text(encoding="utf-8")
assert "sort_keys=True" in normalize_text and "VOLATILE_KEYS" in normalize_text
with tempfile.TemporaryDirectory(prefix="hub-manifest-determinism-") as temp_dir:
    temp_root = Path(temp_dir)
    (temp_root / "documents").mkdir()
    sample = temp_root / "documents" / "manifest-summary.json"
    sample.write_text('{"z":1,"generatedAt":"2026-08-06T18:43:09Z","a":2}\n', encoding="utf-8")
    subprocess.run([sys.executable, str(scripts / "normalize_document_manifests.py"), str(temp_root)], check=True)
    assert sample.read_text(encoding="utf-8") == '{"a":2,"z":1}\n'
pipeline = (scripts / "build_and_validate_hub.py").read_text(encoding="utf-8")
assert "verify_document_generation.py" in pipeline
assert pipeline.index("verify_document_generation.py") < pipeline.index('run(root, "scripts/build_production_assets.py")')

build_patcher = scripts / "patch_build_production_assets.py"
subprocess.run([sys.executable, str(build_patcher), str(root)], check=True)
build_script = scripts / "build_production_assets.py"
if build_script.is_file():
    build_tree = ast.parse(build_script.read_text(encoding="utf-8"))
    stable = {
        "apps/app-shell.js", "apps/app-shell.css",
        "apps/assistente/app.js", "apps/assistente/app.css",
        "apps/assistente/config.js", "apps/assistente/offline-data.json",
        "apps/tccs/app.js", "apps/tccs/app.css",
        "sidebar/sidebar.js", "sidebar/sidebar.css", "sidebar/hub-url-resolver.js", "sidebar/hub-user-state.js", "sidebar/hub-search.js", "sidebar/hub-network.js", "sidebar/hub-academic-search.json", "sidebar/hub-registry.json", "sidebar/apps-registry.json",
    }
    configured = []
    for statement in build_tree.body:
        if isinstance(statement, (ast.Assign, ast.AnnAssign)) and statement.value is not None:
            configured.extend(ast.walk(statement.value))
    assert not any(
        isinstance(node, ast.Constant) and isinstance(node.value, str)
        and node.value.replace("\\", "/").removeprefix("./") in stable
        for node in configured
    ), "build ainda tenta hashear assets estáveis"

# Service worker inclui todos os módulos estáveis e não referências hash transitórias.
sw = (root / "service-worker.js").read_text(encoding="utf-8")
assert "apps/app-shell.js" not in sw and "apps/app-shell.css" not in sw
assert "apps/assistente/assets/build/" not in sw
for obsolete_ref in ("apps/onde-resolvo/", "apps/onde-resolvo-isso/", "apps/app-onde-resolvo/"):
    assert obsolete_ref not in sw, obsolete_ref
for module in required_modules:
    assert f'"./apps/assistente/{module}?v={APP_VERSION}"' in sw, module
for asset in ("index.html", "app.css", "app.js"):
    assert f'./apps/tccs/{asset}' in sw, f"TCCs ausente do precache: {asset}"
assert 'assistente' in sw and 'tccs' in sw, 'fallback de navegação precisa cobrir Assistente e TCCs'
assert '"./sidebar/sidebar.js"' in sw
assert '"./sidebar/hub-url-resolver.js"' in sw and '"./sidebar/hub-user-state.js"' in sw and '"./sidebar/hub-registry.json"' in sw
assert '"./sidebar/hub-search.js"' in sw and '"./sidebar/hub-network.js"' in sw and '"./sidebar/hub-academic-search.json"' in sw

# v1.8.0 — busca única instantânea, erros úteis e conexão/offline visível.
search_js = (sidebar / "hub-search.js").read_text(encoding="utf-8")
network_js = (sidebar / "hub-network.js").read_text(encoding="utf-8")
academic_search = json.loads((sidebar / "hub-academic-search.json").read_text(encoding="utf-8"))
for marker in ("Documentos", "Apps", "Professores", "Disciplinas", "Links", "Perguntar ao Assistente", "boundedDistance", "suggestionFor", "hubGlobalSearchInput"):
    assert marker in search_js, marker
assert "trancamento" in search_js and "tranacamento" in search_js
assert "input.addEventListener(\'click\'" in search_js, "campo de busca deve abrir também por click sintético/acessível"
assert "searchParams.set('q'" in search_js
assert academic_search.get("items") and any(item.get("kind") == "professor" for item in academic_search["items"])
assert any(item.get("kind") == "discipline" for item in academic_search["items"])
for marker in ("Offline · Conteúdo salvo até", "Conexão lenta · Conteúdo local disponível", "HUB atualizado"):
    assert marker in network_js, marker
assert "O Assistente está temporariamente indisponível, mas documentos e ferramentas do HUB continuam funcionando." in app_js
assert "searchParams.get('q')" in app_js
assert '.connection-state[data-state="degraded"]' in css

# No one-click v2, build e testes acontecem no Fedora antes do push.
# O GitHub Actions deve somente transportar o site já validado para o Pages.
workflow = root / ".github" / "workflows" / "pages.yml"
assert workflow.is_file()
workflow_text = workflow.read_text(encoding="utf-8")
for marker in (
    "cancel-in-progress: true",
    "actions/checkout@v4",
    "actions/configure-pages@v5",
    "actions/upload-pages-artifact@v4",
    "actions/deploy-pages@v5",
    "path: .",
):
    assert marker in workflow_text, marker
for forbidden in (
    "needs: build",
    "jobs:\n  build:",
    "setup-python",
    "setup-node",
    "scripts/build_and_validate_hub.py",
    "scripts/test_assistente_web.py",
    "git diff --exit-code",
    "PYTHONDONTWRITEBYTECODE",
    "__pycache__",
):
    assert forbidden not in workflow_text, forbidden
assert workflow_text.count("actions/deploy-pages@") == 1
assert workflow_text.count("actions/upload-pages-artifact@") == 1


# Teste local usa processos reais e portas efêmeras: não pode reutilizar backend/SW antigo.
local_runner = (root.parent / "testar-local.sh") if (root.parent / "testar-local.sh").is_file() else None
if local_runner:
    local_text = local_runner.read_text(encoding="utf-8")
    for marker in ('pick_port', 'API_PORT="$(pick_port)"', 'WEB_PORT="$(pick_port)"', 'exec env', 'PID real da API', 'sala liojes'):
        assert marker in local_text, marker
    assert "ASSISTANT_PORT=3220" not in local_text
    assert "python3 -m http.server 8003" not in local_text

for path in [*(app / name for name in required_modules), sidebar / "sidebar.js", sidebar / "hub-search.js", sidebar / "hub-network.js"]:
    subprocess.run(["node", "--check", str(path)], check=True)
subprocess.run(["node", str(scripts / "test_frontend_modules.js"), str(root)], check=True)

# v0.9.2 — Mais perguntadas compacto com 3 janelas deslizantes (24h / 7d / 30d).
for marker in (
    'id="popularCuriosity"', 'id="popularCuriosityGrid"',
    'data-popular-period="24h"', 'data-popular-period="7d"', 'data-popular-period="30d"',
):
    assert marker in html, marker
for marker in (
    'class="popular-rank"', 'class="popular-row"', 'class="popular-row-label"',
    'class="popular-count"', 'class="popular-window-col', 'class="popular-window-empty"',
    'Sem consultas registradas nas últimas 24h',
):
    assert marker in app_js, marker
for marker in (
    '.popular-curiosity-grid', 'grid-template-columns: repeat(3, minmax(0, 1fr))',
    '@media (max-width: 899px)', '.popular-window-col:not(.is-active)',
    'font-variant-numeric: tabular-nums',
):
    assert marker in css, marker
assert '.saved-item.popular-item {' not in css

# v2.0.5 — Conversas com hierarquia compacta e Mais perguntadas com emoji consistente.
# Timeline única: sem cards/drawer/menus de multi-conversa.
for removed_marker in (
    'class="conversation-card', 'class="conversation-actions-menu"', 'data-assistant-new', 'Nova conversa',
    'function renameConversation(', 'function deleteConversation(', 'function startNewConversation(',
):
    assert removed_marker not in app_js, f"Resquício multi-conversa encontrado em app.js: {removed_marker}"
for removed_css in ('.conversation-card {', '.history-drawer {', '.history-count-badge {', '#conversationHistorySearch'):
    assert removed_css not in css, f"CSS multi-conversa morto encontrado em app.css: {removed_css}"
assert 'id="conversationHistoryDrawer"' not in html
assert 'id="historyDrawerButton"' not in html
assert 'id="newConversationButton"' not in html
assert 'class="saved-item conversation-history-row"' not in app_js

print(f"Assistente web v{APP_VERSION} / HUB v{HUB_VERSION} instalado: OK")

# v2.0.0 — modo anônimo substitui o antigo modo de teste visível.
assert 'id="anonymousModeToggle"' in html
for marker in ('telemetryMode', 'toggleAnonymousMode()', "telemetryMode:'anonymous'", '60_000'):
    assert marker in app_js, marker
assert 'id="testModeToggle"' not in html
assert '/api/assistant/popular?window=all' in app_js
assert '.anonymous-mode-toggle.selected' in css


# Home do Assistente + timeline única.
for marker in (
    "view: 'home'",
    "function showHome(",
    "function showConversation(",
    "function renderHomeConversationPanels(",
    "hasTimelineMessage",
    "data-assistant-home",
    "hubAssistantTimelineV1",
    "pickMostRecentNonEmptyConversation",
    "event.altKey",
):
    assert marker in app_js, marker
for marker in (
    'id="homeViewButton"',
    'id="clearConversation"',
    'id="continueConversationCard"',
    'data-prompt="Quero consultar salas e horários 2027.1"',
):
    assert marker in html, marker
assert "$('welcome').hidden = !home" in app_js
assert "container.hidden = home" in app_js
assert "Limpar conversa" in app_js and "confirmAssistantAction" in app_js
assert "await clearSavedState()" not in app_js[app_js.index('async function resetCurrent()'):app_js.index('function messageById', app_js.index('async function resetCurrent()'))]
assert '.continue-conversation-card' in css and '.assistant-local-nav' in css
assert '.offline-banner[hidden]' in css and '.continue-conversation-card[hidden]' in css
assert 'function resolveConnectionState(' in app_js

# v1.9.1 / v0.9.2 — Mais perguntadas não aparenta reset em falha transitória/redeploy.
assert "POPULAR_CACHE_KEY = 'hubAssistantPopularCacheV1'" in app_js
assert 'savePopularCache(state.popularCache)' in app_js
assert 'if (!response.ok) throw new Error' in app_js
assert 'state.popularStale = true' in app_js


# Contexto visível, streaming incremental, offline acadêmico, migração segura e modal próprio.
for marker in (
    'id="activeContextBar"', 'id="clearActiveContext"',
    'id="assistantDialog"', 'id="assistantDialogInput"', 'id="anonymousModeToggle"',
):
    assert marker in html, marker
for marker in (
    'function syncActiveContextUi()', 'function patchStreamingMessage(message)',
    'function localAcademicAnswer(', 'function renderInterrupted(message)',
    'TIMELINE_SCHEMA_VERSION', 'MAX_TIMELINE_MESSAGES', 'function openAssistantDialog(',
):
    assert marker in app_js, marker
assert 'prompt(' not in app_js
assert 'confirm(' not in app_js
assert 'offlineAcademicPath' in config_js
assert (app / 'assets' / 'calendario-academico-2027.png').is_file()
assert '.interrupted-state' in css and '.source-details' in css

# Phase 4: Official Quadro de Horários 2027.1 SharePoint URL synced across registry, data.js, offline-academic.json & offline-data.json
OFFICIAL_SCHEDULE_URL = "https://ifbaedubr-my.sharepoint.com/:x:/g/personal/rodrigobonfim_ifba_edu_br/cQrc5EAKSjEqTohwO5S8ToSiEgUD14pGiVmOs8YInZq8QwJQdQ?rtime=zEjXM4Bc30g"
OLD_SCHEDULE_URL = "https://ifbaedubr-my.sharepoint.com/:x:/g/personal/rodrigobonfim_ifba_edu_br/IQCqjeOoMcvWQoiikRSUwWOxAZSOwJaih1qWmWFq5Vxa73Y"
academic = json.loads((app / "offline-academic.json").read_text(encoding="utf-8"))
assert academic.get("source", {}).get("url") == OFFICIAL_SCHEDULE_URL, "offline-academic.json source.url desatualizada"
assert academic.get("shortcuts", {}).get("schedule", {}).get("url") == OFFICIAL_SCHEDULE_URL, "offline-academic.json shortcuts.schedule.url desatualizada"
assert any(item.get("url") == OFFICIAL_SCHEDULE_URL for item in registry.get("links", [])), "hub-registry.json sem novo link do Quadro de Horários"
assert any(item.get("url") == OFFICIAL_SCHEDULE_URL for item in data.get("usefulLinks", [])), "data.js sem novo link do Quadro de Horários"
assert any(item.get("url") == OFFICIAL_SCHEDULE_URL for item in offline.get("items", [])), "offline-data.json sem novo link do Quadro de Horários"
assert OLD_SCHEDULE_URL not in (root / "data.js").read_text(encoding="utf-8"), "URL antiga do Quadro de Horários ainda em data.js"
assert OLD_SCHEDULE_URL not in (sidebar / "hub-registry.json").read_text(encoding="utf-8"), "URL antiga ainda em hub-registry.json"
assert OLD_SCHEDULE_URL not in (sidebar / "sidebar.js").read_text(encoding="utf-8"), "URL antiga ainda em sidebar.js"
assert 'localScheduleSources(' in app_js and 'localCalendarSources(' in app_js and 'localFaqSources(' in app_js, "atribuição de fontes offline ausente"

# Golden-Prompt Verification + DOM media-first & PNG integrity gate
golden_spec = root / "scripts" / "assistente-golden-prompts.json"
golden_runner = root / "scripts" / "verify_assistente_golden.mjs"
assert golden_spec.is_file(), "scripts/assistente-golden-prompts.json ausente"
assert golden_runner.is_file(), "scripts/verify_assistente_golden.mjs ausente"
cal_png = (app / "assets" / "calendario-academico-2027.png").read_bytes()
assert cal_png[:8] == b"\x89PNG\r\n\x1a\n", "calendario-academico-2027.png não é um PNG válido"
cal_w = int.from_bytes(cal_png[16:20], "big")
cal_h = int.from_bytes(cal_png[20:24], "big")
assert cal_w > 0 and cal_h > 0, f"dimensões inválidas do PNG do calendário: {cal_w}x{cal_h}"
subprocess.run(["node", str(golden_runner), "--root", str(root)], check=True)
