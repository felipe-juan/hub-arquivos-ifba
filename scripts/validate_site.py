#!/usr/bin/env python3
from pathlib import Path
import json
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
errors: list[str] = []
warnings: list[str] = []


def check_file(path: str) -> None:
    if not (ROOT / path).exists():
        errors.append(f"Arquivo ausente: {path}")


required = [
    "index.html", "app.js", "data.js", "styles.css", "service-worker.js", "manifest.webmanifest", "offline.html", "DESIGN_SYSTEM.md", "favicon.svg", "js/offline-runner.js",
    "css/hub-tokens.css", "css/hub-ui.css", "css/document-viewer.css", "css/specificity-baseline.json", "js/storage.js", "js/design-system.js", "js/where-data.js", "js/enhancements.js",
    "js/search-engine.js", "js/search-worker.js", "js/pdf-runtime.js", "js/performance-monitor.js",
    "scripts/check_inline_scripts.py", "scripts/test_internal_navigation.cjs", "scripts/test_doom_mobile_controls.cjs", "scripts/test_links_columns.cjs", "scripts/test_search_engine.cjs", "scripts/test_hub_search.mjs", "scripts/test_runtime_regressions.cjs", "scripts/test_markup_safety.py", "scripts/test_production_asset_resolution.py", "scripts/test_host_verifier.py", "scripts/responsive_smoke_test.mjs", "scripts/update_content.py", "scripts/audit_css.py", "scripts/audit_consistency.py", "scripts/check_performance_budget.py", "scripts/benchmark_search.cjs", "scripts/build_production_assets.py", "scripts/verify_production_host.py", "scripts/vendor_doom_assets.sh", "scripts/check_doom_runtime.py", "performance-budget.json", "PERFORMANCE_HOSTING.md", "PERFORMANCE_DEVICE_TESTING.md", "assets/build-manifest.json", "assets/og-hub-ifba.png", "sitemap.xml", "robots.txt", "documents/manifest-summary.json", "documents/search-index.json", ".github/workflows/validate.yml",
    "apps/catalog.json", "apps/README.md",
    "apps/barema/index.html", "apps/barema/app.css", "apps/barema/data/barema-data.js", "apps/barema/data/source-metadata.json",
    "apps/calendario/index.html", "apps/calendario/app.css", "apps/calendario/data/calendar-data.js", "apps/calendario/data/source-metadata.json",
    "apps/fluxogramas/index.html", "apps/fluxogramas/app.css", "apps/fluxogramas/data/fluxogramas-data.js", "apps/fluxogramas/data/source-metadata.json",
    "apps/grade/index.html", "apps/grade/app.css", "apps/grade/planner-core.js", "apps/grade/app.js",
    "apps/protocolos/index.html", "apps/protocolos/app.css", "apps/protocolos/app.js",
    "scripts/test_grade_planner.mjs",
    "apps/doom/index.html", "apps/doom/doom.js", "apps/doom/doom.css", "apps/doom/vendor/README.md", "apps/doom/vendor/runtime-manifest.json", "apps/doom/coi-serviceworker.js",
]
for item in required:
    check_file(item)

try:
    release_version = (ROOT / "VERSION").read_text(encoding="utf-8").strip()
    if not re.fullmatch(r"\d+\.\d+\.\d+", release_version):
        errors.append(f"VERSION inválida: {release_version!r}")
except Exception as exc:
    release_version = ""
    errors.append(f"VERSION não pôde ser lida: {exc}")

html_files = [
    ROOT / "index.html",
    ROOT / "document-viewer.html",
    ROOT / "offline.html",
    ROOT / "apps/barema/index.html",
    ROOT / "apps/calendario/index.html",
    ROOT / "apps/fluxogramas/index.html",
    ROOT / "apps/grade/index.html",
    ROOT / "apps/protocolos/index.html",
    ROOT / "apps/doom/index.html",
]

for html_path in html_files:
    text = html_path.read_text(encoding="utf-8")
    ids = re.findall(r'\bid=["\']([^"\']+)', text)
    for item in sorted(set(ids)):
        if "${" in item:
            continue
        if ids.count(item) > 1:
            errors.append(f"ID HTML duplicado em {html_path.relative_to(ROOT)}: {item}")

    for ref in re.findall(r'(?:href|src)=["\']([^"\']+)', text):
        if not ref or ref.startswith(("#", "http:", "https:", "mailto:", "tel:", "data:", "blob:", "javascript:")):
            continue
        clean = ref.split("#")[0].split("?")[0]
        target = (html_path.parent / clean).resolve()
        if clean and not target.exists():
            warnings.append(f"Referência não encontrada em {html_path.relative_to(ROOT)}: {ref}")

try:
    catalog = json.loads((ROOT / "apps/catalog.json").read_text(encoding="utf-8"))
    for app in catalog.get("apps", []):
        check_file(app["url"].rstrip("/") + "/index.html")
        for source in app.get("sourceFiles", []):
            check_file(source)
except Exception as exc:
    errors.append(f"apps/catalog.json inválido: {exc}")

# Verifica caminhos internos declarados no catálogo principal de dados.
data_js = (ROOT / "data.js").read_text(encoding="utf-8")
index_ids = set(re.findall(r'\bid=["\']([^"\']+)', (ROOT / "index.html").read_text(encoding="utf-8")))
for ref in re.findall(r'["\']url["\']\s*:\s*["\']([^"\']+)', data_js):
    if ref.startswith("#"):
        target_id = ref[1:]
        if target_id and target_id not in index_ids:
            errors.append(f"Âncora interna ausente em data.js: {ref}")
        continue
    if ref.startswith(("http:", "https:", "mailto:", "tel:")):
        continue
    clean = ref.split("#")[0].split("?")[0]
    target = (ROOT / clean).resolve()
    if clean.endswith("/"):
        target = target / "index.html"
    if clean and not target.exists():
        errors.append(f"URL interna ausente em data.js: {ref}")


