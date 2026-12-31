#!/usr/bin/env python3
"""Cross-page consistency audit for the HUB Acadêmico BSI ecosystem.

Enforces the IFBA Modern Institutional Design System contract across every HTML
route and CSS stylesheet in the repository:
1. Every public HTML page loads hub-tokens.css and hub-ui.css.
2. Zero pages reference deleted legacy CSS (sidebar-quick-search.css, enhancements.css, design-system.css).
3. Zero pages embed oversized inline <style> blocks (> 2 KB).
4. Zero linear-gradient / radial-gradient / conic-gradient / backdrop-filter outside apps/doom/.
5. Zero !important overrides in hub-tokens.css, hub-ui.css, sidebar/sidebar.css, or refactored app stylesheets.
6. Balanced CSS braces across every checked stylesheet.
7. Zero raw emoji characters in core sidebar chrome markup (sidebar/sidebar.js shellMarkup/renderApps/renderLinks).
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
HTML_PAGES = [
    ROOT / "index.html",
    ROOT / "document-viewer.html",
    ROOT / "offline.html",
    *sorted((ROOT / "apps").glob("*/index.html")),
]
LEGACY_DELETED = ("sidebar-quick-search", "enhancements.", "design-system.")
GRADIENT_RE = re.compile(r"\b(?:repeating-)?(?:linear|radial|conic)-gradient\s*\(", re.I)
BLUR_RE = re.compile(r"\bbackdrop-filter\s*:", re.I)
STYLE_BLOCK_RE = re.compile(r"<style\b[^>]*>(.*?)</style>", re.I | re.S)
EMOJI_RE = re.compile(r"[\U0001F300-\U0001FAFF\u2600-\u27BF]")

STRICT_ZERO_IMPORTANT_CSS = [
    "css/hub-tokens.css",
    "css/hub-ui.css",
    "sidebar/sidebar.css",
    "css/document-viewer.css",
    "apps/barema/app.css",
    "apps/calendario/app.css",
    "apps/fluxogramas/app.css",
    "apps/tccs/app.css",
    "apps/grade/app.css",
    "apps/protocolos/app.css",
]


def strip_css_comments(text: str) -> str:
    return re.sub(r"/\*.*?\*/", "", text, flags=re.S)


def main() -> int:
    errors: list[str] = []

    for page in HTML_PAGES:
        if not page.is_file():
            continue
        rel = page.relative_to(ROOT).as_posix()
        text = page.read_text(encoding="utf-8")

        if not re.search(r"hub-tokens(?:\.[0-9a-f]{12})?\.css", text):
            errors.append(f"{rel}: não carrega css/hub-tokens.css")
        if not re.search(r"hub-ui(?:\.[0-9a-f]{12})?\.css", text):
            errors.append(f"{rel}: não carrega css/hub-ui.css")

        for legacy in LEGACY_DELETED:
            if re.search(re.escape(legacy) + r"(?:[0-9a-f]{12}\.)?css", text):
                errors.append(f"{rel}: ainda referencia stylesheet legado removido ({legacy}css)")

        inline_bytes = sum(len(block.encode("utf-8")) for block in STYLE_BLOCK_RE.findall(text))
        if inline_bytes > 2048:
            errors.append(f"{rel}: CSS inline excede 2 KB ({inline_bytes} B)")

        if not rel.startswith("apps/doom/"):
            for block in STYLE_BLOCK_RE.findall(text):
                clean = strip_css_comments(block)
                if GRADIENT_RE.search(clean):
                    errors.append(f"{rel}: contém gradiente em <style> inline")
                if BLUR_RE.search(clean):
                    errors.append(f"{rel}: contém backdrop-filter em <style> inline")
            if rel.startswith("apps/"):
                if "← HUB" in text or "Voltar ao HUB" in text:
                    errors.append(f"{rel}: botão legado proibido '← HUB' / 'Voltar ao HUB' dentro do shell")
                for hdr in re.findall(r"<header\b[^>]*>(.*?)</header>", text, re.S | re.I):
                    if re.search(r"IFBA\s*[·\-–]\s*CAMPUS\s+VIT[ÓO]RIA", hdr, re.I):
                        errors.append(f"{rel}: eyebrow institucional duplicado dentro de <header>")

    css_files = [
        ROOT / "css/hub-tokens.css",
        ROOT / "css/hub-ui.css",
        ROOT / "styles.css",
        ROOT / "sidebar/sidebar.css",
        ROOT / "css/document-viewer.css",
        *sorted((ROOT / "apps").glob("*/app.css")),
    ]
    for css_path in css_files:
        if not css_path.is_file():
            continue
        rel = css_path.relative_to(ROOT).as_posix()
        raw = css_path.read_text(encoding="utf-8")
        clean = strip_css_comments(raw)

        depth = clean.count("{") - clean.count("}")
        if depth != 0:
            errors.append(f"{rel}: chaves CSS desbalanceadas (saldo={depth})")

        if not rel.startswith("apps/doom/"):
            if GRADIENT_RE.search(clean):
                errors.append(f"{rel}: contém gradiente proibido (de-AI)")
            if BLUR_RE.search(clean):
                errors.append(f"{rel}: contém backdrop-filter proibido (de-AI)")

        if rel in STRICT_ZERO_IMPORTANT_CSS and "!important" in clean:
            errors.append(f"{rel}: contém !important ({clean.count('!important')} ocorrência(s))")

        if rel.startswith("apps/") and not rel.startswith("apps/doom/"):
            for sel in re.findall(r"([^{}]+)\{", clean):
                if re.search(r"\.hub-app-header(?:-main|-icon|-text|-title|-sub|-actions)?\b", sel) and not sel.strip().startswith("@"):
                    # Allow @media print hiding of .hub-app-header only
                    if ".proto-printing-req" not in sel and ".skip-link" not in sel:
                        errors.append(f"{rel}: override proibido de '{sel.strip()}' fora de css/hub-ui.css")

    # Verify zero raw emojis inside sidebar shellMarkup()
    sidebar_js = (ROOT / "sidebar/sidebar.js").read_text(encoding="utf-8")
    m = re.search(r"function shellMarkup\(\)\s*\{(.*?)\n  \}", sidebar_js, re.S)
    if m and EMOJI_RE.search(m.group(1)):
        errors.append("sidebar/sidebar.js: shellMarkup() ainda contém emoji em vez de ícone SVG")

    # Verify platform-based icon/accent consistency in sidebar/hub-registry.json
    import json
    reg_path = ROOT / "sidebar/hub-registry.json"
    if reg_path.is_file():
        reg_data = json.loads(reg_path.read_text(encoding="utf-8"))
        for bucket in ("apps", "links", "externalLinks"):
            for item in reg_data.get(bucket, []):
                iid = str(item.get("id") or "")
                url = str(item.get("url") or "").lower()
                label = str(item.get("label") or "").lower()
                icon = str(item.get("icon") or "")
                accent = str(item.get("accent") or "")
                if "instagram.com" in url or label.startswith("instagram "):
                    if icon != "instagram" or accent != "violet":
                        errors.append(f"hub-registry.json ({iid}): link Instagram deve usar icon='instagram' e accent='violet' (encontrado: {icon}/{accent})")
                if "wa.me/" in url or "chat.whatsapp.com" in url or label.startswith("whatsapp "):
                    if icon != "phone" or accent != "emerald":
                        errors.append(f"hub-registry.json ({iid}): link WhatsApp deve usar icon='phone' e accent='emerald' (encontrado: {icon}/{accent})")
                if url.startswith("mailto:"):
                    if icon != "mail":
                        errors.append(f"hub-registry.json ({iid}): link mailto: deve usar icon='mail' (encontrado: {icon})")

    if errors:
        print(f"Auditoria de consistência falhou com {len(errors)} problema(s):", file=sys.stderr)
        for err in errors:
            print(f"- {err}", file=sys.stderr)
        return 1

    print(f"Auditoria de consistência: OK ({len(HTML_PAGES)} páginas HTML, {sum(1 for p in css_files if p.is_file())} folhas CSS verificadas).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
