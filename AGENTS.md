# Regras Obrigatórias para Agentes e Contribuidores — HUB Arquivos IFBA

## Regra Obrigatória de Versionamento & README (NUNCA PULAR)

> **TODA alteração que entregue novas funcionalidades, melhorias de UX ou correções de bugs DEVE, antes do commit:**
> 1. **Incrementar a versão canônica SemVer** no arquivo-fonte único [`VERSION`](VERSION):
>    - **`PATCH`** (`0.5.x`) para correções de bugs, ajustes de texto/dados ou micro-melhorias.
>    - **`MINOR`** (`0.x.0`) para novas funcionalidades, novos sub-apps ou upgrades relevantes de UX.
>    - **`MAJOR`** (`x.0.0`) para mudanças incompatíveis de arquitetura ou contratos de dados.
> 2. **Rodar `python3 scripts/build_production_assets.py`** para propagar `VERSION` automaticamente para `package.json`, `index.html`, `js/design-system.js`, `js/performance-monitor.js`, `js/search-worker.js`, `app.js`, `service-worker.js`, `sidebar/*-registry.json`, `performance-budget.json`, `scripts/hub-assistente-release.json` e `assets/build-manifest.json`.
> 3. **Atualizar [`README.md`](README.md)** com a nova versão (`**vX.Y.Z**`) e refletir quaisquer mudanças em funcionalidades, sub-apps, arquitetura, scripts ou comandos.
> 4. **Validar sincronização e idempotência** executando `python3 scripts/build_production_assets.py` duas vezes (0 diff na 2ª execução) e `python3 scripts/validate_site.py` (que bloqueia commits se `VERSION` divergir de `README.md`, `package.json` ou artefatos gerados).

---

## Invariantes Críticas do Repositório

- **API do Assistente:** Nunca altere `apiBaseUrl` em `apps/assistente/config.js` (`https://hub-assistente-ifba.felipejuan.workers.dev`).
- **Tokens Visuais:** Preserve Dark Mode "Barely Green" (`#0C0F0D`, `#131715`, `#1A201D`, `#0A0D0B`, `#262F2A`, `#333F39`, `#EFF3F1`, `#BFC8C3`, `#8E9B94`), Light Mode, `Modo Pixel`, zero cores literais fora de `css/hub-tokens.css` (`scripts/audit_css.py`) e contraste WCAG AA/AAA (`scripts/audit_contrast.py`).
- **Retrocompatibilidade:** Nunca quebre chaves existentes do `localStorage` ("Meu BSI"), URLs favoritadas ou links compartilhados `#g=`.
- **Subpath GitHub Pages:** Todas as rotas, manifests, ícones e Service Worker devem funcionar sob `/hub-arquivos-ifba/`.
- **Orçamento Brotli:** Mantenha o bundle crítico da Home confortavelmente abaixo de `72,000 B` (`scripts/check_performance_budget.py`). Recursos pesados (`assets/pixel-mode.css`, `js/offline-runner.js`, `js/home-tools.js`, `apps/protocolos/generator.js`, `pdf-lib`, parser SUAP, QR Code) devem permanecer estritamente sob demanda.
- **Limpeza:** Remova `scripts/__pycache__` antes de commitar.

---

## Contrato de UX/UI do HUB (`v1.0.0` — Auditado em CI)