# Consolidação da Média e Prova Final e arquivos essenciais do modo offline.
for stale in ("app-media\"", "app-tabela-final"):
    if stale in data_js:
        errors.append(f"Identificador antigo ainda presente em data.js: {stale}")
if data_js.count('"id": "app-media-final"') != 2 and data_js.count('"id":"app-media-final"') != 2:
    warnings.append("A referência app-media-final deveria aparecer no catálogo e no grupo principal.")

# Validação canônica do registro unificado (sidebar/hub-registry.json -> apps-registry.json & data.js).
try:
    hub_registry_path = ROOT / "sidebar/hub-registry.json"
    apps_registry_path = ROOT / "sidebar/apps-registry.json"
    hub_registry_raw = hub_registry_path.read_text(encoding="utf-8")
    hub_registry = json.loads(hub_registry_raw)
    if apps_registry_path.read_text(encoding="utf-8") != hub_registry_raw:
        errors.append("sidebar/apps-registry.json divergiu de sidebar/hub-registry.json")
    if hub_registry.get("sourceOfTruth") is not True:
        errors.append("sidebar/hub-registry.json deve declarar sourceOfTruth: true")

    ds_text = (ROOT / "js/design-system.js").read_text(encoding="utf-8")
    svg_block = re.search(r"const SVG_PATHS\s*=\s*Object\.freeze\(\{(.*?)\}\);", ds_text, re.S)
    valid_icon_keys = set(re.findall(r"\b([A-Za-z][A-Za-z0-9_]*)\s*:\s*['\"]<", svg_block.group(1))) if svg_block else set()
    tokens_text = (ROOT / "css/hub-tokens.css").read_text(encoding="utf-8")
    valid_accent_keys = {k for k in re.findall(r"--icon-([a-z0-9-]+)\s*:", tokens_text) if not k.endswith("-bg")}
    ui_css_text = (ROOT / "css/hub-ui.css").read_text(encoding="utf-8")
    ui_tone_keys = set(re.findall(r'\[data-icon-tone="([a-z0-9-]+)"\]', ui_css_text))
    missing_ui_tones = sorted(valid_accent_keys - ui_tone_keys)
    if missing_ui_tones:
        errors.append(f"css/hub-ui.css sem seletores data-icon-tone para: {', '.join(missing_ui_tones)}")

    reg_apps = hub_registry.get("apps", [])
    reg_links = hub_registry.get("links", [])
    reg_ext = hub_registry.get("externalLinks", [])
    reg_apps_by_id = {item.get("id"): item for item in reg_apps if item.get("id")}
    seen_reg_ids: set[str] = set()

    for bucket_name, bucket in (("apps", reg_apps), ("links", reg_links), ("externalLinks", reg_ext)):
        seen_orders: set[int] = set()
        for item in bucket:
            iid = str(item.get("id") or "").strip()
            if not iid:
                errors.append(f"hub-registry.json ({bucket_name}): item sem id")
                continue
            if iid in seen_reg_ids:
                errors.append(f"hub-registry.json: id duplicado '{iid}'")
            seen_reg_ids.add(iid)
            for req in ("label", "shortLabel", "url", "kind", "subtitle", "badge", "category", "group", "icon", "accent"):
                if not str(item.get(req) or "").strip():
                    errors.append(f"hub-registry.json ({iid}): campo obrigatório ausente '{req}'")
            if item.get("kind") not in {"internal", "external"}:
                errors.append(f"hub-registry.json ({iid}): kind inválido '{item.get('kind')}'")
            for flag in ("showInSidebar", "showInLinks", "showInFerramentas"):
                if not isinstance(item.get(flag), bool):
                    errors.append(f"hub-registry.json ({iid}): campo '{flag}' deve ser booleano")
            order = item.get("order")
            if not isinstance(order, int) or order < 1 or order in seen_orders:
                errors.append(f"hub-registry.json ({iid}): campo 'order' inválido ou duplicado ({order!r})")
            else:
                seen_orders.add(order)
            if not isinstance(item.get("keywords"), list) or not isinstance(item.get("aliases"), list):
                errors.append(f"hub-registry.json ({iid}): 'keywords' e 'aliases' devem ser listas")
            icon_key = item.get("icon")
            if icon_key not in valid_icon_keys:
                errors.append(f"hub-registry.json ({iid}): ícone desconhecido '{icon_key}'")
            accent_key = item.get("accent")
            if accent_key not in valid_accent_keys:
                errors.append(f"hub-registry.json ({iid}): accent desconhecido '{accent_key}'")
            ref_app = item.get("appId")
            if ref_app:
                if ref_app not in reg_apps_by_id:
                    errors.append(f"hub-registry.json ({iid}): appId inexistente '{ref_app}'")
                else:
                    target_app = reg_apps_by_id[ref_app]
                    if item.get("icon") != target_app.get("icon") or item.get("accent") != target_app.get("accent") or item.get("kind") != target_app.get("kind"):
                        errors.append(f"hub-registry.json ({iid}): icon/accent/kind divergem do app referenciado '{ref_app}'")
            url = str(item.get("url") or "").strip()
            if url.startswith("#"):
                if url[1:] and url[1:] not in index_ids:
                    errors.append(f"hub-registry.json ({iid}): âncora interna ausente '{url}'")
            elif not url.startswith(("http:", "https:", "mailto:", "tel:")):
                clean = url.split("#")[0].split("?")[0]
                target = (ROOT / clean).resolve()
                if clean.endswith("/"):
                    target = target / "index.html"
                if clean and not target.exists():
                    errors.append(f"hub-registry.json ({iid}): rota interna ausente '{url}'")

    default_icon_tones = {
        "fileCheck": "amber", "briefcase": "amber", "wallet": "amber",
        "flow": "teal", "compass": "teal", "calendar": "coral",
        "table": "blue", "clock": "blue", "calc": "blue", "chart": "blue",
        "award": "gold", "sheet": "gold", "star": "gold", "lightbulb": "gold",
        "mail": "violet", "instagram": "violet", "link": "violet", "users": "violet",
        "book": "sky", "folder": "sky", "code": "sky", "globe": "sky",
        "notion": "slate", "file": "slate", "external": "slate",
        "bus": "orange", "gamepad": "orange",
    }

    def project_for_data(item: dict, *, is_app: bool = False) -> dict:
        out = dict(item)
        if out.get("label") == out.get("title"):
            out.pop("label", None)
        out.pop("shortLabel", None)
        if out.get("subtitle") == out.get("category"):
            out.pop("subtitle", None)
        if out.get("badge") == out.get("category"):
            out.pop("badge", None)
        if out.get("keywords") == out.get("tags"):
            out.pop("keywords", None)
        derived_aliases = [v for v in (item.get("shortLabel"), item.get("fullTitle")) if v and v != item.get("label")]
        if not out.get("aliases") or out.get("aliases") == list(dict.fromkeys(derived_aliases)):
            out.pop("aliases", None)
        out.pop("group", None)
        out.pop("appId", None)
        out.pop("order", None)
        if out.get("showInSidebar") is True:
            out.pop("showInSidebar", None)
        if is_app and out.get("showInFerramentas") is True and out.get("showInLinks") is False:
            out.pop("showInFerramentas", None)
            out.pop("showInLinks", None)
        elif not is_app and out.get("showInLinks") is True and out.get("showInFerramentas") is False:
            out.pop("showInLinks", None)
            out.pop("showInFerramentas", None)
        is_ext = bool(re.match(r"^(?:https?:|mailto:|tel:)", str(out.get("url") or "").strip(), re.I))
        if (out.get("kind") == "external") == is_ext:
            out.pop("kind", None)
        if not is_app:
            out.pop("emoji", None)
            if is_ext and out.get("openMode") == "new-tab":
                out.pop("openMode", None)
            if out.get("accent") == default_icon_tones.get(out.get("icon"), "emerald"):
                out.pop("accent", None)
        return out

    data_prefix = "window.HUB_DATA = "
    stripped_data = data_js.strip()
    if stripped_data.startswith(data_prefix) and stripped_data.endswith(";"):
        parsed_data = json.loads(stripped_data[len(data_prefix):-1])
        if parsed_data.get("apps") != [project_for_data(a, is_app=True) for a in sorted(reg_apps, key=lambda x: x["order"])]:
            errors.append("data.js (apps) divergiu de sidebar/hub-registry.json")
        if parsed_data.get("usefulLinks") != [project_for_data(l, is_app=False) for l in sorted(reg_links, key=lambda x: x["order"])]:
            errors.append("data.js (usefulLinks) divergiu de sidebar/hub-registry.json")
