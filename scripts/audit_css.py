#!/usr/bin/env python3
"""Congela a dívida de especificidade e impede que novos ajustes a aumentem."""
from __future__ import annotations
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FILES = [
    ROOT / "css/hub-tokens.css",
    ROOT / "css/hub-ui.css",
    ROOT / "css/document-viewer.css",
    ROOT / "styles.css",
    ROOT / "sidebar/sidebar.css",
    ROOT / "apps/barema/app.css",
    ROOT / "apps/calendario/app.css",
    ROOT / "apps/fluxogramas/app.css",
    ROOT / "apps/grade/app.css",
    ROOT / "apps/protocolos/app.css",
    ROOT / "apps/tccs/app.css",
]
BASELINE_PATH = ROOT / "css/specificity-baseline.json"
TOKEN_FILES = {ROOT / "css/hub-tokens.css"}
RAW_COLOR_RE = re.compile(r"#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?)\s*\([^)]*\)")
counts = {"ids": 0, "important": 0, "deep": 0}
raw_color_violations: list[str] = []

for path in FILES:
    text = path.read_text(encoding="utf-8")
    counts["important"] += text.count("!important")
    # Count ID selectors only in selector preambles. Scanning the entire CSS also
    # mistakes hexadecimal colors such as #f8fbff for ID selectors.
    for selector in re.findall(r"([^{}]+)\{", text):
        clean = re.sub(r"/\*.*?\*/", "", selector, flags=re.S).strip()
        if clean.startswith("@"): continue
        counts["ids"] += len(re.findall(r"(^|[\s,>+~])#[A-Za-z_-][\w-]*", clean))
        if max((len(part.split()) for part in clean.split(",")), default=0) > 5:
            counts["deep"] += 1

    # Strict CSS token enforcement outside canonical token file(s).
    if path not in TOKEN_FILES:
        rel = path.relative_to(ROOT).as_posix()
        in_block_comment = False
        for lineno, line in enumerate(text.splitlines(), start=1):
            if "/* allow-raw-color */" in line:
                continue
            scan = line
            if in_block_comment:
                if "*/" in scan:
                    scan = scan.split("*/", 1)[1]
                    in_block_comment = False
                else:
                    continue
            scan = re.sub(r"/\*.*?\*/", "", scan)
            if "/*" in scan:
                scan = scan.split("/*", 1)[0]
                in_block_comment = True
            scan = re.sub(r"url\([^)]*data:[^)]*\)", "", scan, flags=re.I)
            for match in RAW_COLOR_RE.findall(scan):
                raw_color_violations.append(f"{rel}:{lineno}: cor literal '{match}' fora de css/hub-tokens.css")

baseline = json.loads(BASELINE_PATH.read_text(encoding="utf-8"))
print(
    "Auditoria CSS:",
    ", ".join(f"{key}={value} (limite {baseline[key]})" for key, value in counts.items()),
    f"raw_colors={len(raw_color_violations)} (limite 0)",
)
regressions = [f"{key}: {counts[key]} > {baseline[key]}" for key in counts if counts[key] > baseline[key]]
if regressions:
    print("ERRO: a dívida de especificidade aumentou:", "; ".join(regressions))
    sys.exit(1)
if raw_color_violations:
    print("ERRO: cores literais encontradas fora de css/hub-tokens.css:")
    for item in raw_color_violations[:30]:
        print(" -", item)
    sys.exit(1)
print("Sem aumento da dívida de especificidade e 100% aderente aos tokens CSS.")
