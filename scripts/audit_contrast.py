#!/usr/bin/env python3
"""Automated WCAG 2.1 contrast audit across HUB tokens, components, and all sub-apps (Dark + Light)."""
from __future__ import annotations

import math
import re
import sys
from pathlib import Path
import tinycss2

ROOT = Path(__file__).resolve().parent.parent

NAMED_COLORS = {
    "white": (255, 255, 255, 1.0),
    "black": (0, 0, 0, 1.0),
    "transparent": (0, 0, 0, 0.0),
    "red": (255, 0, 0, 1.0),
    "green": (0, 128, 0, 1.0),
    "blue": (0, 0, 255, 1.0),
}

RGBA = tuple[float, float, float, float]


def parse_hex(s: str) -> RGBA | None:
    s = s.strip().lstrip("#")
    if len(s) == 3:
        r, g, b = (int(c * 2, 16) for c in s)
        return (r, g, b, 1.0)
    if len(s) == 4:
        r, g, b, a = (int(c * 2, 16) for c in s)
        return (r, g, b, a / 255.0)
    if len(s) == 6:
        return (int(s[0:2], 16), int(s[2:4], 16), int(s[4:6], 16), 1.0)
    if len(s) == 8:
        return (int(s[0:2], 16), int(s[2:4], 16), int(s[4:6], 16), int(s[6:8], 16) / 255.0)
    return None


def composite(fg: RGBA, bg: RGBA) -> RGBA:
    af = fg[3]
    ab = bg[3]
    out_a = af + ab * (1.0 - af)
    if out_a <= 0:
        return (0.0, 0.0, 0.0, 0.0)
    r = (fg[0] * af + bg[0] * ab * (1.0 - af)) / out_a
    g = (fg[1] * af + bg[1] * ab * (1.0 - af)) / out_a
    b = (fg[2] * af + bg[2] * ab * (1.0 - af)) / out_a
    return (r, g, b, out_a)


def rel_lum(c: RGBA) -> float:
    def ch(v: float) -> float:
        x = max(0.0, min(1.0, v / 255.0))
        return x / 12.92 if x <= 0.03928 else ((x + 0.055) / 1.055) ** 2.4
    return 0.2126 * ch(c[0]) + 0.7152 * ch(c[1]) + 0.0722 * ch(c[2])


def contrast_ratio(fg: RGBA, bg: RGBA, opacity: float = 1.0) -> float:
    bg_opaque = composite(bg, (255, 255, 255, 1.0)) if bg[3] < 1.0 else bg
    fg_eff = (fg[0], fg[1], fg[2], fg[3] * opacity)
    fg_comp = composite(fg_eff, bg_opaque)
    l1 = rel_lum(fg_comp)
    l2 = rel_lum(bg_opaque)
    hi, lo = (l1, l2) if l1 >= l2 else (l2, l1)
    return (hi + 0.05) / (lo + 0.05)


def fmt_hex(c: RGBA) -> str:
    r, g, b = int(round(c[0])), int(round(c[1])), int(round(c[2]))
    if c[3] < 0.999:
        return f"rgba({r},{g},{b},{c[3]:.2f})"
    return f"#{r:02x}{g:02x}{b:02x}"


def split_top_level_commas(s: str) -> list[str]:
    parts, buf, depth = [], [], 0
    for ch in s:
        if ch == "(":
            depth += 1
            buf.append(ch)
        elif ch == ")":
            depth = max(0, depth - 1)
            buf.append(ch)
        elif ch == "," and depth == 0:
            parts.append("".join(buf).strip())
            buf = []
        else:
            buf.append(ch)
    if buf:
        parts.append("".join(buf).strip())
    return parts


def resolve_color(expr: str, vars_map: dict[str, str], depth: int = 0) -> RGBA | None:
    if depth > 14 or not expr:
        return None
    s = expr.strip()
    if "!important" in s:
        s = s.replace("!important", "").strip()
    low = s.lower()
    if low in NAMED_COLORS:
        return NAMED_COLORS[low]
    if low in ("inherit", "initial", "unset", "currentcolor", "none"):
        return None
    if low.startswith("#"):
        return parse_hex(low)

    # var(--name, fallback)
    if low.startswith("var(") and s.endswith(")"):
        inner = s[4:-1].strip()
        parts = split_top_level_commas(inner)
        var_name = parts[0].strip()
        fallback = ",".join(parts[1:]).strip() if len(parts) > 1 else ""
        val = vars_map.get(var_name)
        if val:
            res = resolve_color(val, vars_map, depth + 1)
            if res is not None:
                return res
        if fallback:
            return resolve_color(fallback, vars_map, depth + 1)
        return None

    # rgb() / rgba()
    m = re.match(r"^rgba?\((.+)\)$", s, re.I)
    if m:
        inner = m.group(1).strip()
        # Handle space/slash or comma syntax
        if "/" in inner:
            left, alpha_s = inner.split("/", 1)
            nums = [x for x in re.split(r"[\s,]+", left.strip()) if x]
            alpha_s = alpha_s.strip()
            a = float(alpha_s.rstrip("%")) / 100.0 if alpha_s.endswith("%") else float(alpha_s)
        else:
            nums = [x.strip() for x in inner.split(",") if x.strip()]
            a = 1.0
            if len(nums) == 4:
                alpha_s = nums[3]
                a = float(alpha_s.rstrip("%")) / 100.0 if alpha_s.endswith("%") else float(alpha_s)
                nums = nums[:3]
        if len(nums) == 3:
            rgb = []
            for n in nums:
                if n.endswith("%"):
                    rgb.append(float(n[:-1]) * 2.55)
                else:
                    rgb.append(float(n))
            return (rgb[0], rgb[1], rgb[2], max(0.0, min(1.0, a)))

    # color-mix(in srgb, C1 P1%, C2 P2%)
    m = re.match(r"^color-mix\(\s*in\s+srgb\s*,(.+)\)$", s, re.I)
    if m:
        parts = split_top_level_commas(m.group(1))
        if len(parts) == 2:
            def parse_mix_part(p: str) -> tuple[RGBA | None, float | None]:
                pm = re.search(r"\s+(\d+(?:\.\d+)?)%\s*$", p)
                pct = float(pm.group(1)) / 100.0 if pm else None
                c_str = p[:pm.start()].strip() if pm else p.strip()
                return resolve_color(c_str, vars_map, depth + 1), pct

            c1, p1 = parse_mix_part(parts[0])
            c2, p2 = parse_mix_part(parts[1])
            if c1 is not None and c2 is not None:
                if p1 is None and p2 is None:
                    p1 = p2 = 0.5
                elif p1 is None:
                    p1 = max(0.0, 1.0 - p2)
                elif p2 is None:
                    p2 = max(0.0, 1.0 - p1)
                total = p1 + p2
                if total <= 0:
                    return None
                w1, w2 = p1 / total, p2 / total
                # Premultiplied alpha sRGB mixing per CSS Color 5
                a = c1[3] * w1 + c2[3] * w2
                if a <= 0:
                    return (0.0, 0.0, 0.0, 0.0)
                r = (c1[0] * c1[3] * w1 + c2[0] * c2[3] * w2) / a
                g = (c1[1] * c1[3] * w1 + c2[1] * c2[3] * w2) / a
                b = (c1[2] * c1[3] * w1 + c2[2] * c2[3] * w2) / a
                return (r, g, b, a)
    return None


