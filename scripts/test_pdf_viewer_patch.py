#!/usr/bin/env python3
from __future__ import annotations

import subprocess
import sys
import tempfile
from pathlib import Path

PATCHER = Path(__file__).resolve().with_name("patch_document_viewer.py")

FIXTURE = '''<!doctype html>
<style>
*{box-sizing:border-box}.sr-only{position:absolute}html,body{margin:0;min-height:100%;background:var(--bg);color:var(--text);font-family:Inter,ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}button,a,input{font:inherit}.viewer{min-height:100vh;display:grid;grid-template-rows:auto 1fr}
@media(max-width:760px){:root{--toolbar-h:72px}.viewer{display:block}.toolbar{position:fixed}.stage{height:100vh;padding:.5rem .5rem calc(var(--toolbar-h) + env(safe-area-inset-bottom) + .7rem)}}
</style>
<main id="viewer" class="viewer">
<section id="stage" class="stage" aria-live="polite"></section>
</main>
<script>
let viewMode = "page";
let continuousZoom = 1;
let continuousObserver = null;
let continuousGeneration = 0;
      let continuousScrollFrame = 0;
      let continuousActive = 0;
let continuousQueue = [];
async function init() {
          const requestedMode = params.get("view") === "continuous" ? "continuous" : safeGet(VIEW_MODE_KEY, "page");
          viewMode = requestedMode === "continuous" ? "continuous" : "page";
}
      document.addEventListener("keydown", event => {
        if (event.target.matches("input,textarea,select")) return;
        if (event.key === "ArrowLeft") changePage(-1);
        if (event.key === "ArrowRight") changePage(1);
        if (event.key === "+") zoomBy(.18);
        if (event.key === "-") zoomBy(-.18);
        if (event.key === "0") fitWidth();
      });
      stage.addEventListener("pointerdown", event => {
      });
function resetGestureState() {
        pointers.clear();
        gesture = null;
        pinchPreviewScale = 0;
        paper.style.transform = "";
}
</script>
'''


def main() -> None:
    with tempfile.TemporaryDirectory(prefix="hub-pdf-viewer-test-") as temp:
        root = Path(temp)
        viewer = root / "document-viewer.html"
        viewer.write_text(FIXTURE, encoding="utf-8")
        subprocess.run([sys.executable, str(PATCHER), str(root)], check=True, capture_output=True, text=True)
        once = viewer.read_text(encoding="utf-8")
        subprocess.run([sys.executable, str(PATCHER), str(root)], check=True, capture_output=True, text=True)
        twice = viewer.read_text(encoding="utf-8")
        assert once == twice, "patch do visualizador precisa ser idempotente"
        for marker in (
            'height:100dvh',
            'grid-template-rows:auto minmax(0,1fr)',
            'overflow:hidden',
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
            'stage.scrollBy({ top: viewportStep, behavior: "smooth" })',
        ):
            assert marker in once, marker
        assert 'safeGet(VIEW_MODE_KEY, "page")' not in once
        assert 'let viewMode = "page";' not in once
    # Regressão v2.5.41: o instalador não pode depender do corpo literal do
    # listener de teclado. Simula uma versão do HUB com whitespace e uma ação
    # adicional nesse listener — cenário que quebrava a v2.5.40.
    with tempfile.TemporaryDirectory(prefix="hub-pdf-viewer-variant-") as temp:
        root = Path(temp)
        viewer = root / "document-viewer.html"
        variant = FIXTURE.replace(
            '        if (event.key === "ArrowRight") changePage(1);\n',
            '        if (event.key === "ArrowRight") { changePage(1); showControls(); }\n'
        ).replace(
            '      stage.addEventListener("pointerdown", event => {',
            '        stage.addEventListener(  "pointerdown", event => {'
        )
        viewer.write_text(variant, encoding="utf-8")
        subprocess.run([sys.executable, str(PATCHER), str(root)], check=True, capture_output=True, text=True)
        first = viewer.read_text(encoding="utf-8")
        subprocess.run([sys.executable, str(PATCHER), str(root)], check=True, capture_output=True, text=True)
        second = viewer.read_text(encoding="utf-8")
        assert first == second, "patch variante precisa permanecer idempotente"
        assert first.count("HUB_PDF_INTERACTION_V3") == 1
        assert first.count('stage.addEventListener("wheel", event => {') == 1
        assert 'showControls(); }' in first, "listener preexistente deve ser preservado"
        assert 'safeGet(VIEW_MODE_KEY, "continuous")' in first
    print("PDF viewer patch v2.5.56: OK")


if __name__ == "__main__":
    main()