except Exception as exc:
    errors.append(f"Falha ao validar registro canônico: {exc}")

sw_text = (ROOT / "service-worker.js").read_text(encoding="utf-8")
if release_version and f'hub-ifba-v{release_version}' not in sw_text:
    errors.append("Versão do service worker não corresponde a VERSION")
core_match = re.search(r"const CORE = \[(.*?)\];", sw_text, re.S)
if not core_match:
    errors.append("Lista CORE não encontrada no service-worker.js")
else:
    for ref in re.findall(r'"([^"]+)"', core_match.group(1)):
        clean = ref.split("?")[0].split("#")[0].removeprefix("./")
        target = ROOT / clean
        if ref.split("?")[0].endswith("/"):
            target = target / "index.html"
        if not target.exists():
            errors.append(f"Arquivo do cache offline ausente: {ref}")

# Verificação simples dos pré-requisitos dentro de cada matriz externalizada.
flux = (ROOT / "apps/fluxogramas/data/fluxogramas-data.js").read_text(encoding="utf-8")
for matrix, body in re.findall(r"(\w+):\{course:.*?semesters:\[(.*?)\]\s*\}", flux, re.S):
    names = set(re.findall(r"c\('([^']+)'", body))
    prerequisites: list[str] = []
    for raw in re.findall(r"c\('[^']+'[^\n]*?\[([^\]]+)\]\)", body):
        prerequisites.extend(re.findall(r"'([^']+)'", raw))
    for requirement in prerequisites:
        if requirement not in names:
            warnings.append(f"Pré-requisito possivelmente ausente em {matrix}: {requirement}")

# Os arquivos versionados mantidos devem ser redirecionamentos pequenos, não cópias antigas completas.
for redirect in [
    ROOT / "apps/barema-explorer-v0.1.9.html",
    ROOT / "apps/calendario-academico-ifba-vca-2026-v0.1.15.html",
    ROOT / "apps/fluxogramas-curriculares-v0.1.20.html",
]:
    if redirect.exists() and redirect.stat().st_size > 5000:
        errors.append(f"Redirecionamento versionado grande demais: {redirect.relative_to(ROOT)}")

# Recursos compartilhados de qualidade e atualização.
index_text = (ROOT / "index.html").read_text(encoding="utf-8")
if release_version and f"HUB SI · v{release_version} ·" not in index_text:
    errors.append("Versão exibida no rodapé não corresponde a VERSION")