def parse_declarations(content_tokens) -> dict[str, str]:
    out: dict[str, str] = {}
    for node in tinycss2.parse_declaration_list(content_tokens, skip_comments=True, skip_whitespace=True):
        if node.type == "declaration":
            val = tinycss2.serialize(node.value).strip()
            if node.important:
                val += " !important"
            out[node.name] = val
    return out


def extract_rules(css_path: Path) -> list[tuple[str, dict[str, str], str]]:
    """Returns [(selector, decls, source_file)] in source order (top-level only; skips @media print/@keyframes)."""
    text = css_path.read_text(encoding="utf-8")
    rules_raw = tinycss2.parse_stylesheet(text, skip_comments=True, skip_whitespace=True)
    out: list[tuple[str, dict[str, str], str]] = []
    rel = str(css_path.relative_to(ROOT))

    def walk(nodes):
        for r in nodes:
            if r.type == "qualified-rule":
                sel_str = tinycss2.serialize(r.prelude).strip()
                decls = parse_declarations(r.content)
                for sel in split_top_level_commas(sel_str):
                    if sel:
                        out.append((sel.strip(), decls, rel))
            elif r.type == "at-rule":
                # Skip print/keyframes/narrow mobile overrides so we audit desktop baseline cleanly
                if r.lower_at_keyword in ("media", "supports"):
                    prelude = tinycss2.serialize(r.prelude).strip().lower()
                    if "print" in prelude or "max-width" in prelude or "prefers-reduced" in prelude:
                        continue
                    if r.content:
                        walk(tinycss2.parse_rule_list(r.content, skip_comments=True, skip_whitespace=True))

    walk(rules_raw)
    return out


def collect_theme_vars(rules: list[tuple[str, dict[str, str], str]], theme: str) -> dict[str, str]:
    vars_map: dict[str, str] = {}
    for sel, decls, _ in rules:
        is_root = sel == ":root"
        is_light = sel in ('html[data-theme="light"]', '[data-theme="light"]', 'html[data-theme=light]')
        if is_root or (theme == "light" and is_light):
            for k, v in decls.items():
                if k.startswith("--"):
                    vars_map[k] = v.replace("!important", "").strip()
    return vars_map


def selector_specificity(sel: str) -> tuple[int, int, int]:
    """Approximate CSS selector specificity supporting :where() (0) and :not(...)."""
    s = re.sub(r":where\([^)]*\)", "", sel)
    ids = len(re.findall(r"#[a-zA-Z_-][\w-]*", s))
    classes = len(re.findall(r"\.[a-zA-Z_-][\w-]*", s))
    attrs = len(re.findall(r"\[[^\]]+\]", s))
    pseudos = len(re.findall(r"(?<!:):[a-zA-Z-]+", s)) - len(re.findall(r":not\(", s))
    # Count element tags outside [] and :...()
    cleaned = re.sub(r"\[[^\]]+\]", "", s)
    cleaned = re.sub(r":[a-zA-Z-]+(?:\([^)]*\))?", "", cleaned)
    cleaned = re.sub(r"[#.][a-zA-Z_-][\w-]*", "", cleaned)
    tags = len(re.findall(r"\b[a-zA-Z][a-zA-Z0-9-]*\b", cleaned))
    return (ids, max(0, classes + attrs + pseudos), tags)


