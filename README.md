# HUB Arquivos IFBA — SI

> [!IMPORTANT]
> ### Todo o código deste repositório foi criado com apoio de IA generativa a partir de instruções, ideias, testes e revisões humanas.
>
> O mantenedor humano atuou como **idealizador, testador, revisor, curador de conteúdo e validador visual/funcional**, fornecendo os arquivos oficiais, descrevendo problemas, testando em navegador/GitHub Pages e conduzindo a direção do produto.

O projeto é uma iniciativa estudantil independente e complementar. Para decisões acadêmicas, consulte sempre os documentos, o SUAP e os canais oficiais do IFBA Campus Vitória da Conquista.

## Versão atual

**v0.4.0**

Principais entregas desta versão:

- **Identidade institucional IFBA modernizada:** tipografia **IBM Plex Sans** + **IBM Plex Mono** com numerais tabulares (`tabular-nums`), sidebar verde institucional coesa nos modos escuro e claro (contraste WCAG AA+/AAA), marca oficial **“F”** da Rede Federal (10 elementos) corrigida em toda a interface e nos favicons (`favicon.svg`, `favicon.ico` e ícones PNG), e ícones SVG unificados em todo o HUB.
- **Novos apps e melhorias de UX:** **Montador de Grade BSI (2027.1)** simplificado em fluxo de 2 etapas com detecção de choques, pré-requisitos, faltas (75%) e CAP; **Protocolos & Requerimentos** com checklist, consulta de disciplinas aptas ao ACP e gerador de texto formal para CORES/SEI; calculadora unificada **Média, Final, Faltas & CAP** na página inicial; validador CAAC no **Barema**; progresso curricular de 60% e quadro de equivalências nos **Fluxogramas**.
- **Motor de busca reformulado:** preservação de compostos com hífen (`pré-requisito`, `co-requisito`, `pós-graduação`), casamento por fronteira de palavra, cobertura estrita AND-first, ranqueamento por frase exata/proximidade/TF saturado e destaque sem ruído de substrings.
- **SEO técnico em `pt-BR` e `sitemap.xml`:** títulos, meta descriptions, links canônicos absolutos, Open Graph + Twitter Card (`assets/og-hub-ifba.png`), JSON-LD estruturado (`WebSite`, `CollectionPage`, `WebApplication`), `robots.txt` e geração determinística de `sitemap.xml`.
- **Modo Pixel (`Monocraft`) sob demanda:** Easter egg visual alternativo ao DOOM, com carregamento preguiçoso (0 bytes adicionais no carregamento padrão).

## Sobre o projeto

O **HUB Arquivos IFBA** (`https://felipe-juan.github.io/hub-arquivos-ifba/`) é um portal estático criado para reunir documentos oficiais, links institucionais e aplicativos acadêmicos para estudantes do **Bacharelado em Sistemas de Informação (BSI)** do **IFBA Campus Vitória da Conquista**, com recursos úteis também para outros cursos do campus.

A interface, a busca documental, o visualizador de PDF, as preferências e quase todos os aplicativos rodam 100% no navegador (com suporte offline via Service Worker) e são publicados diretamente no GitHub Pages. O **Assistente do HUB** e a busca de **TCCs no RI-IFBA** consomem a API complementar em `hub-assistente-ifba` (Cloudflare Worker), com fallback local offline.

## Apps acadêmicos

| App | Rota | O que resolve |
|---|---|---|
| **Assistente do HUB** | `apps/assistente/` | Consulta conversacional de horários 2027.1, professores, e-mails, estágio (regras e grupos), matrícula, protocolo, TCC, ACC e documentos com atribuição de fontes e relato via WhatsApp. |
| **Montador de Grade BSI** | `apps/grade/` | Montagem da grade semanal 2027.1 em 2 etapas, detecção de choques (Art. 76), conferência de pré-requisitos sincronizada com o Fluxograma, limite de faltas (75%), cálculo do CAP (Art. 120) e exportação `.ics`. |
| **Protocolos & Requerimentos** | `apps/protocolos/` | Checklist de documentos, prazos do Calendário 2027, consulta oficial de disciplinas aptas ao ACP (Res. CONSEPE 153/2024) e gerador de requerimentos prontos para CORES/SEI. |
| **Calendário Acadêmico 2027** | `apps/calendario/` | Visualizações por ano, mês, linha do tempo, cards e PDF oficial (Graduação, Subsequente e Integrado), com busca e exportação `.ics`. |
| **Barema de ACC** | `apps/barema/` | Consulta e simulador de horas complementares (110h no PPC 2024; 200h nas matrizes 2010–2017) com validador de prontidão para envio à CAAC. |
| **Fluxogramas Curriculares** | `apps/fluxogramas/` | Matrizes interativas (PPC 2024 e 2017), pré-requisitos, progresso de 60% para estágio/CAAC, quadro de equivalências e visualização dos PDFs oficiais. |
| **Repositório de TCCs BSI** | `apps/tccs/` | Busca de monografias e trabalhos de conclusão de curso integrados ao Repositório Institucional do IFBA (RI-IFBA) por tema, aluno, orientador ou ano. |
| **Média, Final, Faltas & CAP** | `index.html#media-final` | Cálculo de média parcial/final, tabela rápida da prova final, margem de faltas (75%) e estimativa de CAP diretamente na página inicial. |
| **Onde resolvo isso?** | `index.html#onde-resolvo` | Guia rápido indicando setor, contato, documento normativo e checklist para demandas acadêmicas recorrentes. |

## Recursos principais

### Busca geral e indexação

A busca local (`js/search-engine.js`, executada em Web Worker via `js/search-worker.js`) pesquisa documentos PDF indexados (`documents/manifest-summary.json` + `documents/search-index.json`), apps, links e respostas rápidas:

