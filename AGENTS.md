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