def match_simple_part(part: str, el: dict, theme: str) -> bool:
    """Match a compound selector (like a.attachment-primary-btn:visited or html[data-theme="light"]) against a virtual element."""
    p = part.strip()
    if not p:
        return False
    # Unwrap :where(...)
    p = re.sub(r":where\(([^)]+)\)", r"\1", p)

    # Check :not(...)
    for neg in re.findall(r":not\(([^)]+)\)", p):
        neg = neg.strip()
        if neg == "[class]":
            if el.get("classes"):
                return False
        elif neg.startswith("."):
            if neg[1:] in el.get("classes", set()):
                return False
        elif neg.startswith("[") and neg.endswith("]"):
            inner = neg[1:-1]
            if "=" in inner:
                k, v = inner.split("=", 1)
                if el.get("attrs", {}).get(k.strip()) == v.strip().strip("\"'"):
                    return False
            elif inner in el.get("attrs", {}):
                return False
    p_no_not = re.sub(r":not\([^)]*\)", "", p)

    # Pseudo-elements & states
    if "::placeholder" in p_no_not:
        if not el.get("is_placeholder"):
            return False
        p_no_not = p_no_not.replace("::placeholder", "")
    elif el.get("is_placeholder"):
        return False

    if "::before" in p_no_not or "::after" in p_no_not or "::-" in p_no_not:
        return False

    states = set(el.get("states", set()))
    for pseudo in re.findall(r":([a-zA-Z-]+)", p_no_not):
        if pseudo in ("hover", "focus", "focus-visible", "active", "visited", "link", "disabled", "checked", "open"):
            if pseudo == "link":
                if el.get("tag") != "a":
                    return False
            elif pseudo not in states:
                return False
        elif pseudo in ("first-child", "last-child", "empty", "root", "nth-child", "has"):
            return False
    p_clean = re.sub(r":[a-zA-Z-]+(?:\([^)]*\))?", "", p_no_not)

    # Attributes
    for attr in re.findall(r"\[([^\]]+)\]", p_clean):
        if "=" in attr:
            k, v = attr.split("=", 1)
            k = k.strip()
            v = v.strip().strip("\"'")
            if k == "data-theme":
                if theme != v or el.get("tag") != "html":
                    return False
            else:
                if el.get("attrs", {}).get(k) != v:
                    return False
        else:
            if attr.strip() not in el.get("attrs", {}):
                return False
    p_clean = re.sub(r"\[[^\]]+\]", "", p_clean)

    # IDs
    for id_name in re.findall(r"#([a-zA-Z_-][\w-]*)", p_clean):
        if el.get("id") != id_name:
            return False
    p_clean = re.sub(r"#[a-zA-Z_-][\w-]*", "", p_clean)

    # Classes
    for cls in re.findall(r"\.([a-zA-Z_-][\w-]*)", p_clean):
        if cls not in el.get("classes", set()):
            return False
    p_clean = re.sub(r"\.[a-zA-Z_-][\w-]*", "", p_clean)

    tag = p_clean.strip()
    if tag and tag != "*":
        if el.get("tag") != tag:
            return False
    return True


def matches_chain(selector: str, chain: list[dict], theme: str) -> bool:
    """Match a descendant/child CSS selector against an ancestor->target chain."""
    # Reject sibling combinators (+, ~) for simplicity
    if "+" in selector or "~" in selector:
        return False
    # Tokenize into parts and combinators (' ' or '>')
    tokens = re.split(r"\s*(>)\s*|\s+", selector.strip())
    tokens = [t for t in tokens if t]
    if not tokens:
        return False

    # Right-to-left match
    idx_el = len(chain) - 1
    if not match_simple_part(tokens[-1], chain[idx_el], theme):
        return False
    t = len(tokens) - 2
    while t >= 0:
        if tokens[t] == ">":
            t -= 1
            idx_el -= 1
            if idx_el < 0 or t < 0 or not match_simple_part(tokens[t], chain[idx_el], theme):
                return False
            t -= 1
        else:
            # Descendant: find any ancestor matching tokens[t]
            found = False
            idx_el -= 1
            while idx_el >= 0:
                if match_simple_part(tokens[t], chain[idx_el], theme):
                    found = True
                    break
                idx_el -= 1
            if not found:
                return False
            t -= 1
    return True


def compute_styles(rules, chain: list[dict], theme: str, vars_map: dict[str, str]) -> dict[str, str]:
    matched: list[tuple[tuple[int, int, int, int, int], str, str]] = []
    # Also collect local custom properties on the element
    local_vars = dict(vars_map)
    for order, (sel, decls, _) in enumerate(rules):
        if matches_chain(sel, chain, theme):
            spec = selector_specificity(sel)
            for k, v in decls.items():
                imp = 1 if "!important" in v else 0
                clean_v = v.replace("!important", "").strip()
                matched.append(((imp, spec[0], spec[1], spec[2], order), k, clean_v))
    matched.sort(key=lambda x: x[0])
    props: dict[str, str] = {}
    for _, k, v in matched:
        if k.startswith("--"):
            local_vars[k] = v
        else:
            props[k] = v
    props["_vars"] = local_vars
    return props


def bg_from_props(props: dict) -> str | None:
    if "background-color" in props:
        return props["background-color"]
    if "background" in props:
        bg = props["background"]
        if "gradient" in bg or "url(" in bg:
            return None
        return bg
    return None


def make_el(tag: str, classes: list[str] | None = None, attrs: dict | None = None, id_val: str | None = None, states: list[str] | None = None, is_placeholder: bool = False) -> dict:
    return {
        "tag": tag,
        "classes": set(classes or []),
        "attrs": dict(attrs or {}),
        "id": id_val,
        "states": set(states or []),
        "is_placeholder": is_placeholder,
    }


def html_chain(theme: str, *els: dict) -> list[dict]:
    return [make_el("html", attrs={"data-theme": theme}), make_el("body"), *els]


