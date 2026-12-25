# Guia de Manutenção Semestral — HUB Acadêmico BSI (IFBA VCA)

Runbook enxuto para viradas de semestre (ex.: **2027.1 → 2027.2**), atualização do acervo, validação local e operação do Assistente no Cloudflare Worker + D1.

> **Regra obrigatória de release (veja também `AGENTS.md`):** toda atualização com novas funcionalidades, mudanças de UX ou correções de bugs **deve** incrementar `VERSION` (`PATCH` para correções, `MINOR` para recursos/UX, `MAJOR` para quebras), rodar `python3 scripts/build_production_assets.py` (que propaga a versão automaticamente para todo o projeto) e atualizar `README.md` antes do commit.

---

## 1. Arquivos Canônicos (Single Source of Truth)

Altere sempre os arquivos-fonte canônicos abaixo — **nunca** edite manualmente arquivos gerados em `assets/build/` ou `apps/build/`.

| O que mudou no semestre | Arquivo(s) canônico(s) | Observações |
| --- | --- | --- |
| **Horários e ofertas de turmas** | `apps/assistente/offline-academic.json` (`period`, `offerings`, `scheduleEntries`, `professors`, `source`) | Mantenha turmas distintas separadas (ex.: `PE` T3 segunda vs. T4 quinta). Copie o arquivo idêntico para `../hub-assistente-ifba/src/data/offline-academic.json`. |
| **Calendário Acadêmico** | `apps/calendario/data/calendar-data.js`, `apps/assistente/offline-academic.json` (`calendar2027`), `js/home-tools.js` (`CRITICAL_DEADLINES_2027`) | Use datas ISO `YYYY-MM-DD` parseadas localmente (`new Date(y, m - 1, d)`) para evitar erro de fuso horário. |
| **Acervo de PDFs e metadados** | Pasta `documents/` + `scripts/update_content.py` | Gera `documents/manifest-summary.json`, `documents/search-index.json` e miniaturas. Copie `manifest-summary.json` atualizado para `../hub-assistente-ifba/src/data/manifest-summary.json`. |
| **Currículo (PPC 2024 / 2017) e regras NAES** | `data/curriculum.json`, `data/academic-rules.json`, `apps/fluxogramas/data/fluxogramas-data.js` | Regras oficiais: frequência 75%, Art. 73 (mín. 3 disciplinas), regra dos 60% (`1.854h / 3.090h`), ACC `110h` + ACEX `330h` (PPC 2024) ou ACC `200h` (PPC 2017). |
| **Catálogo de Apps, Links e Ícones** | `sidebar/hub-registry.json` (fonte única para Home, Sidebar, Busca e Command Palette) | Preserve `apps/assistente/config.js` (`apiBaseUrl`) intacto. |
| **Base de Conhecimento e Triggers do Assistente** | `apps/assistente/offline-data.json`, `apps/assistente/assistant-core.js`, `../hub-assistente-ifba/src/index.js` | Sempre rode os testes de roteamento, desambiguação e Golden Prompts após editar triggers ou FAQ. |
| **HTML compartilhado (favicons, tema, PWA)** | `partials/head-icons-theme.html`, `manifest.webmanifest`, `service-worker.js` | Injetado automaticamente em `index.html` e `apps/*/index.html` durante o build. |

---

## 2. Build Determinístico e Validação Local

Execute sempre na raiz de `~/hub-arquivos-ifba`:

