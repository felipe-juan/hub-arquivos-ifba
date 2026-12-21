#!/usr/bin/env python3
"""Extrai JavaScript inline dos apps e verifica a sintaxe com Node.js, além de validar JSON-LD."""
from pathlib import Path
import json
import re
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
HTML_FILES = [
    ROOT / "apps/barema/index.html",
    ROOT / "apps/calendario/index.html",
    ROOT / "apps/fluxogramas/index.html",
]
JSONLD_FILES = [
    ROOT / "index.html",
    *sorted((ROOT / "apps").glob("*/index.html")),
]
errors: list[str] = []

for html_path in HTML_FILES:
    text = html_path.read_text(encoding="utf-8")
    scripts = re.findall(r"<script(?![^>]*\bsrc=)([^>]*)>(.*?)</script>", text, re.I | re.S)
    for index, (attrs, script) in enumerate(scripts, start=1):
        if re.search(r'\btype\s*=\s*["\']application/ld\+json["\']', attrs, re.I):
            continue
        if not script.strip():
            continue
        with tempfile.NamedTemporaryFile("w", suffix=".js", encoding="utf-8", delete=False) as handle:
            handle.write(script)
            temp_path = Path(handle.name)
        try:
            result = subprocess.run(["node", "--check", str(temp_path)], capture_output=True, text=True)
            if result.returncode:
                errors.append(f"{html_path.relative_to(ROOT)} · script inline {index}: {result.stderr.strip()}")
        finally:
            temp_path.unlink(missing_ok=True)

jsonld_count = 0
for html_path in JSONLD_FILES:
    if not html_path.is_file():
        continue
    text = html_path.read_text(encoding="utf-8")
    blocks = re.findall(r'<script\b[^>]*\btype=["\']application/ld\+json["\'][^>]*>(.*?)</script>', text, re.I | re.S)
    for index, raw in enumerate(blocks, start=1):
        jsonld_count += 1
        try:
            json.loads(raw)
        except Exception as exc:
            errors.append(f"{html_path.relative_to(ROOT)} · JSON-LD {index} inválido: {exc}")

if errors:
    print(f"Verificação inline falhou com {len(errors)} erro(s).")
    for error in errors:
        print("ERRO:", error)
    sys.exit(1)
print(f"JavaScript inline dos apps: sintaxe válida ({jsonld_count} bloco(s) JSON-LD validado(s)).")
