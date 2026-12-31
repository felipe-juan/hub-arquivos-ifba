# HUB Arquivos IFBA — SI

> [!IMPORTANT]
> ### Todo o código deste repositório foi criado com apoio de IA generativa a partir de instruções, ideias, testes e revisões humanas.
>
> O mantenedor humano atuou como **idealizador, testador, revisor, curador de conteúdo e validador visual/funcional**, fornecendo os arquivos oficiais, descrevendo problemas, testando em navegador/GitHub Pages e conduzindo a direção do produto.

O projeto é uma iniciativa estudantil independente e complementar. Para decisões acadêmicas, consulte sempre os documentos, o SUAP e os canais oficiais do IFBA Campus Vitória da Conquista.

## Versão atual

**v1.0.6** *(fonte canônica única em [`VERSION`](VERSION), propagada automaticamente no build e validada em CI)*

Principais entregas acumuladas até a **v1.0.6**:

- **Correção estrutural dos visualizadores de PDF embutidos (`v1.0.6`):** correção do modo **Documento** em `apps/fluxogramas/` (onde `.pdf-placeholder` com `display: grid` sobrescrevia `.hide` e ficava permanentemente visível com `420px` acima do PDF, fragmentando a frase em blocos verticais com ponto final órfão) e alinhamento em `apps/calendario/`; palco flexível em altura cheia (`clamp(540px, calc(100dvh - 230px), 920px)` no desktop), overlay `.pdf-placeholder[hidden]` ocultado imediatamente ao carregar, recarregamento automático ao abrir em modo Documento, barra de ações enxuta (`Abrir no Visualizador`, `Abrir PDF original`, `Baixar PDF`, `Recarregar`) e card compacto com 1 toque para `document-viewer.html` no mobile (`<= 760px`).

- **Botões de favorito 1:1 perfeitos e paginação de linhas completas no Acervo (`v1.0.5`):** padronização geométrica estrita `1:1` (`aspect-ratio: 1 / 1`, `padding: 0`, `line-height: 0`) em todos os botões de favorito (`.favorite-toggle`), ícones quadrados de ação (`.doc-action-icon`) e fechamento (`.modal-close`, `.hub-icon-button`) com estrela SVG centralizada matematicamente e recuo equilibrado (`top`/`right` simétricos + raio concêntrico dentro de `.doc-thumb`); paginação consciente do número real de colunas renderizadas (`window.HUB_GRID_PAGINATION` + `ResizeObserver` com `requestAnimationFrame`) no **Acervo**, **Links** e **Apps**, garantindo linhas sempre completas na carga inicial, em `Ver mais`, em `Mostrar menos` e ao alternar colunas (`Automático`, `2`–`6+`), redimensionar a janela ou recolher/expandir a sidebar.

- **Reordenação canônica dos Apps por frequência real de uso (`v1.0.4`):** lista oficial de aplicativos internos reorganizada em `sidebar/hub-registry.json` (e propagada para `sidebar/apps-registry.json`, `sidebar/sidebar.js`, `data.js`, `apps/catalog.json`, rodapé de `index.html` e tabela do `README.md`) na ordem: **Assistente → Média e Final → Calendário 2027 → Fluxogramas → Montador de Grade → Protocolos → Barema (ACC) → TCCs BSI**, preservando integralmente IDs, URLs, ícones, tons e ordens customizadas do usuário no `localStorage`.

- **Limpeza de cascata CSS e auditoria geométrica real (`v1.0.3`):** remoção do conflito de cascata em `js/design-system.js` (que injetava `.hub-field` dentro de campos compostos de busca como `.searchbox` no Barema e `.inline-search` no Fluxogramas, causando protrusão vertical do `<input>`); unificação estrutural dos wrappers compostos de busca (`[ícone] [input sem borda/sombra] [×]`) em `css/hub-ui.css` e `assets/pixel-mode.css` com destaque de foco exclusivamente no wrapper via `:focus-within`; alinhamento exato de altura (`--ctrl-md`: `38px` desktop / `42px` mobile) e raio concêntrico (`16px` externo / `8px` padding / `8px` interno) em todas as `.hub-toolbar`, `<select>`, `.hub-segmented` e `.view-toggle` (corrigindo também o chevron de `<select>` no tema claro do Barema e o overflow mobile `360px` em `apps/grade/` e `apps/calendario/`), validado por auditoria geométrica real em navegador headless (0 violações em 10 rotas × `1280px` e `360px`).