shared_sidebar = (ROOT / "sidebar/sidebar.js")
if "reportIssueButton" not in index_text and (not shared_sidebar.is_file() or "reportIssueButton" not in shared_sidebar.read_text(encoding="utf-8")):
    errors.append("Botão de reportar problema ausente da sidebar compartilhada")
try:
    build_payload = json.loads((ROOT / "assets/build-manifest.json").read_text(encoding="utf-8"))
    build_manifest = build_payload.get("files", {})
    if release_version and build_payload.get("version") != release_version:
        errors.append("Versão do build-manifest não corresponde a VERSION")
    for source, built in build_manifest.items():
        if not (ROOT / source).exists():
            errors.append(f"Fonte declarada no build-manifest está ausente: {source}")
        if not (ROOT / built).exists():
            errors.append(f"Asset declarado no build-manifest está ausente: {built}")
except Exception as exc:
    build_manifest = {}
    errors.append(f"Manifesto de build inválido: {exc}")
for source in ("css/hub-tokens.css", "css/hub-ui.css", "js/design-system.js", "app.js", "styles.css"):
    target = build_manifest.get(source, "")
    if not target or target not in index_text:
        errors.append(f"Asset com hash não carregado na página principal: {source}")
if 'type: "SKIP_WAITING"' not in (ROOT / "js/design-system.js").read_text(encoding="utf-8"):
    errors.append("Fluxo de atualização do service worker ausente")



# Fluxo cinematográfico e controles seguros do Easter Egg do DOOM.
doom_index = (ROOT / "apps/doom/index.html").read_text(encoding="utf-8")
doom_js = (ROOT / "apps/doom/doom.js").read_text(encoding="utf-8")
for required_id in (
    "doomTerminal", "doomStart", "doomKeyboardGate", "doomExit", "doomProductivity", "doomSessionDuration",
    "doomTouchControls", "doomJoystick", "doomJoystickKnob", "doomWeapon", "doomLandscapeHint",
    "doomTouchSettings", "doomTouchOpacity", "doomTouchSensitivity", "doomLeftHanded", "doomVibration", "doomRecoveryToast",
):
    if f'id="{required_id}"' not in doom_index:
        errors.append(f"Elemento do fluxo DOOM ausente: {required_id}")
if "<kbd>Ctrl</kbd>" not in doom_index or "doom-controls-list" not in doom_index:
    errors.append("Lista visual de controles do DOOM ausente")
if "data-doom-launch" not in index_text and "data-doom-launch" not in (ROOT / "app.js").read_text(encoding="utf-8"):
    errors.append("Resultado falso do DOOM não possui ação de abertura")
if 'data-doom-hold="fire"' not in doom_index or 'data-doom-hold="strafe"' not in doom_index:
    errors.append("Botões multitouch essenciais do DOOM ausentes")
if 'data-doom-tap="confirm"' not in doom_index or 'confirm: 257' not in doom_js:
    errors.append("Botão OK/Enter do menu móvel do DOOM ausente")
if doom_index.count('id="doomJoystick"') != 1:
    errors.append("O DOOM deve declarar exatamente um joystick customizado")
if 'DESLIZE PARA OLHAR' not in doom_index or 'deslize horizontalmente' not in doom_index:
    errors.append("Controle de visão por arraste móvel do DOOM ausente")
if 'sendMouseRelativeMotion' not in doom_js or 'sendLookDragDelta' not in doom_js or 'const deadZone = 0.16;' not in doom_js:
    errors.append("Movimento/visão móvel do DOOM não usa o roteamento robusto esperado")
if 'lookSteeringFrame' in doom_js or 'doomLookPuck' in doom_index:
    errors.append("Controle contínuo antigo de visão do DOOM ainda está presente")
if 'JOYSTICK_ALIAS_CODES' not in doom_js or 'startJoystickKeepAlive();' not in doom_js:
    errors.append("Joystick móvel do DOOM não possui aliases/keepalive para avanço e recuo")
if 'kiosk: true' not in doom_js or 'layers: []' not in doom_js or 'scaleControls: 0' not in doom_js:
    errors.append("Controles virtuais nativos do js-dos não foram desativados")
if 'hubDoomLaunchGrantV1' not in doom_js or 'hubDoomLaunchGrantV1' not in (ROOT / "app.js").read_text(encoding="utf-8"):
    errors.append("Fluxo obrigatório busca → resultado → DOOM está ausente")
if 'hubDoomDiscoveredV1' in (ROOT / "app.js").read_text(encoding="utf-8"):
    errors.append("O DOOM não deve lembrar descoberta anterior para encurtar o acesso")
try:
    doom_runtime_manifest = json.loads((ROOT / "apps/doom/vendor/runtime-manifest.json").read_text(encoding="utf-8"))
    if not isinstance(doom_runtime_manifest.get("localAssets"), bool):
        errors.append("Manifesto do runtime DOOM precisa declarar localAssets como booleano")
    elif doom_runtime_manifest.get("localAssets") is True:
        local_runtime_files = [
            ROOT / "apps/doom/vendor/js-dos/js-dos.js",
            ROOT / "apps/doom/vendor/js-dos/js-dos.css",
            ROOT / "apps/doom/vendor/emulators/emulators.js",
            ROOT / "apps/doom/game/doom.jsdos",
        ]
        for runtime_file in local_runtime_files:
            if not runtime_file.is_file() or runtime_file.stat().st_size == 0:
                errors.append(f"Runtime local DOOM incompleto: {runtime_file.relative_to(ROOT)}")
        if not list((ROOT / "apps/doom/vendor/emulators").glob("*.wasm")):
            errors.append("Runtime local DOOM não contém arquivos WebAssembly")
