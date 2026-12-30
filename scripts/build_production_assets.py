#!/usr/bin/env python3
"""Create content-hashed JS/CSS assets and rewrite production HTML references.

Source files remain readable at their original paths. Pages load the hashed copies, so
those copies can safely use Cache-Control: immutable.
"""
from __future__ import annotations
import hashlib, json, re, shutil
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
ROOT_BUILD=ROOT/'assets'/'build'
APP_BUILD=ROOT/'apps'/'build'
MANIFEST=ROOT/'assets'/'build-manifest.json'
VERSION=(ROOT/'VERSION').read_text().strip()

ROOT_LEAVES=[
 'data.js','js/storage.js','js/design-system.js','js/where-data.js',
 'js/home-tools.js','js/home-preview-modal.js','js/home-directory.js',
 'js/enhancements.js','js/experience.js','js/sidebar-quick-search.js',
 'js/pdf-runtime.js','js/search-engine.js','js/performance-monitor.js',
 'css/hub-tokens.css','css/hub-ui.css','css/document-viewer.css','styles.css',
]
APP_LEAVES = [
 'apps/doom/doom.js', 'apps/doom/doom.css',
 'apps/calendario/app.css', 'apps/calendario/data/calendar-data.js',
 'apps/fluxogramas/app.css', 'apps/fluxogramas/data/fluxogramas-data.js',
 'apps/barema/app.css', 'apps/barema/data/barema-data.js',
 'apps/grade/app.css', 'apps/grade/planner-core.js', 'apps/grade/app.js',
 'apps/protocolos/app.css', 'apps/protocolos/app.js',
]
HTML_FILES=[
 ROOT/'index.html', ROOT/'document-viewer.html', ROOT/'offline.html',
 ROOT/'apps/calendario/index.html', ROOT/'apps/fluxogramas/index.html',
 ROOT/'apps/barema/index.html', ROOT/'apps/grade/index.html', ROOT/'apps/protocolos/index.html', ROOT/'apps/doom/index.html',
 ROOT/'apps/assistente/index.html', ROOT/'apps/tccs/index.html',
]

def digest(data:bytes)->str:return hashlib.sha256(data).hexdigest()[:12]
def hashed_name(source:str,data:bytes)->str:
    p=Path(source); stem=p.stem; suffix=p.suffix
    if source.startswith('apps/') and stem in {'app','index'}:
        stem=f'{p.parent.name}-{stem}'
    return f'{stem}.{digest(data)}{suffix}'
def read_text(path:str)->str:return (ROOT/path).read_text(encoding='utf-8')

def restore_previous():
    if not MANIFEST.exists(): return
    try: old=json.loads(MANIFEST.read_text(encoding='utf-8')).get('files',{})
    except Exception:return
    import os
    for path in [*HTML_FILES,ROOT/'service-worker.js']:
        if not path.exists():continue
        text=path.read_text(encoding='utf-8')
        for source,built in sorted(old.items(),key=lambda item:-len(item[1])):
            built_ref=Path(os.path.relpath(ROOT/built,path.parent)).as_posix()
            source_ref=Path(os.path.relpath(ROOT/source,path.parent)).as_posix()
            pattern=re.compile(r"(?<![A-Za-z0-9_/-])"+re.escape(built_ref)+r"(?=$|[?#\"'\s<>)\],;])")
            text=pattern.sub(f"{source_ref}?v={VERSION}",text)
        path.write_text(text,encoding='utf-8')

def write_hashed(source:str,target_dir:Path,content:bytes|None=None)->str:
    data=content if content is not None else (ROOT/source).read_bytes()
    target_dir.mkdir(parents=True,exist_ok=True)
    target=target_dir/hashed_name(source,data)
    target.write_bytes(data)
    return target.relative_to(ROOT).as_posix()

def html_relative(html:Path,built:str)->str:
    import os
    return Path(os.path.relpath(ROOT/built,html.parent)).as_posix()