- **Auditoria de micro-consistência visual (`v1.0.2`):** correção do ícone e destaque de **Instagram GruPy-VCA** (`instagram` + `violet`) e agrupamento coeso dos links irmãos de Instagram e Linktree em `sidebar/hub-registry.json` com trava automática por plataforma em `scripts/audit_consistency.py`; sistema matemático de **raios concêntricos** (`R_outer = R_inner + padding` via `--radius-toolbar`, `--radius-segmented`, `--radius-ctrl`, `--radius-card` em `css/hub-tokens.css`, zerando para `0px` no `Modo Pixel`) aplicado em toolbars, cards de filtro (como `Calendário 2027`), controles segmentados, popovers, toasts e sidebar; eliminação de corte de anéis `:focus-visible` (`overflow: visible` em `.hub-toolbar`); alinhamento uniforme de altura (`36px`) e chevron customizado consistente em todos os `<select>` do HUB; e documentação das regras de concentricidade e ícones de plataforma em `AGENTS.md`.

- **Polimento visual & consistência da Home (`v1.0.1`):** espaçamento vertical equilibrado (`28px`) entre `Mostrar mais` / `Mostrar menos` (e a última grade) e a linha divisória do rodapé; toast de atualização compacto ajustado ao conteúdo (`width: fit-content`, ícone de status e botão acessível `×` para fechar); rótulos do rodapé sincronizados 1-para-1 com `sidebar/hub-registry.json` (`Assistente`, `Montador de Grade`, `Protocolos`, `Calendário 2027`, `Barema (ACC)`, `Fluxogramas`, `TCCs BSI`, `Média e Final`); e suavização dos botões repetidos `Abrir` nos cards de links/recursos da Home para superfície neutra com borda/hover de destaque e indicador `↗` em links externos (`>= 40px` no mobile).

- **Release Major v1.0.0 — Sistema de Design Unificado (SSOT), Densidade Equilibrada & Blindagem contra Deriva em Todo o HUB:** consolidação definitiva dos primitivos compartilhados em [`css/hub-tokens.css`](css/hub-tokens.css) e [`css/hub-ui.css`](css/hub-ui.css) (`.hub-app-header`, `.hub-toolbar`, `.hub-button`/`.hub-btn` com variantes `--primary`/`--secondary`/`--ghost`/`--danger`, `.hub-segmented`, `.hub-card`, `.hub-empty`, `.hub-modal`, `.hub-badge`, `:visited` tokenizado globalmente e paridade integral com `Modo Pixel`), aplicados em **todas as superfícies** (`index.html` + `#media-final`, `Fluxogramas`, `Barema`, `Montador de Grade`, `Protocolos`, `Calendário 2027`, `TCCs BSI`, `Assistente`, `document-viewer.html` e `offline.html`). Adoção da regra de **no máximo 2 faixas compactas acima da área de trabalho** (`.hub-app-header` + `.hub-toolbar`), eliminação de CSS duplicado por app, alinhamento de `document-viewer.html` (`--app-header-h` + `<h1 id="docTitle">`) e `offline.html` (`.hub-app-header`), e contrato de UX/UI travado em CI via `scripts/validate_site.py`, `scripts/audit_consistency.py`, `scripts/audit_css.py` (`raw_colors=0`, `ids=0`), `scripts/audit_contrast.py` (`316/316` checks WCAG AA/AAA) e [`AGENTS.md`](AGENTS.md).

- **Assistente — Faixa compacta "Mais perguntadas" com janelas deslizantes reais (`24h` / `7d` / `30d`):** reintrodução minimalista da curiosidade anônima abaixo dos 6 atalhos da Home do Assistente (`#popularCuriosity`), consumindo o endpoint `/api/assistant/popular?window=all` em uma única requisição leve com intervalos relativos verdadeiros em SQLite/D1 (`datetime('now', '-24 hours')`, `'-7 days'`, `'-30 days'`, sem reset por calendário fixo e filtrando fallbacks, saudações, humor, sessões anônimas e testes automatizados). No desktop (`>= 900px`), exibe as 3 janelas lado a lado (até 3 tópicos por coluna, clicáveis para perguntar no chat); no mobile (`< 900px`, testado até `360px`), alterna por seletor segmentado `24h | 7 dias | 30 dias` (`>= 40px`) com auto-seleção da primeira janela populada, fallback calmo por coluna vazia e ocultação limpa em modo offline sem cache.

