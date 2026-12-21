(() => {
  'use strict';

  const CHECKLIST_KEY = 'hubProtocolosChecklistV1';
  const ACADEMIC_JSON_URL = '../assistente/offline-academic.json';
  const PROTOCOL_FORM_URL = 'https://docs.google.com/forms/d/e/1FAIpQLSfLEx2SPGF76TRT7I31dQ8ZR3N8k038rKTqti36rOpWCVjynQ/viewform?pli=1';

  // Homologado pelo Colegiado de BSI em 24/09/2025 (Despacho SEI 4432283 · Res. CONSEPE 153/2024)
  const ACP_LIST = Object.freeze({
    '2024': [
      ['ACEX I', false], ['ACEX II', false], ['ACEX III', false], ['ACEX IV', false],
      ['Administração', true], ['Algoritmos e Programação', true], ['Análise e Modelagem de Sistemas', false],
      ['Arquitetura de Software (Optativa)', true], ['Auditoria de Sistemas (Optativa)', true],
      ['Banco de Dados I', false], ['Banco de Dados II', false],
      ['Cabeamento Estruturado e Redes Ópticas (Optativa)', true], ['Cálculo Diferencial Aplicado à Computação', true],
      ['Ciência de Dados (Optativa)', true], ['Comércio Eletrônico (Optativa)', true],
      ['Complexidade de Algoritmos', true], ['Computação em Nuvem e Automação na Infraestrutura (Optativa)', true],
      ['Computador, Ética e Sociedade', true], ['Desenvolvimento Distribuído na Internet', false],
      ['Direito Cibernético', false], ['Economia', true], ['Empreendedorismo', true],
      ['Engenharia de Software', true], ['Estruturas de Dados', false],
      ['Frameworks de Desenvolvimento (Optativa)', true], ['Fundamentos de Sistemas de Informação', true],
      ['Gestão Ágil de Projetos (Optativa)', true], ['Gestão de Projetos', true],
      ['Gestão e Governança de TI', true], ['Gestão Estratégica Aplicada a TI (Optativa)', true],
      ['Inglês Aplicado à Computação', true], ['Instalação e Configuração de Servidores de Rede (Optativa)', true],
      ['Inteligência Artificial', false], ['Interface Homem-Máquina', true],
      ['Introdução à Ciência da Computação', true], ['Jogos Digitais (Optativa)', true],
      ['Leitura e Produção de Gêneros Acadêmicos', true], ['Libras (Optativa)', true],
      ['Linguagem de Programação I', true], ['Linguagem de Programação II', true],
      ['Matemática Discreta I', true], ['Matemática Discreta II', true],
      ['Meio Ambiente', true], ['Metodologia da Pesquisa Científica', true],
      ['Organização e Arquitetura de Computadores', true], ['Organização, Sistemas e Métodos', true],
      ['Probabilidade e Estatística', true], ['Processo de Desenvolvimento de Software', false],
      ['Programação Web I', true], ['Programação Web II', true],
      ['Projeto e Administração de Redes', true], ['Qualidade de Software', true],
      ['Redes de Computadores', true], ['Redes sem Fio e Sistemas de Comunicação Móvel (Optativa)', true],
      ['Segurança da Informação', true], ['Segurança de Redes de Computadores (Optativa)', true],
      ['Sistemas de Apoio à Decisão', true], ['Sistemas Distribuídos', false],
      ['Sistemas Operacionais', true], ['Trabalho de Conclusão de Curso I', false],
      ['Trabalho de Conclusão de Curso II', false],
    ],
    '2017': [
      ['Arquitetura de Software (Optativa)', true], ['Banco de Dados II', false],
      ['Cabeamento Estruturado e Redes Ópticas (Optativa)', true], ['Comércio Eletrônico (Optativa)', true],
      ['Complexidade de Algoritmos', true], ['Contabilidade Geral e Custos', true],
      ['Desenvolvimento Distribuído na Internet', false], ['Economia', true],
      ['Engenharia de Software', true], ['Estágio Supervisionado', false],
      ['Frameworks de Desenvolvimento (Optativa)', true], ['Gestão de Projetos', true],
      ['Gestão e Governança de TI', true], ['Gestão Estratégica da Informação (Optativa)', true],
      ['Gestão Estratégica Executiva (Optativa)', true], ['Instalação e Configuração de Servidores de Rede (Optativa)', true],
      ['Inteligência Artificial', false], ['Inteligência do Negócio (Optativa)', true],
      ['Interface Homem-Máquina', true], ['Legislação de TI e Gestão de Contratos (Optativa)', true],
      ['Libras (Optativa)', true], ['Meio Ambiente', true],
      ['Paradigmas de Linguagens de Programação', false], ['Processo de Desenvolvimento de Software', false],
      ['Programação para Dispositivos Móveis (Optativa)', false], ['Programação Web', true],
      ['Projeto e Administração de Redes', true], ['Qualidade de Software', true],
      ['Redes e Aplicações de TV Digital e Interativa (Optativa)', true], ['Redes sem Fio e Sistemas de Comunicação Móvel (Optativa)', true],
      ['Segurança de Redes de Computadores (Optativa)', true], ['Segurança e Auditoria de Sistemas', true],
      ['Sistemas de Apoio à Decisão', true], ['Sistemas Distribuídos', false],
      ['Trabalho de Conclusão de Curso I', false], ['Trabalho de Conclusão de Curso II', false],
    ],
  });

  const PROTOCOLS = [
    {
      id: 'segunda-chamada',
      title: 'Segunda Chamada de Avaliação',
      short: 'Perda de prova por motivo justificado',
      legal: 'NAES/IFBA · Art. 114',
      sector: 'Protocolo / CORES → Docente',
      email: 'csi.vdc@ifba.edu.br',
      summary: 'Solicitação de nova aplicação de atividade avaliativa perdida por motivo legalmente justificado (saúde, luto, serviço público/militar, representação institucional, etc.).',
      deadlineFn: () => ({
        tone: 'warn',
        text: 'Prazo estrito: até 3 (três) dias úteis após a data da avaliação perdida (ou do término do impedimento médico/legal), conforme Art. 114 da NAES.',
      }),
      steps: [
        'Reúna o comprovante oficial (atestado médico com CID/período, declaração de trabalho/convocação ou boletim/documento comprobatório).',
        'Abra o Formulário Oficial de Protocolo do campus anexando o comprovante em PDF.',
        'Avise o(a) docente da disciplina por e-mail institucional informando o número do protocolo/SEI gerado.',
      ],
      docs: [
        'Comprovante oficial da ausência (atestado médico, convocação ou justificativa formal em PDF)',
        'Identificação da disciplina, turma, docente e data exata da avaliação perdida',
        'Documento de identificação com foto (RG ou CNH, se solicitado no formulário)',
      ],
      subject: 'Requerimento de Segunda Chamada de Avaliação (Art. 114 NAES)',
      bodyFn: f => `À Coordenação de Registros Escolares (CORES) / Docente ${f.professor}\nIFBA — Campus Vitória da Conquista\n\nEu, ${f.name}, discente regularmente matriculado(a) no curso de Bacharelado em Sistemas de Informação sob a matrícula nº ${f.enrollment}, venho, com fundamento no Art. 114 das Normas Acadêmicas do Ensino Superior (NAES/IFBA), requerer a concessão de avaliação em SEGUNDA CHAMADA na disciplina ${f.discipline}.\n\nJustificativa: ${f.reason}.\n\nAnexo a este protocolo a documentação comprobatória pertinente e coloco-me à disposição para realização da avaliação em data e horário definidos pelo(a) docente.\n\nNestes termos, pede deferimento.\nVitória da Conquista – BA, ${f.today}.\n\n${f.name}\nMatrícula: ${f.enrollment}`,
    },
    {
      id: 'quebra-requisito',
      title: 'Quebra de Pré-requisito',
      short: 'Cursar disciplina sem pré-requisito concluído',
      legal: 'NAES/IFBA · Art. 77',
      sector: 'Coordenação BSI / Colegiado',
      email: 'csi.vdc@ifba.edu.br',
      summary: 'Pedido excepcional para cursar um componente sem ter concluído formalmente o pré-requisito — analisado pelo Colegiado de BSI, geralmente durante o período de reajuste/orientação.',
      deadlineFn: cal => ({
        tone: 'info',
        text: `Referência 2027.1: Reajuste de matrícula em ${cal?.['2027.1']?.reajustesMatricula || '22/02 e 23/02/2027'} e Orientação da Coordenação em ${cal?.['2027.1']?.orientacaoCoordenacao || '24/02 e 25/02/2027'}. Em 2027.2: Reajuste ${cal?.['2027.2']?.reajustesMatricula || '02/08 e 03/08/2027'}.`,
      }),
      steps: [
        'Baixe seu Histórico Escolar atualizado no SUAP (mostrando disciplinas concluídas e CRE).',
        'Confirme se a disciplina desejada está ofertada sem choque de horário no Montador de Grade.',
        'Protocole o pedido dirigido à Coordenação/Colegiado de BSI com justificativa clara (ex.: aluno concluinte, reprovação anterior apenas por nota próxima ou equivalência de matriz).',
      ],
      docs: [
        'Histórico Escolar parcial emitido pelo SUAP (PDF)',
        'Comprovante de matrícula / grade pretendida sem choque de horário',
        'Justificativa fundamentada (ex.: previsão de formatura, desempenho prévio ou migração de PPC)',
      ],
      subject: 'Requerimento de Quebra de Pré-requisito (Art. 77 NAES)',
      bodyFn: f => `À Coordenação e ao Colegiado do Curso de Bacharelado em Sistemas de Informação (CSI.VDC)\nIFBA — Campus Vitória da Conquista\n\nEu, ${f.name}, matrícula nº ${f.enrollment}, discente do Bacharelado em Sistemas de Informação, venho, nos termos do Art. 77 das Normas Acadêmicas do Ensino Superior (NAES/IFBA), requerer autorização para QUEBRA DE PRÉ-REQUISITO a fim de cursar a disciplina ${f.discipline} no presente período letivo.\n\nJustificativa: ${f.reason}.\n\nEncaminho em anexo meu histórico escolar atualizado emitido pelo SUAP para apreciação do Colegiado.\n\nNestes termos, pede deferimento.\nVitória da Conquista – BA, ${f.today}.\n\n${f.name}\nMatrícula: ${f.enrollment}`,
    },
    {
      id: 'trancamento',
      title: 'Trancamento (Parcial ou Total)',
      short: 'Trancar disciplina ou semestre inteiro',
      legal: 'NAES/IFBA · Arts. 81–88',
      sector: 'CORES / Protocolo',
      email: 'cores.vdc@ifba.edu.br',
      summary: 'Trancamento parcial (de disciplina isolada, respeitando o mínimo de 3 disciplinas ou justificativa) ou trancamento total do semestre (limite de até 4 semestres no curso, não permitido no 1º semestre salvo motivo de força maior).',
      deadlineFn: cal => ({
        tone: 'warn',
        text: `Limite de 25% do período letivo no Calendário 2027: até ${cal?.['2027.1']?.limiteTrancamento25 || '31/03/2027'} (2027.1) e até ${cal?.['2027.2']?.limiteTrancamento25 || '08/09/2027'} (2027.2).`,
      }),
      steps: [
        'Verifique no SUAP se o trancamento parcial não deixa você abaixo de 3 componentes (Art. 73).',
        'Para trancamento total, confira a exigência de Nada Consta da Biblioteca (Pergamum).',
        'Envie o requerimento pelo Formulário de Protocolo dentro do prazo de 25% do semestre.',
      ],
      docs: [
        'Declaração de Nada Consta da Biblioteca (para trancamento total)',
        'Histórico ou comprovante de matrícula do SUAP identificando a(s) turma(s)',
        'Comprovante documental (obrigatório caso peça fora do prazo por motivo de força maior ou no 1º semestre)',
      ],
      subject: 'Requerimento de Trancamento de Matrícula / Componente (Arts. 81–88 NAES)',
      bodyFn: f => `À Coordenação de Registros Escolares (CORES)\nIFBA — Campus Vitória da Conquista\n\nEu, ${f.name}, matrícula nº ${f.enrollment}, discente do curso de Bacharelado em Sistemas de Informação, venho, com fundamento nos Arts. 81 a 88 da NAES/IFBA e dentro do prazo previsto no Calendário Acadêmico 2027, requerer o TRANCAMENTO referente a: ${f.discipline}.\n\nJustificativa: ${f.reason}.\n\nDeclaro estar ciente das normas referentes ao limite de trancamentos e ao prazo máximo de integralização do curso.\n\nNestes termos, pede deferimento.\nVitória da Conquista – BA, ${f.today}.\n\n${f.name}\nMatrícula: ${f.enrollment}`,
    },
    {
      id: 'acp',
      title: 'Avaliação de Conhecimentos Prévios (ACP)',
      short: 'Dispensa de disciplina por prova de proficiência',
      legal: 'Res. CONSEPE 153/2024 · SEI 4432283',
      sector: 'CORES → Coordenação BSI',
      email: 'csi.vdc@ifba.edu.br',
      summary: 'Exame de convalidação para discentes que já dominam o conteúdo de uma disciplina homologada como APTA pelo Colegiado de BSI.',
      deadlineFn: cal => ({
        tone: 'warn',
        text: `Prazo no Calendário 2027: até ${cal?.['2027.1']?.limiteAvaliacaoConhecimentosPrevios || '31/03/2027'} (2027.1) e até ${cal?.['2027.2']?.limiteAvaliacaoConhecimentosPrevios || '08/09/2027'} (2027.2). Confira abaixo se a disciplina está APTA antes de protocolar.`,
      }),
      steps: [
        'Consulte na lista oficial abaixo se o componente está homologado como APTA para o seu PPC (2024 ou 2017).',
        'Reúna comprovantes que demonstrem domínio prévio (se aplicável: certificados, experiência profissional, portfólio ou declaração).',
        'Protocole a solicitação dentro do prazo do Calendário 2027 aguardando a designação da banca avaliadora pela Coordenação.',
      ],
      docs: [
        'Confirmação de que o componente é APTO na lista homologada pelo Colegiado (SEI 4432283)',
        'Histórico Escolar parcial do SUAP (PDF)',
        'Documentação opcional de experiência prévia/certificados relacionados à ementa',
      ],
      showAcpLookup: true,
      subject: 'Requerimento de Avaliação de Conhecimentos Prévios — ACP (Res. CONSEPE 153/2024)',
      bodyFn: f => `À Coordenação de Registros Escolares (CORES) e à Coordenação do Curso de BSI\nIFBA — Campus Vitória da Conquista\n\nEu, ${f.name}, matrícula nº ${f.enrollment}, discente do Bacharelado em Sistemas de Informação, venho, com fundamento na Resolução CONSEPE/IFBA nº 153/2024 e na lista de componentes aptos homologada pelo Colegiado de BSI (Despacho SEI 4432283), requerer inscrição em AVALIAÇÃO DE CONHECIMENTOS PRÉVIOS (ACP) para a disciplina ${f.discipline}.\n\nJustificativa / Experiência prévia: ${f.reason}.\n\nAnexo meu histórico escolar e eventuais documentos comprobatórios para análise e agendamento da avaliação.\n\nNestes termos, pede deferimento.\nVitória da Conquista – BA, ${f.today}.\n\n${f.name}\nMatrícula: ${f.enrollment}`,
    },
    {
      id: 'aproveitamento-estudos',
      title: 'Aproveitamento de Estudos',
      short: 'Dispensar disciplina cursada em outra IES/curso',
      legal: 'NAES/IFBA · Arts. 123–126',
      sector: 'CORES → Coordenação BSI',
      email: 'csi.vdc@ifba.edu.br',
      summary: 'Aproveitamento de componentes já cursados com aprovação em outro curso superior (do IFBA ou de outra instituição reconhecida pelo MEC), com compatibilidade mínima de ementa e carga horária (≥ 75%).',
      deadlineFn: cal => ({
        tone: 'info',
        text: `Protocole preferencialmente no início do semestre letivo (${cal?.['2027.1']?.inicio || '01/03/2027'} em 2027.1; ${cal?.['2027.2']?.inicio || '09/08/2027'} em 2027.2) para análise antes da matrícula/reajuste.`,
      }),
      steps: [
        'Obtenha o Histórico Escolar oficial (assinado/autenticado) da instituição de origem.',
        'Obtenha o Programa/Ementário detalhado da disciplina cursada (com carga horária e conteúdo programático autenticados).',
        'Protocole tudo em PDF na CORES indicando exatamente qual disciplina de BSI deseja aproveitar.',
      ],
      docs: [
        'Histórico Escolar oficial autenticado da instituição/curso de origem (constando nota, CH e aprovação)',
        'Ementa / Plano de Ensino oficial autenticado da disciplina cursada na origem',
        'Indicação clara da disciplina equivalente na matriz de BSI do IFBA VCA',
      ],
      subject: 'Requerimento de Aproveitamento de Estudos (Arts. 123–126 NAES)',
      bodyFn: f => `À Coordenação de Registros Escolares (CORES) e à Coordenação de BSI\nIFBA — Campus Vitória da Conquista\n\nEu, ${f.name}, matrícula nº ${f.enrollment}, discente do Bacharelado em Sistemas de Informação, venho, com fundamento nos Arts. 123 a 126 das Normas Acadêmicas do Ensino Superior (NAES/IFBA), requerer APROVEITAMENTO DE ESTUDOS para dispensa do componente curricular ${f.discipline}.\n\nInformações da disciplina cursada na origem: ${f.reason}.\n\nAnexo o Histórico Escolar oficial e o respectivo programa/ementário autenticado para análise de equivalência de carga horária e conteúdo.\n\nNestes termos, pede deferimento.\nVitória da Conquista – BA, ${f.today}.\n\n${f.name}\nMatrícula: ${f.enrollment}`,
    },
    {
      id: 'revisao-final',
      title: 'Revisão de Prova / Exame Final',
      short: 'Contestar correção de avaliação ou nota final',
      legal: 'NAES/IFBA · Art. 122',
      sector: 'Protocolo / CORES → Coordenação BSI',
      email: 'csi.vdc@ifba.edu.br',
      summary: 'Solicitação formal de revisão de correção de prova ou exame final quando o(a) estudante identifica divergência após conversa prévia com o(a) docente.',
      deadlineFn: cal => ({
        tone: 'warn',
        text: `Prazo: até 2 (dois) dias úteis após a divulgação oficial do resultado (Resultados finais 2027.1: ${cal?.['2027.1']?.resultadosFinais || '22/07/2027'}; 2027.2: ${cal?.['2027.2']?.resultadosFinais || '23/12/2027'}).`,
      }),
      steps: [
        'Antes de abrir processo, solicite vista da prova e esclarecimento diretamente com o(a) docente.',
        'Persistindo divergência fundamentada, protocole o pedido indicando objetivamente as questões contestadas.',
        'Anexe cópia da prova ou print do lançamento de notas no SUAP, se disponível.',
      ],
      docs: [
        'Indicação objetiva das questões e fundamentos técnicos/pedagógicos da revisão',
        'Cópia da avaliação ou espelho de notas do SUAP (se disponível)',
        'Data da divulgação oficial da nota pelo(a) docente',
      ],
      subject: 'Requerimento de Revisão de Avaliação / Exame Final (Art. 122 NAES)',
      bodyFn: f => `À Coordenação do Curso de Bacharelado em Sistemas de Informação (CSI.VDC)\nIFBA — Campus Vitória da Conquista\n\nEu, ${f.name}, matrícula nº ${f.enrollment}, venho, com fundamento no Art. 122 da NAES/IFBA, requerer REVISÃO DE AVALIAÇÃO / EXAME FINAL referente à disciplina ${f.discipline}, ministrada por ${f.professor}.\n\nFundamentação objetiva do pedido: ${f.reason}.\n\nSolicito a análise conforme os trâmites regimentais previstos.\n\nNestes termos, pede deferimento.\nVitória da Conquista – BA, ${f.today}.\n\n${f.name}\nMatrícula: ${f.enrollment}`,
    },
    {
      id: 'guarda-religiosa',
      title: 'Guarda Religiosa (Atividades Alternativas)',
      short: 'Prestações alternativas por convicção religiosa (ex.: sábados)',
      legal: 'IN PROEN 003/2025 · Lei 13.796/2019',
      sector: 'CORES / Protocolo',
      email: 'cores.vdc@ifba.edu.br',
      summary: 'Garante abono de faltas e prestação alternativa para aulas ou provas em dias de guarda religiosa (como sábados letivos de BSI), sem prejuízo acadêmico.',
      deadlineFn: cal => ({
        tone: 'warn',
        text: `Prazo no Calendário 2027: até ${cal?.['2027.1']?.limiteGuardaReligiosa || '08/03/2027'} (2027.1) e até ${cal?.['2027.2']?.limiteGuardaReligiosa || '16/08/2027'} (2027.2).`,
      }),
      steps: [
        'Reúna a declaração da entidade religiosa informando o período exato de guarda (ex.: pôr do sol de sexta ao pôr do sol de sábado).',
        'Protocole no início do semestre (dentro do prazo do Calendário Acadêmico) listando as disciplinas afetadas.',
        'Após deferimento, alinhe com cada docente a atividade alternativa (trabalho escrito ou reposição em outro dia).',
      ],
      docs: [
        'Declaração formal de vínculo emitida pela instituição/entidade religiosa (PDF)',
        'Relação das disciplinas matriculadas no semestre com aulas no dia de guarda (ex.: sábado)',
        'Requerimento formal assinado',
      ],
      subject: 'Requerimento de Prestação Alternativa por Guarda Religiosa (Lei 13.796/2019 · IN PROEN 003/2025)',
      bodyFn: f => `À Coordenação de Registros Escolares (CORES)\nIFBA — Campus Vitória da Conquista\n\nEu, ${f.name}, matrícula nº ${f.enrollment}, discente do Bacharelado em Sistemas de Informação, venho, com amparo na Lei nº 13.796/2019 e na Instrução Normativa PROEN/IFBA nº 003/2025, requerer o direito à PRESTAÇÃO ALTERNATIVA por motivo de guarda religiosa para a(s) disciplina(s): ${f.discipline}.\n\nDetalhes do período de guarda: ${f.reason}.\n\nAnexo declaração comprobatória da entidade religiosa e comprometo-me a cumprir as atividades alternativas definidas pelos docentes.\n\nNestes termos, pede deferimento.\nVitória da Conquista – BA, ${f.today}.\n\n${f.name}\nMatrícula: ${f.enrollment}`,
    },
    {
      id: 'estagio-experiencia',
      title: 'Estágio / Caracterização de Experiência Profissional',
      short: 'Aproveitar trabalho CLT/PJ/MEI ou abrir Termo de Estágio',
      legal: 'Regulamento de Estágio BSI 2023 · Arts. 5º e 13',
      sector: 'CAENS + Coordenação BSI',
      email: 'csi.vdc@ifba.edu.br',
      summary: 'Abertura de Termo de Compromisso de Estágio (obrigatório ou não obrigatório) ou pedido de Caracterização de Experiência Profissional na área de TI para aproveitamento de Estágio Supervisionado (PPC 2017).',
      deadlineFn: () => ({
        tone: 'info',
        text: 'Fluxo contínuo: protocolo antes do início das atividades (para TCE) ou após completar 60% da CH curricular (excluindo Estágio e ACC — Art. 5º §único). Contato CAENS: WhatsApp (77) 99131-8174.',
      }),
      steps: [
        'Confirme no Fluxograma se você já atingiu 60% da CH curricular (exigência para estágio obrigatório / aproveitamento).',
        'Para estágio novo: encaminhe à CAENS o Termo de Compromisso (TCE) + Plano de Atividades antes de começar.',
        'Para caracterização profissional: anexe CTPS/contrato de trabalho/CNPJ + declaração de atividades compatíveis com BSI assinada pelo gestor.',
      ],
      docs: [
        'Histórico Escolar do SUAP (comprovando vínculo ativo e % concluído)',
        'TCE + Plano de Atividades (estágio novo) OU CTPS/Contrato + Declaração detalhada de atividades na área de TI (aproveitamento)',
        'Indicação de docente orientador(a) de BSI (quando aplicável)',
      ],
      subject: 'Requerimento de Estágio / Caracterização de Experiência Profissional (Reg. Estágio BSI 2023)',
      bodyFn: f => `À Coordenação de Apoio ao Ensino / Estágios (CAENS) e à Coordenação de BSI\nIFBA — Campus Vitória da Conquista\n\nEu, ${f.name}, matrícula nº ${f.enrollment}, discente do Bacharelado em Sistemas de Informação, venho, nos termos do Regulamento de Estágio Supervisionado de BSI (2023, Arts. 5º e 13), solicitar análise referente a: ${f.discipline}.\n\nDescrição da atividade / empresa / período: ${f.reason}.\n\nEncaminho em anexo o histórico escolar e os documentos comprobatórios para apreciação.\n\nNestes termos, pede deferimento.\nVitória da Conquista – BA, ${f.today}.\n\n${f.name}\nMatrícula: ${f.enrollment}`,
    },
    {
      id: 'nome-social',
      title: 'Inclusão de Nome Social',
      short: 'Uso do nome social no SUAP, listas e documentos internos',
      legal: 'Res. CONSUP/IFBA nº 22/2017 · Dec. 8.727/2016',
      sector: 'CORES / Protocolo',
      email: 'cores.vdc@ifba.edu.br',
      summary: 'Inclusão e uso do nome social nos registros escolares, diários de classe, SUAP, crachás e comunicações internas do campus.',
      deadlineFn: () => ({
        tone: 'success',
        text: 'Pode ser solicitado a qualquer momento durante o ano letivo diretamente via Protocolo/CORES.',
      }),
      steps: [
        'Preencha o requerimento indicando o nome social completo a ser adotado nos registros do SUAP.',
        'Anexe documento oficial de identificação civil.',
        'Envie pelo Formulário de Protocolo da CORES; a atualização passa a refletir nos diários e declarações.',
      ],
      docs: [
        'Documento oficial de identificação com foto (RG ou CNH em PDF)',
        'Requerimento formal informando o nome civil e o nome social desejado',
      ],
      subject: 'Requerimento de Inclusão de Nome Social nos Registros Acadêmicos (Res. CONSUP 22/2017)',
      bodyFn: f => `À Coordenação de Registros Escolares (CORES)\nIFBA — Campus Vitória da Conquista\n\nEu, ${f.name}, matrícula nº ${f.enrollment}, discente do Bacharelado em Sistemas de Informação, venho, com fundamento no Decreto nº 8.727/2016 e na Resolução CONSUP/IFBA nº 22/2017, requerer a inclusão e utilização do meu NOME SOCIAL nos registros acadêmicos, diários de classe, SUAP e demais documentos internos do IFBA.\n\nNome social a ser registrado / observações: ${f.reason}.\n\nAnexo documento de identificação oficial para atualização cadastral.\n\nNestes termos, pede deferimento.\nVitória da Conquista – BA, ${f.today}.\n\n${f.name}\nMatrícula: ${f.enrollment}`,
    },
  ];

  const state = {
    activeId: PROTOCOLS[0].id,
    calendar: null,
    checklist: {},
    acpPpc: '2024',
    acpQuery: '',
  };

  const els = {
    list: document.getElementById('protoList'),
    title: document.getElementById('protoTitle'),
    summary: document.getElementById('protoSummary'),
    badges: document.getElementById('protoBadges'),
    deadline: document.getElementById('protoDeadlineCallout'),
    steps: document.getElementById('protoSteps'),
    checklist: document.getElementById('protoChecklist'),
    checklistProgress: document.getElementById('checklistProgress'),
    acpSection: document.getElementById('acpLookupSection'),
    acpSearch: document.getElementById('acpSearch'),
    acpList: document.getElementById('acpList'),
    reqName: document.getElementById('reqName'),
    reqEnrollment: document.getElementById('reqEnrollment'),
    reqDiscipline: document.getElementById('reqDiscipline'),
    reqProfessor: document.getElementById('reqProfessor'),
    reqReason: document.getElementById('reqReason'),
    reqPreview: document.getElementById('reqPreview'),
    copyBtn: document.getElementById('copyReqBtn'),
    emailBtn: document.getElementById('emailCoordBtn'),
    openProtocolBtn: document.getElementById('openProtocolBtn'),
    toast: document.getElementById('protoToast'),
  };

  let toastTimer = 0;

  function showToast(msg) {
    if (!els.toast) return;
    els.toast.textContent = msg;
    els.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { els.toast.hidden = true; }, 3000);
  }

  function escapeHtml(v) {
    return String(v ?? '').replace(/[&<>"']/g, ch => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[ch]);
  }

  function norm(v) {
    return String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  }

  function loadChecklist() {
    try { state.checklist = JSON.parse(localStorage.getItem(CHECKLIST_KEY) || '{}') || {}; }
    catch (_) { state.checklist = {}; }
  }

  function saveChecklist() {
    try { localStorage.setItem(CHECKLIST_KEY, JSON.stringify(state.checklist)); }
    catch (_) {}
  }

  function currentProtocol() {
    return PROTOCOLS.find(p => p.id === state.activeId) || PROTOCOLS[0];
  }

  function todayPtBr() {
    try {
      return new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'long', year: 'numeric', timeZone: 'America/Bahia' }).format(new Date());
    } catch (_) {
      return new Date().toLocaleDateString('pt-BR');
    }
  }

  function renderNav() {
    els.list.innerHTML = PROTOCOLS.map(p => `
      <button type="button" role="tab" aria-selected="${p.id === state.activeId ? 'true' : 'false'}" class="proto-item${p.id === state.activeId ? ' active' : ''}" data-proto-id="${escapeHtml(p.id)}">
        <strong>${escapeHtml(p.title)}</strong>
        <small>${escapeHtml(p.short)}</small>
      </button>`).join('');
  }

  function renderAcpLookup() {
    const p = currentProtocol();
    els.acpSection.hidden = !p.showAcpLookup;
    if (!p.showAcpLookup) return;
    const items = ACP_LIST[state.acpPpc] || [];
    const q = norm(state.acpQuery);
    const filtered = q ? items.filter(([name]) => norm(name).includes(q)) : items;
    if (!filtered.length) {
      els.acpList.innerHTML = '<div class="hub-empty-state"><strong>Nenhuma disciplina encontrada</strong><span>Verifique a grafia ou troque entre PPC 2024 e PPC 2017.</span></div>';
      return;
    }
    els.acpList.innerHTML = filtered.map(([name, apta]) => `
      <div class="acp-disc">
        <strong>${escapeHtml(name)}</strong>
        <span class="hub-badge ${apta ? 'hub-badge--primary' : 'hub-badge--danger'}">${apta ? 'APTA (SIM)' : 'INAPTA (NÃO)'}</span>
      </div>`).join('');
  }

  function renderChecklist(p) {
    const saved = state.checklist[p.id] || {};
    const total = p.docs.length;
    const done = p.docs.filter((_, i) => Boolean(saved[i])).length;
    els.checklistProgress.textContent = `${done}/${total} prontos`;
    els.checklistProgress.className = `hub-badge ${done === total && total > 0 ? 'hub-badge--primary' : 'hub-badge--warn'}`;
    els.checklist.innerHTML = p.docs.map((doc, i) => {
      const checked = Boolean(saved[i]);
      return `
        <label class="proto-check-item${checked ? ' is-checked' : ''}">
          <input type="checkbox" data-check-idx="${i}" ${checked ? 'checked' : ''} />
          <span>${escapeHtml(doc)}</span>
        </label>`;
    }).join('');
  }

  function renderGenerator(p) {
    const fields = {
      name: els.reqName.value.trim() || '[SEU NOME COMPLETO]',
      enrollment: els.reqEnrollment.value.trim() || '[SUA MATRÍCULA SUAP]',
      discipline: els.reqDiscipline.value.trim() || '[NOME E CÓDIGO DA DISCIPLINA]',
      professor: els.reqProfessor.value.trim() || '[NOME DO(A) DOCENTE]',
      reason: els.reqReason.value.trim() || '[DESCREVA BREVEMENTE O MOTIVO / COMPROVANTE ANEXADO]',
      today: todayPtBr(),
    };
    const body = p.bodyFn(fields);
    els.reqPreview.value = body;
    els.emailBtn.href = `mailto:${p.email}?subject=${encodeURIComponent(p.subject)}&body=${encodeURIComponent(body)}`;
    els.emailBtn.textContent = `E-mail (${p.email})`;
    els.openProtocolBtn.href = PROTOCOL_FORM_URL;
  }

  function renderDetail() {
    const p = currentProtocol();
    els.title.textContent = p.title;
    els.summary.textContent = p.summary;
    els.badges.innerHTML = `
      <span class="hub-badge hub-badge--info">${escapeHtml(p.legal)}</span>
      <span class="hub-badge">${escapeHtml(p.sector)}</span>`;
    const dl = p.deadlineFn(state.calendar);
    els.deadline.className = `hub-callout hub-callout--${dl.tone || 'info'}`;
    els.deadline.innerHTML = `<div><strong>Prazo &amp; Calendário 2027:</strong> ${escapeHtml(dl.text)}</div>`;
    els.steps.innerHTML = p.steps.map(s => `<li>${escapeHtml(s)}</li>`).join('');
    renderAcpLookup();
    renderChecklist(p);
    renderGenerator(p);
  }

  function selectProtocol(id, pushHash = true) {
    const match = PROTOCOLS.find(p => p.id === id);
    if (!match) return;
    state.activeId = match.id;
    if (pushHash && location.hash !== `#${match.id}`) {
      try { history.replaceState(null, '', `#${match.id}`); } catch (_) {}
    }
    renderNav();
    renderDetail();
  }

  function bindEvents() {
    els.list.addEventListener('click', event => {
      const btn = event.target.closest('[data-proto-id]');
      if (btn) selectProtocol(btn.dataset.protoId);
    });

    els.checklist.addEventListener('change', event => {
      const input = event.target.closest('[data-check-idx]');
      if (!input) return;
      const p = currentProtocol();
      if (!state.checklist[p.id]) state.checklist[p.id] = {};
      state.checklist[p.id][input.dataset.checkIdx] = input.checked;
      saveChecklist();
      renderChecklist(p);
    });

    els.acpSearch.addEventListener('input', () => {
      state.acpQuery = els.acpSearch.value;
      renderAcpLookup();
    });

    document.querySelectorAll('[data-acp-ppc]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.acpPpc = btn.dataset.acpPpc;
        document.querySelectorAll('[data-acp-ppc]').forEach(b => {
          const active = b.dataset.acpPpc === state.acpPpc;
          b.classList.toggle('active', active);
          b.setAttribute('aria-pressed', String(active));
        });
        renderAcpLookup();
      });
    });

    [els.reqName, els.reqEnrollment, els.reqDiscipline, els.reqProfessor, els.reqReason].forEach(el => {
      el.addEventListener('input', () => renderGenerator(currentProtocol()));
    });

    els.copyBtn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(els.reqPreview.value);
        showToast('Requerimento copiado! Cole no formulário de Protocolo ou e-mail.');
      } catch (_) {
        els.reqPreview.select();
        showToast('Selecione e copie o texto acima.');
      }
    });

    window.addEventListener('hashchange', () => {
      const target = location.hash.replace(/^#/, '').trim();
      if (target) selectProtocol(target, false);
    });
  }

  async function init() {
    loadChecklist();
    const initialHash = location.hash.replace(/^#/, '').trim();
    if (PROTOCOLS.some(p => p.id === initialHash)) state.activeId = initialHash;
    bindEvents();
    renderNav();
    renderDetail();

    try {
      const res = await fetch(ACADEMIC_JSON_URL, { cache: 'no-cache' });
      if (res.ok) {
        const academic = await res.json();
        state.calendar = academic.calendar2027?.semesters || null;
        renderDetail();
      }
    } catch (_) {}
  }

  init();
})();
