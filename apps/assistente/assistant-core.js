/* HUB Acadêmico BSI — Assistente do HUB: núcleo puro de normalização, guardrails e desambiguação (DOM-free) */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.HUB_ASSISTANT_CORE = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const OFFLINE_STOP = new Set([
    'a', 'o', 'as', 'os', 'e', 'em', 'de', 'da', 'do', 'das', 'dos',
    'na', 'no', 'nas', 'nos', 'ao', 'aos', 'um', 'uma', 'para', 'por',
    'com', 'sem', 'mais', 'menos', 'ate', 'dia', 'pode', 'antes', 'nome', 'link',
    'que', 'se', 'quero', 'manda', 'abre', 'mostra', 'qual', 'quais', 'como', 'onde',
  ]);
  const OFFLINE_PREFIX = new Set(['pre', 'pos', 'co', 'sub', 'semi', 'anti', 'auto', 'inter', 'vice', 'e']);

  function normalizeQuery(value = '') {
    return String(value ?? '')
      .replace(/\[assar\b/gi, 'passar')
      .replace(/(\d+)\s*[ª]/g, '$1a')
      .replace(/(\d+)\s*[º°]/g, '$1o')
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
      .replace(/\btranacamento\b/g, 'trancamento').replace(/\btrancamneto\b/g, 'trancamento').replace(/\btrancmento\b/g, 'trancamento')
      .replace(/\bmatricual\b/g, 'matricula').replace(/\bmatriucula\b/g, 'matricula')
      .replace(/\bcauculo\b/g, 'calculo').replace(/\bcrecencio\b/g, 'crescencio')
      .replace(/\bcaledario\b/g, 'calendario').replace(/\bfluxogama\b/g, 'fluxograma')
      .replace(/\b(?:estajio|estgio)\b/g, 'estagio')
      .replace(/\b(?:atestdo|atestad)\b/g, 'atestado')
      .replace(/\b(?:protcolo|protoclo)\b/g, 'protocolo')
      .replace(/\b(?:auxilo|auxiilio)\b/g, 'auxilio')
      .replace(/\b(?:bandejao|bandeco)\b/g, 'refeitorio')
      .replace(/\bbusu\b/g, 'buzu')
      .replace(/\bwi[\s-]?fi\b/g, 'eduroam wifi')
      .replace(/\bhj\b/g, 'hoje').replace(/\b(?:amnh|amnha)\b/g, 'amanha')
      .replace(/\bsab\b/g, 'sabado').replace(/\b(?:zap|wpp|whats)\b/g, 'whatsapp')
      .replace(/\b(?:qnt|qnto|qto)\b/g, 'quanto').replace(/\b(?:qts|qtas|qtos)\b/g, 'quantas')
      .replace(/\b(?:discp|diciplina|mteria)\b/g, 'disciplina')
      .replace(/\b(?:diciplinas|mterias)\b/g, 'disciplinas')
      .replace(/\bprofa\b/g, 'professora')
      .replace(/\bprereq(?:uisito)?s?\b/g, 'pre requisito')
      .replace(/\bpre\s+req\b/g, 'pre requisito')
      .replace(/\bq\s+aulas\b/g, 'quais aulas').replace(/\bq\s+aula\b/g, 'qual aula')
      .replace(/[^a-z0-9]+/g, ' ').trim();
  }

  function containsPhrase(query, phrase) {
    const q = normalizeQuery(query);
    const clean = normalizeQuery(phrase);
    if (!q || !clean) return false;
    return (` ${q} `).includes(` ${clean} `);
  }

  function hasWord(query, word) {
    const q = normalizeQuery(query);
    const w = normalizeQuery(word);
    if (!q || !w) return false;
    const esc = w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(?:^| )${esc}(?: |$)`).test(q);
  }

  function extractSearchTerms(text) {
    const raw = String(text || '')
      .toLowerCase()
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9\s-]/g, ' ')
      .replace(/-{2,}/g, ' ')
      .trim();
    const parts = raw.split(/\s+/).map(t => t.replace(/^-+|-+$/g, '')).filter(Boolean);
    const out = [];
    for (let i = 0; i < parts.length; i += 1) {
      const t = parts[i];
      if (t.includes('-')) {
        const segs = t.split('-').filter(Boolean);
        if (segs.length >= 2) { out.push(segs.join('-')); continue; }
      }
      if (i < parts.length - 1 && OFFLINE_PREFIX.has(t) && !OFFLINE_STOP.has(parts[i + 1]) && parts[i + 1].length >= 4) {
        out.push(`${t}-${parts[i + 1]}`);
        i += 1;
        continue;
      }
      if (OFFLINE_STOP.has(t)) continue;
      if (t.length >= 3 || ['si', 'ti', 'ia', 'ru', 'bd', 'lp', 'so', 'pe', 'ed', 'es'].includes(t)) out.push(t);
    }
    return [...new Set(out)];
  }

  function termMatches(hayNorm, term) {
    const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (term.includes('-')) {
      const [p, s] = term.split('-');
      const stem = s.length >= 5 && s.endsWith('s') ? `${esc(s.slice(0, -1))}s?` : `${esc(s)}s?`;
      return new RegExp(`(?:^| )(?:${esc(p)} ?${stem}|${esc(p)}${stem})(?: |$)`).test(hayNorm);
    }
    const base = term.length >= 5 && term.endsWith('s') ? term.slice(0, -1) : term;
    return new RegExp(`(?:^| )${esc(base)}s?(?: |$)`).test(hayNorm);
  }

  const AMBIGUOUS_RULES = Object.freeze([
    {
      cardId: 'estagio-disambiguation',
      topic: 'estágio',
      test: q => /^(?:estagio|estagio supervisionado|sobre estagio|duvida estagio|estagio bsi)$/.test(q),
      prompt: 'Sobre estágio no BSI, o que você quer consultar?',
      options: [
        'Como funciona o estágio supervisionado e o CAENS?',
        'Quais os direitos da Lei do Estágio (carga horária, recesso, bolsa)?',
        'Preciso de quantas horas para começar estágio (regra dos 60%)?',
      ],
    },
    {
      cardId: 'horas-disambiguation',
      topic: 'horas complementares / barema',
      test: q => /^(?:barema|horas|horas complementares|acc|atividades complementares)$/.test(q),
      prompt: 'Sobre horas complementares (ACC) e Barema, o que você precisa?',
      options: [
        'Abra o barema',
        'Quantas horas de ACC preciso no PPC 2024 e PPC 2017?',
        'Qual a diferença entre ACEX (330h) e ACC (110h)?',
      ],
    },
    {
      cardId: 'prova-disambiguation',
      topic: 'notas e provas',
      test: q => /^(?:nota|notas|prova|provas|media|final|recuperacao)$/.test(q),
      prompt: 'Sobre notas e provas, qual situação você quer conferir?',
      options: [
        'Quanto preciso tirar na final?',
        'Como pedir segunda chamada de prova?',
        'Como solicitar revisão de nota ou prova?',
      ],
    },
    {
      cardId: 'fluxograma-disambiguation',
      topic: 'fluxograma e grade',
      test: q => /^(?:fluxograma|grade|horario|horarios|matriz|disciplinas)$/.test(q),
      prompt: 'O que você quer abrir agora?',
      options: [
        'Quero consultar salas e horários 2027.1',
        'Onde ver fluxograma, optativas, migração e equivalência?',
        'Abrir o Montador de Grade',
      ],
    },
    {
      cardId: 'bolsa-disambiguation',
      topic: 'auxílios e bolsas',
      test: q => /^(?:auxilio|auxilios|bolsa|bolsas|paae|assistencia estudantil)$/.test(q),
      prompt: 'Sobre auxílios e bolsas no IFBA VCA, qual tema você procura?',
      options: [
        'Quais são as modalidades e valores de referência do PAAE?',
        'Quais bolsas de pesquisa, extensão e monitoria existem (PIBIC, PROEX, Monitoria)?',
        'Qual o contato do GAE / Serviço Social?',
      ],
    },
    {
      cardId: 'carteirinha-disambiguation',
      topic: 'carteirinha estudantil',
      test: q => /^(?:carteirinha|meia entrada|passe estudantil|atuv|cie)$/.test(q),
      prompt: 'De qual carteirinha você precisa?',
      options: [
        'Como fazer o cartão estudantil de ônibus (ATUV) em Vitória da Conquista?',
        'Como funciona a CIE (Carteira de Identificação Estudantil) para meia-entrada?',
      ],
    },
    {
      cardId: 'trancamento-disambiguation',
      topic: 'trancamento',
      test: q => /^(?:trancamento|trancar)$/.test(q),
      prompt: 'Você quer ver prazos ou regras de trancamento?',
      options: [
        'Qual o prazo para trancar disciplina em 2027?',
        'Como solicitar trancamento de matrícula ou de curso?',
      ],
    },
    {
      cardId: 'biblioteca-disambiguation',
      topic: 'biblioteca e TCC',
      test: q => /^(?:biblioteca|tcc|pfc|monografia)$/.test(q),
      prompt: 'O que você quer consultar sobre biblioteca / TCC?',
      options: [
        'Como funciona TCC I, TCC II e prazos?',
        'Buscar TCCs de BSI no RI-IFBA',
        'Como acessar a biblioteca e o Pergamum?',
      ],
    },
    {
      cardId: 'cola-disambiguation',
      topic: 'cola / PAPRE',
      test: q => /^(?:cola|colar|plagio|papre)$/.test(q),
      prompt: 'Sobre normas disciplinares ou apoio acadêmico, o que você procura?',
      options: [
        'O que dizem as normas sobre cola, plágio e PAPRE?',
        'Onde encontrar monitoria e canais gratuitos de estudo?',
      ],
    },
  ]);

  function detectAmbiguousTopic(rawQuery) {
    const q = normalizeQuery(rawQuery);
    if (!q) return null;
    for (const rule of AMBIGUOUS_RULES) {
      if (rule.test(q)) {
        return {
          cardId: rule.cardId,
          topic: rule.topic,
          prompt: rule.prompt,
          options: rule.options.slice(),
        };
      }
    }
    return null;
  }

  function matchFaqGuide(rawQuery, faqGuides = []) {
    const q = normalizeQuery(rawQuery);
    if (!q || !Array.isArray(faqGuides) || !faqGuides.length) return null;
    const queryTerms = extractSearchTerms(q);
    let best = null;

    for (const guide of faqGuides) {
      if (!guide || !Array.isArray(guide.patterns)) continue;
      let score = 0;
      for (const pat of guide.patterns) {
        const rawPat = String(pat || '').trim();
        if (!rawPat) continue;
        // Support regex patterns written with regex metacharacters OR plain phrases
        const looksRegex = /[\\^$|?*+()[\]]/.test(rawPat);
        if (looksRegex) {
          try {
            const re = new RegExp(rawPat, 'i');
            if (re.test(q)) score = Math.max(score, 100 + Math.min(rawPat.length, 60));
          } catch {}
        } else {
          const normPat = normalizeQuery(rawPat);
          if (!normPat) continue;
          if (q === normPat) score = Math.max(score, 150 + normPat.length);
          else if (containsPhrase(q, normPat)) score = Math.max(score, 90 + normPat.length);
        }
      }
      if (score === 0 && queryTerms.length >= 2) {
        const hay = normalizeQuery(`${guide.title || ''} ${guide.subject || ''}`);
        const hits = queryTerms.filter(t => termMatches(hay, t)).length;
        if (hits >= Math.min(3, queryTerms.length) && hits / queryTerms.length >= 0.75) {
          score = hits * 20;
        }
      }
      if (score > 0 && (!best || score > best.score)) {
        best = { guide, score };
      }
    }
    return best ? best.guide : null;
  }

  function validateWorkerResponse(payload) {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      return { ok: false, reason: 'invalid-payload' };
    }
    if (payload.error && typeof payload.error === 'string') {
      return { ok: false, reason: payload.error };
    }
    const hasReplies = Array.isArray(payload.replies) && payload.replies.some(r => r && typeof r === 'object' && typeof r.text === 'string');
    const hasText = typeof payload.text === 'string' && payload.text.trim().length > 0;
    const hasOptions = Array.isArray(payload.options) && payload.options.length > 0;
    const hasComponents = Array.isArray(payload.components) && payload.components.length > 0;
    if (!hasReplies && !hasText && !hasOptions && !hasComponents) {
      return { ok: false, reason: 'empty-response' };
    }
    return { ok: true, payload };
  }

  return Object.freeze({
    normalizeQuery,
    containsPhrase,
    hasWord,
    extractSearchTerms,
    termMatches,
    detectAmbiguousTopic,
    matchFaqGuide,
    validateWorkerResponse,
  });
});
