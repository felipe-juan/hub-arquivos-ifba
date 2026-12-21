# Design System Institucional IFBA — HUB Acadêmico BSI

## Fonte única de verdade
- [`css/hub-tokens.css`](css/hub-tokens.css): tokens de cor (Dark e Light com contraste WCAG AA+), tipografia (`Inter` / system sans + `tabular-nums`), escala de raios concêntricos (`4px / 6px / 8px / 12px`), alturas de controle (`32px / 38px / 44px`), espaçamento e aliases de compatibilidade.
- [`css/hub-ui.css`](css/hub-ui.css): primitivos compartilhados de interface — faixa institucional (`.hub-inst-strip`), cabeçalho de página (`.hub-page-header`), botões (`.hub-button`, `.hub-icon-button`), cards (`.hub-card`), campos (`.hub-field`), controle segmentado (`.hub-segmented`), badges (`.hub-badge`), callouts (`.hub-callout`), KPIs (`.hub-kpi-grid`), tabelas (`.hub-table-shell`), barra de fonte oficial (`.hub-source-bar`), rodapé institucional (`.hub-inst-footer`), estados vazios e toasts.
- [`sidebar/sidebar.css`](sidebar/sidebar.css) e [`sidebar/sidebar.js`](sidebar/sidebar.js): shell canônico lateral/móvel, marca geométrica institucional IFBA e conjunto uniforme de ícones SVG (`window.HUB_ICONS`).

## Regras de consistência (verificadas automaticamente)
1. Toda página pública (`index.html`, `document-viewer.html`, `offline.html` e cada app em `apps/*/`) carrega `css/hub-tokens.css` e `css/hub-ui.css`.
2. Nenhum gradiente decorativo (`linear-gradient`, `radial-gradient`, `conic-gradient`) ou `backdrop-filter` fora do Easter Egg isolado `apps/doom/`.
3. Nenhum bloco `<style>` inline acima de 2 KB.
4. Zero `!important` e zero seletores `#id` nas folhas do design system e dos apps unificados.
5. Verificação automatizada via `python3 scripts/audit_consistency.py` e `python3 scripts/audit_css.py`.