def replace_ref(text:str,source:str,built:str,html:Path|None=None)->str:
    replacement=html_relative(html,built) if html else built
    if html:
        import os
        rel=Path(os.path.relpath(ROOT/source,html.parent)).as_posix()
        variants={rel,f'{rel}?v={VERSION}'}
        if html.parent==ROOT:
            variants.update({source,f'./{source}',f'{source}?v={VERSION}',f'./{source}?v={VERSION}'})
    else:
        variants={source,f'./{source}',f'{source}?v={VERSION}',f'./{source}?v={VERSION}'}
    for value in sorted(variants,key=len,reverse=True):
        pattern=re.compile(r"(?<![A-Za-z0-9_/-])"+re.escape(value)+r"(?=$|[?#\"'\s<>)\],;])")
        text=pattern.sub(replacement,text)
    return text

SITE_BASE_URL = "https://felipe-juan.github.io/hub-arquivos-ifba/"
SITEMAP_PATH = ROOT / "sitemap.xml"

def deterministic_lastmod() -> str:
    """Return a deterministic ISO YYYY-MM-DD date from tracked repo metadata (CI shallow-clone safe)."""
    candidates: list[str] = []
    academic = ROOT / "apps/assistente/offline-academic.json"
    if academic.is_file():
        try:
            raw = json.loads(academic.read_text(encoding="utf-8")).get("updatedAt", "")
            if re.fullmatch(r"\d{4}-\d{2}-\d{2}", str(raw)):
                candidates.append(str(raw))
        except Exception:
            pass
    for meta_path in sorted((ROOT / "apps").glob("*/data/source-metadata.json")):
        try:
            data = json.loads(meta_path.read_text(encoding="utf-8"))
            for key in ("updatedAt", "reviewedDate", "collectedDate", "verifiedAt"):
                val = str(data.get(key, ""))
                if re.fullmatch(r"\d{4}-\d{2}-\d{2}", val):
                    candidates.append(val)
        except Exception:
            pass
    return max(candidates) if candidates else "2026-12-20"

def generate_sitemap() -> list[str]:
    """Generate sitemap.xml for indexable public pages (excluding noindex utility/easter-egg pages)."""
    lastmod = deterministic_lastmod()
    candidates = [ROOT / "index.html", *sorted((ROOT / "apps").glob("*/index.html"))]
    urls: list[tuple[str, str, str]] = []
    for page in candidates:
        if not page.is_file():
            continue
        html = page.read_text(encoding="utf-8")
        robots_match = re.search(r'<meta\s+name=["\']robots["\']\s+content=["\']([^"\']+)["\']', html, re.I)
        if robots_match and "noindex" in robots_match.group(1).lower():
            continue
        canonical_match = re.search(r'<link\s+rel=["\']canonical["\']\s+href=["\']([^"\']+)["\']', html, re.I)
        if canonical_match:
            loc = canonical_match.group(1).strip()
        elif page == ROOT / "index.html":
            loc = SITE_BASE_URL
        else:
            rel_dir = page.parent.relative_to(ROOT).as_posix().strip("/")
            loc = f"{SITE_BASE_URL}{rel_dir}/"
        priority = "1.0" if loc == SITE_BASE_URL else "0.8"
        changefreq = "weekly" if loc == SITE_BASE_URL else "monthly"
        urls.append((loc, changefreq, priority))

    lines = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ]
    for loc, changefreq, priority in urls:
        lines.extend([
            "  <url>",
            f"    <loc>{loc}</loc>",
            f"    <lastmod>{lastmod}</lastmod>",
            f"    <changefreq>{changefreq}</changefreq>",
            f"    <priority>{priority}</priority>",
            "  </url>",
        ])
    lines.append("</urlset>")
    SITEMAP_PATH.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return [loc for loc, _, _ in urls]

def load_valid_icon_and_accent_keys() -> tuple[set[str], set[str]]:
    ds = (ROOT / "js" / "design-system.js").read_text(encoding="utf-8")
    m = re.search(r"const SVG_PATHS\s*=\s*Object\.freeze\(\{(.*?)\}\);", ds, re.S)
    if not m:
        raise RuntimeError("SVG_PATHS não encontrado em js/design-system.js")
    icons = set(re.findall(r"\b([A-Za-z][A-Za-z0-9_]*)\s*:\s*['\"]<", m.group(1)))
    tokens_css = (ROOT / "css" / "hub-tokens.css").read_text(encoding="utf-8")
    accents = {
        name for name in re.findall(r"--icon-([a-z0-9-]+)\s*:", tokens_css)
        if not name.endswith("-bg")
    }
    return icons, accents


