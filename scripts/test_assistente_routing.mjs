#!/usr/bin/env node
/**
 * Automated routing & trigger-collision regression suite for Assistente do HUB.
 * Verifies realistic and ambiguous student queries against:
 *   1. Frontend offline engine (apps/assistente/app.js + offline-academic.json)
 *   2. Cloudflare Worker bundle (when --worker-bundle <path> is supplied)
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { pathToFileURL } from 'node:url';

const args = process.argv.slice(2);
let rootDir = process.cwd();
let workerBundlePath = '';
let requireWorker = false;

for (let i = 0; i < args.length; i += 1) {
  if (args[i] === '--root' && args[i + 1]) {
    rootDir = path.resolve(args[++i]);
  } else if (args[i] === '--worker-bundle' && args[i + 1]) {
    workerBundlePath = path.resolve(args[++i]);
  } else if (args[i] === '--require-worker') {
    requireWorker = true;
  }
}

const OFFICIAL_SCHEDULE_URL = 'https://ifbaedubr-my.sharepoint.com/:x:/g/personal/rodrigobonfim_ifba_edu_br/cQrc5EAKSjEqTohwO5S8ToSiEgUD14pGiVmOs8YInZq8QwJQdQ?rtime=zEjXM4Bc30g';

const CASES = [
  // 1. Sábado schedules vs. Sábados letivos vs. Guarda Religiosa
  {
    q: 'aula sábado',
    intent: 'schedule',
    cardId: 'schedule-day',
    mustInclude: ['sábado', 'Sala: Não informada'],
    mustNotInclude: ['guarda religiosa', 'IN PROEN', 'prestação alternativa']
  },
  {
    q: 'quais aulas sábado',
    intent: 'schedule',
    cardId: 'schedule-day',
    mustInclude: ['Estruturas de Dados'],
    mustNotInclude: ['guarda religiosa', 'IN PROEN']
  },
  {
    q: 'quais aulas tem sabado',
    intent: 'schedule',
    cardId: 'schedule-day',
    mustInclude: ['Computador, Ética e Sociedade'],
    mustNotInclude: ['guarda religiosa', 'IN PROEN']
  },
  {
    q: 'horário sábado',
    intent: 'schedule',
    cardId: 'schedule-day',
    mustInclude: ['sábado'],
    mustNotInclude: ['guarda religiosa', 'IN PROEN']
  },
  {
    q: 'tem aula sabado?',
    intent: 'schedule',
    cardId: 'schedule-day',
    mustInclude: ['sábado'],
    mustNotInclude: ['guarda religiosa', 'IN PROEN']
  },
  {
    q: 'sabados letivos 2027',
    intent: 'calendar',
    cardId: 'calendar-sabados',
    mustInclude: ['sábados letivos'],
    mustNotInclude: ['IN PROEN', 'prestação alternativa']
  },
  {
    q: 'posso faltar sábado por religião',
    intent: 'faq',
    cardId: 'guarda-religiosa',
    mustInclude: ['08/03/2027', '16/08/2027']
  },
  {
    q: 'guarda religiosa',
    intent: 'faq',
    cardId: 'guarda-religiosa',
    mustInclude: ['IN PROEN', '13.796/2019']
  },
  {
    q: 'sou adventista e nao posso ir sabado',
    intent: 'faq',
    cardId: 'guarda-religiosa',
    mustInclude: ['prestação alternativa']
  },
  {
    q: 'falta por motivo religioso',
    intent: 'faq',
    cardId: 'guarda-religiosa',
    mustInclude: ['08/03/2027']
  },

  // 2. Matrícula vs. Renovação vs. Reajuste vs. Quebra de pré-requisito vs. Trancamento vs. Reintegração
  {
    q: 'quando é a matrícula 2027',
    intent: 'calendar',
    cardId: 'calendar-matriculas',
    mustInclude: ['15/02']
  },
  {
    q: 'renovação de matrícula 2027',
    intent: 'calendar',
    cardId: 'calendar-matriculas',
    mustInclude: ['26/07']
  },
  {
    q: 'datas de reajuste 2027',
    intent: 'calendar',
    cardId: 'calendar-matriculas',
    mustInclude: ['22/02']
  },
  {
    q: 'Como funciona matrícula, reajuste e quebra de pré-requisito?',
    intent: 'faq',
    cardId: 'matricula-reajuste',
    mustInclude: ['csi.vdc@ifba.edu.br']
  },
  {
    q: 'como pedir quebra de pré-requisito',
    intent: 'faq',
    cardId: 'quebra-pre-requisito',
    mustInclude: ['pré-requisito', 'Colegiado']
  },
  {
    q: 'quero trancar materia',
    intent: 'calendar',
    cardId: 'calendar-trancamento',
    mustInclude: ['31/03/2027', '08/09/2027']
  },
  {
    q: 'quero trancar cálculo',
    intent: 'calendar',
    cardId: 'calendar-trancamento',
    mustInclude: ['31/03/2027'],
    mustNotInclude: ['MATV01']
  },
  {
    q: 'prazo de reintegração de curso',
    intent: 'calendar',
    cardId: 'calendar-trancamento',
    mustInclude: ['18/06/2027', '26/11/2027']
  },

  // 3. Prova final vs. Segunda chamada vs. Revisão vs. Média vs. Frequência vs. Atestado
  {
    q: 'quando sao as provas finais 2027',
    intent: 'calendar',
    cardId: 'calendar-provas-finais',
    mustInclude: ['15/07', '16/12']
  },
  {
    q: 'nota pra passar na final',
    intent: 'faq',
    cardId: 'notas-prova-final-frequencia',
    mustInclude: ['MP ≥ 7,0']
  },
  {
    q: 'Quanto preciso tirar na final?',
    intent: 'faq',
    cardId: 'notas-prova-final-frequencia',
    mustInclude: ['MF = (2 × MP + PF) / 3']
  },
  {
    q: 'perdi a prova posso fazer segunda chamada',
    intent: 'faq',
    cardId: 'segunda-chamada-atestado',
    mustInclude: ['2 dias úteis'],
    mustNotInclude: ['guarda religiosa']
  },
  {
    q: 'faltei a prova de calculo posso fazer segunda chamada?',
    intent: 'faq',
    cardId: 'segunda-chamada-atestado',
    mustInclude: ['Art. 114'],
    mustNotInclude: ['MATV01']
  },
  {
    q: 'como pedir revisao de prova',
    intent: 'faq',
    cardId: 'segunda-chamada-atestado',
    mustInclude: ['48 horas']
  },
  {
    q: 'limite de faltas reprovacao',
    intent: 'faq',
    cardId: 'notas-prova-final-frequencia',
    mustInclude: ['75%']
  },
  {
    q: 'atestado medico abona falta?',
    intent: 'faq',
    cardId: 'segunda-chamada-atestado',
    mustInclude: ['75%']
  },

  // 4. TCC regras/prazos vs. Buscar TCCs publicados (RI-IFBA) vs. Horário de TCC
  {
    q: 'ver tccs publicados',
    intent: 'faq',
    cardId: 'tccs-publicados-ri',
    mustInclude: ['RI-IFBA']
  },
  {
    q: 'buscar tcc sobre inteligencia artificial',
    intent: 'faq',
    cardId: 'tccs-publicados-ri',
    mustInclude: ['RI-IFBA'],
    mustNotInclude: ['SISV68']
  },
  {
    q: 'Como funciona TCC I, TCC II e prazos?',
    intent: 'faq',
    cardId: 'tcc-pfc',
    mustInclude: ['SUP42', 'SISV34', 'SISV35']
  },
  {
    q: 'regras do tcc',
    intent: 'faq',
    cardId: 'tcc-pfc',
    mustInclude: ['TCC I', 'TCC II']
  },
  {
    q: 'prazo de notas do tcc 2027',
    intent: 'calendar',
    cardId: 'calendar-provas-finais',
    mustInclude: ['12/02/2027', '23/08/2027', '04/02/2028']
  },
  {
    q: 'horário de TCC I',
    intent: 'schedule',
    cardId: 'schedule-discipline',
    mustInclude: ['SUP42', 'SISV34']
  },
  {
    q: 'horário de SUP42',
    intent: 'schedule',
    cardId: 'schedule-discipline',
    mustInclude: ['SUP42']
  },

  // 5. Estágio vs. Barema / Atividades Complementares
  {
    q: 'Como funciona o estágio supervisionado e o CAENS?',
    intent: 'faq',
    cardId: 'estagio-caens',
    mustInclude: ['60%', 'CAENS']
  },
  {
    q: 'estagio conta como hora complementar no barema?',
    intent: 'faq',
    cardId: 'barema-atividades-complementares',
    mustInclude: ['110 horas']
  },
  {
    q: 'barema de atividades complementares',
    intent: 'faq',
    cardId: 'barema-atividades-complementares',
    mustInclude: ['110 horas']
  },
  {
    q: 'quantas horas complementares preciso',
    intent: 'faq',
    cardId: 'barema-atividades-complementares',
    mustInclude: ['110 horas']
  },
  {
    q: 'horário de Estágio Supervisionado',
    intent: 'schedule',
    cardId: 'schedule-discipline',
    mustInclude: ['SISV80']
  },

  // 6. Calendário / férias / recessos / colação vs. Horários
  {
    q: 'quando volta as aulas',
    intent: 'calendar',
    cardId: 'calendar-geral',
    mustInclude: ['01/03/2027']
  },
  {
    q: 'quando comecam as ferias 2027',
    intent: 'calendar',
    cardId: 'calendar-recessos',
    mustInclude: ['04/01']
  },
  {
    q: 'quais feriados 2027',
    intent: 'calendar',
    cardId: 'calendar-feriados',
    mustInclude: ['02/07']
  },
  {
    q: 'colação de grau 2027',
    intent: 'calendar',
    cardId: 'calendar-colacao',
    mustInclude: ['23/04/2027', '01/10/2027']
  },
  {
    q: 'horario do 3o semestre',
    intent: 'schedule',
    cardId: 'schedule-semester',
    mustInclude: ['3º semestre']
  },
  {
    q: 'aulas de segunda feira',
    intent: 'schedule',
    cardId: 'schedule-day',
    mustInclude: ['segunda-feira']
  },

  // 7. Contato de professor vs. Coordenação / CORES / DASI / Secretaria / Protocolo + extras
  {
    q: 'email do prof leonardo',
    intent: 'professor',
    cardId: 'professor',
    mustInclude: ['leonardobcampos@ifba.edu.br']
  },
  {
    q: 'email da coordenacao',
    intent: 'faq',
    cardId: 'protocolo-setores',
    mustInclude: ['csi.vdc@ifba.edu.br']
  },
  {
    q: 'contato da cores',
    intent: 'faq',
    cardId: 'protocolo-setores',
    mustInclude: ['CORES']
  },
  {
    q: 'instagram do dasi',
    intent: 'faq',
    cardId: 'protocolo-setores',
    mustInclude: ['@dasi.ifba']
  },
  {
    q: 'quem e o coordenador do curso',
    intent: 'faq',
    cardId: 'protocolo-setores',
    mustInclude: ['Leonardo Barreto']
  },
  {
    q: 'Quero consultar salas e horários 2027.1',
    intent: 'schedule',
    cardId: 'horarios-visao-geral',
    mustInclude: ['Prévia 16/12/2026']
  },
  {
    q: 'horários do professor Allan',
    intent: 'professor',
    cardId: 'professor',
    mustInclude: [
      '**Allan de Sousa Soares**',
      '- E-mail: allansoares@ifba.edu.br',
      '**Horários — 2027.1 (Prévia 16/12/2026)**',
      '**Matemática Discreta I** (1º semestre)',
      '- Oferta: `MATV13 - 1288 - 2027.1` · 4 créditos',
      '- Horário: Quinta-feira, 18h30–20h10 e 20h20–22h',
      '- Sala: Não informada'
    ],
    mustNotInclude: ['Prévia (16/12/2026)', 'Horários (2027.1']
  },
  {
    q: 'horários do 1º semestre 2027.1',
    intent: 'schedule',
    cardId: 'schedule-semester',
    mustInclude: [
      '**1º semestre — Horários 2027.1 (Prévia 16/12/2026)**',
      '- Oferta:',
      '- Professor:',
      '- Horário:',
      '- Sala: Não informada'
    ],
    mustNotInclude: ['Prévia (16/12/2026)']
  },
  {
    q: 'horário de Optativa A',
    intent: 'schedule',
    cardId: 'schedule-discipline',
    mustInclude: ['Optativa A']
  },
  {
    q: 'como funciona ACEX / extensão?',
    intent: 'faq',
    cardId: 'acex-extensao',
    mustInclude: ['comunidade externa']
  },
  {
    q: 'nao consigo entrar no suap',
    intent: 'faq',
    cardId: 'suap-acessos',
    mustInclude: ['suap.ifba.edu.br']
  },
  {
    q: 'como passar em calculo',
    intent: 'humor',
    cardId: 'calculo-humor',
    mustInclude: [
      'Depende da sua religião',
      'Mas se estiver sério, acesse o repositório abaixo para dicas e provas anteriores',
      'https://app.notion.com/p/felipejuan/Reposit-rio-BSI-2-0-2d71fedecab280bfb1d6e2a466724fb4'
    ],
    mustNotInclude: ['MATV01'],
    mustIncludeSourceUrls: ['https://app.notion.com/p/felipejuan/Reposit-rio-BSI-2-0-2d71fedecab280bfb1d6e2a466724fb4'],
    expectAttachment: { kind: 'gif', urlIncludes: 'd9luxe-cry.gif' }
  },
  {
    q: 'auxílio',
    intent: 'assistance',
    cardId: 'auxilios-paae',
    mustInclude: ['PAAE']
  },
  {
    q: 'biblioteca pergamum',
    intent: 'faq',
    cardId: 'biblioteca-pergamum',
    mustInclude: ['Pergamum']
  },
  {
    q: 'Me mostre o calendário acadêmico',
    intent: 'calendar',
    cardId: 'calendar-geral',
    mustInclude: ['01/03/2027', '09/08/2027'],
    expectAttachment: { kind: 'image', urlIncludes: 'calendario-academico-2027.png', primaryUrlIncludes: 'apps/calendario/' }
  },
  {
    q: 'Onde abrir protocolo e contatos dos setores?',
    intent: 'faq',
    cardId: 'protocolo-setores',
    mustInclude: ['CORES', 'csi.vdc@ifba.edu.br']
  },
  {
    q: 'Onde ver fluxograma, optativas, migração e equivalência?',
    intent: 'faq',
    cardId: 'matriz-optativas-migracao',
    mustInclude: ['PPC 2024']
  },
  {
    q: 'Como emitir declaração no SUAP e resolver acesso?',
    intent: 'faq',
    cardId: 'suap-acessos',
    mustInclude: ['suap.ifba.edu.br']
  },
  {
    q: 'Abra o barema',
    intent: 'faq',
    cardId: 'barema-atividades-complementares',
    mustInclude: ['Barema']
  },

  // 8. Phase 4 — Newly added cards & deep WhatsApp student phrasing / collision tests
  // 8a. Aproveitamento de estudos, Conhecimentos Prévios (ACP) e Transferência
  {
    q: 'como funciona prova de conhecimento prévio',
    intent: 'faq',
    cardId: 'aproveitamento-conhecimentos-previos',
    mustInclude: ['CONCAM Res. 004/2025', '31/03/2027', '10 componentes'],
    mustNotInclude: ['trancamento de matrícula']
  },
  {
    q: 'quero fazer aproveitamento de disciplina de outra faculdade',
    intent: 'faq',
    cardId: 'aproveitamento-conhecimentos-previos',
    mustInclude: ['75%', 'histórico autenticado']
  },
  {
    q: 'quais materias aceitam conhecimentos previos',
    intent: 'faq',
    cardId: 'aproveitamento-conhecimentos-previos',
    mustInclude: ['aptas', 'inaptas']
  },
  {
    q: 'reaproveitamento de calculo',
    intent: 'faq',
    cardId: 'aproveitamento-conhecimentos-previos',
    mustInclude: ['75%'],
    mustNotInclude: ['MATV15']
  },
  {
    q: 'como funciona transferencia externa pro ifba',
    intent: 'faq',
    cardId: 'aproveitamento-conhecimentos-previos',
    mustInclude: ['35%', '3 semestres']
  },

  // 8b. Trancamento (regras), Jubilamento e Reintegração (preserving calendar-trancamento for deadline queries!)
  {
    q: 'quantos anos ate ser jubilado no bsi',
    intent: 'faq',
    cardId: 'trancamento-jubilamento-reintegracao',
    mustInclude: ['16 semestres', '8 semestres']
  },
  {
    q: 'como funciona trancamento total ou parcial',
    intent: 'faq',
    cardId: 'trancamento-jubilamento-reintegracao',
    mustInclude: ['2 semestres', '3 disciplinas', '1º semestre']
  },
  {
    q: 'posso trancar o curso por motivo de saude fora do prazo',
    intent: 'faq',
    cardId: 'trancamento-jubilamento-reintegracao',
    mustInclude: ['Art. 88', 'atestado']
  },
  {
    q: 'se trancar o semestre conta no prazo maximo de integralizacao?',
    intent: 'faq',
    cardId: 'trancamento-jubilamento-reintegracao',
    mustInclude: ['não entra', '16 semestres']
  },

  // 8c. Provas passadas, atividades antigas e ementas (must NOT collide with provas finais or discipline schedules!)
  {
    q: 'alguem tem provas passadas de redes?',
    intent: 'faq',
    cardId: 'provas-atividades-ementas',
    mustInclude: ['Provas e Atividades Passadas'],
    mustNotInclude: ['SISV78', '15/07']
  },
  {
    q: 'onde encontro provas antigas de estrutura de dados',
    intent: 'faq',
    cardId: 'provas-atividades-ementas',
    mustInclude: ['Google Drive'],
    mustNotInclude: ['SISV06']
  },
  {
    q: 'preciso da ementa de banco de dados carimbada',
    intent: 'faq',
    cardId: 'provas-atividades-ementas',
    mustInclude: ['PPC 2024', 'Protocolo'],
    mustNotInclude: ['SISV10']
  },

  // 8d. CAPNE, Acessibilidade, Inclusão e Nome Social
  {
    q: 'whatsapp do capne',
    intent: 'faq',
    cardId: 'capne-inclusao-nome-social',
    mustInclude: ['CAPNE', 'CONSUP Res. 30/2017']
  },
  {
    q: 'como solicitar uso do nome social no ifba',
    intent: 'faq',
    cardId: 'capne-inclusao-nome-social',
    mustInclude: ['CONSUP Res. 22/2017', '30 dias']
  },
  {
    q: 'tenho tdah consigo tempo extra na prova',
    intent: 'faq',
    cardId: 'capne-inclusao-nome-social',
    mustInclude: ['Art. 121', 'ampliação de tempo']
  },

  // 8e. Entidades estudantis (BTECH, SINISTRA, DASI), Colegiado e NDE (preserving instagram do dasi -> protocolo-setores!)
  {
    q: 'o que e a btech empresa junior',
    intent: 'faq',
    cardId: 'entidades-colegiado-representacao',
    mustInclude: ['@btechjr', '15h/sem']
  },
  {
    q: 'como entrar na atletica sinistra',
    intent: 'faq',
    cardId: 'entidades-colegiado-representacao',
    mustInclude: ['@sinistraifba']
  },
  {
    q: 'quem sao os representantes discentes do colegiado',
    intent: 'faq',
    cardId: 'entidades-colegiado-representacao',
    mustInclude: ['Portaria 184/2025-DG', '2 representantes discentes']
  },
  {
    q: 'o que e o nde do curso',
    intent: 'faq',
    cardId: 'entidades-colegiado-representacao',
    mustInclude: ['Portaria 083/2025-DG', 'Núcleo Docente Estruturante']
  },

  // 8f. Ausência docente e reposição de aulas
  {
    q: 'professor faltou como funciona reposicao de aula',
    intent: 'faq',
    cardId: 'ausencia-docente-reposicao',
    mustInclude: ['CONSUP Res. 178/2025', 'anuência da Coordenação']
  },
  {
    q: 'norma de ausencia docente no ifba',
    intent: 'faq',
    cardId: 'ausencia-docente-reposicao',
    mustInclude: ['15 dias', '48 horas']
  },

  // 8g. Enriched existing cards — follow-up student questions & triggers
  {
    q: 'onde mando os certificados das horas complementares caac',
    intent: 'faq',
    cardId: 'barema-atividades-complementares',
    mustInclude: ['caac.bsi.vdc@ifba.edu.br', '60%']
  },
  {
    q: 'quantas horas complementares na matriz 2017 barema antigo',
    intent: 'faq',
    cardId: 'barema-atividades-complementares',
    mustInclude: ['200 horas', '110 horas']
  },
  {
    q: 'curso da alura conta como hora complementar no barema',
    intent: 'faq',
    cardId: 'barema-atividades-complementares',
    mustInclude: ['Alura', 'caac.bsi.vdc@ifba.edu.br']
  },
  {
    q: 'trabalho clt posso convalidar estagio por caracterizacao de experiencia',
    intent: 'faq',
    cardId: 'estagio-caens',
    mustInclude: ['Caracterização de Experiência', 'CTPS', 'Art. 13']
  },
  {
    q: 'estagio e obrigatorio no ppc 2024',
    intent: 'faq',
    cardId: 'estagio-caens',
    mustInclude: ['não obrigatório', 'PPC 2024']
  },
  {
    q: 'como matricular em tcc 1 e termo de aceite de orientador',
    intent: 'faq',
    cardId: 'tcc-pfc',
    mustInclude: ['Termo de Aceite', 'Súmula', 'NF ≥ 7,0']
  },
  {
    q: 'posso trocar de orientador no tcc',
    intent: 'faq',
    cardId: 'tcc-pfc',
    mustInclude: ['Troca de orientador', 'Colegiado']
  },
  {
    q: 'como pedir atendimento domiciliar por atestado medico',
    intent: 'faq',
    cardId: 'segunda-chamada-atestado',
    mustInclude: ['superiores a 15 dias', '60 dias']
  },
  {
    q: 'qual a media minima para fazer a prova final',
    intent: 'faq',
    cardId: 'notas-prova-final-frequencia',
    mustInclude: ['MP ≥ 2,5', 'reprovação direta']
  },
  {
    q: 'quantas faltas reprova em uma materia',
    intent: 'faq',
    cardId: 'notas-prova-final-frequencia',
    mustInclude: ['75%', '18 aulas']
  },
  {
    q: 'qual a diferenca entre cre e cap na prioridade de matricula',
    intent: 'faq',
    cardId: 'matricula-reajuste',
    mustInclude: ['CAP = CRE × ND − RPF × NS', 'concluintes']
  },
  {
    q: 'choque de horario e minimo de disciplinas por semestre',
    intent: 'faq',
    cardId: 'matricula-reajuste',
    mustInclude: ['3 disciplinas', 'choque de horário']
  },
  {
    q: 'como acompanhar o andamento do meu processo no sei',
    intent: 'faq',
    cardId: 'protocolo-setores',
    mustInclude: ['Pesquisa Pública do SEI']
  },
  {
    q: 'as 3 optativas precisam ser de grupos diferentes',
    intent: 'faq',
    cardId: 'matriz-optativas-migracao',
    mustInclude: ['180 horas', 'não precisa dividir entre grupos']
  },
  {
    q: 'como funciona o auxilio oculos no paae',
    intent: 'assistance',
    cardId: 'auxilios-paae',
    mustInclude: ['Auxílio para Óculos', 'PAAE']
  },
  {
    q: 'qual o valor do auxilio transporte paae',
    intent: 'assistance',
    cardId: 'auxilios-paae',
    mustInclude: ['R$ 240,00', 'PAAE']
  },
  {
    q: 'contato do servico social',
    intent: 'faq',
    cardId: 'protocolo-setores',
    mustInclude: ['servicosocial.ifba@gmail.com']
  },

  // 9. Confirmed Bucket C additions — Certificados, Coordenador Leonardo, E-mail Institucional, Ônibus/Rotina, Protocolo & GruPy
  {
    q: 'onde emito o certificado da week it',
    intent: 'faq',
    cardId: 'certificados-eventos',
    mustInclude: ['certificados.conquista.ifba.edu.br']
  },
  {
    q: 'site dos certificados do ifba conquista',
    intent: 'faq',
    cardId: 'certificados-eventos',
    mustInclude: ['certificados.conquista.ifba.edu.br', 'SACTEC']
  },
  {
    q: 'baixar certificado de evento',
    intent: 'faq',
    cardId: 'certificados-eventos',
    mustInclude: ['certificados.conquista.ifba.edu.br']
  },
  {
    q: 'quais beneficios tem o email institucional do ifba',
    intent: 'faq',
    cardId: 'email-institucional-beneficios',
    mustInclude: ['GitHub Student', 'JetBrains', '@ifba.edu.br']
  },
  {
    q: 'como pegar github student pack com email do ifba',
    intent: 'faq',
    cardId: 'email-institucional-beneficios',
    mustInclude: ['GitHub Student Developer Pack']
  },
  {
    q: 'como resetar a senha do email institucional',
    intent: 'faq',
    cardId: 'email-institucional-beneficios',
    mustInclude: ['SUAP', 'CORES']
  },
  {
    q: 'onde vejo as linhas e integracao de onibus vodebuzu',
    intent: 'faq',
    cardId: 'rotina-onibus-campus',
    mustInclude: ['vodebuzu.pmvc.ba.gov.br', 'aplicativos não oficiais']
  },
  {
    q: 'como funciona o passe estudantil e buzu pro ifba',
    intent: 'faq',
    cardId: 'rotina-onibus-campus',
    mustInclude: ['Vodebuzu', 'Declaração de Matrícula']
  },
  {
    q: 'onde faco carteirinha de estudante meia entrada',
    intent: 'faq',
    cardId: 'rotina-onibus-campus',
    mustInclude: ['SUAP']
  },
  {
    q: 'protocolo',
    intent: 'faq',
    cardId: 'protocolo-setores',
    mustInclude: ['Leonardo Barreto Campos', 'docs.google.com/forms']
  },
  {
    q: 'alguem tem o link do protocolo',
    intent: 'faq',
    cardId: 'protocolo-setores',
    mustInclude: ['Abrir Protocolo', 'docs.google.com/forms']
  },
  {
    q: 'como protocolar um requerimento no ifba',
    intent: 'faq',
    cardId: 'protocolo-setores',
    mustInclude: ['docs.google.com/forms', 'SEI']
  },
  {
    q: 'qr code do protocolo da cores',
    intent: 'faq',
    cardId: 'protocolo-setores',
    mustInclude: ['docs.google.com/forms']
  },
  {
    q: 'link novo do protocolo 2027',
    intent: 'faq',
    cardId: 'protocolo-setores',
    mustInclude: ['docs.google.com/forms'],
    mustNotInclude: ['Calendário Acadêmico 2027']
  },
  {
    q: 'o que e o grupy vca python',
    intent: 'faq',
    cardId: 'entidades-colegiado-representacao',
    mustInclude: ['@grupy_vca', 'Python']
  },
  {
    q: 'link do coletivo lovelace',
    intent: 'faq',
    cardId: 'entidades-colegiado-representacao',
    mustInclude: ['linktr.ee/coletivo.lovelace']
  },
  {
    q: 'instagram do enac ifba',
    intent: 'faq',
    cardId: 'entidades-colegiado-representacao',
    mustInclude: ['@enac.ifba']
  },

  // 10. Phase 2 — Estágio disambiguation & groups, TCC/ACEX disambiguation, and Notion-backed cards
  {
    q: 'estágio',
    intent: 'disambiguation',
    cardId: 'estagio-disambiguation',
    minOptions: 2,
    mustInclude: ['Estágio — o que você procura?', 'Regras, documentos e vagas', 'SISV80']
  },
  {
    q: 'estagio',
    intent: 'disambiguation',
    cardId: 'estagio-disambiguation',
    minOptions: 2,
    mustInclude: ['Estágio — o que você procura?']
  },
  {
    q: 'quero estagio',
    intent: 'faq',
    cardId: 'estagio-caens',
    minOptions: 1,
    mustInclude: ['chat.whatsapp.com/IvQ2I6TAmdtLBzPnKUL6Jh', 'chat.whatsapp.com/IpbibLVw00pC8CuHSRhnFD', 'chat.whatsapp.com/LrCkEleE2yV8eo2tZHRqil', 'candidato.ielbahia.com.br', 'web.ciee.org.br']
  },
  {
    q: 'onde achar estágio',
    intent: 'faq',
    cardId: 'estagio-caens',
    minOptions: 1,
    mustInclude: ['Grupos de WhatsApp', 'IEL Bahia', 'CIEE', 'Nube', 'Sólides']
  },
  {
    q: 'onde encontrar estágio',
    intent: 'faq',
    cardId: 'estagio-caens',
    minOptions: 1,
    mustInclude: ['chat.whatsapp.com/IvQ2I6TAmdtLBzPnKUL6Jh', 'CAENS']
  },
  {
    q: 'grupo de estágio',
    intent: 'faq',
    cardId: 'estagio-caens',
    minOptions: 1,
    mustInclude: ['chat.whatsapp.com/IvQ2I6TAmdtLBzPnKUL6Jh', 'chat.whatsapp.com/IpbibLVw00pC8CuHSRhnFD']
  },
  {
    q: 'vagas de estágio',
    intent: 'faq',
    cardId: 'estagio-caens',
    minOptions: 1,
    mustInclude: ['IEL Bahia', 'vagas.solides.com.br', 'nube.com.br']
  },
  {
    q: 'como fazer estágio',
    intent: 'faq',
    cardId: 'estagio-caens',
    minOptions: 1,
    mustInclude: ['60%', 'CAENS', 'TCE']
  },
  {
    q: 'termo de compromisso',
    intent: 'faq',
    cardId: 'estagio-caens',
    minOptions: 1,
    mustInclude: ['Termo de Compromisso de Estágio', 'CAENS']
  },
  {
    q: 'documentos estágio',
    intent: 'faq',
    cardId: 'estagio-caens',
    minOptions: 1,
    mustInclude: ['Plano de Estágio', 'CAENS']
  },
  {
    q: 'Regras, documentos e onde encontrar estágio',
    intent: 'faq',
    cardId: 'estagio-caens',
    minOptions: 1,
    mustInclude: ['chat.whatsapp.com/IvQ2I6TAmdtLBzPnKUL6Jh', '60%']
  },
  {
    q: 'horário estágio supervisionado',
    intent: 'schedule',
    cardId: 'schedule-discipline',
    minOptions: 1,
    mustInclude: ['SISV80', 'Stênio Longo Araújo', '16h40–18h20']
  },
  {
    q: 'Horário da disciplina Estágio Supervisionado',
    intent: 'schedule',
    cardId: 'schedule-discipline',
    minOptions: 1,
    mustInclude: ['SISV80', 'Stênio Longo Araújo']
  },
  {
    q: 'horário estágio',
    intent: 'schedule',
    cardId: 'schedule-discipline',
    minOptions: 1,
    mustInclude: ['SISV80', 'Quinta-feira']
  },
  {
    q: 'professor estágio supervisionado',
    intent: 'schedule',
    cardId: 'schedule-discipline',
    minOptions: 1,
    mustInclude: ['Stênio Longo Araújo', 'SISV80']
  },
  {
    q: 'aula estágio',
    intent: 'schedule',
    cardId: 'schedule-discipline',
    minOptions: 1,
    mustInclude: ['SISV80', '16h40–18h20']
  },
  {
    q: 'SISV80',
    intent: 'schedule',
    cardId: 'schedule-discipline',
    minOptions: 1,
    mustInclude: ['Estágio Supervisionado', 'Stênio Longo Araújo']
  },
  {
    q: 'tcc',
    intent: 'disambiguation',
    cardId: 'tcc-disambiguation',
    minOptions: 3,
    mustInclude: ['TCC / PFC — o que você procura?', 'RI-IFBA', 'SUP42']
  },
  {
    q: 'quero fazer tcc',
    intent: 'faq',
    cardId: 'tcc-pfc',
    minOptions: 2,
    mustInclude: ['Termo de Aceite', 'TCC I', 'TCC II']
  },
  {
    q: 'horário tcc',
    intent: 'schedule',
    cardId: 'schedule-discipline',
    minOptions: 1,
    mustInclude: ['SUP42', 'SISV35', 'Djan Almeida Santos', 'Leonardo Barreto Campos']
  },
  {
    q: 'extensão',
    intent: 'disambiguation',
    cardId: 'acex-disambiguation',
    minOptions: 2,
    mustInclude: ['ACEX / Extensão — o que você procura?', 'ACEX I']
  },
  {
    q: 'quero fazer extensao',
    intent: 'faq',
    cardId: 'acex-extensao',
    minOptions: 1,
    mustInclude: ['comunidade externa', 'ACEX I']
  },
  {
    q: 'horário acex',
    intent: 'schedule',
    cardId: 'schedule-discipline',
    minOptions: 1,
    mustInclude: ['EXT25', 'EXT32', 'EXT39', 'EXT45']
  },
  {
    q: 'manual de sobrevivencia do dasi',
    intent: 'faq',
    cardId: 'manual-calouros-dasi',
    mustInclude: ['Manual de Sobrevivência Universitária do DASI', 'notion.site']
  },
  {
    q: 'dicas para calouros bsi',
    intent: 'faq',
    cardId: 'manual-calouros-dasi',
    mustInclude: ['DASI', 'notion.site']
  },
  {
    q: 'videoaulas do professor allan',
    intent: 'faq',
    cardId: 'materiais-estudo-matematica',
    mustInclude: ['matematicaparagentegrande', 'Matemática Discreta']
  },
  {
    q: 'onde estudar matematica basica para calculo',
    intent: 'faq',
    cardId: 'materiais-estudo-matematica',
    mustInclude: ['khanacademy.org', 'professorferretto']
  },
  {
    q: 'drive de provas turma 2025 2',
    intent: 'faq',
    cardId: 'provas-atividades-ementas',
    mustInclude: ['1d7RuJsK8dhAFFu1z45nC6nYTscY8aqSl', '1WC7rQ6et4OiSq_4eZ9rLbKqGNeUm37dA'],
    mustHaveSourceUrl: '1WC7rQ6et4OiSq_4eZ9rLbKqGNeUm37dA'
  },

  // 11. Phase 4 — Source attribution verification (schedule SharePoint URL, calendar, FAQ, and no bogus sources on greetings/clarifications)
  {
    q: 'oi',
    intent: 'greeting',
    cardId: 'greeting',
    mustInclude: ['Como posso ajudar'],
    mustHaveNoSources: true
  },
  {
    q: 'bom dia',
    intent: 'greeting',
    cardId: 'greeting',
    mustInclude: ['horários 2027.1'],
    mustHaveNoSources: true
  },
  {
    q: 'horário de IHM',
    intent: 'schedule',
    cardId: 'schedule-discipline',
    mustInclude: ['Interface Homem-Máquina', 'Bruno Silvério'],
    mustHaveSourceUrl: OFFICIAL_SCHEDULE_URL
  },
  {
    q: 'professor allan horarios',
    intent: 'professor',
    cardId: 'professor',
    mustInclude: ['Allan de Sousa Soares', 'Matemática Discreta I'],
    mustHaveSourceUrl: OFFICIAL_SCHEDULE_URL
  },

  // 12. Phase 8 — Embedded media, visual-first calendar, temporal/bare clarifications, slang/typos, collisions & Protocolos separation
  {
    q: 'calendario',
    intent: 'calendar',
    cardId: 'calendar-geral',
    mustInclude: ['01/03/2027', '09/08/2027'],
    expectAttachment: { kind: 'image', urlIncludes: 'calendario-academico-2027.png', primaryUrlIncludes: 'apps/calendario/' }
  },
  {
    q: 'calendário acadêmico',
    intent: 'calendar',
    cardId: 'calendar-geral',
    mustInclude: ['2027.1', '2027.2'],
    expectAttachment: { kind: 'image', urlIncludes: 'calendario-academico-2027.png', primaryUrlIncludes: 'apps/calendario/' }
  },
  {
    q: 'aula hoje',
    intent: 'clarification',
    cardId: 'schedule-clarification',
    minOptions: 8,
    mustInclude: ['semestre', 'disciplina', 'professor'],
    mustNotInclude: ['178', 'Ausência Docente', 'Ensalamento'],
    mustHaveSourceUrl: OFFICIAL_SCHEDULE_URL
  },
  {
    q: 'aula amanhã',
    intent: 'clarification',
    cardId: 'schedule-clarification',
    minOptions: 8,
    mustInclude: ['semestre', 'disciplina'],
    mustNotInclude: ['178', 'Ausência Docente', 'Ensalamento'],
    mustHaveSourceUrl: OFFICIAL_SCHEDULE_URL
  },
  {
    q: 'tem aula hj',
    intent: 'clarification',
    cardId: 'schedule-clarification',
    minOptions: 8,
    mustNotInclude: ['178', 'Ausência Docente']
  },
  {
    q: 'q aula tem amanha',
    intent: 'clarification',
    cardId: 'schedule-clarification',
    minOptions: 8,
    mustNotInclude: ['178', 'Ausência Docente']
  },
  {
    q: 'próxima aula',
    intent: 'clarification',
    cardId: 'schedule-clarification',
    minOptions: 8,
    mustNotInclude: ['178', 'Ausência Docente']
  },
  {
    q: 'aula agora',
    intent: 'clarification',
    cardId: 'schedule-clarification',
    minOptions: 8,
    mustNotInclude: ['178', 'Ausência Docente']
  },
  {
    q: 'horário hoje',
    intent: 'clarification',
    cardId: 'schedule-clarification',
    minOptions: 8,
    mustNotInclude: ['178', 'Ausência Docente']
  },
  {
    q: 'tem aula domingo',
    intent: 'clarification',
    cardId: 'schedule-clarification',
    minOptions: 8,
    mustInclude: ['domingo', 'não há aulas regulares'],
    mustNotInclude: ['178', 'Ausência Docente']
  },
  {
    q: 'horário',
    intent: 'clarification',
    cardId: 'schedule-clarification',
    minOptions: 8,
    mustNotInclude: ['178', 'Ausência Docente']
  },
  {
    q: 'aula',
    intent: 'clarification',
    cardId: 'schedule-clarification',
    minOptions: 8,
    mustNotInclude: ['178', 'Ausência Docente']
  },
  {
    q: 'sala',
    intent: 'clarification',
    cardId: 'schedule-clarification',
    minOptions: 8,
    mustNotInclude: ['178', 'Ausência Docente']
  },
  {
    q: 'grade',
    intent: 'schedule',
    cardId: 'montador-grade',
    minOptions: 8,
    mustInclude: ['Montador de Grade BSI'],
    mustHaveSourceUrl: 'apps/grade/'
  },
  {
    q: 'email do professor',
    intent: 'clarification',
    cardId: 'contact-clarification',
    minOptions: 4,
    mustInclude: ['professor', 'setor'],
    mustHaveNoSources: true
  },
  {
    q: 'sala do professor',
    intent: 'clarification',
    cardId: 'contact-clarification',
    minOptions: 4,
    mustInclude: ['professor'],
    mustHaveNoSources: true
  },
  {
    q: 'qual o pré-requisito?',
    intent: 'clarification',
    cardId: 'prereq-clarification',
    mustInclude: ['PPC 2024', 'Fluxogramas'],
    mustHaveSourceUrl: 'apps/fluxogramas/'
  },
  {
    q: 'prova',
    intent: 'disambiguation',
    cardId: 'prova-disambiguation',
    minOptions: 4,
    mustInclude: ['Provas — o que você procura?'],
    mustHaveNoSources: true
  },
  {
    q: 'quanto preciso na final?',
    intent: 'faq',
    cardId: 'notas-prova-final-frequencia',
    mustInclude: ['MF = (2 × MP + PF) / 3']
  },
  {
    q: 'qnt preciso na final',
    intent: 'faq',
    cardId: 'notas-prova-final-frequencia',
    mustInclude: ['MP ≥ 7,0']
  },
  {
    q: 'qts faltas posso ter',
    intent: 'faq',
    cardId: 'notas-prova-final-frequencia',
    mustInclude: ['75%'],
    mustNotInclude: ['178', 'Ausência Docente']
  },
  {
    q: 'falta',
    intent: 'faq',
    cardId: 'notas-prova-final-frequencia',
    mustInclude: ['75%'],
    mustNotInclude: ['178', 'Ausência Docente']
  },
  {
    q: 'aula sab',
    intent: 'schedule',
    cardId: 'schedule-day',
    mustInclude: ['sábado'],
    mustNotInclude: ['guarda religiosa']
  },
  {
    q: 'zap da cores',
    intent: 'faq',
    cardId: 'protocolo-setores',
    mustInclude: ['CORES', 'não envia nem sincroniza']
  },
  {
    q: 'email prof luis',
    intent: 'professor',
    cardId: 'professor',
    mustInclude: ['Luís Paulo', '@ifba.edu.br']
  },
  {
    q: 'quebra pre req',
    intent: 'faq',
    cardId: 'quebra-pre-requisito',
    mustInclude: ['Colegiado', 'csi.vdc@ifba.edu.br']
  },
  {
    q: 'horário de IHC',
    intent: 'schedule',
    cardId: 'schedule-discipline',
    mustInclude: ['Interface Homem-Máquina', 'Bruno Silvério']
  },
  {
    q: 'horário de SO',
    intent: 'schedule',
    cardId: 'schedule-discipline',
    mustInclude: ['Sistemas Operacionais', 'Camilo']
  },
  {
    q: 'horário de ED',
    intent: 'schedule',
    cardId: 'schedule-discipline',
    mustInclude: ['Estruturas de Dados']
  },
  {
    q: 'so quero ver o calendario',
    intent: 'calendar',
    cardId: 'calendar-geral',
    mustInclude: ['01/03/2027'],
    mustNotInclude: ['Sistemas Operacionais']
  },
  {
    q: 'ajuda',
    intent: 'greeting',
    cardId: 'help-overview',
    minOptions: 4,
    mustInclude: ['Horários e professores', 'Calendário Acadêmico 2027'],
    mustHaveNoSources: true
  },
  {
    q: 'o que você faz',
    intent: 'greeting',
    cardId: 'help-overview',
    minOptions: 4,
    mustHaveNoSources: true
  },
  {
    q: 'obrigado',
    intent: 'greeting',
    cardId: 'greeting',
    mustInclude: ['De nada'],
    mustHaveNoSources: true
  },
  {
    q: 'sim',
    intent: 'clarification',
    cardId: 'generic-clarification',
    minOptions: 4,
    mustHaveNoSources: true
  },
  {
    q: 'ok',
    intent: 'greeting',
    cardId: 'greeting',
    mustHaveNoSources: true
  },
  {
    q: 'curso de si',
    intent: 'greeting',
    cardId: 'help-overview',
    mustNotInclude: ['Segurança da Informação'],
    mustHaveNoSources: true
  }
];

function loadFrontendEngine(root) {
  const appPath = path.join(root, 'apps', 'assistente', 'app.js');
  const academicPath = path.join(root, 'apps', 'assistente', 'offline-academic.json');
  const catalogPath = path.join(root, 'apps', 'assistente', 'offline-data.json');
  const src = fs.readFileSync(appPath, 'utf8');
  const academic = JSON.parse(fs.readFileSync(academicPath, 'utf8'));
  const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));

  const marker = 'bootstrap().catch(error => {';
  const idx = src.lastIndexOf(marker);
  assert.ok(idx > 0, 'bootstrap() hook marker not found in apps/assistente/app.js');
  const instrumented = `${src.slice(0, idx)}\n  globalThis.__ASSISTANT_TEST__ = { state, localAcademicAnswer, offlineAnswer, renderInline, formatMessage, messageHtml, buildFeedbackWhatsAppUrl, uniqueSources };\n})();\n`;

  const noop = () => {};
  const storage = new Map();
  const sandbox = {
    console,
    Date,
    Intl,
    Math,
    Map,
    Set,
    RegExp,
    JSON,
    Number,
    String,
    Boolean,
    Array,
    Object,
    Promise,
    Error,
    URL,
    URLSearchParams,
    setTimeout: () => 0,
    clearTimeout: noop,
    setInterval: () => 0,
    clearInterval: noop,
    requestAnimationFrame: noop,
    crypto: { randomUUID: () => '00000000-0000-4000-8000-000000000000' },
    navigator: { onLine: false },
    localStorage: {
      getItem: (k) => (storage.has(k) ? storage.get(k) : null),
      setItem: (k, v) => storage.set(k, String(v)),
      removeItem: (k) => storage.delete(k)
    },
    document: {
      getElementById: () => null,
      querySelectorAll: () => [],
      querySelector: () => null,
      addEventListener: noop,
      documentElement: { style: { setProperty: noop }, clientHeight: 800, dataset: {} },
      body: { classList: { toggle: noop } },
      hidden: false
    },
    location: { search: '', pathname: '/apps/assistente/', hash: '', href: 'https://example.invalid/apps/assistente/' },
    history: { replaceState: noop },
    matchMedia: () => ({ matches: false })
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  sandbox.window.addEventListener = noop;
  sandbox.window.HUB_ASSISTANT_CONFIG = { apiBaseUrl: '' };

  vm.runInNewContext(instrumented, sandbox, { filename: appPath });
  const hook = sandbox.__ASSISTANT_TEST__;
  assert.ok(hook && typeof hook.localAcademicAnswer === 'function', 'failed to initialize frontend offline hook');
  hook.state.offlineAcademic = academic;
  hook.state.offlineCatalog = catalog;
  hook.state.conversation = { id: 'timeline', sessionId: 'test', messages: [], contextClearedAt: 0, topicContext: null };

  return {
    runQuery: (query, opts = {}) => {
      const res = hook.localAcademicAnswer(query, { allowShortcuts: true, context: opts.context ?? null, nowMs: opts.nowMs ?? Date.now() });
      if (res) return {
        intent: res.intent || 'unknown',
        cardId: res.cardId || null,
        text: String(res.text || ''),
        attachment: res.attachment || null,
        context: res.context || null,
        clearsContext: Boolean(res.clearsContext),
        components: Array.isArray(res.components) ? res.components : [],
        options: Array.isArray(res.options) ? res.options : [],
        sources: Array.isArray(res.sources) ? res.sources : (res.knowledge?.source?.url ? [res.knowledge.source] : [])
      };
      const off = hook.offlineAnswer(query);
      return { intent: 'catalog', cardId: null, text: String(off?.text || ''), attachment: null, context: null, clearsContext: false, components: Array.isArray(off?.components) ? off.components : [], options: [], sources: Array.isArray(off?.sources) ? off.sources : [] };
    },
    renderInline: hook.renderInline,
    formatMessage: hook.formatMessage,
    messageHtml: hook.messageHtml,
    buildFeedbackWhatsAppUrl: hook.buildFeedbackWhatsAppUrl,
    uniqueSources: hook.uniqueSources
  };
}

function verifyMarkdownRenderer(renderInline, formatMessage) {
  assert.equal(renderInline('**Allan de Sousa Soares**'), '<strong>Allan de Sousa Soares</strong>');
  assert.equal(renderInline('**Matemática Discreta I** (1º semestre)'), '<strong>Matemática Discreta I</strong> (1º semestre)');
  assert.equal(renderInline('*legado*'), '<strong>legado</strong>');
  assert.equal(renderInline('`@grupy_vca` e `MATV13_1`'), '<code>@grupy_vca</code> e <code>MATV13_1</code>');
  const urlHtml = renderInline('Acesse https://example.com/a_b_c/doc.pdf agora');
  assert.ok(urlHtml.includes('href="https://example.com/a_b_c/doc.pdf"'), 'URL underscore should stay intact');
  assert.ok(!urlHtml.includes('<em>'), 'URL underscores must not become <em>');
  const slugHtml = renderInline('Arquivo ifba_consup_resolucao-178-2025_alteracao_norma.pdf');
  assert.ok(!slugHtml.includes('<em>'), 'Snake-case filename underscores must NOT become <em>');
  assert.ok(slugHtml.includes('ifba_consup_resolucao-178-2025_alteracao_norma.pdf'), 'Filename underscores must remain intact');
  const emHtml = renderInline('Use _"horários do 1º semestre"_ para buscar');
  assert.ok(emHtml.includes('<em>&quot;horários do 1º semestre&quot;</em>'), 'Boundary-delimited underscore emphasis must still render <em>');
  const emailHtml = renderInline('E-mail: allansoares@ifba.edu.br');
  assert.ok(emailHtml.includes('<a href="mailto:allansoares@ifba.edu.br">allansoares@ifba.edu.br</a>'));
  const blockHtml = formatMessage([
    '**Allan de Sousa Soares**',
    '- E-mail: allansoares@ifba.edu.br',
    '',
    '**Horários — 2027.1 (Prévia 16/12/2026)**',
    '',
    '**Matemática Discreta I** (1º semestre)',
    '- Oferta: `MATV13 - 1288 - 2027.1` · 4 créditos',
    '  - Detalhe extra',
    '',
    '1. Passo um',
    '2. Passo dois',
    '',
    '⚠️ **Prévia 16/12/2026:** aviso de prévia.'
  ].join('\n'));
  assert.ok(blockHtml.includes('<h4 class="message-heading"><strong>Allan de Sousa Soares</strong></h4>'));
  assert.ok(blockHtml.includes('<p class="message-item-title"><strong>Matemática Discreta I</strong> (1º semestre)</p>'));
  assert.ok(blockHtml.includes('<ul class="message-sublist"><li>Detalhe extra</li></ul>'));
  assert.ok(blockHtml.includes('<ol><li>Passo um</li><li>Passo dois</li></ol>'));
  assert.ok(blockHtml.includes('<div class="message-callout">⚠️ <strong>Prévia 16/12/2026:</strong> aviso de prévia.</div>'));
  assert.ok(!blockHtml.replace(/<[^>]+>/g, '').includes('*'), 'rendered HTML must not leak literal asterisks');
}

function checkCase(engineName, testCase, result, formatMessage) {
  const errors = [];
  if (result.intent !== testCase.intent) {
    errors.push(`intent=${result.intent} (expected ${testCase.intent})`);
  }
  if (testCase.cardId && result.cardId !== testCase.cardId) {
    errors.push(`cardId=${result.cardId} (expected ${testCase.cardId})`);
  }
  const textLower = result.text.toLowerCase();
  for (const snippet of testCase.mustInclude || []) {
    if (!textLower.includes(snippet.toLowerCase())) {
      errors.push(`missing "${snippet}"`);
    }
  }
  for (const forbidden of testCase.mustNotInclude || []) {
    if (textLower.includes(forbidden.toLowerCase())) {
      errors.push(`unexpectedly contained "${forbidden}"`);
    }
  }
  if (testCase.minOptions && (!Array.isArray(result.options) || result.options.length < testCase.minOptions)) {
    errors.push(`options.length=${Array.isArray(result.options) ? result.options.length : 0} (expected >= ${testCase.minOptions})`);
  }
  const sources = Array.isArray(result.sources) ? result.sources : [];
  const sourceUrls = sources.map((s) => String(s?.url || '').trim()).filter(Boolean);
  const normSourceUrls = sourceUrls.map((u) => u.replace(/\/$/, '').toLowerCase());
  if (normSourceUrls.length !== new Set(normSourceUrls).size) {
    errors.push(`duplicate source URLs: ${sourceUrls.join(', ')}`);
  }
  if (testCase.mustHaveNoSources || (!testCase.mustIncludeSourceUrls && ['greeting', 'disambiguation', 'humor', 'fallback'].includes(testCase.intent))) {
    if (sources.length !== 0) {
      errors.push(`expected 0 sources for ${testCase.intent}, got ${sources.length}`);
    }
  }
  if (testCase.intent === 'schedule' || testCase.intent === 'professor') {
    if (!sourceUrls.includes(OFFICIAL_SCHEDULE_URL)) {
      errors.push(`missing official Quadro de Horários URL in sources (got: ${sourceUrls.join(', ') || 'none'})`);
    }
  }
  if (testCase.intent === 'calendar') {
    if (!sourceUrls.some((u) => u.includes('calendario-academico-ifba-vca-2027.pdf') || u.includes('apps/calendario'))) {
      errors.push(`missing 2027 calendar source (got: ${sourceUrls.join(', ') || 'none'})`);
    }
  }
  if (testCase.intent === 'faq' || testCase.intent === 'assistance') {
    if (sources.length < 1) {
      errors.push(`expected at least 1 verified source for ${testCase.intent}/${testCase.cardId}`);
    }
  }
  if (testCase.mustHaveSourceUrl && !sourceUrls.some((u) => u.includes(testCase.mustHaveSourceUrl))) {
    errors.push(`missing expected source URL "${testCase.mustHaveSourceUrl}" (got: ${sourceUrls.join(', ') || 'none'})`);
  }
  if (testCase.expectAttachment) {
    const att = result.attachment;
    if (!att || !att.url) {
      errors.push(`missing expected attachment (${testCase.expectAttachment.kind})`);
    } else {
      if (testCase.expectAttachment.kind && att.kind !== testCase.expectAttachment.kind) {
        errors.push(`attachment.kind=${att.kind} (expected ${testCase.expectAttachment.kind})`);
      }
      if (testCase.expectAttachment.urlIncludes && !String(att.url).includes(testCase.expectAttachment.urlIncludes)) {
        errors.push(`attachment.url=${att.url} missing "${testCase.expectAttachment.urlIncludes}"`);
      }
      if (testCase.expectAttachment.primaryUrlIncludes && !String(att.primaryAction?.url || '').includes(testCase.expectAttachment.primaryUrlIncludes)) {
        errors.push(`attachment.primaryAction.url="${att.primaryAction?.url || ''}" missing "${testCase.expectAttachment.primaryUrlIncludes}"`);
      }
    }
  }
  if (/Prévia \(|\(\(/.test(result.text)) {
    errors.push('contains nested parentheses');
  }
  const renderedVisible = formatMessage(result.text).replace(/<[^>]+>/g, '');
  if (renderedVisible.includes('*')) {
    errors.push('rendered output leaked literal "*"');
  }
  if (errors.length) {
    return `[${engineName}] "${testCase.q}" -> ${errors.join('; ')} | preview="${result.text.replace(/\s+/g, ' ').slice(0, 120)}"`;
  }
  return null;
}

async function run() {
  const { runQuery: runFrontend, renderInline, formatMessage, messageHtml, buildFeedbackWhatsAppUrl, uniqueSources } = loadFrontendEngine(rootDir);
  verifyMarkdownRenderer(renderInline, formatMessage);

  // Verify calendar image asset exists on disk and renders visual-first BEFORE text in DOM
  const calAssetPath = path.join(rootDir, 'apps', 'assistente', 'assets', 'calendario-academico-2027.png');
  assert.ok(fs.existsSync(calAssetPath), 'calendario-academico-2027.png must exist on disk');
  const calReply = runFrontend('calendário');
  const calHtml = messageHtml({ id: 'm-cal', role: 'assistant', text: calReply.text, attachment: calReply.attachment, components: calReply.components, sources: calReply.sources, options: calReply.options });
  const imgPos = calHtml.indexOf('<figure class="attachment-preview');
  const barPos = calHtml.indexOf('attachment-action-bar');
  const appLinkPos = calHtml.indexOf('Abrir Calendário Acadêmico');
  const textPos = calHtml.indexOf('data-assistant-text');
  assert.ok(imgPos > 0 && barPos > imgPos && appLinkPos > barPos && textPos > barPos, 'Calendar response must render image + Abrir Calendário Acadêmico bar BEFORE date summary text');

  // Verify Phase 3 WhatsApp dislike URL builder (reason only, text only, both)
  assert.equal(typeof buildFeedbackWhatsAppUrl, 'function', 'buildFeedbackWhatsAppUrl missing');
  const waBoth = buildFeedbackWhatsAppUrl({ reasonLabel: 'Informação errada', question: 'estágio', note: 'Faltou grupo X' });
  assert.ok(waBoth.startsWith('https://wa.me/5577981357782?text='), 'WhatsApp URL must target 5577981357782');
  const waBothDecoded = decodeURIComponent(waBoth.split('?text=')[1]);
  assert.ok(waBothDecoded.includes('Olá! Encontrei um problema no Assistente do HUB Arquivos IFBA.'));
  assert.ok(waBothDecoded.includes('Motivo: Informação errada'));
  assert.ok(waBothDecoded.includes('Pergunta: estágio'));
  assert.ok(waBothDecoded.includes('Detalhes: Faltou grupo X'));
  const waNoteOnly = decodeURIComponent(buildFeedbackWhatsAppUrl({ question: 'horário', note: 'Sala mudou' }).split('?text=')[1]);
  assert.ok(!waNoteOnly.includes('Motivo:') && waNoteOnly.includes('Detalhes: Sala mudou'));
  const waReasonOnly = decodeURIComponent(buildFeedbackWhatsAppUrl({ reasonLabel: 'Desatualizada', question: 'calendário' }).split('?text=')[1]);
  assert.ok(waReasonOnly.includes('Motivo: Desatualizada') && !waReasonOnly.includes('Detalhes:'));

  // Verify uniqueSources deduplicates identical URLs even with different titles
  const deduped = uniqueSources([
    { title: 'Fonte A', url: OFFICIAL_SCHEDULE_URL },
    { title: 'Fonte B duplicada', url: OFFICIAL_SCHEDULE_URL }
  ]);
  assert.equal(deduped.length, 1, 'uniqueSources must deduplicate identical URLs');

  const failures = [];
  const feResults = new Map();

  for (const testCase of CASES) {
    const feResult = runFrontend(testCase.q);
    feResults.set(testCase.q, feResult);
    const feError = checkCase('frontend', testCase, feResult, formatMessage);
    if (feError) failures.push(feError);
  }

  // Multi-turn & topic-pivot verification helper (fixed Bahia Monday 2027-03-08 15:00Z -> tomorrow = Tuesday)
  const FIXED_NOW = Date.parse('2027-03-08T15:00:00Z');
  async function verifyMultiTurn(engineName, exec) {
    const t1 = await exec('aula amanhã', { nowMs: FIXED_NOW });
    assert.equal(t1.intent, 'clarification', `[${engineName}] turn1 intent`);
    assert.equal(t1.context?.kind, 'pending-schedule', `[${engineName}] turn1 context.kind`);
    assert.equal(t1.context?.day, 'terça-feira', `[${engineName}] turn1 Bahia tomorrow=terça-feira`);

    const t2Sem = await exec('3º sem', { context: t1.context, nowMs: FIXED_NOW });
    assert.equal(t2Sem.intent, 'schedule', `[${engineName}] turn2 3º sem intent`);
    assert.ok(t2Sem.text.toLowerCase().includes('terça-feira'), `[${engineName}] turn2 3º sem should filter terça-feira`);
    assert.ok(t2Sem.text.toLowerCase().includes('sistemas operacionais'), `[${engineName}] turn2 3º sem Tuesday includes SO`);

    const t2Num = await exec('3', { context: t1.context, nowMs: FIXED_NOW });
    assert.equal(t2Num.intent, 'schedule', `[${engineName}] turn2 bare "3" intent`);
    assert.ok(t2Num.text.toLowerCase().includes('sistemas operacionais'), `[${engineName}] turn2 bare "3" includes SO`);

    const t2Disc = await exec('Banco de Dados II', { context: t1.context, nowMs: FIXED_NOW });
    assert.equal(t2Disc.intent, 'schedule', `[${engineName}] turn2 BD II intent`);
    assert.ok(t2Disc.text.includes('Banco de Dados II'), `[${engineName}] turn2 BD II title`);

    const t2Prof = await exec('Luís Paulo', { context: t1.context, nowMs: FIXED_NOW });
    assert.equal(t2Prof.intent, 'professor', `[${engineName}] turn2 prof Luís Paulo intent`);
    assert.ok(t2Prof.text.includes('Luís Paulo'), `[${engineName}] turn2 prof Luís Paulo text`);

    // Topic pivots must clear pending schedule context and answer new topic cleanly
    const pivotCal = await exec('calendário 2027', { context: t1.context, nowMs: FIXED_NOW });
    assert.equal(pivotCal.intent, 'calendar', `[${engineName}] pivot calendar intent`);
    assert.ok(pivotCal.attachment?.url?.includes('calendario-academico-2027.png'), `[${engineName}] pivot calendar has PNG attachment`);

    const pivotBarema = await exec('barema', { context: t1.context, nowMs: FIXED_NOW });
    assert.equal(pivotBarema.intent, 'faq', `[${engineName}] pivot barema intent`);
    assert.equal(pivotBarema.cardId, 'barema-atividades-complementares', `[${engineName}] pivot barema cardId`);

    // Contact clarification follow-up
    const c1 = await exec('email do professor', { nowMs: FIXED_NOW });
    assert.equal(c1.context?.kind, 'pending-contact', `[${engineName}] contact clarification context`);
    const c2 = await exec('Allan', { context: c1.context, nowMs: FIXED_NOW });
    assert.equal(c2.intent, 'professor', `[${engineName}] contact follow-up Allan`);
    assert.ok(c2.text.includes('allansoares@ifba.edu.br'), `[${engineName}] contact follow-up email`);

    // Prerequisite clarification follow-up
    const p1 = await exec('qual o pré-requisito?', { nowMs: FIXED_NOW });
    assert.equal(p1.context?.kind, 'pending-prereq', `[${engineName}] prereq clarification context`);
    const p2 = await exec('Banco de Dados II', { context: p1.context, nowMs: FIXED_NOW });
    assert.ok(p2.text.includes('Banco de Dados II') && p2.text.includes('Fluxograma'), `[${engineName}] prereq follow-up BD II`);

    // U1: Multi-optativa ("optativa c e d") + follow-up "o nome?" must explain Colegiado definition (never Uso de Nome Social)
    const o1 = await exec('qual serao as disciplinas ofertadas optativa c e d no semestre 2027.1', { nowMs: FIXED_NOW });
    assert.equal(o1.intent, 'schedule', `[${engineName}] optativa c e d intent`);
    assert.ok(o1.text.includes('Optativa C') && o1.text.includes('Optativa D'), `[${engineName}] optativa c e d includes both C and D`);
    const o2 = await exec('o nome?', { context: o1.context, nowMs: FIXED_NOW });
    assert.equal(o2.cardId, 'optativas-nomes-colegiado', `[${engineName}] optativa follow-up "o nome?" cardId`);
    assert.ok(!/nome\s+social/i.test(o2.text), `[${engineName}] optativa follow-up must never hit Uso de Nome Social`);
  }

  await verifyMultiTurn('frontend', async (q, opts) => runFrontend(q, opts));

  // U1 & U2: Real D1 log regressions + Worker/Frontend parity helper
  async function verifyRealD1Regressions(engineName, exec) {
    // 1. Notas antes da final (#2)
    const n1 = await exec('até que dia o professor pode passar as notas antes da final?');
    assert.equal(n1.cardId, 'calendar-provas-finais', `[${engineName}] notas antes da final cardId`);
    assert.ok(n1.text.includes('14/07/2027') && n1.text.includes('15/12/2027'), `[${engineName}] notas antes da final dates`);

    // 2. Redes I vs Redes II (#149-#151)
    const r1 = await exec('disciplina redes');
    assert.equal(r1.intent, 'schedule', `[${engineName}] disciplina redes intent`);
    assert.ok(r1.text.includes('Redes de Computadores') && r1.text.includes('SISV78'), `[${engineName}] disciplina redes -> Redes I`);
    for (const q of ['disciplina redes ii', 'disciplina redes 2']) {
      const r2 = await exec(q);
      assert.equal(r2.intent, 'schedule', `[${engineName}] ${q} intent`);
      assert.ok(r2.text.includes('Projeto e Administração de Redes') && r2.text.includes('SISV65'), `[${engineName}] ${q} -> PAR SISV65`);
    }

    // 3. Sem internet (#43)
    const off = await exec('sem internet');
    assert.equal(off.cardId, 'conectividade-offline-wifi', `[${engineName}] sem internet cardId`);
    assert.ok(off.text.includes('eduroam') && /offline/i.test(off.text), `[${engineName}] sem internet explains eduroam + offline`);

    // 4. Subjective difficulty guardrail (#147-#148)
    for (const q of ['Professores mais difíceis', 'Matérias mais difíceis']) {
      const dif = await exec(q);
      assert.equal(dif.cardId, 'orientacao-dificuldade', `[${engineName}] ${q} guardrail`);
      assert.ok(!/apps\/assistente/i.test(JSON.stringify(dif.sources || [])), `[${engineName}] must not self-recommend assistente`);
    }

    // 5. Aproveitamento opening + closing dates (#156)
    const apr = await exec('Quando será o próximo período de aproveitamento de disciplinas?');
    assert.equal(apr.cardId, 'aproveitamento-conhecimentos-previos', `[${engineName}] aproveitamento cardId`);
    assert.ok(apr.text.includes('01/03/2027') && apr.text.includes('31/03/2027') && apr.text.includes('09/08/2027') && apr.text.includes('08/09/2027'), `[${engineName}] aproveitamento full windows`);

    // 6. Typos (#14, #49) & campus slang + C6 calculo-humor actions
    assert.equal((await exec('qual link protoclo')).cardId, 'protocolo-setores', `[${engineName}] protoclo typo`);
    const calcRes = await exec('como [assar em calculo');
    assert.equal(calcRes.cardId, 'calculo-humor', `[${engineName}] [assar typo`);
    assert.ok((calcRes.components || []).some(c => c.type === 'hub-actions' && (c.actions || []).some(a => a.url === 'index.html#media-final')), `[${engineName}] C6 calculo-humor must include Média e Final shortcut`);
    assert.ok((calcRes.options || []).length >= 1, `[${engineName}] C6 calculo-humor must include quick study chip`);
    assert.equal((await exec('wi-fi')).cardId, 'email-institucional-beneficios', `[${engineName}] wi-fi`);
    assert.equal((await exec('bandejao')).cardId, 'rotina-onibus-campus', `[${engineName}] bandejao`);
    assert.equal((await exec('busu')).cardId, 'rotina-onibus-campus', `[${engineName}] busu`);

    // 7. C2/C3/C4/C5/C6 real D1 card upgrades (parity on both Worker & Offline)
    const profRes = await exec('allan');
    assert.equal(profRes.cardId, 'professor', `[${engineName}] C2 professor cardId`);
    assert.ok((profRes.components || []).some(c => c.type === 'hub-actions' && (c.actions || []).some(a => a.url === 'apps/grade/')), `[${engineName}] C2 professor must include Montador de Grade action`);
    assert.ok((profRes.options || []).length >= 2, `[${engineName}] C2 professor must include today/tomorrow quick chips`);

    const semRes = await exec('semestre 1');
    assert.equal(semRes.cardId, 'schedule-semester', `[${engineName}] C2 semester cardId`);
    assert.ok((semRes.components || []).some(c => c.type === 'hub-actions' && (c.actions || []).some(a => a.url === 'apps/grade/')), `[${engineName}] C2 semester must include Montador de Grade action`);
    assert.ok((semRes.options || []).length >= 1, `[${engineName}] C2 semester must include quick chip`);

    const redesRes = await exec('disciplina redes');
    assert.equal(redesRes.cardId, 'schedule-discipline', `[${engineName}] C2 discipline cardId`);
    assert.ok((redesRes.components || []).some(c => c.type === 'hub-actions' && (c.actions || []).some(a => a.url === 'apps/grade/')), `[${engineName}] C2 discipline must include Montador de Grade action`);
    assert.ok((redesRes.options || []).some(o => /pr[eé]-requisito/i.test(o.label)), `[${engineName}] C2 discipline must include prereq chip`);

    const optNameStandalone = await exec('Qual o nome real das optativas?');
    assert.equal(optNameStandalone.cardId, 'optativas-nomes-colegiado', `[${engineName}] C3 standalone optativa real names cardId`);

    const quebraRes = await exec('quebra de pré-requisito');
    assert.equal(quebraRes.cardId, 'quebra-pre-requisito', `[${engineName}] C4 dedicated quebra-pre-requisito cardId`);
    assert.ok((quebraRes.components || []).some(c => c.type === 'hub-actions' && (c.actions || []).some(a => a.url === 'apps/protocolos/#quebra-requisito')), `[${engineName}] C4 quebra must deep-link to protocolos/#quebra-requisito`);

    const clarRes = await exec('aula hoje');
    assert.equal(clarRes.cardId, 'schedule-clarification', `[${engineName}] C5 schedule-clarification cardId`);
    assert.ok(/Hoje no IFBA/i.test(clarRes.text) && /Montador de Grade/i.test(clarRes.text), `[${engineName}] C5 clarification must mention Hoje no IFBA + Montador de Grade`);

    const peRes = await exec('horário de PE');
    assert.equal(peRes.cardId, 'schedule-discipline', `[${engineName}] C6 PE alias`);
    assert.ok(/Probabilidade e Estatística/i.test(peRes.text), `[${engineName}] C6 PE resolves to Probabilidade e Estatística`);
    const redes1Res = await exec('horário de redes 1');
    assert.equal(redes1Res.cardId, 'schedule-discipline', `[${engineName}] C6 Redes 1 alias`);
    assert.ok(/Redes de Computadores/i.test(redes1Res.text), `[${engineName}] C6 Redes 1 resolves to Redes de Computadores`);

    // 7. Standalone professor first names
    for (const [q, expected] of [['allan', 'Allan de Sousa Soares'], ['bruno', 'Bruno Silvério Costa'], ['alexandre', 'Alexandro dos Santos Silva'], ['andrique', 'Andrique Figueirêdo Amorim']]) {
      const pr = await exec(q);
      assert.equal(pr.intent, 'professor', `[${engineName}] bare professor "${q}"`);
      assert.ok(pr.text.includes(expected), `[${engineName}] bare professor "${q}" -> ${expected}`);
    }

    // 8. All 8 disambiguation cards parity
    for (const [ambig, expectedCard] of [
      ['horas', 'horas-disambiguation'],
      ['fluxograma', 'fluxograma-disambiguation'],
      ['bolsa', 'bolsa-disambiguation'],
      ['carteirinha', 'carteirinha-disambiguation'],
      ['trancamento', 'trancamento-disambiguation'],
      ['biblioteca', 'biblioteca-disambiguation'],
      ['nota', 'prova-disambiguation'],
      ['dp', 'prova-disambiguation'],
      ['cola', 'cola-disambiguation'],
    ]) {
      const r = await exec(ambig);
      assert.equal(r.cardId, expectedCard, `[${engineName}] Ambiguous "${ambig}" should return ${expectedCard}, got ${r.cardId}`);
      assert.ok(Array.isArray(r.options) && r.options.length >= 2, `[${engineName}] Ambiguous "${ambig}" must return >= 2 chips`);
    }
  }

  await verifyRealD1Regressions('frontend', async q => runFrontend(q));

  // Phase 2 trigger hardening: ordinals, student slang/typos, false-positive guardrails, and disambiguation chips
  {
    const fe = q => runFrontend(q);
    // Ordinals & typos/slang
    assert.equal(fe('2ª chamada de prova').cardId, 'segunda-chamada-atestado', '2ª chamada ordinal must route to segunda-chamada');
    assert.equal(fe('como funciona o bandejão do ifba').cardId, 'rotina-onibus-campus', 'bandejão must route to rotina-onibus-campus');
    assert.equal(fe('horario do busu').cardId, 'rotina-onibus-campus', 'busu typo must route to rotina-onibus-campus');
    assert.equal(fe('como conectar no wi-fi do campus').cardId, 'email-institucional-beneficios', 'wi-fi must route to eduroam/email');
    assert.equal(fe('como conseguir estajio no bsi').cardId, 'estagio-caens', 'estajio typo must route to estagio-caens');
    // Word-boundary false-positive guardrails
    assert.equal(fe('whatsapp do capne').cardId, 'capne-inclusao-nome-social', 'capne must NOT be hijacked by cap');
    assert.notEqual(fe('curso de capacitacao no barema').cardId, 'rotina-onibus-campus', 'curso/capacitacao must NOT trigger ru/cap');
    assert.notEqual(fe('posso ir a pe pro campus').intent, 'schedule', 'a pe must NOT hijack to Probabilidade e Estatística');
    assert.equal(fe('horario de pe t3').intent, 'schedule', 'explicit horario de pe t3 must still match schedule');
    // Broad ambiguity triggers disambiguation with 2–4 quick-reply chips
    for (const [ambig, expectedCard] of [
      ['horas', 'horas-disambiguation'],
      ['fluxograma', 'fluxograma-disambiguation'],
      ['bolsa', 'bolsa-disambiguation'],
      ['carteirinha', 'carteirinha-disambiguation'],
      ['trancamento', 'trancamento-disambiguation'],
      ['biblioteca', 'biblioteca-disambiguation'],
      ['nota', 'prova-disambiguation'],
      ['dp', 'prova-disambiguation'],
      ['cola', 'cola-disambiguation'],
      ['setores', 'contact-clarification'],
    ]) {
      const r = fe(ambig);
      assert.equal(r.cardId, expectedCard, `Ambiguous "${ambig}" should return ${expectedCard}, got ${r.cardId}`);
      assert.ok(Array.isArray(r.options) && r.options.length >= 2, `Ambiguous "${ambig}" must return >= 2 quick-reply chips`);
    }
  }

  let workerTested = false;
  if (workerBundlePath) {
    assert.ok(fs.existsSync(workerBundlePath), `worker bundle not found: ${workerBundlePath}`);
    const workerModule = await import(pathToFileURL(workerBundlePath).href);
    const worker = workerModule.default;
    assert.ok(worker && typeof worker.fetch === 'function', 'invalid worker bundle default export');
    workerTested = true;

    const callWorker = async (q, opts = {}) => {
      const req = new Request('https://hub-assistente-ifba.felipejuan.workers.dev/api/assistant/message', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          message: q,
          sessionId: 'routing-test',
          ...(opts.context ? { context: opts.context } : {}),
          ...(opts.nowMs ? { now: opts.nowMs } : {})
        })
      });
      const res = await worker.fetch(req, {});
      assert.equal(res.status, 200, `Worker HTTP ${res.status} for "${q}"`);
      const data = await res.json();
      return {
        intent: data?.meta?.intent || 'unknown',
        cardId: data?.meta?.cardId || null,
        text: String(data?.replies?.[0]?.text || ''),
        attachment: data?.replies?.[0]?.attachment || null,
        context: data?.context || null,
        clearsContext: Boolean(data?.clearsContext),
        components: Array.isArray(data?.components) ? data.components : [],
        options: Array.isArray(data?.options) ? data.options : [],
        sources: Array.isArray(data?.sources) ? data.sources : []
      };
    };

    for (const testCase of CASES) {
      const wkResult = await callWorker(testCase.q);
      const wkError = checkCase('worker', testCase, wkResult, formatMessage);
      if (wkError) failures.push(wkError);

      // Parity check between frontend offline engine and Worker
      const feResult = feResults.get(testCase.q);
      if (feResult) {
        if (feResult.intent !== wkResult.intent || feResult.cardId !== wkResult.cardId) {
          failures.push(`[parity] "${testCase.q}" frontend=${feResult.intent}/${feResult.cardId} vs worker=${wkResult.intent}/${wkResult.cardId}`);
        }
        if ((feResult.attachment?.url || '') !== (wkResult.attachment?.url || '')) {
          failures.push(`[parity] "${testCase.q}" attachment mismatch frontend="${feResult.attachment?.url || ''}" vs worker="${wkResult.attachment?.url || ''}"`);
        }
      }
    }

    await verifyMultiTurn('worker', callWorker);
    await verifyRealD1Regressions('worker', callWorker);

    // Verify catalog search deduplicates identical PDFs and does not emit duplicate bullets
    const catRes = await callWorker('resolucao eleicao colegiado');
    const bulletLines = catRes.text.split('\n').filter((l) => l.startsWith('- '));
    const uniqueBullets = new Set(bulletLines.map((l) => l.toLowerCase()));
    assert.equal(bulletLines.length, uniqueBullets.size, 'Catalog search must not emit duplicate document bullets');
  } else if (requireWorker) {
    throw new Error('--require-worker was specified without --worker-bundle <path>');
  }

  if (failures.length) {
    console.error(`Assistente routing regression FAILED (${failures.length} failure(s)):`);
    for (const line of failures) console.error('  -', line);
    process.exit(1);
  }

  const engines = workerTested ? 'frontend + worker' : 'frontend';
  console.log(`Assistente routing, media, multi-turn & parity regression OK (${CASES.length} single-turn + 9 multi-turn cases verified on ${engines}).`);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
