# Assistente do HUB v2.0.51

Frontend web do Assistente integrado ao HUB v0.3.26.

## Experiência 2.0

- resposta progressiva com interrupção e substituição por nova pergunta;
- histórico local pesquisável, renomeável e excluível;
- feedback 👍/👎 e diagnósticos revisáveis;
- fontes documentais integradas com página e preview;
- cards de professores, horários, calendário, documentos, Barema e recursos do HUB;
- consultas de professor por nome, alias, e-mail e dia;
- consultas por semestre, dia/data, disciplina e sala;
- sugestões de continuação contextuais;
- contexto acadêmico ativo e removível;
- catálogo offline e estados de conexão explícitos;
- tela inicial com atalhos acadêmicos e exemplos;
- “Mais perguntadas” global com contagem/tendência;
- frontend validado contra o mesmo backend/release antes da publicação.

O estado principal da conversa continua centralizado no frontend para impedir respostas antigas de sobrescreverem uma geração nova. A API é configurada por `config.js` durante a instalação.