def sync_hub_registry() -> dict:
    """Validate sidebar/hub-registry.json and deterministically sync derived targets."""
    reg_path = ROOT / "sidebar" / "hub-registry.json"
    registry = json.loads(reg_path.read_text(encoding="utf-8"))
    valid_icons, valid_accents = load_valid_icon_and_accent_keys()

    apps = registry.get("apps", [])
    links = registry.get("links", [])
    external_links = registry.get("externalLinks", [])
    apps_by_id = {item.get("id"): item for item in apps if item.get("id")}
    seen_ids: set[str] = set()

    for bucket_name, items in (("apps", apps), ("links", links), ("externalLinks", external_links)):
        seen_orders: set[int] = set()
        for item in items:
            iid = str(item.get("id") or "").strip()
            if not iid:
                raise RuntimeError(f"Registro inválido ({bucket_name}): item sem id")
            if iid in seen_ids:
                raise RuntimeError(f"Registro inválido: id duplicado '{iid}'")
            seen_ids.add(iid)
            for req in ("label", "shortLabel", "url", "kind", "subtitle", "badge", "category", "group", "icon", "accent"):
                if not str(item.get(req) or "").strip():
                    raise RuntimeError(f"Registro inválido ({iid}): campo obrigatório ausente '{req}'")
            if item["kind"] not in {"internal", "external"}:
                raise RuntimeError(f"Registro inválido ({iid}): kind inválido '{item['kind']}'")
            for flag in ("showInSidebar", "showInLinks", "showInFerramentas"):
                if not isinstance(item.get(flag), bool):
                    raise RuntimeError(f"Registro inválido ({iid}): campo '{flag}' deve ser booleano")
            order = item.get("order")
            if not isinstance(order, int) or order < 1 or order in seen_orders:
                raise RuntimeError(f"Registro inválido ({iid}): campo 'order' inválido ou duplicado ({order!r})")
            seen_orders.add(order)
            if not isinstance(item.get("keywords"), list) or not isinstance(item.get("aliases"), list):
                raise RuntimeError(f"Registro inválido ({iid}): 'keywords' e 'aliases' devem ser listas")
            if item["icon"] not in valid_icons:
                raise RuntimeError(f"Registro inválido ({iid}): ícone desconhecido '{item['icon']}'")
            if item["accent"] not in valid_accents:
                raise RuntimeError(f"Registro inválido ({iid}): accent desconhecido '{item['accent']}'")
            ref_app_id = item.get("appId")
            if ref_app_id:
                if ref_app_id not in apps_by_id:
                    raise RuntimeError(f"Registro inválido ({iid}): appId inexistente '{ref_app_id}'")
                ref_app = apps_by_id[ref_app_id]
                if item["icon"] != ref_app["icon"] or item["accent"] != ref_app["accent"] or item["kind"] != ref_app["kind"]:
                    raise RuntimeError(f"Registro inválido ({iid}): icon/accent/kind divergem do app '{ref_app_id}'")

    # 1. Exact mirror to sidebar/apps-registry.json
    serialized = json.dumps(registry, ensure_ascii=False, indent=2) + "\n"
    (ROOT / "sidebar" / "apps-registry.json").write_text(serialized, encoding="utf-8")

    # 2. Ultra-compact fallback inside sidebar/sidebar.js (only pre-fetch essentials)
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

    def compact_entry(item: dict, *, keep_id: bool = True, keep_icon: bool = True) -> dict:
        out = {}
        if keep_id:
            out["id"] = item["id"]
        out["title"] = item["label"]
        out["url"] = item["url"]
        if keep_icon:
            out["icon"] = item["icon"]
            if item["accent"] != default_icon_tones.get(item["icon"], "emerald"):
                out["accent"] = item["accent"]
        if item.get("showInSidebar") is False:
            out["showInSidebar"] = False
        return out

    fallback = {
        "apps": [compact_entry(a, keep_id=True, keep_icon=True) for a in apps],
        "links": [],
        "externalLinks": [compact_entry(e, keep_id=True, keep_icon=True) for e in external_links],
    }
    sb_path = ROOT / "sidebar" / "sidebar.js"
    sb_text = sb_path.read_text(encoding="utf-8")
    start_marker = "    /* HUB REGISTRY FALLBACK START */"
    end_marker = "    /* HUB REGISTRY FALLBACK END */"
    if start_marker in sb_text and end_marker in sb_text:
        before, rest = sb_text.split(start_marker, 1)
        _, after = rest.split(end_marker, 1)
        compact_json = json.dumps(fallback, ensure_ascii=False, separators=(",", ":"))
        sb_path.write_text(f"{before}{start_marker}\n    {compact_json}\n{end_marker}{after}", encoding="utf-8")

    # 3. Sync lean canonical projection of apps & usefulLinks into data.js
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

    data_path = ROOT / "data.js"
    raw_data = data_path.read_text(encoding="utf-8").strip()
    prefix = "window.HUB_DATA = "
    if not raw_data.startswith(prefix) or not raw_data.endswith(";"):
        raise RuntimeError("Formato inesperado em data.js")
    hub_data = json.loads(raw_data[len(prefix):-1])
    hub_data["apps"] = [project_for_data(a, is_app=True) for a in sorted(apps, key=lambda x: x["order"])]
    hub_data["usefulLinks"] = [project_for_data(l, is_app=False) for l in sorted(links, key=lambda x: x["order"])]
    data_path.write_text(prefix + json.dumps(hub_data, ensure_ascii=False, separators=(",", ":")) + ";\n", encoding="utf-8")
    return registry


