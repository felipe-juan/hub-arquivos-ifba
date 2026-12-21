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
    variants={source,f'./{source}',f'{source}?v={VERSION}',f'./{source}?v={VERSION}'}
    if html:
        import os
        rel=Path(os.path.relpath(ROOT/source,html.parent)).as_posix()
        variants.update({rel,f'{rel}?v={VERSION}'})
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

def main():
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
    for source in ['js/pdf-runtime.js','js/search-engine.js','js/search-worker.js','js/enhancements.js','js/experience.js','js/sidebar-quick-search.js','js/performance-monitor.js']:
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

    # Rewrite pages to load hashed copies.
    for html in HTML_FILES:
        text=html.read_text(encoding='utf-8')
        for source,built in sorted(files.items(), key=lambda item: -len(item[0])):
            text=replace_ref(text,source,built,html)
        html.write_text(text,encoding='utf-8')

    # Precache exactly the files loaded by the pages and auto-stamp cache revision hash.
    sw=read_text('service-worker.js')
    for source,built in sorted(files.items(), key=lambda item: -len(item[0])): sw=replace_ref(sw,source,built)
    sw_hasher = hashlib.sha256()
    sw_hasher.update(VERSION.encode('utf-8'))
    for source, built in sorted(files.items()):
        sw_hasher.update(f'{source}={built}\n'.encode('utf-8'))
    for extra in ('manifest.webmanifest', 'apps/assistente/offline-academic.json', 'js/offline-runner.js'):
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