def audit_page(page_name: str, css_files: list[str], cases: list[dict]) -> list[dict]:
    all_rules = []
    for rel in css_files:
        p = ROOT / rel
        if p.is_file():
            all_rules.extend(extract_rules(p))

    results = []
    for theme in ("dark", "light"):
        vars_map = collect_theme_vars(all_rules, theme)
        canvas = resolve_color(vars_map.get("--ifba-bg", "#0c0f0d"), vars_map) or (15, 17, 18, 1.0)
        for case in cases:
            chain = html_chain(theme, *case["chain"])
            # Resolve background stack bottom-up across ancestors + target
            bg = canvas
            fg = resolve_color(vars_map.get("--ifba-text", "#dde2e6"), vars_map)
            opacity = 1.0
            for i in range(1, len(chain)):
                sub_props = compute_styles(all_rules, chain[: i + 1], theme, vars_map)
                sub_vars = sub_props["_vars"]
                b_expr = bg_from_props(sub_props)
                if b_expr:
                    b_col = resolve_color(b_expr, sub_vars)
                    if b_col is not None and b_col[3] > 0:
                        bg = composite(b_col, bg)
                if "color" in sub_props:
                    c_col = resolve_color(sub_props["color"], sub_vars)
                    if c_col is not None:
                        fg = c_col
                if "opacity" in sub_props:
                    try:
                        opacity *= float(sub_props["opacity"])
                    except ValueError:
                        pass
            if case.get("parent_bg_var"):
                override_bg = resolve_color(vars_map.get(case["parent_bg_var"], ""), vars_map)
                if override_bg:
                    bg = composite(override_bg, canvas)
            min_ratio = case.get("min_ratio", 4.5)
            ratio = contrast_ratio(fg, bg, opacity) if fg else 0.0
            results.append({
                "page": page_name,
                "theme": theme,
                "label": case["label"],
                "fg": fmt_hex(fg) if fg else "unresolved",
                "bg": fmt_hex(bg),
                "opacity": opacity,
                "ratio": ratio,
                "min_ratio": min_ratio,
                "ok": ratio >= min_ratio,
            })
    return results