- **Padronização Canônica de Cabeçalhos (`.hub-app-header` SSOT):** criação do componente único e compacto `.hub-app-header` em `css/hub-ui.css` (`--app-header-h: 56px` em `css/hub-tokens.css`), aplicado uniformemente em **Fluxogramas**, **Barema (ACC)**, **Montador de Grade**, **Protocolos Acadêmicos**, **Calendário Acadêmico 2027**, **TCCs BSI** e **Média, Final e Faltas** (`#media-final`), com badge de ícone semântico (`data-icon-tone` sincronizado com `sidebar/hub-registry.json`), `<h1>` visível, 1 linha de subtítulo/metadados e até 2–3 ações compactas (máximo de 1 CTA verde primário; `>= 40px` no mobile), além de alinhamento direto da topbar conversacional do **Assistente** aos mesmos tokens. No **Fluxogramas Curriculares**, restauração da identidade de página e do resumo dinâmico da matriz acima da barra de filtros de linha única, com acesso direto a `Disponíveis agora`, pílula clicável de progresso + regra 60%, `Importar SUAP` e menu compacto `Meu BSI ▾` sem reintroduzir blocos empilhados. Blindagem automática contra regressões adicionada em `scripts/validate_site.py`, `scripts/audit_consistency.py`, `scripts/audit_contrast.py` e documentada em `AGENTS.md`.

- **Reforma UX/UI "Less is More" — Release 2 (HUB completo: `Montador de Grade`, `Protocolos`, `Calendário 2027`, `Média/Faltas/CAP`, `TCCs BSI`, `Home` & `Assistente`):** conclusão da unificação visual em todo o ecossistema com foco imediato no espaço de trabalho acima da dobra, remoção definitiva de links redundantes (`← HUB` e cabeçalhos duplicados) e regra estrita de **um único CTA verde primário** por tela/painel. No **Montador de Grade**, cabeçalho e seletores foram fundidos em uma única `.grade-topbar` (matriz PPC 2024/2017, modo de catálogo e pílula clicável da Regra 60% sem duplicar o botão `Rumo à Colação`, mantendo `Exportar meu semestre 2027.1 (.ics)` como CTA único). Em **Protocolos**, cabeçalho compacto `.proto-topbar` com utilitários neutros leva direto aos atalhos por situação real e mantém o gerador pré-preenchido calmo e sem CTAs concorrentes. No **Calendário 2027**, removidos o `.topbar` legado e o título duplicado em `#yearView`, com barra de consulta em linha única no desktop mantendo `<h1>` e `Exportar .ics` visíveis. Em **TCCs BSI**, o banner hero e o cabeçalho redundante foram fundidos no card compacto `.tcc-topbar` diretamente acima dos filtros (demovendo links dos cards para preservar `Pesquisar` como único CTA verde). Na **Home**, **Média/Final/Faltas/CAP**, **Assistente** e **Sidebar**, foram aparados subtítulos redundantes e descrições longas, demovidos filtros secundários verdes no Assistente e ocultada a caixa vazia de `Favoritos` na sidebar quando não há itens salvos (`272/272` checks WCAG AA/AAA).

