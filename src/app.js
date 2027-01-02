import {mountHistory} from './history-view.js?v=0.3.23';
import {displayState,acceptDetail,detailTime,displayGame,expiresAt,stale,reconcile,leagues,localDay,loadSlate,loadDetail,demo} from './data.js?v=0.3.23';
import {elo,soccer,brier,logloss} from './model.js';
const $=id=>document.getElementById(id), app=$('app'), notice=$('notice');
const pages={home:'Command Center',games:'Games',arena:'Arena',players:'Players',streaks:'Streakboard',intel:'Intelligence',lab:'Model Lab'};
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function get(key,fallback){try{return JSON.parse(localStorage.getItem(key))??fallback}catch{return fallback}}
function save(key,value){try{localStorage.setItem(key,JSON.stringify(value))}catch{}}
const saved=get('sc_watch',[]), watch=new Set(Array.isArray(saved)?saved:[]);
let followToday=true;
// Keep yesterday separate so a late game survives midnight without
// contaminating today's board. Derive yesterday from the Eastern date, even on DST days.
const reportsByDay=new Map();
const yesterday=()=>new Date(Date.parse(localDay()+'T00:00:00Z')-86400000).toISOString().slice(0,10);
let page='home',league='All',day=localDay(),mode='live',filter='all',feeds=[],busy=false,seq=0,detailSeq=0,selected=null,detail=null,detailError='',detailBusy=false;
document.body.classList.toggle('light',get('sc_theme','dark')==='light');
const key=g=>g.league+':'+g.id;
const time=t=>t&&Number.isFinite(Date.parse(t))?new Date(t).toLocaleString([], {timeZone:'America/New_York',timeZoneName:'short',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}):'Unknown';
const age=t=>Math.max(0,Math.floor((Date.now()-Date.parse(t))/60000));
const allRows=()=>mode==='demo'?demo.filter(g=>league==='All'||g.league===league):feeds.flatMap(f=>f.events.map(g=>displayGame(g)));
const detailGame=()=>displayGame(selected);
const score=g=>[...g.teams].sort((a,b)=>Number(a.home)-Number(b.home)).map(t=>'<div class="score"><span>'+esc(t.name)+' '+(t.home?'<small>HOME</small>':'')+'</span><b>'+esc(t.score??'—')+'</b></div>').join('');
function provenance(g){
 const original=g.responseAt||g.observedAt;
 if(!g.observedAt)return 'sample data';
 return 'retrieved '+esc(time(g.observedAt))+
   (g.responseAt?' · HTTP Date '+esc(time(g.responseAt)):'')+
   (g.generatedAt?' · assembled '+esc(time(g.generatedAt)):'')+
   (g.degraded?' · '+(stale(g)?'STALE':'delayed')+' '+age(original)+' min':'');
}
function statusText(g){
 if(displayState(g)==='unconfirmed'){
   return g.state==='pre'?'Start unconfirmed':'Status unconfirmed · Last reported · '+g.status;
 }
 return g.degraded?'Last reported · '+g.status:g.status;
}
function card(g){return '<article class="card"><div class="row"><span class="pill '+(g.state==='in'&&!g.degraded?'live':'')+'">'+esc(g.league)+' · '+esc(statusText(g))+'</span><button class="watch" data-watch="'+esc(key(g))+'" aria-label="Toggle watchlist for '+esc(g.teams.map(t=>t.name).join(' versus '))+'" aria-pressed="'+watch.has(key(g))+'">'+(watch.has(key(g))?'★':'☆')+'</button></div>'+score(g)+'<small>'+esc(g.start?time(g.start):'Illustrative game')+'</small><p class="'+(g.degraded?'warn':'muted')+'"><small>'+esc(g.source)+' · '+(mode==='demo'?'sample data':provenance(g))+'</small></p><div class="actions"><button data-game="'+esc(key(g))+'">Game details ›</button></div></article>'}
function nav(){ $('nav').innerHTML=Object.entries(pages).map(([k,v])=>'<button class="'+(k===page?'active':'')+'" data-page="'+k+'" '+(k===page?'aria-current="page"':'')+'>'+v+'</button>').join('') }
function status(){
 if(mode==='demo'){notice.classList.remove('warning');notice.textContent='DEMO MODE — illustrative scores, not live data.';return}
 const failed=feeds.filter(f=>f.unavailable).map(f=>f.league);
 const delayed=feeds.filter(f=>f.degraded).map(f=>f.league);
 const expired=feeds.filter(f=>!f.unavailable&&(stale(f)||f.events.some(g=>stale(g)))).map(f=>f.league);
 notice.classList.toggle('warning',Boolean(expired.length||failed.length));
 const stamps=feeds.filter(f=>!f.unavailable&&Number.isFinite(Date.parse(f.observedAt))).map(f=>Date.parse(f.observedAt));
 const freshness=stamps.length?' · oldest feed retrieved '+time(new Date(Math.min(...stamps)).toISOString())+' ('+age(new Date(Math.min(...stamps)).toISOString())+' min ago)':'';
 const providers=[...new Set(feeds.filter(f=>!f.unavailable).map(f=>f.source.split(' ')[0]))];
 notice.textContent=(busy?'Refreshing scores… · ':'')+(feeds.length?(providers.length?providers.join(' + ')+' · ':'')+feeds.filter(f=>!f.unavailable).length+'/'+feeds.length+' feeds available':'Loading sports feeds')+(failed.length?' · unavailable: '+failed.join(', '):'')+(delayed.length?' · delayed/fallback: '+delayed.join(', '):'') +(expired.length?' · STALE: '+expired.join(', '):'')+freshness+' · forecasts not validated';
}
function scoreboardShell(){
 app.innerHTML='<h1>'+pages[page]+'</h1><p class="muted">Eastern time · Scores refresh every 45 seconds</p><div class="toolbar"><label>League <select id="league">'+['All',...Object.keys(leagues)].map(l=>'<option '+(l===league?'selected':'')+'>'+l+'</option>').join('')+'</select></label><label>Date <input id="day" type="date" value="'+esc(day)+'"></label><button id="today">Today</button><button id="refresh">Refresh</button><button id="mode">'+(mode==='live'?'Demo mode':'Return to live')+'</button></div><button id="overnight" hidden>View yesterday’s late games</button><div class="metrics" id="metrics"></div><div class="filters" aria-label="Game status">'+[['all','All games'],['in','Live'],['pre','Upcoming'],['post','Final'],['unconfirmed','Unconfirmed'],['interrupted','Schedule changes'],['watch','Watchlist']].map(([k,v])=>'<button data-filter="'+k+'">'+v+'</button>').join('')+'</div><div id="board" class="grid"></div>';
 board();
}
// Cached scores can expire between polls, even while a request is pending.
let expiryTimer;
function scheduleExpiry(){
 clearTimeout(expiryTimer);
 if(mode!=='live')return;
 const now=Date.now();
 let next=Infinity;
 function consider(row){
   const end=expiresAt(row);
   if(end>now)next=Math.min(next,end);
 }
 for(const feed of feeds){
   consider(feed);
   feed.events.forEach(consider);
 }
 if(selected&&page==='arena')consider(selected);
 if(detail&&selected?.state==='in'&&['arena','players'].includes(page))consider({...detail,state:'in'});
 if(Number.isFinite(next))expiryTimer=setTimeout(()=>{
   board();
   if(page==='arena')showDetail();
   if(page==='players'&&detail&&$('boxStamp'))$('boxStamp').outerHTML=boxStamp(selected);
 },next-now);
}
function board(){
 scheduleExpiry();
 status();if(!$('board'))return;
 const prior=reportsByDay.get(yesterday());
 $('overnight').hidden=mode!=='live'||day!==localDay()||!prior||
   ![...prior.values()].some(f=>(league==='All'||league===f.league)&&f.events.some(g=>g.state==='in'));
 // Replacing the cards detaches the focused button. Remember its game ID
 // on each render, so a pending response never steals focus from the toolbar.
 const grid=$('board'), active=document.activeElement;
 const control=grid.contains(active)&&active.matches('[data-watch],[data-game]')
   ?(active.hasAttribute('data-watch')?'watch':'game'):null;
 const rows=allRows(), visible=rows.filter(g=>filter==='all'||(filter==='watch'?watch.has(key(g)):filter===displayState(g)));
 $('metrics').innerHTML=[['Games',rows.length],['Live',rows.filter(g=>g.state==='in'&&!g.degraded).length],['Upcoming',rows.filter(g=>displayState(g)==='pre').length],['Final',rows.filter(g=>g.state==='post').length]].map(([k,v])=>'<div class="metric"><span>'+k+'</span><b>'+v+'</b></div>').join('');
 document.querySelectorAll('[data-filter]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.filter===filter)));
 $('board').innerHTML=visible.map(card).join('')||'<div class="empty">'+(busy?'Loading scores…':mode==='live'&&feeds.length&&feeds.every(f=>!f.unavailable&&!f.events.length)&&feeds.some(f=>f.degraded)?'No games reported for this date in the last available feeds.':feeds.some(f=>f.unavailable||f.degraded)&&mode==='live'?'No matching games in available feeds. Some data may be incomplete.':'No games match these filters.')+'</div>';
 if(control){
   const target=grid.querySelector('[data-'+control+'="'+CSS.escape(active.dataset[control])+'"]');
   if(target)target.focus({preventScroll:true});
   else document.querySelector('[data-filter][aria-pressed="true"]')?.focus();
 }
 $('refresh').disabled=busy||mode==='demo';
}
async function refresh(reset=false,updateBox=true){
 if(mode==='demo'){seq++;busy=false;board();return}
 if(busy&&!reset)return;
 const token=++seq, keys=league==='All'?Object.keys(leagues):[league], requestedDay=day;
 const keep=new Set([requestedDay,localDay(),yesterday()]);
 for(const date of reportsByDay.keys())if(!keep.has(date))reportsByDay.delete(date);
 const lastReports=reportsByDay.get(requestedDay)??new Map();
 reportsByDay.set(requestedDay,lastReports);
 if(reset){feeds=[];selected=detail=null;detailSeq++;detailBusy=false;detailError=''}
 busy=true;board();
 if(page==='arena'&&selected)showDetail();
 const previousDay=requestedDay===localDay()?yesterday():null;
 let next;
 try{next=await loadSlate(keys,requestedDay,fetch,previousDay)}catch(error){next=keys.map(league=>({league,events:[],unavailable:true,error:String(error?.message??error)}))}
 if(token!==seq)return;
 feeds=next.map(({overnight,...feed})=>{
   if(overnight&&previousDay===yesterday()){
     const prior=reportsByDay.get(previousDay)??new Map();
     prior.set(feed.league,reconcile(overnight,prior.get(feed.league)));
     reportsByDay.set(previousDay,prior);
   }
   const result=reconcile(feed,lastReports.get(feed.league));
   if(!result.unavailable)lastReports.set(feed.league,result);
   return result;
 });
 const wasLive=selected?.state==='in';
 busy=false;
 if(selected){const updated=allRows().find(g=>key(g)===key(selected));selected=updated??{...selected,degraded:true}}
 board();if(page==='arena'&&selected){showDetail(); if(updateBox&&!detailBusy&&(wasLive||selected.state==='in')&&mode==='live')fetchDetail()}
}
function statTables(d){return d.stats.map(t=>'<div class="card"><h3>'+esc(t.name)+'</h3><div class="table-wrap"><table><tbody>'+t.rows.map(r=>'<tr><td>'+esc(r.label)+'</td><td>'+esc(r.value)+'</td></tr>').join('')+'</tbody></table></div></div>').join('')}
function playerTables(d){return d.players.filter(g=>g.rows.length).map(g=>'<section class="card"><h3>'+esc(g.team)+' · '+esc(g.category||'Box score')+'</h3><div class="table-wrap"><table><thead><tr><th>Player</th>'+g.labels.map(l=>'<th>'+esc(l)+'</th>').join('')+'</tr></thead><tbody>'+g.rows.map(r=>'<tr><td>'+esc(r.name)+'</td>'+r.values.map(v=>'<td>'+esc(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div></section>').join('')}
function boxStamp(g){
 const pending=g.state==='post'&&detail.incomplete;
 const late=detailError||(g.state==='in'&&stale({...detail,state:'in'}));
 return '<small id="boxStamp" class="'+(pending||late?'warn':'muted')+'">Box score retrieved '+esc(time(detail.observedAt))+
   (detail.responseAt?' · HTTP Date '+esc(time(detail.responseAt)):'')+
   (pending?' · Final box score unconfirmed':'')+
   (late?' · Previous statistics, '+age(new Date(detailTime(detail)).toISOString())+' min old':'')+'</small>';
}
function showDetail(){
 scheduleExpiry();
 if(page!=='arena')return;
 const g=detailGame();
 app.innerHTML='<div class="row"><h1>Game details</h1><button data-page="games">← Games</button></div>';
 if(!g){app.innerHTML+='<p>Choose a game from the scoreboard.</p><button data-page="games">Browse games</button>';return}
 app.innerHTML+='<div class="details"><section class="card"><div class="row"><span class="pill '+(g.state==='in'&&!g.degraded?'live':'')+'">'+esc(g.league)+' · '+esc(statusText(g))+'</span><button id="detailRefresh" '+(detailBusy||mode==='demo'?'disabled':'')+'>'+(g.source==='BALLDONTLIE snapshot'?'Refresh score':'Refresh details')+'</button></div>'+score(g)+'<p class="muted">'+esc(g.venue||detail?.venue||'Venue unavailable')+' · '+esc(time(g.start))+'</p><p class="muted">'+esc(g.source)+' · '+provenance(g)+'</p><p>'+esc(g.broadcast||'')+'</p></section>'+ (mode==='demo'?'<p>Demo game — no actual box score.</p>':g.source==='BALLDONTLIE snapshot'?'<p>Score only. This source does not include player or team box scores.</p>':detailBusy?'<p>Loading game statistics…</p>':'')+(detailError?'<p class="warn">'+esc(detailError)+'</p>':'')+(detail?boxStamp(g)+'<h2>Team statistics</h2>'+(statTables(detail)||'<p>No team statistics available yet.</p>')+'<h2>Player box score</h2>'+(g.league==='NBA'?'<button data-page="streaks">Open Streakboard</button>':'')+''+(playerTables(detail)||'<p>No player statistics available yet.</p>'):'')+'</div>';
}
async function fetchDetail(){
 const g=selected;if(!g||mode==='demo'||detailBusy||g.source==='BALLDONTLIE snapshot')return;
 const token=++detailSeq;detailBusy=true;detailError='';showDetail();
 try{const d=await loadDetail(g.league,g.id);if(token!==detailSeq)return;detail=acceptDetail(d,detail)}
 catch{if(token!==detailSeq)return;detailError=detail?'Refresh failed. Showing the previous box score.':'Game details unavailable. Retry shortly.'}
 finally{if(token===detailSeq){detailBusy=false;showDetail();if(['players','streaks'].includes(page))render()}}
}
function render(){
 const next=location.hash.slice(1).split('/')[0];page=Object.hasOwn(pages,next)?next:'home';nav();scheduleExpiry();status();
 if(page==='home'||page==='games'){
   const rollover=followToday&&day!==localDay();
   if(rollover)day=localDay();
   scoreboardShell();
   if(mode==='live'&&(rollover||!feeds.length||feeds.some(f=>f.unavailable||age(f.observedAt)>=1)))refresh(rollover);
   return;
 }
 if(page==='arena'){showDetail();if(selected?.state==='in'&&mode==='live'&&age(selected.observedAt)>=1)refresh();return}
 if(page==='streaks'){mountHistory(app,selected,detail,esc);return}
 if(page==='players'){app.innerHTML='<h1>Players</h1><p class="muted">Real player box scores from the selected match. Choose an NBA game for history.</p><button data-page="streaks">Open Streakboard</button>'+(detail?boxStamp(selected)+'<p>'+esc(selected?.teams.map(t=>t.name).join(' vs '))+' · 1 game; not a predictive sample.</p>'+ (playerTables(detail)||'<p>No player statistics available.</p>'):'<button data-page="games">Select a game to view players</button>');return}
 if(page==='intel'){app.innerHTML='<h1>Intelligence</h1><section class="card"><h2>Model development</h2><p>Production forecasts are disabled pending historical validation. Explore experimental calculators in Model Lab.</p><button data-page="lab">Model Lab</button></section>';return}
 app.innerHTML='<h1>Model Lab</h1><p class="muted">Experimental input only. No validated forecasts.</p><div class="stack"><section class="card"><h2>Elo baseline</h2><label>Home rating <input id="h" type="number" value="1550"></label> <label>Away rating <input id="a" type="number" value="1500"></label> <button id="elo">Calculate</button><p id="eloout"></p></section><section class="card"><h2>Soccer goal distribution</h2><label>Home goals <input id="hg" type="number" value="1.5" step=".1" min="0" max="10"></label> <label>Away goals <input id="ag" type="number" value="1.1" step=".1" min="0" max="10"></label> <button id="poisson">Calculate</button><p id="pout"></p></section><section class="card"><h2>Forecast evaluation</h2><label>Probability:outcome pairs <input id="pairs" value="0.7:1,0.6:0,0.4:0,0.8:1"></label> <button id="grade">Evaluate</button><p id="gradeout"></p></section></div>';
}
function changeMode(){mode=mode==='demo'?'live':'demo';selected=null;detail=null;detailSeq++;detailBusy=false;refresh(true);render()}
document.addEventListener('change',e=>{
 if(e.target.id==='league'){league=e.target.value;refresh(true)}
 if(e.target.id==='day'&&!e.target.value){e.target.value=day;return}
 if(e.target.id==='day'&&e.target.value){day=e.target.value;followToday=false;refresh(true)}
});
document.addEventListener('click',e=>{
 const b=e.target.closest('button');if(!b)return;
 if(b.dataset.page){location.hash=b.dataset.page;return}
 if(b.dataset.filter){filter=b.dataset.filter;board();return}
 if(b.dataset.watch){const w=b.dataset.watch;watch.has(w)?watch.delete(w):watch.add(w);save('sc_watch',[...watch]);board();return}
 if(b.dataset.game){selected=allRows().find(g=>key(g)===b.dataset.game);detail=null;detailError='';detailSeq++;detailBusy=false;location.hash='arena';page='arena';nav();showDetail();fetchDetail();return}
 if(b.id==='theme'){document.body.classList.toggle('light');save('sc_theme',document.body.classList.contains('light')?'light':'dark')}
 if(b.id==='mode')changeMode();
 if(b.id==='refresh'){refresh()}
 if(b.id==='overnight'){followToday=false;day=yesterday();$('day').value=day;filter='all';refresh(true)}
 if(b.id==='today'){followToday=true;day=localDay();$('day').value=day;refresh(true)}
 if(b.id==='detailRefresh'){refresh(false,false);fetchDetail()}
 if(b.id==='elo'){try{const h=$('h').valueAsNumber,a=$('a').valueAsNumber;$('eloout').textContent=(elo(h,a)*100).toFixed(1)+'% illustrative home probability'}catch{$('eloout').textContent='Invalid input'}}
 if(b.id==='poisson'){const h=$('hg').valueAsNumber,a=$('ag').valueAsNumber;if(![h,a].every(x=>Number.isFinite(x)&&x>=0&&x<=10)){$('pout').textContent='Use expected goals from 0 to 10';return}const r=soccer(h,a);$('pout').textContent=Object.entries(r).map(([k,v])=>k+': '+(v*100).toFixed(1)+'%').join(' · ')}
 if(b.id==='grade'){const pairs=$('pairs').value.split(',').map(s=>s.trim().match(/^(\d*\.?\d+)\s*:\s*([01])$/));if(pairs.some(p=>!p||Number(p[1])>1)){$('gradeout').textContent='Invalid input';return}const rows=pairs.map(p=>({p:Number(p[1]),y:Number(p[2])}));$('gradeout').textContent='n='+rows.length+' · Brier '+brier(rows).toFixed(4)+' · Log loss '+logloss(rows).toFixed(4)}
});
window.addEventListener('hashchange',render);
const auto=()=>{
 if(!document.hidden&&page==='players'&&detail&&$('boxStamp')){
   $('boxStamp').outerHTML=boxStamp(selected);
 }
 if(!document.hidden&&mode==='live'&&['home','games','arena'].includes(page)){
 if(followToday&&$('day')&&day!==localDay()){
   day=localDay();$('day').value=day;refresh(true);
 }else refresh();
}};
setInterval(auto,45000);document.addEventListener('visibilitychange',auto);
render();