def main() -> int:
    pages = [
        (
            "Tokens & Homepage",
            ["css/hub-tokens.css", "css/hub-ui.css", "styles.css"],
            [
                {"label": "Texto primário (.hub-page-header-copy h1)", "chain": [make_el("header", ["hub-page-header"]), make_el("div", ["hub-page-header-copy"]), make_el("h1")], "min_ratio": 7.0},
                {"label": "Texto secundário (.hub-page-header-copy p)", "chain": [make_el("header", ["hub-page-header"]), make_el("div", ["hub-page-header-copy"]), make_el("p")], "min_ratio": 4.5},
                {"label": "App header título (.hub-app-header-title)", "chain": [make_el("header", ["hub-app-header"]), make_el("div", ["hub-app-header-main"]), make_el("div", ["hub-app-header-text"]), make_el("h1", ["hub-app-header-title"])], "min_ratio": 7.0},
                {"label": "App header subtítulo (.hub-app-header-sub)", "chain": [make_el("header", ["hub-app-header"]), make_el("div", ["hub-app-header-main"]), make_el("div", ["hub-app-header-text"]), make_el("p", ["hub-app-header-sub"])], "min_ratio": 4.5},
                *[
                    {"label": f"App header ícone ({tone})", "chain": [make_el("header", ["hub-app-header"]), make_el("div", ["hub-app-header-main"]), make_el("span", ["hub-app-header-icon"], attrs={"data-icon-tone": tone})], "min_ratio": 3.0}
                    for tone in ("emerald", "amber", "teal", "coral", "blue", "gold", "violet", "sky", "orange", "slate")
                ],
                {"label": "Botão primário (.hub-button--primary)", "chain": [make_el("button", ["hub-button", "hub-button--primary"])], "min_ratio": 4.5},
                {"label": "Botão secundário (.hub-btn--secondary)", "chain": [make_el("button", ["hub-btn", "hub-btn--secondary"])], "min_ratio": 4.5},
                {"label": "Botão ghost (.hub-button--ghost)", "chain": [make_el("button", ["hub-button", "hub-button--ghost"])], "min_ratio": 4.5},
                {"label": "Botão danger (.hub-button--danger)", "chain": [make_el("button", ["hub-button", "hub-button--danger"])], "min_ratio": 4.5},
                {"label": "Estado vazio compartilhado (.hub-empty)", "chain": [make_el("div", ["hub-empty"])], "min_ratio": 4.5},
                {"label": "Card CTA neutro (.resource-card .small-action.resource-card-cta)", "chain": [make_el("article", ["resource-card"]), make_el("footer", ["card-footer"]), make_el("a", ["small-action", "resource-card-cta"])], "min_ratio": 7.0},
                {"label": "Card CTA hover (.resource-card .small-action.resource-card-cta:hover)", "chain": [make_el("article", ["resource-card"]), make_el("footer", ["card-footer"]), make_el("a", ["small-action", "resource-card-cta"], states=["hover"])], "min_ratio": 4.5},
                {"label": "Toast texto (.hub-update-toast p)", "chain": [make_el("div", ["hub-update-toast"]), make_el("p")], "min_ratio": 7.0},
                {"label": "Toast fechar (.hub-update-toast-close)", "chain": [make_el("div", ["hub-update-toast"]), make_el("button", ["hub-update-toast-close"])], "min_ratio": 4.5},
                {"label": "Link rodapé (.hub-footer-nav a)", "chain": [make_el("footer", ["hub-inst-footer"]), make_el("nav", ["hub-footer-nav"]), make_el("a")], "min_ratio": 4.5},
                {"label": "Campo input (.hub-field)", "chain": [make_el("input", ["hub-field"])], "min_ratio": 7.0},
                {"label": "Placeholder input (.hub-field::placeholder)", "chain": [make_el("input", ["hub-field"], is_placeholder=True)], "min_ratio": 4.5},
                {"label": "Segmented ativo (.hub-segmented button.active)", "chain": [make_el("div", ["hub-segmented"]), make_el("button", ["active"])], "min_ratio": 4.5},
                {"label": "Segmented inativo (.hub-segmented button)", "chain": [make_el("div", ["hub-segmented"]), make_el("button")], "min_ratio": 4.5},
                {"label": "Badge padrão (.hub-badge)", "chain": [make_el("span", ["hub-badge"])], "min_ratio": 4.5},
                {"label": "Badge primary (.hub-badge--primary)", "chain": [make_el("span", ["hub-badge", "hub-badge--primary"])], "min_ratio": 4.5},
                {"label": "Badge warn (.hub-badge--warn)", "chain": [make_el("span", ["hub-badge", "hub-badge--warn"])], "min_ratio": 4.5},
                {"label": "Badge danger (.hub-badge--danger)", "chain": [make_el("span", ["hub-badge", "hub-badge--danger"])], "min_ratio": 4.5},
                {"label": "Itens recentes título (.recent-item strong)", "chain": [make_el("a", ["recent-item"]), make_el("span"), make_el("strong")], "min_ratio": 7.0},
                {"label": "Itens recentes meta (.recent-item small)", "chain": [make_el("a", ["recent-item"]), make_el("span"), make_el("small")], "min_ratio": 4.5},
                {"label": "Badge arquivado (.badge.archived)", "chain": [make_el("div", ["hub-card"]), make_el("span", ["badge", "archived"])], "min_ratio": 4.5},
                {"label": "Pill página miniatura (.thumb-page)", "chain": [make_el("div", ["doc-thumb"]), make_el("span", ["thumb-page"])], "min_ratio": 4.5},
                {"label": "Pill PDF renderizado (.thumb-rendered .thumb-page)", "chain": [make_el("div", ["doc-thumb", "thumb-pdf", "thumb-rendered"]), make_el("span", ["thumb-page"])], "min_ratio": 4.5},
                {"label": "Estado vazio (.empty-state)", "chain": [make_el("div", ["empty-state"])], "min_ratio": 4.5},
                {"label": "Preview texto (.preview-paper)", "chain": [make_el("div", ["preview-paper"])], "min_ratio": 4.5},
                {"label": "Tabela final faixa vermelha (.grade-group.g5 td)", "chain": [make_el("table", ["grade-group", "g5"]), make_el("tbody"), make_el("tr"), make_el("td")], "min_ratio": 4.5},
                *[
                    {"label": f"Ícone semântico card ({tone})", "chain": [make_el("div", ["hub-card"]), make_el("span", ["emoji-thumb"], attrs={"data-icon-tone": tone})], "min_ratio": 3.0}
                    for tone in ("emerald", "amber", "teal", "coral", "blue", "gold", "violet", "sky", "orange", "slate")
                ],
                *[
                    {"label": f"Ícone semântico link rápido ({tone})", "chain": [make_el("a", ["linktree-item"]), make_el("span", ["linktree-emoji"], attrs={"data-icon-tone": tone})], "min_ratio": 3.0}
                    for tone in ("emerald", "amber", "teal", "coral", "blue", "gold", "violet", "sky", "orange", "slate")
                ],
            ],
        ),
        (
            "Sidebar",
            ["css/hub-tokens.css", "css/hub-ui.css", "sidebar/sidebar.css"],
            [
                {"label": "Sidebar título marca (.sidebar-brand-title)", "chain": [make_el("aside", ["site-sidebar"]), make_el("span", ["sidebar-brand-title"])], "min_ratio": 7.0},
                {"label": "Sidebar subtítulo (.sidebar-brand-sub)", "chain": [make_el("aside", ["site-sidebar"]), make_el("span", ["sidebar-brand-sub"])], "min_ratio": 4.5},
                {"label": "Sidebar link topo (.sidebar-link)", "chain": [make_el("aside", ["site-sidebar"]), make_el("a", ["sidebar-link"])], "min_ratio": 4.5},
                {"label": "Sidebar link ativo (.sidebar-link.is-active)", "chain": [make_el("aside", ["site-sidebar"]), make_el("a", ["sidebar-link", "is-active"])], "min_ratio": 4.5},
                {"label": "Sidebar link aninhado (.sidebar-sublink)", "chain": [make_el("aside", ["site-sidebar"]), make_el("a", ["sidebar-sublink"])], "min_ratio": 4.5},
                {"label": "Sidebar busca (.sidebar-search-trigger)", "chain": [make_el("aside", ["site-sidebar"]), make_el("button", ["sidebar-search-trigger"])], "min_ratio": 4.5},
                {"label": "Sidebar botão tema ativo (.sidebar-theme-btn.is-active)", "chain": [make_el("aside", ["site-sidebar"]), make_el("div", ["sidebar-theme-group"]), make_el("button", ["sidebar-theme-btn", "is-active"])], "min_ratio": 4.5},
                {"label": "Sidebar botão rodapé (.sidebar-footer-btn)", "chain": [make_el("aside", ["site-sidebar"]), make_el("a", ["sidebar-footer-btn"])], "min_ratio": 4.5},
                *[
                    {"label": f"Sidebar ícone semântico ({tone})", "chain": [make_el("aside", ["site-sidebar"]), make_el("div", ["sidebar-submenu"]), make_el("a"), make_el("span", ["sidebar-sub-icon"], attrs={"data-icon-tone": tone})], "min_ratio": 3.0}
                    for tone in ("emerald", "amber", "teal", "coral", "blue", "gold", "violet", "sky", "orange", "slate")
                ],
                *[
                    {"label": f"Sidebar ícone semântico :hover ({tone})", "chain": [make_el("aside", ["site-sidebar"]), make_el("div", ["sidebar-submenu"]), make_el("a", states=["hover"]), make_el("span", ["sidebar-sub-icon"], attrs={"data-icon-tone": tone})], "min_ratio": 3.0}
                    for tone in ("emerald", "amber", "teal", "coral", "blue", "gold", "violet", "sky", "orange", "slate")
                ],
            ],
        ),
        (
            "Assistente",
            ["css/hub-tokens.css", "css/hub-ui.css", "apps/assistente/app.css"],
            [
                {"label": "Botão primário anexo (.attachment-primary-btn)", "chain": [make_el("div", ["message-content"]), make_el("div", ["attachment-action-bar"]), make_el("a", ["attachment-primary-btn"])], "min_ratio": 4.5},
                {"label": "Botão primário anexo :visited", "chain": [make_el("div", ["message-content"]), make_el("div", ["attachment-action-bar"]), make_el("a", ["attachment-primary-btn"], states=["visited"])], "min_ratio": 4.5},
                {"label": "Botão secundário anexo (.attachment-secondary-btn)", "chain": [make_el("div", ["message-content"]), make_el("div", ["attachment-action-bar"]), make_el("a", ["attachment-secondary-btn"])], "min_ratio": 4.5},
                {"label": "Botão secundário anexo :visited", "chain": [make_el("div", ["message-content"]), make_el("div", ["attachment-action-bar"]), make_el("a", ["attachment-secondary-btn"], states=["visited"])], "min_ratio": 4.5},
                {"label": "Link inline em prosa (.message-content a)", "chain": [make_el("div", ["message-content"]), make_el("div", ["assistant-response-text"]), make_el("p"), make_el("a")], "min_ratio": 4.5},
                {"label": "Pill Processo SEI (.message-content code)", "chain": [make_el("div", ["message-content"]), make_el("p"), make_el("code")], "min_ratio": 4.5},
                {"label": "Fonte verificada (.integrated-source)", "chain": [make_el("div", ["message-content"]), make_el("div", ["integrated-sources"]), make_el("a", ["integrated-source"])], "min_ratio": 4.5},
                {"label": "Fonte verificada badge (.source-verified)", "chain": [make_el("div", ["message-content"]), make_el("div", ["integrated-sources"]), make_el("a", ["integrated-source"]), make_el("span", ["source-verified"])], "min_ratio": 4.5},
                {"label": "Botão ação inline (.inline-open-button)", "chain": [make_el("div", ["message-content"]), make_el("a", ["inline-open-button"])], "min_ratio": 4.5},
                {"label": "Botão feedback WhatsApp (.feedback-whatsapp-btn)", "chain": [make_el("div", ["feedback-reasons"]), make_el("button", ["feedback-whatsapp-btn"])], "min_ratio": 4.5},
                {"label": "Chip feedback (.feedback-chip)", "chain": [make_el("div", ["feedback-reasons"]), make_el("button", ["feedback-chip"])], "min_ratio": 4.5},
                {"label": "Período Mais Perguntadas ativo", "chain": [make_el("div", ["popular-period-toggle"]), make_el("button", ["active"])], "min_ratio": 4.5},
                {"label": "Período Mais Perguntadas inativo", "chain": [make_el("div", ["popular-period-toggle"]), make_el("button")], "min_ratio": 4.5},
                {"label": "Mais Perguntadas linha título (.popular-row-label)", "chain": [make_el("div", ["popular-window-col"]), make_el("button", ["popular-row"]), make_el("span", ["popular-row-label"])], "min_ratio": 7.0},
                {"label": "Mais Perguntadas contador (.popular-count)", "chain": [make_el("div", ["popular-window-col"]), make_el("button", ["popular-row"]), make_el("span", ["popular-count"])], "min_ratio": 4.5},
                {"label": "Mais Perguntadas vazio (.popular-window-empty)", "chain": [make_el("div", ["popular-window-col"]), make_el("p", ["popular-window-empty"])], "min_ratio": 4.5},
                {"label": "Toolbar favorito selecionado (.favorite.selected)", "chain": [make_el("div", ["message-toolbar"]), make_el("button", ["favorite", "selected"])], "min_ratio": 4.5},
                {"label": "Toolbar negativo selecionado (.negative.selected)", "chain": [make_el("div", ["message-toolbar"]), make_el("button", ["negative", "selected"])], "min_ratio": 4.5},
            ],
        ),
        (
            "Montador de Grade",
            ["css/hub-tokens.css", "css/hub-ui.css", "apps/grade/app.css"],
            [
                {"label": "Faixa onboarding (.grade-onboarding)", "chain": [make_el("section", ["hub-card"]), make_el("div", ["grade-onboarding"])], "min_ratio": 4.5},
                {"label": "Pill Regra 60% (.grade-rule60-pill)", "chain": [make_el("header", ["hub-card", "grade-topbar"]), make_el("a", ["grade-rule60-pill"])], "min_ratio": 7.0},
                {"label": "Botão Adicionar (.offering-add-btn)", "chain": [make_el("article", ["offering-item"]), make_el("button", ["hub-button", "hub-button--sm", "offering-add-btn"])], "min_ratio": 4.5},
                {"label": "Botão Na grade (.offering-added-btn)", "chain": [make_el("article", ["offering-item", "is-selected"]), make_el("button", ["hub-button", "hub-button--sm", "offering-added-btn"])], "min_ratio": 4.5},
                {"label": "Bloco Grade Semanal título (.slot-card strong)", "chain": [make_el("td", ["slot-cell"]), make_el("div", ["slot-card"], attrs={"data-slot-tone": "blue"}), make_el("strong")], "min_ratio": 7.0},
                {"label": "Bloco Grade Semanal meta (.slot-card small)", "chain": [make_el("td", ["slot-cell"]), make_el("div", ["slot-card"], attrs={"data-slot-tone": "blue"}), make_el("small")], "min_ratio": 4.5},
                {"label": "Bloco choque (.slot-card.is-clash strong)", "chain": [make_el("td", ["slot-cell"]), make_el("div", ["slot-card", "is-clash"]), make_el("strong")], "min_ratio": 4.5},
                {"label": "Tag fluxograma Já cursada", "chain": [make_el("div", ["grade-completed-sem"]), make_el("span", ["grade-course-tag", "grade-course-tag--done"])], "min_ratio": 4.5},
                {"label": "Tag fluxograma Disponível", "chain": [make_el("div", ["grade-completed-sem"]), make_el("span", ["grade-course-tag", "grade-course-tag--avail"])], "min_ratio": 4.5},
                {"label": "Tag fluxograma Pré-req.", "chain": [make_el("div", ["grade-completed-sem"]), make_el("span", ["grade-course-tag", "grade-course-tag--lock"])], "min_ratio": 4.5},
                {"label": "Tag fluxograma Na grade", "chain": [make_el("div", ["grade-completed-sem"]), make_el("span", ["grade-course-tag", "grade-course-tag--sched"])], "min_ratio": 4.5},
            ],
        ),
        (
            "Fluxogramas",
            ["css/hub-tokens.css", "css/hub-ui.css", "apps/fluxogramas/app.css"],
            [
                {"label": "Toggle MODO ativo (.view-toggle button.active)", "chain": [make_el("div", ["view-toggle"]), make_el("button", ["active"])], "min_ratio": 4.5},
                {"label": "Toggle MODO inativo (.view-toggle button)", "chain": [make_el("div", ["view-toggle"]), make_el("button")], "min_ratio": 4.5},
                {"label": "Busca inline input (.inline-search input)", "chain": [make_el("div", ["inline-search"]), make_el("input")], "min_ratio": 7.0},
                {"label": "Busca inline placeholder", "chain": [make_el("div", ["inline-search"]), make_el("input", is_placeholder=True)], "min_ratio": 4.5},
                {"label": "Card disciplina título (.disc-card .disc-title)", "chain": [make_el("div", ["sem-col"]), make_el("button", ["disc-card"]), make_el("div", ["disc-title"])], "min_ratio": 7.0},
                {"label": "Card disciplina concluída (.disc-card.done .disc-title)", "chain": [make_el("div", ["sem-col"]), make_el("button", ["disc-card", "done"]), make_el("div", ["disc-title"])], "min_ratio": 7.0},
                {"label": "Cabeçalho semestre (.sem-head-title)", "chain": [make_el("div", ["sem-col"]), make_el("div", ["sem-head"]), make_el("strong", ["sem-head-title"])], "min_ratio": 7.0},
                {"label": "Carga horária card (.disc-hours)", "chain": [make_el("div", ["sem-col"]), make_el("article", ["disc-card"]), make_el("div", ["disc-meta"]), make_el("span", ["disc-hours"])], "min_ratio": 4.5},
                {"label": "Pill progresso (.flux-progress-pill)", "chain": [make_el("header", ["flux-topbar"]), make_el("button", ["flux-progress-pill"])], "min_ratio": 7.0},
                {"label": "Menu Meu BSI (.flux-menu-trigger)", "chain": [make_el("header", ["flux-topbar"]), make_el("button", ["flux-menu-trigger"])], "min_ratio": 7.0},
                {"label": "Item popover (.flux-pop-item)", "chain": [make_el("div", ["flux-popover"]), make_el("button", ["flux-pop-item"])], "min_ratio": 7.0},
                {"label": "Botão primário (.btn.primary)", "chain": [make_el("button", ["btn", "primary"])], "min_ratio": 4.5},
            ],
        ),
        (
            "Protocolos",
            ["css/hub-tokens.css", "css/hub-ui.css", "apps/protocolos/app.css"],
            [
                {"label": "Item lateral (.proto-item strong)", "chain": [make_el("button", ["proto-item"]), make_el("strong")], "min_ratio": 7.0},
                {"label": "Item lateral ativo (.proto-item.active strong)", "chain": [make_el("button", ["proto-item", "active"]), make_el("strong")], "min_ratio": 7.0},
                {"label": "Aviso oficial (.proto-official-notice)", "chain": [make_el("div", ["hub-callout", "proto-official-notice"])], "min_ratio": 4.5},
                {"label": "Lista de documentos (.proto-doc-item)", "chain": [make_el("li", ["proto-doc-item"])], "min_ratio": 4.5},
                {"label": "Preview requerimento (.proto-preview)", "chain": [make_el("textarea", ["proto-preview"])], "min_ratio": 7.0},
            ],
        ),
        (
            "Barema",
            ["css/hub-tokens.css", "css/hub-ui.css", "apps/barema/app.css"],
            [
                {"label": "Botão primário (.btn.primary)", "chain": [make_el("button", ["btn", "primary"])], "min_ratio": 4.5},
                {"label": "Botão neutro (.btn)", "chain": [make_el("button", ["btn"])], "min_ratio": 4.5},
                {"label": "Pill categoria (.cat-pill)", "chain": [make_el("nav", ["category-pills"]), make_el("button", ["cat-pill"])], "min_ratio": 4.5},
                {"label": "Pill categoria ativa (.cat-pill.active)", "chain": [make_el("nav", ["category-pills"]), make_el("button", ["cat-pill", "active"])], "min_ratio": 4.5},
                {"label": "Stepper botão (.stepper-btn)", "chain": [make_el("article", ["activity-card"]), make_el("div", ["qty-stepper"]), make_el("button", ["stepper-btn"])], "min_ratio": 7.0},
                {"label": "Subtotal card (.card-subtotal)", "chain": [make_el("article", ["activity-card"]), make_el("span", ["card-subtotal"])], "min_ratio": 4.5},
                {"label": "Badge atividade (.badge)", "chain": [make_el("article", ["activity-card"]), make_el("span", ["badge"])], "min_ratio": 4.5},
                {"label": "Pill atividade (.pill)", "chain": [make_el("article", ["activity-card"]), make_el("span", ["pill"])], "min_ratio": 4.5},
                {"label": "Aviso warning (.warning)", "chain": [make_el("div", ["panel"]), make_el("div", ["warning"])], "min_ratio": 4.5},
                {"label": "Aviso ok (.warning.ok)", "chain": [make_el("div", ["panel"]), make_el("div", ["warning", "ok"])], "min_ratio": 4.5},
            ],
        ),
        (
            "Calendário",
            ["css/hub-tokens.css", "css/hub-ui.css", "apps/calendario/app.css"],
            [
                {"label": "Botão primário (.primary-btn)", "chain": [make_el("button", ["primary-btn"])], "min_ratio": 4.5},
                {"label": "Botão visualização (.view-btn)", "chain": [make_el("div", ["calendar-query-card"]), make_el("button", ["view-btn"])], "min_ratio": 4.5},
                {"label": "Botão visualização ativo (.view-btn.active)", "chain": [make_el("div", ["calendar-query-card"]), make_el("button", ["view-btn", "active"])], "min_ratio": 4.5},
                {"label": "Switch progresso ativo (.progress-mode-btn.active)", "chain": [make_el("div", ["progress-mode-switch"]), make_el("button", ["progress-mode-btn", "active"])], "min_ratio": 4.5},
                {"label": "Switch progresso inativo (.progress-mode-btn)", "chain": [make_el("div", ["progress-mode-switch"]), make_el("button", ["progress-mode-btn"])], "min_ratio": 4.5},
                {"label": "Chip dia evento (.day-chip)", "chain": [make_el("div", ["day"]), make_el("div", ["day-chip"])], "min_ratio": 4.5},
                {"label": "Chip status dia (.day-status-chip)", "chain": [make_el("div", ["day"]), make_el("div", ["day-status-chip"])], "min_ratio": 4.5},
            ],
        ),
        (
            "TCCs",
            ["css/hub-tokens.css", "css/hub-ui.css", "apps/tccs/app.css"],
            [
                {"label": "Input busca (.filters input)", "chain": [make_el("div", ["filters"]), make_el("input")], "min_ratio": 7.0},
                {"label": "Placeholder busca (.filters input::placeholder)", "chain": [make_el("div", ["filters"]), make_el("input", is_placeholder=True)], "min_ratio": 4.5},
                {"label": "Botão buscar (.form-actions button)", "chain": [make_el("div", ["form-actions"]), make_el("button")], "min_ratio": 4.5},
                {"label": "Botão limpar (.form-actions .secondary)", "chain": [make_el("div", ["form-actions"]), make_el("button", ["secondary"])], "min_ratio": 4.5},
                {"label": "Badge confirmado (.badge.confirmed)", "chain": [make_el("article", ["tcc-card"]), make_el("span", ["badge", "confirmed"])], "min_ratio": 4.5},
                {"label": "Link útil header (.hub-app-header-actions .hub-button--ghost)", "chain": [make_el("header", ["hub-app-header"]), make_el("div", ["hub-app-header-actions"]), make_el("a", ["hub-button", "hub-button--ghost", "hub-button--sm"])], "min_ratio": 4.5},
                {"label": "Status RI-IFBA (.status)", "chain": [make_el("header", ["hub-app-header"]), make_el("div", ["hub-app-header-actions"]), make_el("span", ["status"])], "min_ratio": 4.5},
                {"label": "Link abrir PDF (.actions .primary-link)", "chain": [make_el("article", ["tcc-card"]), make_el("div", ["actions"]), make_el("a", ["primary-link"])], "min_ratio": 4.5},
            ],
        ),
        (
            "Visualizador PDF",
            ["css/hub-tokens.css", "css/hub-ui.css", "css/document-viewer.css"],
            [
                {"label": "Título documento (.viewer-title)", "chain": [make_el("header", ["toolbar"]), make_el("div", ["title"]), make_el("div", ["title-copy"]), make_el("h1", ["viewer-title"])], "min_ratio": 7.0},
                {"label": "Meta documento (.title small)", "chain": [make_el("header", ["toolbar"]), make_el("div", ["title"]), make_el("div", ["title-copy"]), make_el("small")], "min_ratio": 4.5},
                {"label": "Ação neutra toolbar (.actions button)", "chain": [make_el("header", ["toolbar"]), make_el("div", ["actions"]), make_el("button")], "min_ratio": 4.5},
                {"label": "Ação primária baixar (.actions .primary)", "chain": [make_el("header", ["toolbar"]), make_el("div", ["actions"]), make_el("a", ["primary"])], "min_ratio": 4.5},
            ],
        ),
    ]

    all_results = []
    for name, css_files, cases in pages:
        all_results.extend(audit_page(name, css_files, cases))

    violations = [r for r in all_results if not r["ok"]]
    total = len(all_results)
    passed = total - len(violations)
    print(f"WCAG Contrast Audit: {passed}/{total} checks passed ({len(violations)} violations)")
    if violations:
        print("\nVIOLATIONS:")
        for v in violations:
            print(
                f"  FAIL [{v['theme']:5s}] {v['page']} :: {v['label']} -> "
                f"fg={v['fg']} on bg={v['bg']} (opacity={v['opacity']:.2f}) = {v['ratio']:.2f}:1 (min {v['min_ratio']:.1f}:1)"
            )
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