- preservação de compostos portugueses (`pré-requisito`, `co-requisito`, `pós-graduação`, `semi-presencial`) sem quebrar em prefixos soltos;
- casamento por fronteira de palavra e cobertura **AND-first** em consultas com vários termos;
- ranqueamento por frase exata, cobertura total, proximidade no trecho, TF saturado e concisão do título;
- trechos centrados na frase/agrupamento encontrado e destaque consistente em cards, diretório, prévia e visualizador de PDF (`document-viewer.html`);
- operadores suportados: `"expressão exata"`, `termo1 AND termo2`, `termo1 OR termo2`, `-exclusão`;
- atalhos de teclado: `/` (foco na busca), `Ctrl+K` / `Cmd+K` (busca global), `Esc` (fechar/limpar), `↑`/`↓`/`Enter`.

### Design system, sidebar e consistência

- Fonte única de tokens e componentes em `css/hub-tokens.css`, `css/hub-ui.css` e `js/design-system.js` (`window.HUB_ICONS` e `window.HUB_UI`).
- Sidebar compartilhada (`sidebar/sidebar.js` + `sidebar/sidebar.css`) com identidade verde institucional nos modos Escuro e Claro, busca global (`sidebar/hub-search.js`), favoritos sincronizados, controle de tema (Automático / Escuro / Claro), atalhos para Portal IFBA e SUAP e botão **Reportar** via WhatsApp com contexto da página.
- Regras detalhadas em `DESIGN_SYSTEM.md`, auditadas automaticamente por `scripts/audit_consistency.py` e `scripts/audit_css.py`.

### Funcionamento offline e cache

O `service-worker.js` mantém o shell principal, os assets com hash de conteúdo (`assets/build/` e `apps/build/`) e os dados essenciais em cache local. Quando uma nova versão é publicada, o HUB exibe o aviso **Atualizar agora** sem exigir `Ctrl + Shift + R`.

### Easter eggs

- **DOOM clássico (`apps/doom/`):** acessível pesquisando `doom` na busca principal do HUB.
- **Modo Pixel (`Monocraft`):** clique **5 vezes rápidas** no logotipo quadriculado do IFBA na sidebar (ou digite `monocraft` / `/pixel` na busca principal) para ativar a interface pixelada sob demanda, com botão flutuante **Modo Pixel · Voltar ao normal** para desativar a qualquer momento. A fonte e o CSS (`assets/pixel-mode.css`) só são baixados quando o modo é ativado.

## Desenvolvimento, build e validação

Para rodar localmente:

```bash
cd ~/hub-arquivos-ifba
python3 -m http.server 8003
```

Para reconstruir assets com hash determinístico e gerar `sitemap.xml`:

```bash
python3 scripts/build_production_assets.py
```

Para executar a suíte completa de validação (mesmas verificações do CI `.github/workflows/validate.yml`):

```bash
python3 scripts/validate_site.py
python3 scripts/audit_consistency.py
python3 scripts/audit_css.py
python3 scripts/check_inline_scripts.py
python3 scripts/test_markup_safety.py
python3 scripts/test_production_asset_resolution.py
python3 scripts/test_host_verifier.py
python3 scripts/test_links_toggle_intrinsic.py
python3 scripts/check_doom_runtime.py --allow-missing
python3 scripts/update_content.py --check-only --skip-inline
python3 scripts/check_performance_budget.py
node scripts/test_search_engine.cjs
node scripts/test_hub_search.mjs
node scripts/test_grade_planner.mjs
node scripts/verify_assistente_golden.mjs
node scripts/test_assistente_routing.mjs
python3 scripts/test_assistente_web.py
```

### Verificação automática do Assistente (Golden Prompts)

A suíte canônica em `scripts/assistente-golden-prompts.json` protege os fluxos críticos do Assistente (horários, datas relativas determinísticas em `America/Bahia`, conversas multi-turno, calendário visual-first, mídias/GIFs embutidos, regras curriculares, protocolos e anti-colisões) tanto na engine offline quanto no Cloudflare Worker:

```bash
# Verificação completa local (Offline + Worker + paridade + ordem DOM/mídia)
node scripts/verify_assistente_golden.mjs --require-worker

# Smoke test pós-deploy contra o Worker em produção
node scripts/verify_assistente_golden.mjs --live

# Ativar o hook pre-push opcional para rodar automaticamente ao alterar o Assistente
bash scripts/install_git_hooks.sh
```

No repositório do Worker (`~/hub-assistente-ifba`), `npm run verify` / `npm test` valida `src/index.js` contra a suíte, e o gancho `predeploy` bloqueia automaticamente qualquer `npm run deploy` que quebre um caso golden.

**Como adicionar um novo caso golden:** ao corrigir um bug ou criar um gatilho/mídia no Assistente, adicione uma nova entrada em `cases` dentro de `scripts/assistente-golden-prompts.json` (com `id`, `category`, `mockNowBahia` se depender da data atual, e `turns` com `user` + `expect`), sincronize a cópia em `~/hub-assistente-ifba/scripts/assistente-golden-prompts.json` e execute `node scripts/verify_assistente_golden.mjs --require-worker`.

## Fontes oficiais, limitações e licença

Este site não substitui a Coordenação de BSI, a CORES, o SUAP, o SEI, os editais ou os regulamentos publicados oficialmente pelo IFBA. Confira sempre a fonte institucional antes de decisões acadêmicas.

O código-fonte deste repositório é licenciado sob a **Licença MIT**. Documentos oficiais, PDFs, planilhas institucionais, o bundle do DOOM e a fonte `Monocraft` mantêm suas respectivas licenças originais.
