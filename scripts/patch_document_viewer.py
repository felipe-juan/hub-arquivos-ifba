#!/usr/bin/env python3
"""Corrige estruturalmente o visualizador PDF do HUB.

A migração evita depender de um bloco JavaScript literal inteiro. Cada alteração é
aplicada por marcador semântico/regex tolerante a whitespace e é idempotente,
para funcionar em instalação limpa, upgrade e árvores já parcialmente corrigidas.
"""
from __future__ import annotations

import re
import sys
from pathlib import Path


def fail(message: str) -> None:
    raise SystemExit(message)


def replace_once(text: str, old: str, new: str, label: str) -> str:
    if new in text:
        return text
    if old not in text:
        fail(f"Visualizador PDF incompatível: trecho ausente ({label}).")
    return text.replace(old, new, 1)


def regex_once(text: str, pattern: str, replacement: str, label: str, *, flags: int = 0, already: str | None = None) -> str:
    if already and already in text:
        return text
    updated, count = re.subn(pattern, replacement, text, count=1, flags=flags)
    if count != 1:
        fail(f"Visualizador PDF incompatível: trecho ausente ({label}).")
    return updated


def patch_document_viewer(root: Path) -> Path:
    path = root / "document-viewer.html"
    if not path.is_file():
        fail("document-viewer.html não encontrado na raiz do HUB.")
    text = path.read_text(encoding="utf-8")

    # Viewport: stage deve ser o scroll container, não a página inteira.
    if "height:100dvh;min-height:100vh" not in text:
        text = regex_once(
            text,
            r'html,body\{margin:0;min-height:100%;(?P<body>[^}]*)\}button,a,input\{font:inherit\}\.viewer\{min-height:100vh;display:grid;grid-template-rows:auto 1fr\}',
            r'html,body{margin:0;width:100%;height:100%;min-height:100%;overflow:hidden;\g<body>}button,a,input{font:inherit}.viewer{height:100vh;height:100dvh;min-height:100vh;display:grid;grid-template-rows:auto minmax(0,1fr);overflow:hidden}',
            "viewport rolável",
        )
    if ".viewer{display:block;height:100vh;height:100dvh;overflow:hidden}" not in text:
        text = regex_once(
            text,
            r'@media\(max-width:760px\)\{:root\{--toolbar-h:72px\}\.viewer\{display:block\}',
            '@media(max-width:760px){:root{--toolbar-h:72px}.viewer{display:block;height:100vh;height:100dvh;overflow:hidden}',
            "viewport móvel",
        )
    if '.stage{height:100%;min-height:0;padding:.5rem .5rem calc(var(--toolbar-h) + env(safe-area-inset-bottom) + .7rem)}' not in text:
        text = regex_once(
            text,
            r'\.stage\{height:100vh;padding:\.5rem \.5rem calc\(var\(--toolbar-h\) \+ env\(safe-area-inset-bottom\) \+ \.7rem\)\}',
            '.stage{height:100%;min-height:0;padding:.5rem .5rem calc(var(--toolbar-h) + env(safe-area-inset-bottom) + .7rem)}',
            "stage móvel",
        )

    # Acessibilidade/foco do scroll container.
    if 'id="stage" class="stage" tabindex="0"' not in text:
        text = regex_once(
            text,
            r'<section\s+id="stage"\s+class="stage"\s+aria-live="polite">',
            '<section id="stage" class="stage" tabindex="0" aria-label="Visualização do PDF" aria-live="polite">',
            "acessibilidade do stage",
        )

    # Contínuo é o default; ?view=page continua sendo override explícito.
    text = regex_once(
        text,
        r'let\s+viewMode\s*=\s*"page"\s*;',
        'let viewMode = "continuous";',
        "modo contínuo inicial",
        already='let viewMode = "continuous";',
    )
    if 'safeGet(VIEW_MODE_KEY, "continuous")' not in text:
        text = regex_once(
            text,
            r'(?P<indent>^[ \t]*)const\s+requestedMode\s*=\s*params\.get\("view"\)\s*===\s*"continuous"\s*\?\s*"continuous"\s*:\s*safeGet\(VIEW_MODE_KEY,\s*"page"\);\s*\n(?P=indent)viewMode\s*=\s*requestedMode\s*===\s*"continuous"\s*\?\s*"continuous"\s*:\s*"page"\s*;',
            r'\g<indent>const explicitMode = params.get("view");\n\g<indent>const requestedMode = explicitMode === "page" || explicitMode === "continuous"\n\g<indent>  ? explicitMode\n\g<indent>  : safeGet(VIEW_MODE_KEY, "continuous");\n\g<indent>viewMode = requestedMode === "page" ? "page" : "continuous";',
            "modo contínuo como padrão",
            flags=re.MULTILINE,
        )

    # Estado de wheel/trackpad. Inserimos ao lado do estado contínuo, mas sem
    # exigir indentação exata nem substituir um bloco inteiro.
    if "wheelPageAccumulator" not in text:
        text = regex_once(
            text,
            r'(?P<indent>^[ \t]*)let\s+continuousScrollFrame\s*=\s*0\s*;',
            r'\g<indent>let continuousScrollFrame = 0;\n\g<indent>let wheelPageAccumulator = 0;\n\g<indent>let wheelResetTimer = 0;\n\g<indent>let wheelNavigationLockedUntil = 0;',
            "estado da roda",
            flags=re.MULTILINE,
        )

    # O bug da v2.5.40 era depender da igualdade literal do keydown completo.
    # Agora os atalhos adicionais e wheel são um bloco autônomo inserido antes
    # do primeiro pointerdown do stage, preservando o listener existente.
    interaction_marker = "// HUB_PDF_INTERACTION_V3"
    if interaction_marker not in text:
        pointer = re.search(r'(?m)^(?P<indent>[ \t]*)stage\.addEventListener\(\s*["\']pointerdown["\']\s*,\s*event\s*=>\s*\{', text)
        if not pointer:
            fail("Visualizador PDF incompatível: trecho ausente (âncora pointerdown).")
        indent = pointer.group("indent")
        block = f'''{indent}{interaction_marker}\n{indent}document.addEventListener("keydown", event => {{\n{indent}  if (event.target?.matches?.("input,textarea,select")) return;\n{indent}  const viewportStep = Math.max(180, stage.clientHeight * .88);\n{indent}  if (event.key === "Home") {{\n{indent}    event.preventDefault();\n{indent}    if (viewMode === "continuous") scrollToContinuousPage(1);\n{indent}    else {{ page = 1; render(); }}\n{indent}    return;\n{indent}  }}\n{indent}  if (event.key === "End") {{\n{indent}    event.preventDefault();\n{indent}    const last = pdf?.numPages || 1;\n{indent}    if (viewMode === "continuous") scrollToContinuousPage(last);\n{indent}    else {{ page = last; render(); }}\n{indent}    return;\n{indent}  }}\n{indent}  if (event.key === "PageDown" || (event.key === " " && !event.shiftKey)) {{\n{indent}    event.preventDefault();\n{indent}    if (viewMode === "continuous") stage.scrollBy({{ top: viewportStep, behavior: "smooth" }});\n{indent}    else changePage(1);\n{indent}    return;\n{indent}  }}\n{indent}  if (event.key === "PageUp" || (event.key === " " && event.shiftKey)) {{\n{indent}    event.preventDefault();\n{indent}    if (viewMode === "continuous") stage.scrollBy({{ top: -viewportStep, behavior: "smooth" }});\n{indent}    else changePage(-1);\n{indent}    return;\n{indent}  }}\n{indent}  if (event.key === "ArrowDown" || event.key === "ArrowUp") {{\n{indent}    event.preventDefault();\n{indent}    const delta = event.key === "ArrowDown" ? 72 : -72;\n{indent}    if (viewMode === "continuous" || stage.scrollHeight > stage.clientHeight + 2) stage.scrollBy({{ top: delta, behavior: "auto" }});\n{indent}    else changePage(delta > 0 ? 1 : -1);\n{indent}  }}\n{indent}}});\n{indent}stage.addEventListener("wheel", event => {{\n{indent}  showControls();\n{indent}  if (!pdf) return;\n{indent}  if (event.ctrlKey || event.metaKey) {{\n{indent}    event.preventDefault();\n{indent}    const rect = stage.getBoundingClientRect();\n{indent}    const currentScale = viewMode === "continuous" ? continuousZoom : scale;\n{indent}    const direction = event.deltaY < 0 ? .18 : -.18;\n{indent}    setScale(currentScale + direction, {{ x: event.clientX - rect.left, y: event.clientY - rect.top }});\n{indent}    return;\n{indent}  }}\n{indent}  if (viewMode === "continuous") {{\n{indent}    wheelPageAccumulator = 0;\n{indent}    return;\n{indent}  }}\n{indent}  if (Math.abs(event.deltaY) < Math.abs(event.deltaX)) return;\n{indent}  const atTop = stage.scrollTop <= 1;\n{indent}  const atBottom = stage.scrollTop + stage.clientHeight >= stage.scrollHeight - 1;\n{indent}  const crossesBoundary = (event.deltaY < 0 && atTop) || (event.deltaY > 0 && atBottom);\n{indent}  if (!crossesBoundary) {{\n{indent}    wheelPageAccumulator = 0;\n{indent}    return;\n{indent}  }}\n{indent}  if (performance.now() < wheelNavigationLockedUntil) {{\n{indent}    event.preventDefault();\n{indent}    return;\n{indent}  }}\n{indent}  wheelPageAccumulator += event.deltaY;\n{indent}  clearTimeout(wheelResetTimer);\n{indent}  wheelResetTimer = setTimeout(() => {{ wheelPageAccumulator = 0; }}, 180);\n{indent}  if (Math.abs(wheelPageAccumulator) < 72) return;\n{indent}  event.preventDefault();\n{indent}  changePage(wheelPageAccumulator > 0 ? 1 : -1);\n{indent}  wheelNavigationLockedUntil = performance.now() + 320;\n{indent}  wheelPageAccumulator = 0;\n{indent}}}, {{ passive: false }});\n'''
        text = text[:pointer.start()] + block + text[pointer.start():]

    # Limpa debounce/lock ao resetar gestos, sem depender do corpo completo da função.
    cleanup_marker = "clearTimeout(wheelResetTimer);"
    reset_match = re.search(r'(?m)^(?P<indent>[ \t]*)pinchPreviewScale\s*=\s*0\s*;', text)
    if reset_match:
        # Só adiciona limpeza quando ela ainda não aparece nas linhas seguintes do reset.
        tail = text[reset_match.end():reset_match.end() + 260]
        if cleanup_marker not in tail:
            indent = reset_match.group("indent")
            insertion = f'\n{indent}wheelPageAccumulator = 0;\n{indent}wheelNavigationLockedUntil = 0;\n{indent}clearTimeout(wheelResetTimer);'
            text = text[:reset_match.end()] + insertion + text[reset_match.end():]

    path.write_text(text, encoding="utf-8")
    return path


def main() -> None:
    root = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else Path.cwd()
    path = patch_document_viewer(root)
    print(f"Visualizador PDF corrigido: {path}")


if __name__ == "__main__":
    main()