- **Reforma UX/UI "Less is More" — Release 1 (`Fluxogramas` & `Barema (ACC)`):** foco total no espaço de trabalho acima da dobra em desktop (`1280px–1920px`), eliminação de botões redundantes (`← HUB` e `Baixar XLSX` duplicado) e regra estrita de **um único CTA verde primário** por tela/painel. No **Fluxograma Curricular**, os 4 blocos empilhados acima do quadro foram consolidados em **uma barra superior compacta** (`Curso`, `Matriz`, `Tipo`, `Busca`, `Interativo | Documento`, pílula clicável de progresso `0/51 · 0%` e popover sob demanda `Meu BSI ▾` com `Disponíveis agora`, `Importar SUAP`, `Backup / QR`, `Rumo à Colação & 60%`, `Copiar link` e `Limpar`, ocultando automaticamente controles de BSI em outros cursos e preservando o deep-link `#rumo-a-colacao` via modal); matrizes de 9–10+ semestres (como Engenharia Mecânica) ganharam colunas mínimas legíveis (`minmax(134px, 1fr)`), cabeçalhos concisos (`1º Sem.`–`10º Sem.`) e `disc-hours` sem quebra, zerando qualquer corte à direita mantendo o layout móvel de 2 colunas. No **Barema (ACC)**, saíram os 4 KPIs e o banner superior de prontidão para dar lugar a uma barra compacta + **layout calmo de 2 colunas** (~68% lista com pílulas limpas sem emojis + ~32% painel lateral fixo `Meu Resumo CAAC` unificado com progresso, checklist 3 linhas, itens anexáveis na ordem canônica, acordeão de limites por categoria e CTA único `Montar PDF dos comprovantes`), e cada card substituiu o botão verde por um **stepper instantâneo `− 0 +`** com metadados em linha única.

- **Exportação unificada "Meu Semestre 2027.1 (.ics)" & Auditoria Lote 2:** novo botão **Exportar meu semestre 2027.1 (.ics)** no Montador de Grade combinando suas aulas semanais com os prazos oficiais do Calendário 2027.1 (renovação, reajuste, guarda religiosa, limite de trancamento 25%/ACP e provas finais) em formato RFC 5545 estrito (`DTSTAMP`, `VTIMEZONE` `America/Bahia`, `UNTIL` em UTC `Z` e lembretes `VALARM` de 48h). No ecossistema **"Meu BSI"** e integridade de dados: eliminação da ressurreição da chave legada `flux_done_v1_*`, parser SUAP corrigido para ignorar colunas de frequência `%` (`100%`), aceitar notas inteiras (`6`/`7`/`8`) e ignorar legendas `REPF`/`RF`, compactação v2 do backup `#meubsi=` por bitmask + base36 cabendo com folga no limite QR (`< 458 B` mesmo com 35+ disciplinas e 6 turmas) com banner persistente de restauração e rejeição de `NaN`, ordenação canônica do PDF de certificados do Barema com suporte a paisagem/MIME divergente + sincronização da regra 60%, e fim do write-thrashing de favoritos no `localStorage`. Em acessibilidade, offline e UX móvel: PDF.js vendored localmente para leitura 100% offline no visualizador (0 B no bundle crítico da Home) com barra móvel `360px` completa (Zoom `−`/`+`, Download e erro com retry no modo contínuo), `service-worker.js` endurecido com `staleWhileRevalidate` para scripts compartilhados e precache de `apps/tccs/` + módulos core, busca global (`Ctrl+K`) com focus trap, setas `↑`/`↓`/`Enter` e sem sequestro no `Tab`, Protocolos com persistência do checklist, `@media print` corrigido, cliques diretos em disciplinas `APTA (SIM)` do ACP e ocultação de campos irrelevantes em `Nome Social`, remoção dos 3 apps duplicados em `Links` e abertura em mesma aba para apps internos e `mailto:`, sincronização entre abas do **Hoje no IFBA** + pré-preenchimento/validação `0..10` do CAP na Home, polimento `360px` no Assistente/Barema/Calendário (incluindo popover touch e fallback mobile de PDF) e correção da classificação de `Regulamento` + extração canônica de `date` nos metadados do catálogo documental (`51/55` documentos datados).

