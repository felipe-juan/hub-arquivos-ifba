/* HUB Acadêmico BSI — Modal de Prévia de Documentos e Citação — lazy-loaded */
(() => {
  "use strict";
  if (window.HUB_PREVIEW_MODAL?.ready) return;

  const ctx = window.HUB_APP_CTX;
  if (!ctx) return;

  const {
    state, SEARCH_HISTORY_MARKER, typeLabel, escapeHtml, normalize, highlight,
    expandedTerms, hydrateDocumentPassages, openPdfAtPage, thumbnailHtml,
    createdDateText, pageCountText, documentInfoInline, compactText,
    schedulePdfThumbnailRender, syncSearchHistory, openWorkflow,
    getDocuments, getRestoringSearchHistory,
    nextPreviewGeneration, getPreviewGeneration,
    getPreviewReturnFocus, setPreviewReturnFocus
  } = ctx;

  const validPage = ctx.validPageNumber || (value => {
    if (value === null || value === undefined) return "";
    const clean = String(value).trim();
    return /^\d+$/.test(clean) && Number(clean) > 0 ? clean : "";
  });

  function buildCitation(result) {
    if (!result) return "";
    if (result.type === "document") {
      const date = createdDateText(result.doc);
      const pages = pageCountText(result.doc);
      const pageNum = validPage(result.chunk?.page);
      const heading = String(result.chunk?.heading || "").trim();
      const locParts = [
        pageNum ? `Página ${pageNum}` : "",
        heading && !/^[-–—]+$/.test(heading) ? `seção "${heading}"` : ""
      ].filter(Boolean);
      return [
        result.doc.title,
        result.doc.documentType || result.doc.kind,
        locParts.join(", "),
        date,
        pages,
        `Fonte: ${result.doc.sourceUrl || result.doc.pdfUrl}`
      ].filter(Boolean).join(". ") + ".";
    }
    return `${result.title}. ${typeLabel[result.type] || "Item"}. ${result.text || ""} URL: ${result.url || ""}`;
  }

  function fallbackCopyText(text = "") {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    textarea.style.pointerEvents = "none";
    document.body.appendChild(textarea);
    textarea.select();
    try { document.execCommand("copy"); } catch (_) {}
    textarea.remove();
    return Promise.resolve();
  }

  function copyText(text = "") {
    if (navigator.clipboard?.writeText) {
      return navigator.clipboard.writeText(text).catch(() => fallbackCopyText(text));
    }
    return fallbackCopyText(text);
  }

  function bestChunksForDoc(doc, exactTerms = [], semanticTerms = []) {
    const terms = [...exactTerms, ...semanticTerms].map(normalize).filter(Boolean);
    const exactSet = new Set(exactTerms.map(normalize));
    const chunks = (doc.chunks || []).length ? doc.chunks : [
      { id: `${doc.id}-summary`, page: "", heading: doc.title, text: doc.summary || doc.title || "" }
    ];
    if (!terms.length) return chunks.slice(0, 3);

    const metaHaystack = normalize(`${doc.title || ""} ${doc.summary || ""} ${doc.documentType || ""} ${doc.correspondent || ""} ${(doc.tags || []).join(" ")}`);
    const scored = chunks.map(chunk => {
      const chunkHaystack = normalize(`${chunk.heading || ""} ${chunk.text || ""} ${(chunk.semanticTags || []).join(" ")}`);
      let score = 0;
      terms.forEach(term => {
        if (chunkHaystack.includes(term)) score += exactSet.has(term) ? 4 : 2;
      });
      return { chunk, score };
    }).sort((a, b) => b.score - a.score);

    const matched = scored.filter(item => item.score > 0).slice(0, 4).map(item => item.chunk);
    if (matched.length) return matched;
    if (terms.some(term => metaHaystack.includes(term))) return chunks.slice(0, 1);
    return chunks.slice(0, 1);
  }

  function previewFocusableElements() {
    const modal = document.getElementById("previewModal");
    if (!modal || modal.getAttribute("aria-hidden") !== "false") return [];
    return [...modal.querySelectorAll("a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1'])")]
      .filter(element => !element.hidden && element.getClientRects().length > 0);
  }

  function setPreviewModalOpen(open) {
    const modal = document.getElementById("previewModal");
    if (!modal) return;
    const wasOpen = modal.getAttribute("aria-hidden") === "false";
    if (!open) nextPreviewGeneration();
    modal.setAttribute("aria-hidden", open ? "false" : "true");
    document.body.classList.toggle("modal-open", Boolean(open));
    if (wasOpen && !open) {
      const returnTarget = getPreviewReturnFocus();
      setPreviewReturnFocus(null);
      const fallbackTarget = document.getElementById("searchInput") || document.querySelector("a[href], button:not([disabled])");
      const focusTarget = returnTarget?.isConnected && typeof returnTarget.focus === "function" ? returnTarget : fallbackTarget;
      if (focusTarget && typeof focusTarget.focus === "function") {
        requestAnimationFrame(() => focusTarget.focus({ preventScroll: true }));
      }
    }
  }

  function closePreviewModal({ historyMode = "back" } = {}) {
    const modal = document.getElementById("previewModal");
    const wasOpen = modal?.getAttribute("aria-hidden") === "false";
    const canGoBack = Boolean(state.previewHistoryPushed);
    setPreviewModalOpen(false);
    state.previewDocId = "";
    state.previewPage = "";
    state.previewHistoryPushed = false;
    if (!wasOpen || getRestoringSearchHistory() || historyMode === "none") return;
    if (historyMode === "back" && canGoBack && history.state?.marker === SEARCH_HISTORY_MARKER && history.state?.previewDocId) {
      history.back();
      return;
    }
    syncSearchHistory("replace", { previewDocId: "", previewPage: "", previewHistoryPushed: false });
  }

  async function openPreviewFromDoc(doc, options = {}) {
    if (!doc) return false;
    const requestGeneration = Number(options.requestGeneration) || nextPreviewGeneration();
    const modalAlreadyOpen = document.getElementById("previewModal")?.getAttribute("aria-hidden") === "false";
    if (!modalAlreadyOpen && !options.requestGeneration) setPreviewReturnFocus(options.returnFocus || document.activeElement);
    await hydrateDocumentPassages(doc);
    if (requestGeneration !== getPreviewGeneration()) return false;
    const activeQuery = options.useSearchQuery ? String(state.effectiveSearchQuery || state.lastQuery || "").trim() : "";
    const queryTerms = activeQuery ? expandedTerms(activeQuery) : { exact: [], semantic: [] };
    const exactTerms = options.exactTerms || queryTerms.exact || [];
    const semanticTerms = options.semanticTerms || queryTerms.semantic || [];
    const strictTerms = options.strictTerms || [];
    const chunk = options.chunk || bestChunksForDoc(doc, exactTerms, semanticTerms)[0] || doc.chunks?.[0] || { page: "", heading: "Prévia", text: doc.summary || doc.title || "" };
    return openPreview({ type: "document", doc, chunk, exactTerms, semanticTerms, strictTerms, searchQuery: activeQuery }, { ...options, requestGeneration });
  }

  async function openPreview(result, { historyMode = "push", restorePage = "", requestGeneration = 0, returnFocus = null } = {}) {
    const modal = document.getElementById("previewModal");
    const modalContent = document.getElementById("modalContent");
    if (!modal || !modalContent || !result || result.type !== "document") return false;
    const generation = Number(requestGeneration) || nextPreviewGeneration();
    const modalAlreadyOpen = modal.getAttribute("aria-hidden") === "false";
    if (!modalAlreadyOpen && !requestGeneration) setPreviewReturnFocus(returnFocus || document.activeElement);
    const doc = result.doc;
    if (!doc) return false;
    await hydrateDocumentPassages(doc);
    if (generation !== getPreviewGeneration()) return false;
    const exactTerms = result.exactTerms || [];
    const semanticTerms = result.semanticTerms || [];
    const strictTerms = result.strictTerms || [];
    const chunks = (result.matchedChunks || []).length
      ? result.matchedChunks
      : bestChunksForDoc(doc, exactTerms, semanticTerms);
    const shownChunks = chunks.length ? chunks : [{ page: "", heading: "Prévia", text: doc.summary || doc.title || "Texto não indexado para este documento." }];
    const requestedPage = validPage(restorePage || result.chunk?.page);
    const firstPage = validPage(shownChunks.find(chunk => validPage(chunk.page) === requestedPage && requestedPage)?.page)
      || validPage(shownChunks.find(chunk => validPage(chunk.page))?.page)
      || validPage(result.chunk?.page)
      || "";
    const citationText = buildCitation({ type: "document", doc, chunk: shownChunks[0] || result.chunk || {} });
    const matchPhrase = result.matchPhrase || "";
    const titleHtml = highlight(doc.title, exactTerms, semanticTerms, strictTerms, matchPhrase);
    const infoHtml = `${escapeHtml(documentInfoInline(doc))}`;
    const hasSearchTerms = [...exactTerms, ...strictTerms, ...semanticTerms].filter(Boolean).length > 0;
    const previewQuery = hasSearchTerms ? String(result.searchQuery ?? state.effectiveSearchQuery ?? state.lastQuery ?? "").trim() : "";

    modalContent.innerHTML = `
      <div class="verified-preview">
        <header class="verified-preview-head">
          <div>
            <h2 id="previewTitle">${titleHtml}</h2>
            <p>${infoHtml}</p>
          </div>
        </header>

        <section class="source-confidence" aria-label="Informações da fonte">
          <div><span>Fonte</span><strong>${escapeHtml(doc.sourceLabel || doc.correspondent || "IFBA / fonte institucional")}</strong></div>
          <div><span>Última conferência</span><strong>${escapeHtml(doc.reviewedDate || doc.collectedDate || "Não informada")}</strong></div>
          <div><span>Situação</span><strong>${escapeHtml(doc.validityStatus || (doc.status === "verified" ? "Fonte conferida" : "A conferir"))}</strong></div>
          ${doc.supersededBy ? `<div><span>Substituído por</span><strong>${escapeHtml(doc.supersededBy)}</strong></div>` : ""}
        </section>

        <section class="verified-preview-layout">
          <aside class="verified-preview-left">
            ${thumbnailHtml(doc, "document")}
            <div class="preview-page-list" aria-label="Trechos encontrados">
              ${shownChunks.map((chunk, i) => {
                const cleanPage = validPage(chunk.page);
                return `
                <button type="button" data-preview-scroll="preview-chunk-${i}" data-preview-page="${escapeHtml(cleanPage)}">
                  <strong>${cleanPage ? `p. ${escapeHtml(cleanPage)}` : `Trecho ${i + 1}`}</strong>
                  <span>${escapeHtml(compactText(chunk.heading || "Trecho encontrado", 46))}</span>
                </button>
              `;
              }).join("")}
            </div>
          </aside>

          <section class="verified-preview-text">
            <h3>Texto encontrado</h3>
            ${shownChunks.map((chunk, i) => {
              const cleanPage = validPage(chunk.page);
              const text = chunk.text || doc.summary || doc.title || "Texto não indexado para este documento.";
              const highlighted = highlight(text, exactTerms, semanticTerms, strictTerms, matchPhrase);
              const finalText = !hasSearchTerms
                ? escapeHtml(text)
                : /<mark\b/i.test(highlighted)
                  ? highlighted
                  : `<span class="match-reason">Nenhum trecho interno destacou os termos. Este resultado pode ter vindo do título ou metadados.</span> ${escapeHtml(compactText(text, 520))}`;
              return `
                <article class="preview-paper" id="preview-chunk-${i}">
                  <div class="result-head">
                    ${cleanPage ? `<span class="badge">p. ${escapeHtml(cleanPage)}</span>` : ""}
                    <span class="badge">${highlight(chunk.heading || "Trecho", exactTerms, semanticTerms, strictTerms, matchPhrase)}</span>
                    <a class="preview-passage-open" href="${escapeHtml(openPdfAtPage(doc, cleanPage, { query: previewQuery, section: chunk.heading || "" }))}" target="_blank" rel="noopener">${cleanPage ? "Abrir nesta página" : "Abrir PDF"}</a>
                  </div>
                  <p>${finalText}</p>
                </article>
              `;
            }).join("")}
          </section>
        </section>

        <footer class="verified-preview-actions">
          <a class="small-action" href="${escapeHtml(openPdfAtPage(doc, firstPage, { query: previewQuery, section: shownChunks.find(chunk => String(chunk.page || "") === String(firstPage || ""))?.heading || "" }))}" target="_blank" rel="noopener">Abrir PDF</a>
          <button class="secondary-button" type="button" data-copy-reference="${escapeHtml(citationText)}">Copiar referência</button>
          <button class="secondary-button" type="button" data-close-modal>Fechar</button>
        </footer>
      </div>
    `;
    if (generation !== getPreviewGeneration()) return false;
    setPreviewModalOpen(true);
    state.previewDocId = doc.id || "";
    state.previewPage = String(firstPage || "");
    if (historyMode !== "none") state.previewHistoryPushed = historyMode === "push";
    syncSearchHistory(historyMode, { previewDocId: state.previewDocId, previewPage: state.previewPage, previewHistoryPushed: state.previewHistoryPushed });
    requestAnimationFrame(() => modal.querySelector("button[data-close-modal]")?.focus?.({ preventScroll: true }));
    if (restorePage) {
      const restoreIndex = shownChunks.findIndex(chunk => String(chunk.page || "") === String(restorePage));
      if (restoreIndex >= 0) requestAnimationFrame(() => document.getElementById(`preview-chunk-${restoreIndex}`)?.scrollIntoView({ block: "start", behavior: "auto" }));
    }
    schedulePdfThumbnailRender();
    return true;
  }

  function handleBodyClick(event) {
    const documents = getDocuments();
    const previewButton = event.target.closest("[data-preview-index]");
    if (previewButton) {
      state.selectedSearchIndex = Number(previewButton.dataset.previewIndex);
      const result = state.lastResults[state.selectedSearchIndex];
      const matchIndex = Number(previewButton.dataset.previewMatch);
      if (result?.type === "document" && Number.isFinite(matchIndex) && matchIndex >= 0) {
        const selectedChunk = (result.matchedChunks || [])[matchIndex];
        openPreview({ ...result, chunk: selectedChunk || result.chunk }, { restorePage: selectedChunk?.page || "", returnFocus: previewButton });
      } else {
        openPreview(result, { returnFocus: previewButton });
      }
      return true;
    }

    const directoryDoc = event.target.closest("[data-directory-doc]");
    if (directoryDoc) {
      event.preventDefault();
      const doc = documents.find(item => item.id === directoryDoc.dataset.directoryDoc);
      openPreviewFromDoc(doc, { returnFocus: directoryDoc });
      return true;
    }

    const docPreviewButton = event.target.closest("[data-doc-preview]");
    if (docPreviewButton) {
      const doc = documents.find(item => item.id === docPreviewButton.dataset.docPreview);
      openPreviewFromDoc(doc, { returnFocus: docPreviewButton });
      return true;
    }

    const openDoc = event.target.closest("[data-open-doc]");
    if (openDoc) {
      const doc = documents.find(item => item.id === openDoc.dataset.openDoc);
      openPreviewFromDoc(doc, { returnFocus: openDoc });
      return true;
    }

    const copyButton = event.target.closest("[data-copy-resource]");
    if (copyButton) {
      const result = state.lastResults[Number(copyButton.dataset.copyResource)];
      copyText(buildCitation(result));
      const previous = copyButton.textContent;
      copyButton.textContent = "Copiado";
      setTimeout(() => { copyButton.textContent = previous; }, 1400);
      return true;
    }

    const copyRef = event.target.closest("[data-copy-reference]");
    if (copyRef) {
      copyText(copyRef.dataset.copyReference || "");
      const previous = copyRef.textContent;
      copyRef.textContent = "Referência copiada";
      setTimeout(() => { copyRef.textContent = previous; }, 1400);
      return true;
    }

    const scrollPreview = event.target.closest("[data-preview-scroll]");
    if (scrollPreview) {
      const target = document.getElementById(scrollPreview.dataset.previewScroll);
      state.previewPage = scrollPreview.dataset.previewPage || state.previewPage || "";
      syncSearchHistory("replace", { previewDocId: state.previewDocId, previewPage: state.previewPage });
      target?.scrollIntoView({ behavior: "smooth", block: "start" });
      return true;
    }

    const workflowButton = event.target.closest("[data-workflow-open]");
    if (workflowButton) {
      openWorkflow(workflowButton.dataset.workflowOpen);
      return true;
    }

    if (event.target.closest("[data-close-modal]")) {
      closePreviewModal();
      return true;
    }
    return false;
  }

  window.HUB_PREVIEW_MODAL = Object.freeze({
    ready: true,
    buildCitation,
    copyText,
    previewFocusableElements,
    closePreviewModal,
    openPreviewFromDoc,
    openPreview,
    handleBodyClick,
  });
})();