except Exception as exc:
    errors.append(f"Manifesto do runtime DOOM inválido: {exc}")
if 'method: "HEAD"' in doom_js or 'bytes=0-0' in doom_js:
    errors.append("Loader DOOM ainda sonda arquivos locais ausentes e gera 404")
if 'workerThread: false' not in doom_js or 'window.emulators.pathPrefix = prefix' not in doom_js:
    errors.append("Runtime DOOM remoto não fixa execução sem COI e pathPrefix dos emuladores")
for token in (
    "hubDoomReturnContextV1", "visibilitychange", "requestFullscreen", "showProductivitySummary",
    "sendKeyEvent", "simulateKeyEvent", "maxTouchPoints", "screen.orientation", "releaseAllTouchControls",
    "TOUCH_PREFS_KEY", "recoverDoomSession",
):
    if token not in doom_js:
        errors.append(f"Comportamento do DOOM ausente: {token}")

# URLs compartilháveis, histórico navegável, empty state e atalhos globais.
app_text = (ROOT / "app.js").read_text(encoding="utf-8")
performance_text = (ROOT / "js/performance-monitor.js").read_text(encoding="utf-8")
if release_version and f'version: "{release_version}"' not in performance_text:
    errors.append("Versão do monitor de desempenho não corresponde a VERSION")
if release_version and f'**v{release_version}**' not in (ROOT / "README.md").read_text(encoding="utf-8"):
    errors.append("README não informa a versão atual de VERSION")
if release_version:
    if f'const HUB_VERSION = "{release_version}";' not in (ROOT / "js/design-system.js").read_text(encoding="utf-8"):
        errors.append("Versão em js/design-system.js não corresponde a VERSION")
    if f'content="{release_version}-' not in index_text:
        errors.append("Meta hub-sync em index.html não corresponde a VERSION")
    for rel_json, key in (
        ("package.json", "version"),
        ("performance-budget.json", "version"),
        ("sidebar/hub-registry.json", "hubVersion"),
        ("sidebar/apps-registry.json", "hubVersion"),
        ("scripts/hub-assistente-release.json", "hub"),
    ):
        p = ROOT / rel_json
        if p.is_file():
            try:
                if json.loads(p.read_text(encoding="utf-8")).get(key) != release_version:
                    errors.append(f"Versão em {rel_json} ({key}) não corresponde a VERSION ({release_version})")
            except Exception as exc:
                errors.append(f"{rel_json} inválido ao verificar versão: {exc}")
for token in (
    "buildShareableSearchUrl", "SEARCH_HISTORY_MARKER", "popstate", "selectedResultIndex",
    "previewDocId", "scrollY", "routeHash", "setupInternalAnchorNavigation", "navigateToLocalAnchor",
    "emptySearchSuggestions", "data-empty-suggest", "hubDoomLaunchGrantV1",
    'event.key === "/"', 'event.key === "Escape"', 'event.key === "ArrowDown"',
):
    if token not in app_text:
        errors.append(f"Navegação ou busca aprimorada ausente: {token}")


if 'linkTargetAttrs({ url: item.url, newTab: true })' in app_text:
    errors.append("Apps internos da sidebar ainda são forçados a abrir em nova aba")
if 'location.hash = "resolver"' in app_text:
    errors.append("Destino legado inexistente #resolver ainda é usado diretamente")
if 'if (cleanUrl.startsWith("#")) return "";' not in app_text:
    errors.append("Links de âncora ainda podem receber target=_blank")

# Desempenho: índices separados, virtualização, renderização progressiva e diagnósticos.
for token in ("manifest-summary.json", "ensureDeferredSearchIndex", "patchResultCards", "VIEWPORT_VIRTUALIZATION_THRESHOLD"):
    if token not in app_text:
        errors.append(f"Otimização principal ausente: {token}")
viewer_text = (ROOT / "document-viewer.html").read_text(encoding="utf-8")
for token in ("previewRatio", "sharpCanvas", "cancelRenderTasks"):
    if token not in viewer_text:
        errors.append(f"Renderização progressiva do PDF ausente: {token}")
for output in ("documents/manifest-summary.json", "documents/search-index.json"):
    try: json.loads((ROOT / output).read_text(encoding="utf-8"))
    except Exception as exc: errors.append(f"Índice JSON inválido {output}: {exc}")

# O service worker nunca pode devolver uma página HTML como fallback de assets executáveis.
if 'url.origin !== self.location.origin) return' not in sw_text:
    errors.append("Recursos externos ainda estão sendo interceptados pelo service worker")
exec_branch = re.search(r'if \(isExecutableAsset\(url\)\) \{(.*?)\n  \}', sw_text, re.S)
if not exec_branch:
    errors.append("Ramo específico para assets executáveis ausente do service worker")
elif 'offline.html' in exec_branch.group(1):
    errors.append("Fallback HTML detectado para assets executáveis")