```bash
# 1. Build idempotente (rodar 2x e conferir zero diff na 2ª execução)
python3 scripts/build_production_assets.py
git diff --stat
python3 scripts/build_production_assets.py
git diff --exit-code

# 2. Validação estrutural, consistência, CSS tokens, contraste e orçamento Brotli (< 72.000 B)
python3 scripts/validate_site.py
python3 scripts/audit_consistency.py
python3 scripts/audit_css.py
python3 scripts/audit_contrast.py
python3 scripts/check_inline_scripts.py
python3 scripts/check_performance_budget.py

# 3. Testes unitários de lógica pura, Assistente, Easter Eggs e Worker
node scripts/test_grade_planner.mjs
node scripts/test_prereq_flow.mjs
node scripts/test_pure_logic.mjs
node scripts/test_meu_bsi_and_worker.mjs
node scripts/test_assistente_routing.mjs
node scripts/verify_assistente_golden.mjs
node scripts/test_easter_eggs.mjs
node scripts/test_hub_search.mjs
node scripts/test_runtime_regressions.cjs
python3 scripts/test_assistente_web.py

# 4. Smoke test visual e de runtime (Playwright — 360px e 1280px, Dark/Light/Pixel)
npm install --no-audit --no-fund
npx playwright install --with-deps chromium
npm run test:smoke

# 5. Limpeza antes do commit
rm -rf scripts/__pycache__
```

> **Atenção ao orçamento de performance:** `scripts/check_performance_budget.py` exige que o bundle crítico inicial da Home fique abaixo de `72.000 B` (Brotli). Recursos opt-in (`assets/pixel-mode.css`, `js/offline-runner.js`, `js/home-tools.js`, `pdf-lib`, parser de PDF do SUAP) devem permanecer sob demanda.

---

## 3. Cloudflare Worker & Banco D1 (`hub-assistente-db`)

No repositório irmão `~/hub-assistente-ifba`:

```bash
cd ~/hub-assistente-ifba

# Conferir migrações pendentes no D1 remoto
npx wrangler d1 migrations list hub-assistente-db --remote

# Aplicar novas migrações (ex.: 0003_query_logs_qa_audit.sql)
npx wrangler d1 migrations apply hub-assistente-db --remote

# Publicar nova versão do Worker
npx wrangler deploy
```

> Antes de fazer `wrangler deploy`, confirme que `src/data/offline-academic.json` e `src/data/manifest-summary.json` estão em paridade exata com `~/hub-arquivos-ifba/` (o teste `node scripts/test_meu_bsi_and_worker.mjs` valida essa igualdade automaticamente).

### Consulta rápida no D1 (se precisar via CLI)

```bash
npx wrangler d1 execute hub-assistente-db --remote --command \
  "SELECT id, created_at, query_text, intent, is_fallback, disambiguated, feedback FROM query_logs ORDER BY id DESC LIMIT 30;"
```

---

## 4. Auditoria de Perguntas & Respostas Reais (`logs_gui.py`)

O utilitário `logs_gui.py` (disponível em `~/hub-assistente-ifba/logs_gui.py` e `~/hub-arquivos-ifba/scripts/logs_gui.py`) permite auditar pares **Pergunta → Resposta gerada** armazenados em `query_logs` (sem nenhum dado pessoal/PII):

- **Interface gráfica (Tkinter, Dark Mode "Barely Green"):**
  ```bash
  python3 scripts/logs_gui.py
  ```
  - Filtros rápidos: **Todos**, **Só fallbacks**, **Só ambíguas**, **Só 👎**.
  - Busca ao vivo em perguntas e respostas.
  - Cards expansíveis mostrando timestamp, `intent`, badges de status e resposta completa.
  - Exportação em 1 clique para **Markdown (`.md`)** ou **CSV (`.csv`)**.

- **Modo headless / terminal (exportação em lote):**
  ```bash
  # Exportar apenas fallbacks e votos negativos para revisão de triggers
  python3 scripts/logs_gui.py --filter fallback --export-md /tmp/fallbacks.md
  python3 scripts/logs_gui.py --filter downvote --export-csv /tmp/downvotes.csv
  python3 scripts/logs_gui.py --search "estágio" --limit 100
  ```

### Fluxo recomendado após cada revisão de logs
1. Exporte os **fallbacks** e **👎** do mês.
2. Adicione sinônimos, correções de abreviações ou novos tópicos em `apps/assistente/offline-data.json` e `apps/assistente/assistant-core.js`.
3. Inclua um novo caso de regressão em `scripts/test_assistente_routing.mjs`.
4. Sincronize com `~/hub-assistente-ifba`, valide e publique o Worker.
