/* HUB Acadêmico BSI — Diretório tabular do Acervo e dos resultados de busca — lazy-loaded */
(() => {
  "use strict";
  if (window.HUB_HOME_DIRECTORY?.ready) return;

  const ctx = window.HUB_APP_CTX;
  if (!ctx) return;

  const {
    state, HUB_PREF_KEYS, escapeHtml, highlight, resultSnippet, thumbnailHtml,
    createdDateText, openPdfAtPage, documentDownloadLink, favoriteStarSvg,
    patchDirectoryRows, schedulePdfThumbnailRender, categoryFromPath,
    emptyStateHtml, getDocuments
  } = ctx;

  function directoryFileSize(doc = {}) {
    const value = Number(doc.fileSize || doc.sizeBytes || doc.size || 0);
    return Number.isFinite(value) && value > 0 ? value : 0;
  }

  function formatFileSize(bytes = 0) {
    const value = Number(bytes || 0);
    if (!Number.isFinite(value) || value <= 0) return "—";
    const units = ["B", "KB", "MB", "GB"];
    let size = value;
    let unit = 0;
    while (size >= 1024 && unit < units.length - 1) {
      size /= 1024;
      unit += 1;
    }
    const digits = unit === 0 ? 0 : size >= 10 ? 1 : 2;
    return `${size.toLocaleString("pt-BR", { maximumFractionDigits: digits })} ${units[unit]}`;
  }

  function directoryDateValue(doc = {}) {
    const raw = doc.createdDate || doc.creationDate || doc.createdAt || doc.docDate || doc.date || "";
    if (!raw) return 0;
    const iso = Date.parse(raw);
    if (Number.isFinite(iso)) return iso;
    const match = String(raw).match(/(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})/);
    if (match) return new Date(Number(match[3]), Number(match[2]) - 1, Number(match[1])).getTime();
    return 0;
  }

  function defaultDirectorySortDirection(field = "name") {
    return ["date", "size"].includes(field) ? "desc" : "asc";
  }

  function toggledDirectorySort(current = "name-asc", field = "name") {
    const [currentField, currentDirection] = String(current || "").split("-");
    const direction = currentField === field
      ? (currentDirection === "asc" ? "desc" : "asc")
      : defaultDirectorySortDirection(field);
    return `${field}-${direction}`;
  }

  function syncDirectorySortHeaders(selector, sort = "") {
    const [field, direction] = String(sort || "").split("-");
    document.querySelectorAll(selector).forEach(button => {
      const active = button.dataset.directorySortField === field || button.dataset.searchDirectorySortField === field;
      const th = button.closest("th");
      if (th) th.setAttribute("aria-sort", active ? (direction === "desc" ? "descending" : "ascending") : "none");
      button.classList.toggle("active", active);
      const icon = button.querySelector("span");
      if (icon) icon.textContent = active ? (direction === "desc" ? "↓" : "↑") : "↕";
    });
  }

  function sortedSearchDocumentResults(results = state.lastResults || []) {
    const docs = results.map((result, resultIndex) => ({ result, resultIndex, doc: result.doc }))
      .filter(item => item.result?.type === "document" && item.doc);
    const sort = state.searchDirectorySort || "relevance";
    if (sort === "relevance") return docs;
    const [field, direction] = sort.split("-");
    const multiplier = direction === "desc" ? -1 : 1;
    return docs.sort((a, b) => {
      if (field === "category") return multiplier * String(a.doc.documentType || a.doc.category || "").localeCompare(String(b.doc.documentType || b.doc.category || ""), "pt-BR", { sensitivity: "base" });
      if (field === "date") return multiplier * (directoryDateValue(a.doc) - directoryDateValue(b.doc));
      if (field === "size") return multiplier * (directoryFileSize(a.doc) - directoryFileSize(b.doc));
      return multiplier * String(a.doc.title || "").localeCompare(String(b.doc.title || ""), "pt-BR", { sensitivity: "base" });
    });
  }

  function renderSearchDirectoryPagination(total = 0, pageCount = 1) {
    const box = document.getElementById("searchDirectoryPagination");
    if (!box) return;
    const page = Math.min(Math.max(1, state.searchDirectoryPage), Math.max(1, pageCount));
    const from = total ? ((page - 1) * state.searchDirectoryRows) + 1 : 0;
    const to = Math.min(total, page * state.searchDirectoryRows);
    const pages = [];
    for (let value = Math.max(1, page - 2); value <= Math.min(pageCount, page + 2); value += 1) pages.push(value);
    box.innerHTML = `
      <span>${from}–${to} de ${total} documento(s)</span>
      <div class="directory-page-buttons">
        <button type="button" data-search-directory-page="first" ${page <= 1 ? "disabled" : ""} aria-label="Primeira página">«</button>
        <button type="button" data-search-directory-page="prev" ${page <= 1 ? "disabled" : ""} aria-label="Página anterior">‹</button>
        ${pages.map(value => `<button type="button" data-search-directory-page="${value}" class="${value === page ? "active" : ""}" aria-current="${value === page ? "page" : "false"}">${value}</button>`).join("")}
        <button type="button" data-search-directory-page="next" ${page >= pageCount ? "disabled" : ""} aria-label="Próxima página">›</button>
        <button type="button" data-search-directory-page="last" ${page >= pageCount ? "disabled" : ""} aria-label="Última página">»</button>
      </div>`;
  }

  function renderSearchDirectory(results = state.lastResults || []) {
    const tbody = document.getElementById("searchDirectoryTableBody");
    const note = document.getElementById("searchDirectoryNote");
    const sortSelect = document.getElementById("searchDirectorySortSelect");
    const rowsSelect = document.getElementById("searchDirectoryRowsSelect");
    if (!tbody) return;
    if (sortSelect) sortSelect.value = state.searchDirectorySort;
    if (rowsSelect) rowsSelect.value = String(state.searchDirectoryRows);
    syncDirectorySortHeaders("[data-search-directory-sort-field]", state.searchDirectorySort);

    const docs = sortedSearchDocumentResults(results);
    const pageCount = Math.max(1, Math.ceil(docs.length / state.searchDirectoryRows));
    state.searchDirectoryPage = Math.min(Math.max(1, state.searchDirectoryPage), pageCount);
    const start = (state.searchDirectoryPage - 1) * state.searchDirectoryRows;
    const pageDocs = docs.slice(start, start + state.searchDirectoryRows);
    if (note) note.textContent = `${docs.length} documento(s) entre ${results.length} resultado(s). Esta visualização mostra exclusivamente documentos.`;

    if (pageDocs.length) {
      patchDirectoryRows(tbody, pageDocs.map(({ result, resultIndex, doc }) => {
        const category = doc.documentType || doc.category || "Documentos";
        const snippet = resultSnippet(result);
        return {
          key: `search-directory:${doc.id}`,
          signature: JSON.stringify([doc.id, resultIndex, result.score, result.chunk?.page, snippet, state.effectiveSearchQuery]),
          html: `<tr tabindex="-1" data-search-directory-doc="${escapeHtml(doc.id)}">
            <td class="directory-thumb-cell">${thumbnailHtml(doc, "document", { page: result.chunk?.page })}</td>
            <td class="directory-name-cell"><strong>${highlight(doc.title || "Documento", result.exactTerms || [], result.semanticTerms || [], result.strictTerms || [], result.matchPhrase || "")}</strong><small class="search-directory-snippet">${snippet}</small></td>
            <td><span class="directory-category">${escapeHtml(category)}</span></td>
            <td>${escapeHtml(createdDateText(doc))}</td>
            <td>${escapeHtml(formatFileSize(directoryFileSize(doc)))}</td>
            <td><div class="directory-actions"><button type="button" data-preview-index="${resultIndex}">Prévia</button><a class="secondary-button" href="${escapeHtml(openPdfAtPage(doc, result.chunk?.page, { query: state.effectiveSearchQuery, section: result.chunk?.heading || "" }))}" target="_blank" rel="noopener">Abrir</a>${documentDownloadLink(doc)}<button type="button" class="favorite-toggle" data-favorite-toggle data-favorite-id="${escapeHtml(doc.id)}" data-favorite-kind="document" data-favorite-title="${escapeHtml(doc.title || "Documento")}" data-favorite-url="${escapeHtml(openPdfAtPage(doc))}" data-favorite-meta="${escapeHtml(category)}" aria-label="Adicionar aos favoritos" title="Adicionar aos favoritos">${favoriteStarSvg()}</button></div></td>
          </tr>`
        };
      }));
    } else {
      tbody.innerHTML = `<tr><td colspan="6"><div class="empty-state"><strong>Nenhum documento entre os resultados.</strong><span>Use Cards para ver links, apps, contatos e respostas.</span></div></td></tr>`;
    }
    renderSearchDirectoryPagination(docs.length, pageCount);
    schedulePdfThumbnailRender();
  }

  function sortedDirectoryDocuments() {
    const list = [...getDocuments()];
    const sort = state.directorySort || "name-asc";
    const collator = new Intl.Collator("pt-BR", { sensitivity: "base", numeric: true });
    const [field, direction] = sort.split("-");
    const multiplier = direction === "desc" ? -1 : 1;
    list.sort((a, b) => {
      if (field === "category") return multiplier * collator.compare(a.group || a.category || "", b.group || b.category || "");
      if (field === "date") return multiplier * (directoryDateValue(a) - directoryDateValue(b));
      if (field === "size") return multiplier * (directoryFileSize(a) - directoryFileSize(b));
      return multiplier * collator.compare(a.title || "", b.title || "");
    });
    return list;
  }

  function renderDirectoryPagination(total, pageCount) {
    const box = document.getElementById("directoryPagination");
    if (!box) return;
    const page = Math.min(Math.max(1, state.directoryPage), Math.max(1, pageCount));
    const from = total ? ((page - 1) * state.directoryRows) + 1 : 0;
    const to = Math.min(total, page * state.directoryRows);
    const pages = [];
    for (let value = Math.max(1, page - 2); value <= Math.min(pageCount, page + 2); value += 1) pages.push(value);
    box.innerHTML = `
      <span>Mostrando <strong>${from}–${to}</strong> de <strong>${total}</strong> documentos.</span>
      <div class="directory-page-buttons">
        <button type="button" data-directory-page="first" ${page <= 1 ? "disabled" : ""} aria-label="Primeira página">«</button>
        <button type="button" data-directory-page="prev" ${page <= 1 ? "disabled" : ""} aria-label="Página anterior">‹</button>
        ${pages.map(value => `<button type="button" data-directory-page="${value}" class="${value === page ? "active" : ""}" aria-current="${value === page ? "page" : "false"}">${value}</button>`).join("")}
        <button type="button" data-directory-page="next" ${page >= pageCount ? "disabled" : ""} aria-label="Próxima página">›</button>
        <button type="button" data-directory-page="last" ${page >= pageCount ? "disabled" : ""} aria-label="Última página">»</button>
      </div>
    `;
  }

  function renderDirectory() {
    const container = document.getElementById("directoryGrid");
    const tbody = document.getElementById("directoryTableBody");
    if (!container || !tbody) return;
    const documents = getDocuments();

    const sortSelect = document.getElementById("directorySortSelect");
    const rowsSelect = document.getElementById("directoryRowsSelect");
    if (sortSelect) sortSelect.value = state.directorySort;
    if (rowsSelect) rowsSelect.value = String(state.directoryRows);
    syncDirectorySortHeaders("[data-directory-sort-field]", state.directorySort);

    if (!documents.length) {
      tbody.innerHTML = `<tr><td colspan="6">${emptyStateHtml("Nenhum documento no diretório ainda", "Adicione documentos ao Acervo e gere o manifesto.")}</td></tr>`;
      renderDirectoryPagination(0, 1);
      return;
    }

    const sorted = sortedDirectoryDocuments();
    const pageCount = Math.max(1, Math.ceil(sorted.length / state.directoryRows));
    state.directoryPage = Math.min(Math.max(1, state.directoryPage), pageCount);
    prefSet(HUB_PREF_KEYS.directoryPage, String(state.directoryPage));
    const start = (state.directoryPage - 1) * state.directoryRows;
    const pageDocs = sorted.slice(start, start + state.directoryRows);

    patchDirectoryRows(tbody, pageDocs.map(doc => {
      const fileUrl = doc.pdfUrl || doc.sourceUrl || "#";
      const category = doc.group || doc.category || categoryFromPath(fileUrl);
      return {
        key: `directory:${doc.id}`,
        signature: JSON.stringify([
          doc.id, doc.title, category, createdDateText(doc), directoryFileSize(doc),
          doc.thumbnailUrl, doc.thumbnailSrcset, fileUrl, doc.pdfUrl, doc.sourceUrl
        ]),
        html: `
          <tr>
            <td class="directory-thumb-cell">${thumbnailHtml(doc, "document")}</td>
            <td class="directory-name-cell"><strong>${escapeHtml(doc.title || "Documento")}</strong><small>${escapeHtml((fileUrl.split("/").pop() || "arquivo").replace(/%20/g, " "))}</small></td>
            <td><span class="directory-category">${escapeHtml(category || "Documentos")}</span></td>
            <td>${escapeHtml(createdDateText(doc))}</td>
            <td>${escapeHtml(formatFileSize(directoryFileSize(doc)))}</td>
            <td><div class="directory-actions"><button type="button" data-directory-doc="${escapeHtml(doc.id)}">Prévia</button><a class="secondary-button" href="${escapeHtml(openPdfAtPage(doc))}" target="_blank" rel="noopener">Abrir</a>${documentDownloadLink(doc)}<button type="button" class="favorite-toggle" data-favorite-toggle data-favorite-id="${escapeHtml(doc.id)}" data-favorite-kind="document" data-favorite-title="${escapeHtml(doc.title || "Documento")}" data-favorite-url="${escapeHtml(openPdfAtPage(doc))}" data-favorite-meta="${escapeHtml(category || "Documentos")}" aria-label="Adicionar aos favoritos" title="Adicionar aos favoritos">${favoriteStarSvg()}</button></div></td>
          </tr>
        `
      };
    }));

    renderDirectoryPagination(sorted.length, pageCount);
    schedulePdfThumbnailRender();
  }

  function setupResizableDirectoryTable(tableSelector, storageKey, defaults = [74, 360, 180, 140, 110, 250]) {
    const table = document.querySelector(tableSelector);
    if (!table || table.dataset.resizableReady === "1") return;
    table.dataset.resizableReady = "1";
    const headers = [...table.querySelectorAll("thead th")];
    if (!headers.length) return;
    let widths = prefGetJson(storageKey, null);
    if (!Array.isArray(widths) || widths.length !== headers.length) widths = defaults.slice(0, headers.length);
    const minWidths = [60, 180, 120, 110, 90, 190];
    let colgroup = table.querySelector("colgroup");
    if (!colgroup) {
      colgroup = document.createElement("colgroup");
      colgroup.innerHTML = headers.map(() => "<col>").join("");
      table.prepend(colgroup);
    }
    const cols = [...colgroup.children];
    const applyWidths = () => {
      widths = widths.map((value, index) => Math.max(minWidths[index] || 80, Number(value) || defaults[index] || 120));
      cols.forEach((col, index) => { col.style.width = `${widths[index]}px`; });
      headers.forEach((header, index) => { header.style.width = `${widths[index]}px`; });
      table.style.tableLayout = "fixed";
      table.style.width = `${widths.reduce((sum, value) => sum + value, 0)}px`;
    };
    applyWidths();
    headers.forEach((header, index) => {
      const handle = document.createElement("span");
      handle.className = "directory-column-resizer";
      handle.setAttribute("role", "separator");
      handle.setAttribute("aria-orientation", "vertical");
      handle.setAttribute("aria-label", `Redimensionar coluna ${header.textContent.trim()}`);
      header.appendChild(handle);
      let startX = 0;
      let startWidth = 0;
      const move = event => {
        if (!startX) return;
        widths[index] = Math.max(minWidths[index] || 80, startWidth + event.clientX - startX);
        applyWidths();
      };
      const finish = event => {
        if (!startX) return;
        startX = 0;
        document.body.classList.remove("directory-column-resizing");
        try { handle.releasePointerCapture(event.pointerId); } catch (_) {}
        prefSetJson(storageKey, widths.map(Math.round));
      };
      handle.addEventListener("pointerdown", event => {
        startX = event.clientX;
        startWidth = widths[index];
        document.body.classList.add("directory-column-resizing");
        handle.setPointerCapture(event.pointerId);
        event.preventDefault();
        event.stopPropagation();
      });
      handle.addEventListener("pointermove", move);
      handle.addEventListener("pointerup", finish);
      handle.addEventListener("pointercancel", finish);
      handle.addEventListener("click", event => { event.preventDefault(); event.stopPropagation(); });
    });
  }

  function setupResizableDirectoryTables() {
    setupResizableDirectoryTable("#directoryGrid .directory-table", HUB_PREF_KEYS.directoryColumnWidths);
    setupResizableDirectoryTable("#searchDirectory .directory-table", HUB_PREF_KEYS.searchDirectoryColumnWidths, [74, 440, 170, 130, 110, 250]);
  }

  window.HUB_HOME_DIRECTORY = Object.freeze({
    ready: true,
    sortedSearchDocumentResults,
    toggledDirectorySort,
    syncDirectorySortHeaders,
    renderSearchDirectory,
    renderDirectory,
    setupResizableDirectoryTables,
  });
  setupResizableDirectoryTables();
})();