# SEO técnico pt-BR, metadados essenciais e sitemap.xml.
import xml.etree.ElementTree as ET
seo_public_pages = [
    ROOT / "index.html",
    ROOT / "apps/assistente/index.html",
    ROOT / "apps/calendario/index.html",
    ROOT / "apps/barema/index.html",
    ROOT / "apps/fluxogramas/index.html",
    ROOT / "apps/tccs/index.html",
    ROOT / "apps/grade/index.html",
    ROOT / "apps/protocolos/index.html",
]
for seo_page in seo_public_pages:
    rel = seo_page.relative_to(ROOT).as_posix()
    text = seo_page.read_text(encoding="utf-8")
    if not re.search(r'<html\b[^>]*\blang=["\']pt-BR["\']', text, re.I):
        errors.append(f"SEO: {rel} sem lang=\"pt-BR\"")
    if not re.search(r'<link\b[^>]*\brel=["\']canonical["\'][^>]*href=["\']https://felipe-juan\.github\.io/hub-arquivos-ifba/', text, re.I):
        errors.append(f"SEO: {rel} sem link canonical absoluto")
    if not re.search(r'<meta\b[^>]*\bname=["\']description["\']', text, re.I):
        errors.append(f"SEO: {rel} sem meta description")
    if not re.search(r'<meta\b[^>]*\bproperty=["\']og:title["\']', text, re.I):
        errors.append(f"SEO: {rel} sem tags Open Graph")
    if not re.search(r'<script\b[^>]*\btype=["\']application/ld\+json["\']', text, re.I):
        errors.append(f"SEO: {rel} sem JSON-LD estruturado")

sitemap_file = ROOT / "sitemap.xml"
if sitemap_file.is_file():
    try:
        tree = ET.parse(sitemap_file)
        locs = [el.text.strip() for el in tree.getroot().findall(".//{http://www.sitemaps.org/schemas/sitemap/0.9}loc") if el.text]
        expected_locs = {
            "https://felipe-juan.github.io/hub-arquivos-ifba/",
            "https://felipe-juan.github.io/hub-arquivos-ifba/apps/assistente/",
            "https://felipe-juan.github.io/hub-arquivos-ifba/apps/barema/",
            "https://felipe-juan.github.io/hub-arquivos-ifba/apps/calendario/",
            "https://felipe-juan.github.io/hub-arquivos-ifba/apps/fluxogramas/",
            "https://felipe-juan.github.io/hub-arquivos-ifba/apps/grade/",
            "https://felipe-juan.github.io/hub-arquivos-ifba/apps/protocolos/",
            "https://felipe-juan.github.io/hub-arquivos-ifba/apps/tccs/",
        }
        missing = sorted(expected_locs - set(locs))
        if missing:
            errors.append(f"sitemap.xml sem URLs esperadas: {', '.join(missing)}")
        forbidden = [u for u in locs if any(x in u for x in ("document-viewer", "offline.html", "/doom"))]
        if forbidden:
            errors.append(f"sitemap.xml contém URLs noindex: {', '.join(forbidden)}")
    except Exception as exc:
        errors.append(f"sitemap.xml inválido: {exc}")

# Integridade referencial do SSOT curricular (data/curriculum.json & data/academic-rules.json) e DAG acíclico.
try:
    rules_path = ROOT / "data/academic-rules.json"
    curr_path = ROOT / "data/curriculum.json"
    if not rules_path.is_file() or not curr_path.is_file():
        errors.append("SSOT ausente: data/academic-rules.json ou data/curriculum.json")
    else:
        rules_ssot = json.loads(rules_path.read_text(encoding="utf-8"))
        curr_ssot = json.loads(curr_path.read_text(encoding="utf-8"))
        if rules_ssot.get("attendance", {}).get("minFrequencyPct") != 75:
            errors.append("SSOT academic-rules: frequência mínima deve ser 75%")
        if rules_ssot.get("enrollment", {}).get("minDisciplines") != 3:
            errors.append("SSOT academic-rules: mínimo de disciplinas (Art. 73) deve ser 3")
        if rules_ssot.get("matrices", {}).get("bsi2024", {}).get("rule60Hours") != 1854:
            errors.append("SSOT academic-rules: regra 60% PPC 2024 deve ser 1854h")
        if rules_ssot.get("matrices", {}).get("bsi2024", {}).get("accHours") != 110:
            errors.append("SSOT academic-rules: ACC PPC 2024 deve ser 110h")
        if rules_ssot.get("matrices", {}).get("bsi2017", {}).get("accHours") != 200:
            errors.append("SSOT academic-rules: ACC PPC 2017 deve ser 200h")

        for mat_id in ("bsi2024", "bsi2017"):
            mat = (curr_ssot.get("matrices") or {}).get(mat_id)
            if not mat or not mat.get("courses"):
                errors.append(f"SSOT curriculum: matriz {mat_id} ausente ou vazia")
                continue
            courses_by_id = {c["id"]: c for c in mat["courses"]}
            if len(courses_by_id) != len(mat["courses"]):
                errors.append(f"SSOT curriculum: IDs duplicados em {mat_id}")
            # Referential integrity of every prereqId
            for c in mat["courses"]:
                for pid in c.get("prereqIds", []):
                    if pid not in courses_by_id:
                        errors.append(f"SSOT curriculum ({mat_id}): pré-requisito inexistente '{pid}' em '{c['id']}'")
            # DFS 3-color cycle detection (0=unvisited, 1=visiting, 2=done)
            color: dict[str, int] = {}
            def has_cycle(nid: str) -> bool:
                color[nid] = 1
                for dep in courses_by_id[nid].get("prereqIds", []):
                    st = color.get(dep, 0)
                    if st == 1:
                        return True
                    if st == 0 and dep in courses_by_id and has_cycle(dep):
                        return True
                color[nid] = 2
                return False
            for cid in courses_by_id:
                if color.get(cid, 0) == 0 and has_cycle(cid):
                    errors.append(f"SSOT curriculum ({mat_id}): ciclo detectado no grafo de pré-requisitos em '{cid}'")
                    break
except Exception as exc:
    errors.append(f"Falha ao validar SSOT curricular: {exc}")