- **Auditoria Lote 1 (D1/Worker, Assistente com base em logs reais e correções P0/P1):** migrações remotas `0002`–`0004` aplicadas no D1 (`hub-assistente-db`) reativando `/api/reports` (sem HTTP 503) e auditoria completa Q&A (`route`, `data_version`, `item_ref`, `reason_chip`), respeito efetivo ao **Modo Anônimo** (`telemetryMode: 'anonymous'`) no Worker, deduplicação de votos `👎` com persistência de `sessionId`, rate-limit + validação de origem em `/api/assistant/message` e liberação CORS de `localhost:8003`, fallback v1 em `scripts/logs_gui.py` e erro real de servidor em `js/report-modal.js`. No **Assistente**, paridade Worker ↔ Offline (`offline-data.json`, 12 normalizações e 8 cards de desambiguação), filtro de ruído/testes em `/popular` e correção das 7 falhas reais observadas nos logs D1 (prazo de notas antes da final, *Redes II / SISV65*, *Optativa C e D* + follow-up `"o nome?"`, `"sem internet"` / `eduroam` + modo offline, guardrail neutro para dificuldade de matérias/docentes, janelas completas de ACP `01/03–31/03` e `09/08–08/09`, e nomes isolados de docentes offline). Nos sub-apps: Fluxograma mobile `360px` em 2 colunas via `--sem-cols` + `decodeURIComponent` protegido contra `#100%`, botão `Exportar .ics` e `<h1>` visíveis fora da `.topbar` no Calendário 2027, conciliação oficial do PPC 2017 (`120h` TCC / `2.820h` componentes / `3.350h` total / `1.692h` regra 60%), cálculo real de encontros de ACEX I–IV no Montador de Grade (`13` / `11` encontros em blocos de 2h) e correção do feriado estadual `02/07/2027` no Subsequente.

- **Home reorganizada acima da dobra & correções de busca e ícones recentes:** cabeçalho institucional redundante oculto no mobile (`<= 768px`), painel **Hoje no IFBA** compacto e sem CTA duplicado quando ainda não há grade salva (e recolhido no mobile durante busca ativa), **Filtros** e **Salvar pesquisa atual** acoplados diretamente ao cartão de **Busca geral** (sem separação por *Itens recentes*), ocultação automática de **Itens recentes** durante busca/filtros ativos + faixa horizontal rolável no mobile ocioso com botão `Limpar` secundário neutro, remoção definitiva do banner preso `"Preparando busca e filtros..."`, eliminação de placeholders `página —` / `páginas —` / `P. —`, snippets de resultado limitados a 3 linhas centradas no termo encontrado e resolução canônica de ícones/tons em *Itens recentes* (`Calendário Acadêmico 2027` e `Média e Prova Final`).
- **Assistente do HUB redesenhado (Home enxuta) & Correções de estado/UI:** tela inicial reorganizada acima da dobra com **6 atalhos consolidados** (2×3 no desktop, 2 colunas no mobile), remoção dos painéis duplicados/ruidosos da Home (`Meus favoritos`, `Mais perguntadas hoje`, `Experimente:` e caixa vazia de histórico), histórico completo movido para drawer lateral acionado no cabeçalho, unificação do estado online/offline (eliminando contradição entre `● Conectado` e banner offline), persistência unificada de conversas sem ressurreição da chave legada, links temáticos com tokens Barely Green (incluindo `:visited`) e rótulos sem truncamento na sidebar (`Redefinir` e `IFBA · Vitória da Conquista`).
- **Auditoria geral P0/P1 e endurecimento do repositório:** correção de crashes em restauração `#meubsi=` e importação SUAP cross-curso no Fluxogramas, correção da paginação do Diretório de Busca (`sortedSearchDocumentResults`), remoção de conflitos de favoritos/reset em `js/enhancements.js` e `Ctrl+K` duplicado, sanitização de URLs (`http:`/`https:`) em TCCs e Recentes, colisão de obstáculos aéreos no F-Runner, cor do resultado pós-final na calculadora de Média/Final, badge de choques e proteção de rascunho pessoal ao visualizar grades compartilhadas `#g=`, sanitização de quantidades e hash no Barema, retry de carregamento no gerador de Protocolos, `daysBetween` imune a DST no Calendário 2027, recarga do Service Worker em primeira sessão e sincronização do schema D1 (`hosting/d1/0002_feedback_radar_and_reports.sql`).

