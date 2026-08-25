'use strict';
(()=>{
  const $=id=>document.getElementById(id);
  const form=$('searchForm'), results=$('results'), summary=$('summary'), status=$('status'), section=$('resultsSection');
  const empty=$('empty'), errorBox=$('error'), officialSearch=$('officialSearch'), button=$('searchButton');
  const config=window.HUB_ASSISTANT_CONFIG||{};
  let generation=0;
  let activeController=null;

  function apiUrl(path){return `${String(config.apiBaseUrl||'').replace(/\/$/u,'')}${path}`;}
  function setState(state,label){status.dataset.state=state;status.textContent=label;section.setAttribute('aria-busy',state==='loading'?'true':'false');button.disabled=state==='loading';}
  function clearResults(){results.replaceChildren();empty.hidden=true;errorBox.hidden=true;}
  function create(tag,className,text){const el=document.createElement(tag);if(className)el.className=className;if(text!==undefined)el.textContent=text;return el;}
  function link(href,label,className=''){const a=create('a',className,label);a.href=href;a.target='_blank';a.rel='noopener noreferrer';return a;}
  function card(item){
    const article=create('article','tcc-card');
    const head=create('div','tcc-card-head');
    const badge=create('span',item.bsiConfirmed?'badge confirmed':'badge candidate',item.bsiConfirmed?'✓ BSI/VC confirmado':'Conferir curso');
    const year=create('span','year',item.year?String(item.year):'Ano não informado');
    head.append(badge,year);
    const title=create('h3','',item.title||'TCC sem título');
    const meta=create('div','meta');
    const author=create('p','');author.append(create('strong','', 'Aluno: '),document.createTextNode(item.author||'não informado'));
    meta.append(author);
    if(item.advisor){const advisor=create('p','');advisor.append(create('strong','', 'Orientador: '),document.createTextNode(item.advisor));meta.append(advisor);}
    const actions=create('div','actions');
    if(item.recordUrl)actions.append(link(item.recordUrl,'Ver registro oficial'));
    if(item.pdfUrl)actions.append(link(item.pdfUrl,'Abrir PDF','primary-link'));
    article.append(head,title,meta,actions);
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
      const payload=await response.json().catch(()=>({}));if(current!==generation)return;
      if(!response.ok||payload.ok===false)throw new Error(payload.error||`HTTP ${response.status}`);
      officialSearch.href=payload.searchUrl||payload.collectionUrl||officialSearch.href;
      const items=Array.isArray(payload.results)?payload.results:[];
      items.forEach(item=>results.append(card(item)));
      empty.hidden=items.length!==0;
      summary.textContent=items.length?`${items.length} resultado(s) exibido(s)${payload.cached?' · cache do HUB':''}.`:'Nenhum resultado para estes filtros.';
      setState('ok',payload.cached?'Cache atualizado':'RI-IFBA consultado');
    }catch(err){if(current!==generation)return;if(err?.name!=='AbortError')console.warn(err);errorBox.hidden=false;summary.textContent=err?.name==='AbortError'?'A consulta demorou demais; tente novamente ou abra a coleção oficial.':'A consulta dinâmica falhou; use a coleção oficial enquanto isso.';setState('error',err?.name==='AbortError'?'Tempo esgotado':'Falha na consulta');}
    finally{clearTimeout(timer);if(activeController===controller)activeController=null;}
  }
  form.addEventListener('submit',event=>{event.preventDefault();search();});
  $('clearButton').addEventListener('click',()=>{form.reset();search();});
  const initial=new URLSearchParams(location.search);for(const [key,id] of [['q','query'],['advisor','advisor'],['author','author'],['year','year']])if(initial.get(key))$(id).value=initial.get(key);
  search({updateUrl:false});
})();
