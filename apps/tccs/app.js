'use strict';
(()=>{
  const $=id=>document.getElementById(id);
  const form=$('searchForm'), results=$('results'), summary=$('summary'), status=$('status'), section=$('resultsSection');
  const empty=$('empty'), errorBox=$('error'), officialSearch=$('officialSearch'), button=$('searchButton');
  const config=window.HUB_ASSISTANT_CONFIG||{};
  const genericTitles=new Set(['assunto','assuntos','título','titulo','títulos','titulos','autor','autores','colaborador','colaboradores','tipo de documento']);
  let generation=0;
  let activeController=null;

  function apiUrl(path){return `${String(config.apiBaseUrl||'').replace(/\/$/u,'')}${path}`;}
  function setState(state,label){status.dataset.state=state;status.textContent=label;section.setAttribute('aria-busy',state==='loading'?'true':'false');button.disabled=state==='loading';}
  function clearResults(){results.replaceChildren();empty.hidden=true;errorBox.hidden=true;}
  function create(tag,className,text){const el=document.createElement(tag);if(className)el.className=className;if(text!==undefined)el.textContent=text;return el;}
  function safeHttpUrl(raw){
    const clean=String(raw||'').trim();
    if(!clean)return '';
    try{const u=new URL(clean);return(u.protocol==='http:'||u.protocol==='https:')?u.href:'';}
    catch{return '';}
  }
  function link(href,label,className=''){const safe=safeHttpUrl(href);if(!safe)return null;const a=create('a',className,label);a.href=safe;a.target='_blank';a.rel='noopener noreferrer';return a;}
  function normalized(value=''){return String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/gu,'').toLowerCase().replace(/[^a-z0-9]+/gu,' ').trim();}
  function safeTitle(value=''){const clean=String(value||'').replace(/\s+/gu,' ').trim();return clean.length>=4&&!genericTitles.has(normalized(clean))?clean:'';}
  function truncate(value='',max=420){const clean=String(value||'').replace(/\s+/gu,' ').trim();return clean.length>max?`${clean.slice(0,max-1).trimEnd()}…`:clean;}

  async function copyText(text,buttonEl){
    const value=String(text||'').trim();if(!value)return;
    try{await navigator.clipboard.writeText(value);const before=buttonEl.textContent;buttonEl.textContent='Copiado ✓';setTimeout(()=>{buttonEl.textContent=before;},1600);}
    catch{buttonEl.textContent='Não foi possível copiar';setTimeout(()=>{buttonEl.textContent='Copiar referência';},1800);}
  }

  function card(item,index){
    const article=create('article','tcc-card');
    const head=create('div','tcc-card-head');
    const badge=create('span',item.bsiConfirmed?'badge confirmed':'badge candidate',item.bsiConfirmed?'✓ BSI/VC confirmado':'Conferir curso');
    const year=create('span','year',item.year?String(item.year):'Ano não informado');
    head.append(badge,year);

    const titleText=safeTitle(item.title);
    const title=create('h3','',titleText||'Título não recuperado do RI-IFBA');
    if(!titleText)title.classList.add('missing-title');

    const meta=create('div','meta');
    const author=create('p','');author.append(create('strong','', 'Aluno: '),document.createTextNode(item.author||'não informado'));meta.append(author);
    if(item.advisor){const advisor=create('p','');advisor.append(create('strong','', 'Orientador: '),document.createTextNode(item.advisor));meta.append(advisor);}
    if(item.department||item.program){const course=create('p','record-context');course.append(create('strong','', 'Vínculo no RI: '),document.createTextNode(item.program||item.department));meta.append(course);}

    const subjects=Array.isArray(item.subjects)?item.subjects.filter(Boolean).slice(0,5):[];
    const topics=create('div','topics');
    subjects.forEach(subject=>topics.append(create('span','topic-chip',subject)));

    let abstract=null;
    if(item.abstract){abstract=create('details','abstract');const abstractSummary=create('summary','', 'Ver resumo');abstract.append(abstractSummary,create('p','',truncate(item.abstract)));}

    const verification=create('p','verification-note',item.bsiConfirmed?'O registro oficial explicita BSI e Vitória da Conquista.':'O registro apareceu na coleção/busca do campus, mas não traz evidência suficiente para o HUB afirmar automaticamente que é BSI.');

    const actions=create('div','actions');
    const recLink=item.recordUrl?link(item.recordUrl,'Ver registro oficial'):null;
    const pdfLink=item.pdfUrl?link(item.pdfUrl,'Abrir PDF','primary-link'):null;
    if(recLink)actions.append(recLink);
    if(pdfLink)actions.append(pdfLink);
    if(item.citation){const copy=create('button','secondary-action','Copiar referência');copy.type='button';copy.addEventListener('click',()=>copyText(item.citation,copy));actions.append(copy);}

    article.dataset.resultIndex=String(index+1);
    article.append(head,title,meta);
    if(subjects.length)article.append(topics);
    if(abstract)article.append(abstract);
    article.append(verification,actions);
    return article;
  }

  function params(){
    const p=new URLSearchParams();
    for(const id of ['query','advisor','author','year']){const value=String($(id).value||'').trim();if(value)p.set(id==='query'?'q':id,value);}
    p.set('limit','10');return p;
  }
  function syncUrl(p){const url=new URL(location.href);for(const key of ['q','advisor','author','year'])url.searchParams.delete(key);for(const [key,value] of p)if(key!=='limit')url.searchParams.set(key,value);history.replaceState(null,'',url);}
  async function search({updateUrl=true}={}){
    const current=++generation;clearResults();setState('loading','Consultando RI-IFBA…');
    const p=params();if(updateUrl)syncUrl(p);
    if(!config.apiBaseUrl){setState('error','API indisponível');errorBox.hidden=false;summary.textContent='A API do HUB não está configurada.';return;}
    activeController?.abort();
    const controller=new AbortController();activeController=controller;
    const timer=setTimeout(()=>controller.abort(),15000);
    try{
      const response=await fetch(apiUrl(`/api/assistant/tccs?${p.toString()}`),{cache:'no-store',signal:controller.signal});
      const payload=await response.json().catch(()=>null);if(current!==generation)return;
      if(!response.ok||!payload||typeof payload!=='object'||Array.isArray(payload)||payload.ok===false||!Array.isArray(payload.results))throw new Error((payload&&typeof payload.error==='string'&&payload.error)||`HTTP ${response.status}`);
      const safeOfficial=safeHttpUrl(payload.searchUrl)||safeHttpUrl(payload.collectionUrl);
      if(safeOfficial)officialSearch.href=safeOfficial;
      const items=payload.results;
      items.forEach((item,index)=>results.append(card(item,index)));
      empty.hidden=items.length!==0;
      const fixedTitles=items.filter(item=>safeTitle(item.title)).length;
      const cacheLabel=payload.stale?' · cache anterior (RI indisponível)':(payload.cached?' · cache do HUB':'');
      summary.textContent=items.length?`${items.length} resultado(s) exibido(s)${cacheLabel}${fixedTitles<items.length?` · ${items.length-fixedTitles} sem título recuperável`:''}.`:'Nenhum resultado para estes filtros.';
      setState('ok',payload.stale?'Cache anterior':(payload.cached?'Cache do HUB':'RI-IFBA consultado'));
    }catch(err){if(current!==generation)return;if(err?.name!=='AbortError')console.warn(err);errorBox.hidden=false;summary.textContent=err?.name==='AbortError'?'A consulta demorou demais; tente novamente ou abra a coleção oficial.':'A consulta dinâmica falhou; use a coleção oficial enquanto isso.';setState('error',err?.name==='AbortError'?'Tempo esgotado':'Falha na consulta');}
    finally{clearTimeout(timer);if(activeController===controller)activeController=null;}
  }
  form.addEventListener('submit',event=>{event.preventDefault();search();});
  $('clearButton').addEventListener('click',()=>{form.reset();search();});
  document.querySelectorAll('[data-example-q],[data-example-advisor]').forEach(example=>example.addEventListener('click',()=>{
    form.reset();
    if(example.dataset.exampleQ)$('query').value=example.dataset.exampleQ;
    if(example.dataset.exampleAdvisor)$('advisor').value=example.dataset.exampleAdvisor;
    search();
  }));
  const initial=new URLSearchParams(location.search);for(const [key,id] of [['q','query'],['advisor','advisor'],['author','author'],['year','year']])if(initial.get(key))$(id).value=initial.get(key);
  search({updateUrl:false});
})();