- **Rotina noturna acima da dobra — "Hoje no IFBA" & Faltas em Encontros Reais:** painel compacto na página inicial exibindo as aulas de **Hoje** e **Amanhã** com professor(a), horário, turma/código, sala e alertas de frequência, além do próximo prazo do Calendário 2027 e selo de sincronização offline (`Dados sincronizados em DD/MM`). O rastreador **Faltas (75%)** calcula diretamente quantos **encontros reais** ainda podem ser faltados (`4h` ou `2h` por dia), com botão `+1 falta hoje` e semáforo acessível (*Seguro* → *Atenção* → *No limite / Reprovado por falta*).
- **Ecossistema unificado "Meu BSI" (100% local, sem login):** camada versionada e resiliente de `localStorage` compartilhada entre **Fluxogramas**, **Montador de Grade**, **Barema**, **Protocolos** e **Faltas (75%)**, com backup via link ou QR Code offline, painel consolidado **"Rumo à Colação"** (sem dupla contagem das `330h` de ACEX dentro das `3.090h` de componentes no PPC 2024), **Importador local de Histórico SUAP** (PDF ou texto) com **tela interativa de revisão** (`concluídas` / `em curso` / `não reconhecidas` + equivalências/optativas) e cálculo automático de **CRE** e **CAP**.
- **Links de grade compactos para WhatsApp (`#g=271.<matriz>.<base36>`):** compartilhamento ultra-curto da grade 2027.1 (retrocompatível com links legados) com card-resumo automático de disciplinas, carga horária e choques, além da separação de turmas `PE` (`T3` segunda vs. `T4` quinta).
- **Protocolos orientados a problema & Gerador pré-preenchido sob demanda:** entrada direta por situação real (*"Perdi uma prova"*, *"Quero abonar falta / atestado"*, *"Quero aproveitar matéria de outra faculdade"*, etc.), checklist interativo de anexos, destino exato de envio e gerador lazy-loaded (`apps/protocolos/generator.js`) preenchido automaticamente pelo "Meu BSI" com opção de cópia e impressão/PDF.
- **Barema (ACC) com montador de PDF dos comprovantes:** anexação e mesclagem 100% local dos certificados na ordem exata da tabela usando `pdf-lib` carregado estritamente sob demanda.
- **Assistente do HUB endurecido + Radar de Prioridades (Cloudflare Worker + D1):** revisão de triggers com fronteiras de palavra, desambiguação por chips clicáveis, sincronização com o *Manual do Calouro BSI*, logs completos Pergunta → Resposta em D1 (`zero PII`), microformulários contextuais de 1 clique (`route`, `item_ref`, `data_version`, `reason_chip`) e auditoria com **Radar de Prioridades** em [`scripts/logs_gui.py`](scripts/logs_gui.py).
- **PWA Offline-First, Modo Pixel 8-bit/16-bit & F-Runner:** Service Worker com `networkFirst` para HTML e JSONs canônicos, aviso explícito *"Nova versão disponível — Atualizar"* (nunca recarrega formulários sem consentimento), Open Graph/WhatsApp cards em Dark Mode (`assets/og-hub-ifba.png`), **Modo Pixel** sob demanda com cursores pixel-art proporcionais e DPI-aware (`32×32` 1x / `64×64` 2x) + SFX opcional, e **F-Runner** com curva em ondas, janela de respiro pós-marco, hitboxes justas e modo infinito pós-`Formado`.
- **Arquitetura SSOT, Orçamento Brotli & Smoke Tests Playwright em CI:** fontes canônicas em `data/curriculum.json`, `data/academic-rules.json` e `sidebar/hub-registry.json`; build determinístico 100% idempotente; 0 cores literais fora de `css/hub-tokens.css`; contraste WCAG AA/AAA (`248/248`); bundle crítico JS bem abaixo de `72.000 B` (Brotli) e suíte visual Playwright (`360px` e `1280px`, Dark/Light/Pixel) no GitHub Actions.

## Sobre o projeto

O **HUB Arquivos IFBA** (`https://felipe-juan.github.io/hub-arquivos-ifba/`) é um portal estático criado para reunir documentos oficiais, links institucionais e aplicativos acadêmicos para estudantes do **Bacharelado em Sistemas de Informação (BSI)** do **IFBA Campus Vitória da Conquista**, com recursos úteis também para outros cursos do campus.

A interface, a busca documental, o visualizador de PDF, o importador SUAP, o montador de PDF do Barema e quase todos os aplicativos rodam 100% no navegador (com suporte offline via Service Worker) e são publicados diretamente no GitHub Pages. O **Assistente do HUB**, a busca de **TCCs no RI-IFBA** e os avisos anônimos de atualização consomem a API complementar em `hub-assistente-ifba` (Cloudflare Worker + D1), com fallback local offline.

