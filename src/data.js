export const leagues={NFL:'football/nfl',NCAAF:'football/college-football',NBA:'basketball/nba',NCAAB:'basketball/mens-college-basketball',MLB:'baseball/mlb',NHL:'hockey/nhl',EPL:'soccer/eng.1',MLS:'soccer/usa.1'};
const provider='https://site.api.espn.com/apis/site/v2/sports/';
const snapshotUrl='https://raw.githubusercontent.com/kfarris85/kfarris85-sportschat-data-/main/snapshots/latest.json';
export const localDay=(value=new Date())=>{const d=new Date(value);return Number.isFinite(+d)?[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-'):null};
const validTime=t=>typeof t==='string'&&Number.isFinite(Date.parse(t));
const numberScore=x=>x===null||x===undefined||x===''?null:typeof x==='number'||typeof x==='string'?Number(x):NaN;
const text=(v,otherwise='')=>typeof v==='string'?v:otherwise;
const stateOf=s=>['pre','in','post'].includes(s)?s:'unknown';
const stateLabel=s=>({pre:'Upcoming',in:'Live',post:'Final'})[s]||'Unknown';
function validTeams(teams){return Array.isArray(teams)&&teams.length===2&&teams.filter(t=>t?.home===true).length===1&&teams.every(t=>t&&typeof t.home==='boolean'&&typeof t.id==='string'&&t.id&&typeof t.name==='string'&&t.name&&(t.score===null||(Number.isFinite(t.score)&&t.score>=0)))&&teams[0].id!==teams[1].id}
export function normalizeDirect(payload,league,observedAt){
 if(!Array.isArray(payload?.events))throw Error('Malformed scoreboard');
 const seen=new Set();
 return payload.events.map(e=>{
  const c=e.competitions?.[0], st=e.status?.type??c?.status?.type??{}, id=String(e.id??'');
  const teams=c?.competitors?.map(t=>({id:String(t.team?.id??''),name:text(t.team?.shortDisplayName)||text(t.team?.displayName),score:numberScore(t.score),home:t.homeAway==='home',record:text(t.records?.[0]?.summary),abbr:text(t.team?.abbreviation)}));
  if(!id||seen.has(id)||!validTime(e.date)||!validTeams(teams))throw Error('Malformed game record');
  seen.add(id);const state=stateOf(st.state);
  return {id,league,start:e.date,source:'ESPN direct',observedAt,state,status:text(st.shortDetail)||stateLabel(state),teams,venue:text(c.venue?.fullName),broadcast:c.broadcasts?.flatMap(b=>b.names??[]).join(', ')||''};
 });
}
export function snapshotFeed(payload,league,day){
 if(payload?.schemaVersion!==1||!Array.isArray(payload.feeds))return null;
 const f=payload.feeds.find(f=>f.league===league&&f.ok===true);
 if(!f||!validTime(f.observedAt)||!Array.isArray(f.events))return null;
 const seen=new Set(), events=[];
 for(const e of f.events){
  if(!e||e.league!==league||typeof e.id!=='string'||!e.id||seen.has(e.id)||!validTime(e.start)||!validTeams(e.teams)) return null;
  seen.add(e.id);
  if(localDay(e.start)!==day)continue;
  const state=stateOf(e.status);
  events.push({...e,state,status:stateLabel(state),source:'ESPN snapshot',observedAt:f.observedAt});
 }
 // Snapshot may cover a different provider date window; never infer a confirmed empty slate from it.
 if(!events.length)return null;
 return {league,events,observedAt:f.observedAt,source:'ESPN snapshot',degraded:true};
}
async function json(url,fetcher,ms=10000){const r=await fetcher(url,{cache:'no-store',signal:AbortSignal.timeout(ms)});if(!r.ok)throw Error('HTTP '+r.status);return r.json()}
export async function loadLeague(league,day,{fetcher=fetch,snapshot=()=>Promise.resolve(null)}={}){
 if(!Object.hasOwn(leagues,league)||!/^\d{4}-\d{2}-\d{2}$/.test(day))throw Error('Invalid league or date');
 try{
  const url=provider+leagues[league]+'/scoreboard?dates='+day.replaceAll('-','')+(league==='NCAAF'?'&groups=80&limit=400':league==='NCAAB'?'&groups=50&limit=400':'');
  const payload=await json(url,fetcher);const observedAt=new Date().toISOString();
  return {league,events:normalizeDirect(payload,league,observedAt),source:'ESPN direct',observedAt,degraded:false};
 }catch(error){
  const fallback=snapshotFeed(await snapshot().catch(()=>null),league,day);
  if(fallback)return {...fallback,error:String(error.message)};
  throw error;
 }
}
export async function loadSlate(keys,day,fetcher=fetch){
 let pending;
 const snapshot=()=>pending??=json(snapshotUrl,fetcher,5000);
 const result=await Promise.allSettled(keys.map(league=>loadLeague(league,day,{fetcher,snapshot})));
 return result.map((r,i)=>r.status==='fulfilled'?r.value:{league:keys[i],events:[],error:String(r.reason?.message??r.reason),unavailable:true});
}
export function normalizeDetail(d){
 if(!d||typeof d!=='object'||(!d.header&&!d.boxscore&&!d.gameInfo))throw Error('Malformed game details');
 const stats=(d.boxscore?.teams??[]).map(t=>({name:text(t.team?.displayName,'Team'),rows:(t.statistics??[]).filter(s=>s.displayValue!=null).map(s=>({label:text(s.label)||text(s.name),value:String(s.displayValue)}))}));
 const players=(d.boxscore?.players??[]).flatMap(t=>(t.statistics??[]).map(group=>({team:text(t.team?.displayName,'Team'),category:text(group.name),labels:group.labels??[],rows:(group.athletes??[]).filter(a=>!a.didNotPlay&&Array.isArray(a.stats)&&a.stats.length).map(a=>({id:String(a.athlete?.id??''),name:text(a.athlete?.displayName,'Player'),values:a.stats.map(String)}))})));
 return {venue:text(d.gameInfo?.venue?.fullName),stats,players,observedAt:new Date().toISOString()};
}
export async function loadDetail(league,id,fetcher=fetch){
 if(!Object.hasOwn(leagues,league)||!/^\d+$/.test(id))throw Error('Invalid event');
 return normalizeDetail(await json(provider+leagues[league]+'/summary?event='+encodeURIComponent(id),fetcher));
}
export const demo=[{id:'demo1',league:'NBA',name:'Los Angeles vs Denver',status:'Q3 · 7:42',state:'in',teams:[{name:'Los Angeles',score:78},{name:'Denver',score:82,home:true}]},{id:'demo2',league:'NFL',name:'Kansas City vs Buffalo',status:'Q2 · 6:10',state:'in',teams:[{name:'Kansas City',score:10},{name:'Buffalo',score:14,home:true}]},{id:'demo3',league:'NHL',name:'New York vs Boston',status:'Final',state:'post',teams:[{name:'New York',score:2},{name:'Boston',score:3,home:true}]}].map(g=>({...g,source:'Demo',observedAt:null}));