> **TODAS as superfícies (`index.html`, `apps/*`, `document-viewer.html`, `offline.html`) DEVEM seguir o Design System unificado em `css/hub-tokens.css` + `css/hub-ui.css`, validado automaticamente por `scripts/validate_site.py`, `scripts/audit_consistency.py`, `scripts/audit_css.py` e `scripts/audit_contrast.py`:**
>
> 1. **Cabeçalho obrigatório `.hub-app-header` (sem overrides por app):**
>    - **Slot esquerdo (`.hub-app-header-main`):** badge de ícone canônico (`.hub-app-header-icon` com `data-icon-tone` e SVG iguais aos de `sidebar/hub-registry.json`), título visível (`<h1 class="hub-app-header-title">`; em painéis embutidos na Home como `#media-final`, usar `<h2>` para preservar `<h1>` único) e **exatamente 1 linha** de subtítulo/metadados concisos (`<p class="hub-app-header-sub">`).
>    - **Slot direito (`.hub-app-header-actions`):** no máximo **2 a 3 ações/pílulas compactas** centralizadas verticalmente no desktop (`min-height: var(--app-header-h, 56px)`) e com área de toque `>= 40px` no mobile.
> 2. **Regra das 2 Faixas Acima do Espaço de Trabalho & 1 CTA Verde Primário:**
>    - No máximo **2 faixas compactas** acima do workspace principal: `(1) .hub-app-header` + `(2) .hub-toolbar` opcional de linha única.
>    - No máximo **1 CTA verde primário** (`.hub-button--primary` / `.hub-btn--primary`) por tela ou painel; nunca criar paredes de botões verdes em cards repetidos.
> 3. **Primitivos compartilhados primeiro (zero duplicação ad-hoc):**
>    - Use sempre `.hub-app-header`, `.hub-toolbar`, `.hub-button`/`.hub-btn` (`--primary`, `--secondary`, `--ghost`, `--danger`, `--sm`, `--lg`), `.hub-segmented`, `.hub-card`, `.hub-field`, `.hub-badge`, `.hub-callout`, `.hub-empty` e `.hub-modal` antes de criar classes locais.
>    - Números, horas, notas e datas devem usar `font-variant-numeric: tabular-nums`; links nunca podem cair no roxo padrão do navegador (`:visited` sempre tokenizado).
> 4. **Proibições explícitas:**
>    - Nunca repetir eyebrow institucional (`IFBA · Campus Vitória da Conquista...`) dentro de `<header>` de sub-apps (já exibido na sidebar/barra mobile).
>    - Nunca adicionar botões redundantes `← HUB` / `Voltar ao HUB` dentro do shell.
>    - Nunca deixar um sub-app sem cabeçalho/título visível (`<h1>`), nem sobrescrever padding/título/borda de `.hub-app-header` em `apps/*/app.css`.
>    - Nunca introduzir cores literais fora de `css/hub-tokens.css` (`raw_colors=0`), seletores `#id` (`ids=0`), gradientes ou `backdrop-filter` fora de `apps/doom/`.
> 5. **Paridade de Superfícies Especiais, Mobile (`360px`) & Temas:**
>    - `apps/assistente/` (`.assistant-header`) e `document-viewer.html` (`.toolbar` + `<h1 id="docTitle">`) mantêm suas barras operacionais alinhadas ao token `--app-header-h` (`56px`), tipografia e borda inferior `--ifba-border`; `offline.html` usa `.hub-app-header`.
>    - Toda tela deve manter zero overflow horizontal e zero recorte à direita em desktop (`1280px–1440px`) e mobile (`360px–412px`, alvos touch `>= 40px`), com paridade total entre Dark Mode ("Barely Green"), Light Mode e `Modo Pixel`.
> 6. **Raios Concêntricos & Taxonomia de Ícones de Plataforma (Auditados em CI):**
>    - **Concentricidade óptica (`R_outer = R_inner + padding`):** todo container arredondado com controles aninhados usa tokens pareados de `css/hub-tokens.css` (`--radius-toolbar: calc(var(--radius-ctrl) + var(--pad-toolbar))` = `16px` / `8px` pad / `8px` inner; `--radius-segmented: calc(var(--radius-segmented-item) + var(--pad-segmented))` = `8px` / `3px` pad / `5px` inner; `.hub-toolbar` sempre com `overflow: visible` para nunca cortar anéis `:focus-visible`). Controles compostos de busca (`[ícone] [input] [×]`) concentram altura (`--ctrl-md`), borda, raio e `:focus-within` exclusivamente no wrapper, mantendo o `<input>` interno sem borda, sem `box-shadow` e sem `.hub-field`. No `Modo Pixel`, todos os tokens de raio zeram para `0px`.
>    - **Ícones por plataforma em `sidebar/hub-registry.json`:** todo link `instagram.com` (ou rótulo `Instagram ...`) usa obrigatoriamente `icon: "instagram"` + `accent: "violet"`; todo link WhatsApp (`wa.me` / `chat.whatsapp.com`) usa `icon: "phone"` + `accent: "emerald"`; todo `mailto:` usa `icon: "mail"`. Regra travada em `scripts/audit_consistency.py`.