## Apps acadêmicos

| App | Rota | O que resolve |
|---|---|---|
| **Assistente do HUB** | `apps/assistente/` | Consulta conversacional de horários 2027.1, professores, e-mails, estágio, PAAE, CAPNE, matrícula, protocolo, TCC, ACC e documentos, com desambiguação por chips, atribuição de fontes e feedback anônimo 👍/👎. |
| **Média, Final, Faltas & CAP** | `index.html#media-final` | Média parcial/final, tabela rápida da prova final, **rastreador persistente de faltas em encontros reais (`+1 falta hoje`)** sincronizado com a grade e calculadora de CAP (Art. 120). |
| **Calendário Acadêmico 2027** | `apps/calendario/` | Visualizações por ano, mês, linha do tempo, cards e PDF oficial (Graduação, Subsequente e Integrado), com busca e exportação `.ics`. |
| **Fluxogramas Curriculares** | `apps/fluxogramas/` | Matrizes interativas PPC 2024 e 2017, desmarcação inteligente de pré-requisitos + `Desfazer`, importador local de histórico SUAP com revisão interativa, backup/QR Code **"Meu BSI"** e painel **"Rumo à Colação"**. |
| **Montador de Grade BSI** | `apps/grade/` | Montagem da grade semanal 2027.1 (incluindo `PE` T3/T4 separadas), detecção de choques (Art. 76), integração com Fluxograma (*Liberada* / *Travada* / *Concluída*), progresso da regra dos 60% (`1.854h`), link compacto `#g=` para WhatsApp e exportação `.ics`. |
| **Protocolos & Requerimentos** | `apps/protocolos/` | Atalhos por situação real, prazos do Calendário 2027, consulta oficial de disciplinas aptas ao ACP (Res. CONSEPE 153/2024), checklist interativo de anexos e gerador pré-preenchido sob demanda (cópia + PDF/impressão). |
| **Barema de ACC** | `apps/barema/` | Simulador de horas complementares (`110h` no PPC 2024; `200h` no PPC 2017), validador CAAC e **Montador de PDF dos comprovantes** no navegador (`pdf-lib` sob demanda). |
| **Repositório de TCCs BSI** | `apps/tccs/` | Busca de monografias e trabalhos de conclusão de curso integrados ao Repositório Institucional do IFBA (RI-IFBA) por tema, aluno, orientador ou ano. |
| **Hoje no IFBA & Onde resolvo** | `index.html#hojeNoIfba` / `#onde-resolvo` | Resumo diário acima da dobra (Hoje + Amanhã, professores, alertas de falta e próximo prazo) + guia rápido de setores, contatos e documentos. |

## Recursos principais

### Busca geral e indexação

A busca local (`js/search-engine.js`, executada em Web Worker via `js/search-worker.js`) pesquisa documentos PDF indexados (`documents/manifest-summary.json` + `documents/search-index.json`), apps, links e respostas rápidas:

- preservação de compostos portugueses (`pré-requisito`, `co-requisito`, `pós-graduação`, `semi-presencial`) e casamento por fronteira de palavra;
- ranqueamento AND-first por frase exata, proximidade, TF saturado e destaque limpo em cards, diretório, prévia e `document-viewer.html`;
- operadores suportados: `"expressão exata"`, `termo1 AND termo2`, `termo1 OR termo2`, `-exclusão`;
- atalhos de teclado: `/` (foco na busca), `Ctrl+K` / `Cmd+K` (busca global), `Esc` (fechar/limpar), `↑`/`↓`/`Enter`.

### Design system, tokens e consistência

- Fonte única de tokens ("Barely Green" Dark Mode + Light Mode) em `css/hub-tokens.css`, `css/hub-ui.css` e `js/design-system.js` (`window.HUB_ICONS`, `window.HUB_UI`, `window.HUB_PIXEL`, `window.HUB_EASTER_EGGS`).
- Catálogo canônico de apps, links e ícones semânticos em `sidebar/hub-registry.json`, consumido por Home, Sidebar, Busca e Command Palette.
- Persistência unificada e versionada com migração automática em `js/storage.js` (`window.HUB_STORAGE`) e `js/meu-bsi.js` (`window.HUB_MEU_BSI`).
- Regras auditadas automaticamente por `scripts/audit_consistency.py`, `scripts/audit_css.py` (0 cores literais) e `scripts/audit_contrast.py` (WCAG AA/AAA).