# Integridade das turmas separadas de PE (T3 segunda / T4 quinta) e KB do Assistente.
try:
    acad = json.loads((ROOT / "apps/assistente/offline-academic.json").read_text(encoding="utf-8"))
    pe_offers = {o.get("offerCode"): o for o in acad.get("offerings", []) if o.get("code") == "MATV06"}
    pe_t3 = pe_offers.get("MATV06 - 1288 - T3 - 2027.1")
    pe_t4 = pe_offers.get("MATV06 - 1288 - T4 - 2027.1")
    if not pe_t3 or pe_t3.get("days") != ["segunda-feira"]:
        errors.append("PE T3 (MATV06) deve ocupar exclusivamente segunda-feira em offline-academic.json")
    if not pe_t4 or pe_t4.get("days") != ["quinta-feira"]:
        errors.append("PE T4 (MATV06) deve ocupar exclusivamente quinta-feira em offline-academic.json")
    pe_sched_t3 = [r.get("day") for r in acad.get("scheduleEntries", []) if r.get("offerCode") == "MATV06 - 1288 - T3 - 2027.1"]
    pe_sched_t4 = [r.get("day") for r in acad.get("scheduleEntries", []) if r.get("offerCode") == "MATV06 - 1288 - T4 - 2027.1"]
    if pe_sched_t3 != ["segunda-feira"] or pe_sched_t4 != ["quinta-feira"]:
        errors.append("scheduleEntries de PE T3/T4 divergentes de segunda-feira / quinta-feira")

    # Integridade das ofertas 2027.1 (dias válidos, horários preenchidos e vínculo com matriz canônica).
    valid_days = {"segunda-feira", "terca-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sabado"}
    import unicodedata
    def _norm_course(val: str) -> str:
        s = unicodedata.normalize("NFD", str(val or ""))
        s = "".join(ch for ch in s if unicodedata.category(ch) != "Mn").lower()
        s = re.sub(r"\(\s*t\d+\s*\)", " ", s)
        s = re.sub(r"[^a-z0-9]+", " ", s).strip()
        eq = (globals().get("rules_ssot") or {}).get("canonicalEquivalents", {})
        return eq.get(s, s)

    canonical_course_norms: set[str] = set()
    if globals().get("curr_ssot"):
        for mat_id in ("bsi2024", "bsi2017"):
            for c in ((curr_ssot.get("matrices") or {}).get(mat_id) or {}).get("courses", []):
                canonical_course_norms.add(_norm_course(c.get("name", "")))
    seen_offer_codes: set[str] = set()
    for off in acad.get("offerings", []):
        ocode = str(off.get("offerCode") or "").strip()
        if not ocode or ocode in seen_offer_codes:
            errors.append(f"Oferta 2027.1 com offerCode ausente ou duplicado: {ocode!r}")
        seen_offer_codes.add(ocode)
        days = off.get("days") or ([off.get("day")] if off.get("day") else [])
        norm_days = [re.sub(r"[^a-z-]+", "", "".join(ch for ch in unicodedata.normalize("NFD", str(d)) if unicodedata.category(ch) != "Mn").lower()) for d in days]
        if not norm_days or any(d not in valid_days for d in norm_days):
            errors.append(f"Oferta 2027.1 '{ocode}' com dia inválido: {days!r}")
        if not str(off.get("timeSlots") or off.get("hours") or "").strip():
            errors.append(f"Oferta 2027.1 '{ocode}' sem horário/timeSlots")
        norm_disc = _norm_course(off.get("discipline", ""))
        is_opt = "optativa" in norm_disc or str(off.get("semester") or "").lower().startswith("opt")
        if canonical_course_norms and not is_opt and norm_disc not in canonical_course_norms:
            # Allow known elective / special topics courses not in mandatory list if flagged or containing 'topicos'
            if "topicos" not in norm_disc and "libras" not in norm_disc and "lingua brasileira de sinais" not in norm_disc:
                warnings.append(f"Oferta 2027.1 '{ocode}' ({off.get('discipline')}) sem correspondência exata na matriz canônica")

    faq_guides = acad.get("faqGuides")
    if not isinstance(faq_guides, list) or len(faq_guides) < 26:
        errors.append("Assistant KB: faqGuides ausente ou incompleto")
    else:
        seen_guide_ids: set[str] = set()
        for guide in faq_guides:
            gid = str(guide.get("id") or "").strip()
            if not gid or gid in seen_guide_ids:
                errors.append(f"Assistant KB: id de faqGuide inválido ou duplicado: {gid!r}")
            seen_guide_ids.add(gid)
            if not str(guide.get("title") or "").strip() or not str(guide.get("text") or "").strip():
                errors.append(f"Assistant KB: faqGuide {gid} sem title ou text")
            patterns = guide.get("patterns")
            if not isinstance(patterns, list) or not patterns:
                errors.append(f"Assistant KB: faqGuide {gid} sem patterns válidos")
    cfg_text = (ROOT / "apps/assistente/config.js").read_text(encoding="utf-8")
    if "https://hub-assistente-ifba.felipejuan.workers.dev" not in cfg_text:
        errors.append("apps/assistente/config.js apiBaseUrl foi alterado")
except Exception as exc:
    errors.append(f"Falha ao validar PE/Assistant KB: {exc}")