def short_hash(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()[:8]


def sync_academic_rules_js() -> None:
    rules_path = ROOT / "data" / "academic-rules.json"
    if not rules_path.is_file():
        return
    rules = json.loads(rules_path.read_text(encoding="utf-8"))
    js_out = (
        "/* Generated from data/academic-rules.json — do not edit directly */\n"
        "(function(r,d){if(typeof module==='object'&&module.exports)module.exports=d;if(r)r.HUB_ACADEMIC_RULES=d;})"
        f"(typeof globalThis!=='undefined'?globalThis:this,Object.freeze({json.dumps(rules, ensure_ascii=False, separators=(',', ':'))}));\n"
    )
    (ROOT / "js" / "academic-rules.js").write_text(js_out, encoding="utf-8")


def inject_html_partials(all_html: list[Path]) -> None:
    tpl_path = ROOT / "partials" / "head-icons-theme.html"
    if not tpl_path.is_file():
        return
    tpl = tpl_path.read_text(encoding="utf-8").rstrip("\n")
    ver_str = VERSION
    acad_path = ROOT / "apps" / "assistente" / "offline-academic.json"
    sync_date = ""
    if acad_path.is_file():
        try:
            raw_date = str(json.loads(acad_path.read_text(encoding="utf-8")).get("updatedAt") or "")
            if re.match(r"^\d{4}-\d{2}-\d{2}$", raw_date):
                _, mm, dd = raw_date.split("-")
                sync_date = f"{dd}/{mm}"
        except Exception:
            sync_date = ""
    tokens = {
        "MANIFEST_V": short_hash(ROOT / "manifest.webmanifest"),
        "FAVICON_SVG_V": short_hash(ROOT / "favicon.svg"),
        "FAVICON_ICO_V": short_hash(ROOT / "favicon.ico"),
        "APPLE_ICON_V": short_hash(ROOT / "assets" / "apple-touch-icon.png"),
        "DATA_VERSION": f"{ver_str}-{short_hash(acad_path)}",
        "SYNC_DATE": sync_date or "atual",
    }
    start_tag = "<!-- HUB_PARTIAL:HEAD_ICONS_THEME -->"
    end_tag = "<!-- /HUB_PARTIAL:HEAD_ICONS_THEME -->"
    block_re = re.compile(re.escape(start_tag) + r"[\s\S]*?" + re.escape(end_tag))
    for html in all_html:
        if not html.is_file():
            continue
        text = html.read_text(encoding="utf-8")
        if start_tag not in text or end_tag not in text:
            continue
        depth = len(html.relative_to(ROOT).parents) - 1
        root_prefix = "../" * depth
        rendered = tpl.replace("{{ROOT}}", root_prefix)
        for k, v in tokens.items():
            rendered = rendered.replace("{{" + k + "}}", v)
        replacement = f"{start_tag}\n{rendered}\n  {end_tag}"
        updated = block_re.sub(lambda _: replacement, text, count=1)
        if updated != text:
            html.write_text(updated, encoding="utf-8")


STABLE_VERSIONED_ASSETS = ['js/meu-bsi.js', 'js/academic-rules.js', 'js/offline-runner.js', 'js/qr-mini.js', 'js/report-modal.js', 'apps/assistente/assistant-core.js']


def stamp_local_asset_hashes(text: str, html: Path) -> str:
    import os
    dynamic_sidebar = [
        p.relative_to(ROOT).as_posix()
        for p in sorted((ROOT / "sidebar").iterdir())
        if p.is_file() and p.suffix in {".js", ".css"}
    ]
    for rel_asset in [*STABLE_VERSIONED_ASSETS, *dynamic_sidebar]:
        asset_path = ROOT / rel_asset
        if not asset_path.is_file():
            continue
        rel = Path(os.path.relpath(asset_path, html.parent)).as_posix()
        h = short_hash(asset_path)
        pat = re.compile(r'((?:src|href)=["\'])' + re.escape(rel) + r'(?:\?v=[0-9a-fA-F.-]+)?(?=["\'])')
        text = pat.sub(lambda m, target=f"{rel}?v={h}": m.group(1) + target, text)
    return text


def sync_canonical_version() -> None:
    """Propagate canonical VERSION (SSOT) deterministically across all repo surfaces."""
    def patch_text(rel_path: str, pattern: str, replacement: str) -> None:
        p = ROOT / rel_path
        if not p.is_file():
            return
        orig = p.read_text(encoding="utf-8")
        updated = re.sub(pattern, replacement, orig)
        if updated != orig:
            p.write_text(updated, encoding="utf-8")

    def patch_json_key(rel_path: str, key: str, insert_after: str | None = None) -> None:
        p = ROOT / rel_path
        if not p.is_file():
            return
        orig = p.read_text(encoding="utf-8")
        data = json.loads(orig)
        if data.get(key) == VERSION:
            return
        if insert_after and key not in data:
            rebuilt = {}
            for k, v in data.items():
                rebuilt[k] = v
                if k == insert_after:
                    rebuilt[key] = VERSION
            if key not in rebuilt:
                rebuilt[key] = VERSION
            data = rebuilt
        else:
            data[key] = VERSION
        p.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    patch_json_key("package.json", "version", insert_after="name")
    patch_json_key("performance-budget.json", "version")
    patch_json_key("sidebar/hub-registry.json", "hubVersion")
    patch_json_key("sidebar/apps-registry.json", "hubVersion")
    patch_json_key("scripts/hub-assistente-release.json", "hub")

    patch_text("index.html", r"HUB SI · v\d+\.\d+\.\d+ ·", f"HUB SI · v{VERSION} ·")
    patch_text("js/design-system.js", r'const HUB_VERSION = "\d+\.\d+\.\d+";', f'const HUB_VERSION = "{VERSION}";')
    patch_text("js/performance-monitor.js", r'version: "\d+\.\d+\.\d+",', f'version: "{VERSION}",')
    patch_text("js/search-worker.js", r'importScripts\("search-engine\.js\?v=\d+\.\d+\.\d+"\);', f'importScripts("search-engine.js?v={VERSION}");')
    patch_text("app.js", r'((?:js/[a-z0-9_-]+\.js)\?v=)\d+\.\d+\.\d+', rf'\g<1>{VERSION}')
    patch_text("apps/assistente/README.md", r"HUB v\d+\.\d+\.\d+", f"HUB v{VERSION}")


def main():
    sync_canonical_version()
    sync_academic_rules_js()
    sync_hub_registry()
    all_html = list(HTML_FILES)
    inject_html_partials(all_html)
    restore_previous()
    shutil.rmtree(ROOT_BUILD,ignore_errors=True);shutil.rmtree(APP_BUILD,ignore_errors=True)
    files={}
    for source in ROOT_LEAVES:files[source]=write_hashed(source,ROOT_BUILD)
    for source in APP_LEAVES:files[source]=write_hashed(source,APP_BUILD)

    # Worker must import the hashed engine from the same build directory.
    worker_source=read_text('js/search-worker.js')
    worker_source=re.sub(r'importScripts\(["\']search-engine\.js(?:\?v=[^"\']+)?["\']\)',f'importScripts("{Path(files["js/search-engine.js"]).name}")',worker_source)
    files['js/search-worker.js']=write_hashed('js/search-worker.js',ROOT_BUILD,worker_source.encode())

    # The hashed app copy points to hashed lazy modules and Worker.
    app_source=read_text('app.js')
    for source in ['js/pdf-runtime.js','js/search-engine.js','js/search-worker.js','js/where-data.js','js/home-tools.js','js/home-preview-modal.js','js/home-directory.js','js/enhancements.js','js/experience.js','js/sidebar-quick-search.js','js/performance-monitor.js']:
        app_source=replace_ref(app_source,source,files[source])
    # Dynamic imports are resolved relative to the hashed app file inside
    # assets/build/, not relative to index.html. Keep lazy modules beside it.
    for source in ['js/pdf-runtime.js','js/search-engine.js']:
        built=files[source]
        filename=Path(built).name
        app_source=re.sub(
            r'import\(\s*(["\'`])(?:\./)?' + re.escape(built) + r'(?:\?[^"\'`]*)?\1\s*\)',
            lambda m, fn=filename: f'import({m.group(1)}./{fn}{m.group(1)})',
            app_source,
        )
    files['app.js']=write_hashed('app.js',ROOT_BUILD,app_source.encode())

    # Rewrite pages to load hashed copies and deterministic ?v=<sha256> on unhashed local assets.
    for html in HTML_FILES:
        text=html.read_text(encoding='utf-8')
        for source,built in sorted(files.items(), key=lambda item: -len(item[0])):
            text=replace_ref(text,source,built,html)
        text = stamp_local_asset_hashes(text, html)
        html.write_text(text,encoding='utf-8')

    # Precache exactly the files loaded by the pages and auto-stamp cache revision hash.
    sw=read_text('service-worker.js')
    for source,built in sorted(files.items(), key=lambda item: -len(item[0])): sw=replace_ref(sw,source,built)
    sw_hasher = hashlib.sha256()
    sw_hasher.update(VERSION.encode('utf-8'))
    for source, built in sorted(files.items()):
        sw_hasher.update(f'{source}={built}\n'.encode('utf-8'))
    extra_sw_inputs = [
        'manifest.webmanifest',
        'apps/assistente/offline-academic.json',
        'js/offline-runner.js',
        'js/meu-bsi.js',
        'js/academic-rules.js',
        'js/qr-mini.js',
        'js/report-modal.js',
        'assets/pixel-mode.css',
        'assets/pixel-mode-fx.js',
        *[p.relative_to(ROOT).as_posix() for p in sorted((ROOT / "sidebar").iterdir()) if p.is_file() and p.suffix in {".js", ".css"}],
    ]
    for extra in extra_sw_inputs:
        p = ROOT / extra
        if p.is_file():
            sw_hasher.update(p.read_bytes())
    sw_stamp = f'hub-ifba-v{VERSION}-{sw_hasher.hexdigest()[:8]}'
    sw = re.sub(r'const VERSION = "hub-ifba-v[^"]+";', f'const VERSION = "{sw_stamp}";', sw, count=1)
    (ROOT/'service-worker.js').write_text(sw,encoding='utf-8')

    payload={'version':VERSION,'generatedBy':'scripts/build_production_assets.py','files':dict(sorted(files.items()))}
    MANIFEST.write_text(json.dumps(payload,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    sitemap_urls = generate_sitemap()
    print(f'Generated {len(files)} content-hashed assets.')
    print(f'Manifest: {MANIFEST.relative_to(ROOT)}')
    print(f'Sitemap: {SITEMAP_PATH.relative_to(ROOT)} ({len(sitemap_urls)} URLs)')

if __name__=='__main__':main()