### PWA Offline-First e telemetria sem PII

- `manifest.webmanifest` + `service-worker.js` mantêm o shell e os dados acadêmicos funcionais sob `/hub-arquivos-ifba/` quando a internet do campus cai (`networkFirst` para HTML e JSONs canônicos; `network-only` para Worker/origens externas).
- Aviso não intrusivo *"Nova versão disponível — Atualizar"* e selo *"Dados sincronizados em DD/MM"*.
- Microformulário anônimo **"Avisar atualização / erro"** (`js/report-modal.js`, 1 clique por chip + contexto automático) e auditoria do D1 via **`scripts/logs_gui.py`** (cards Q&A + **Radar de Prioridades** + exportação `.md`/`.csv`).

### Easter eggs

- **DOOM clássico (`apps/doom/`):** pesquisando `doom` na busca do HUB.
- **Modo Pixel (`Monocraft`):** clique **5 vezes rápidas** no logotipo quadriculado do IFBA (ou digite `monocraft` / `/pixel`), com bordas 8-bit/16-bit, cursores pixel-art DPI-aware (`32×32` / `64×64`), SFX 8-bit opcional (mudo por padrão) e `0 B` no bundle crítico padrão.
- **F-Runner (`js/offline-runner.js`):** digite `/runner`, `dino` ou `sem internet` — jogo offline com marcos acadêmicos (`Calouro` → `Formado!` → modo infinito), ritmo em ondas com janela de respiro e hitboxes justas.

## Desenvolvimento, build, testes e manutenção

Consulte o runbook completo de virada de semestre e deploy do Worker/D1 em [**`MANUTENCAO.md`**](MANUTENCAO.md) e as regras obrigatórias de release em [**`AGENTS.md`**](AGENTS.md).

```bash
# Servidor local
cd ~/hub-arquivos-ifba
python3 -m http.server 8003

# Build determinístico idempotente (propaga VERSION, parciais HTML, hashes e sitemap.xml)
python3 scripts/build_production_assets.py
python3 scripts/build_production_assets.py && git diff --exit-code

# Validação estrutural, CSS tokens, WCAG, orçamento Brotli (< 72.000 B)
python3 scripts/validate_site.py
python3 scripts/audit_consistency.py
python3 scripts/audit_css.py
python3 scripts/audit_contrast.py
python3 scripts/check_inline_scripts.py
python3 scripts/check_performance_budget.py

# Testes unitários (lógica pura, Grade, Fluxograma, Meu BSI, Worker D1, Easter Eggs e Assistente)
node scripts/test_search_engine.cjs
node scripts/test_hub_search.mjs
node scripts/test_grade_planner.mjs
node scripts/test_prereq_flow.mjs
node scripts/test_pure_logic.mjs
node scripts/test_meu_bsi_and_worker.mjs
node scripts/test_easter_eggs.mjs
node scripts/verify_assistente_golden.mjs
node scripts/test_assistente_routing.mjs
python3 scripts/test_assistente_web.py

# Smoke test visual e de runtime (Playwright — 360px e 1280px, Dark/Light/Pixel)
npm install --no-audit --no-fund
npx playwright install --with-deps chromium
npm run test:smoke

# Auditoria de logs Q&A e Radar de Prioridades (D1 / JSON / SQLite)
python3 scripts/logs_gui.py
```

## Fontes oficiais, limitações e licença

Este site não substitui a Coordenação de BSI, a CORES, o SUAP, o SEI, os editais ou os regulamentos publicados oficialmente pelo IFBA. Confira sempre a fonte institucional antes de decisões acadêmicas.

O código-fonte deste repositório é licenciado sob a **Licença MIT**. Documentos oficiais, PDFs, planilhas institucionais, o bundle do DOOM e a fonte `Monocraft` mantêm suas respectivas licenças originais.