# Contrato obrigatório do cabeçalho compartilhado (.hub-app-header) em todos os sub-apps.
STANDARD_SUBAPPS = (
    ("apps/fluxogramas/index.html", "teal"),
    ("apps/barema/index.html", "gold"),
    ("apps/grade/index.html", "blue"),
    ("apps/protocolos/index.html", "amber"),
    ("apps/calendario/index.html", "coral"),
    ("apps/tccs/index.html", "sky"),
)
for rel_subapp, expected_tone in STANDARD_SUBAPPS:
    sub_path = ROOT / rel_subapp
    if not sub_path.is_file():
        errors.append(f"Sub-app padrão ausente: {rel_subapp}")
        continue
    sub_html = sub_path.read_text(encoding="utf-8")
    hdr_match = re.search(r'<header\b[^>]*class=["\'][^"\']*\bhub-app-header\b[^"\']*["\'][^>]*>(.*?)</header>', sub_html, re.S | re.I)
    if not hdr_match:
        errors.append(f"{rel_subapp}: cabeçalho compartilhado <header class=\"hub-app-header\"> ausente")
    else:
        hdr_body = hdr_match.group(1)
        if "hub-app-header-main" not in hdr_body:
            errors.append(f"{rel_subapp}: .hub-app-header sem .hub-app-header-main")
        if f'data-icon-tone="{expected_tone}"' not in hdr_body or "<svg" not in hdr_body:
            errors.append(f"{rel_subapp}: .hub-app-header-icon deve declarar data-icon-tone=\"{expected_tone}\" e ícone SVG canônico")
        h1_match = re.search(r"<h1\b([^>]*)>(.*?)</h1>", hdr_body, re.S | re.I)
        if not h1_match or "sr-only" in h1_match.group(1) or "hidden" in h1_match.group(1) or not re.sub(r"<[^>]+>", "", h1_match.group(2)).strip():
            errors.append(f"{rel_subapp}: .hub-app-header deve conter um <h1> visível com título do app")
        if "hub-app-header-sub" not in hdr_body:
            errors.append(f"{rel_subapp}: .hub-app-header sem subtítulo .hub-app-header-sub")
        if "hub-app-header-actions" not in hdr_body:
            errors.append(f"{rel_subapp}: .hub-app-header sem slot .hub-app-header-actions")
        primary_ctas = len(re.findall(r"\b(?:hub-button--primary|primary-btn)\b", hdr_body))
        if primary_ctas > 1:
            errors.append(f"{rel_subapp}: .hub-app-header contém mais de 1 CTA verde primário ({primary_ctas})")
        if re.search(r"IFBA\s*[·\-–]\s*CAMPUS\s+VIT[ÓO]RIA", hdr_body, re.I):
            errors.append(f"{rel_subapp}: .hub-app-header não deve repetir eyebrow institucional")
    if "← HUB" in sub_html or "Voltar ao HUB" in sub_html:
        errors.append(f"{rel_subapp}: botão legado proibido '← HUB' / 'Voltar ao HUB' reintroduzido")

# Ferramenta Média, Final e Faltas na Home também adota .hub-app-header (com <h2> para manter <h1> único na Home).
media_block_match = re.search(r'id=["\']media-final["\'][^>]*>(.*?)<div id=["\']calcPanelMedia["\']', index_text, re.S)
if not media_block_match or "hub-app-header" not in media_block_match.group(1) or "hub-app-header-sub" not in media_block_match.group(1):
    errors.append("index.html (#media-final): deve adotar o cabeçalho compartilhado .hub-app-header")

# Assistente mantém topbar conversacional alinhada aos tokens de .hub-app-header.
assist_html = (ROOT / "apps/assistente/index.html").read_text(encoding="utf-8")
assist_css = (ROOT / "apps/assistente/app.css").read_text(encoding="utf-8")
if "← HUB" in assist_html or "Voltar ao HUB" in assist_html:
    errors.append("apps/assistente/index.html: botão legado proibido '← HUB' reintroduzido")
if 'data-icon-tone="emerald"' not in assist_html or "--app-header-h" not in assist_css:
    errors.append("apps/assistente: topbar do chat deve permanecer alinhada aos tokens de .hub-app-header (--app-header-h e data-icon-tone)")

# Contrato v1.0.0 de primitivos compartilhados SSOT + alinhamento de offline.html e document-viewer.html.
hub_ui_raw = (ROOT / "css/hub-ui.css").read_text(encoding="utf-8")
for primitive in (".hub-app-header", ".hub-toolbar", ".hub-btn", ".hub-button", ".hub-segmented", ".hub-card", ".hub-empty", ".hub-modal"):
    if primitive not in hub_ui_raw:
        errors.append(f"css/hub-ui.css: primitivo compartilhado obrigatório ausente ({primitive})")

for toolbar_app in ("apps/fluxogramas/index.html", "apps/barema/index.html", "apps/grade/index.html", "apps/calendario/index.html"):
    if "hub-toolbar" not in (ROOT / toolbar_app).read_text(encoding="utf-8"):
        errors.append(f"{toolbar_app}: barra superior de controles deve usar o primitivo compartilhado .hub-toolbar")

offline_html = (ROOT / "offline.html").read_text(encoding="utf-8")
if '<header class="hub-app-header">' not in offline_html or "<h1" not in offline_html:
    errors.append("offline.html: deve adotar o cabeçalho compartilhado .hub-app-header com <h1> visível")

viewer_css = (ROOT / "css/document-viewer.css").read_text(encoding="utf-8")
if "--app-header-h" not in viewer_css or '<h1 id="docTitle"' not in viewer_text:
    errors.append("document-viewer.html/css: topbar deve alinhar altura ao token --app-header-h e usar <h1 id=\"docTitle\">")

print(f"Validação concluída: {len(errors)} erro(s), {len(warnings)} aviso(s).")
for message in warnings[:100]:
    print("AVISO:", message)
for message in errors:
    print("ERRO:", message)
sys.exit(1 if errors else 0)
