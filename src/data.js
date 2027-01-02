import {soccerPlayers} from './soccer.js?v=0.3.24';
export const leagues={NFL:'football/nfl',NCAAF:'football/college-football',NBA:'basketball/nba',NCAAB:'basketball/mens-college-basketball',MLB:'baseball/mlb',NHL:'hockey/nhl',EPL:'soccer/eng.1',MLS:'soccer/usa.1'};
const provider='https://site.api.espn.com/apis/site/v2/sports/';
const snapshotUrl='https://raw.githubusercontent.com/kfarris85/kfarris85-sportschat-data-/main/snapshots/latest.json';
const calendar=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'});
export const localDay=(value=new Date())=>Number.isFinite(+new Date(value))?calendar.format(new Date(value)):null;
function sourceTime(game){
 return Math.min(Date.parse(game.observedAt),Date.parse(game.responseAt||game.observedAt));
}
export function expiresAt(game){
 return sourceTime(game)+(game.state==='in'?120000:1800000);
}
export function stale(game,now=Date.now()){
 const stamp=sourceTime(game);
 return !Number.isFinite(stamp)||stamp>now+60000||now>=expiresAt(game);
}
// Evaluate on read so a suspended tab cannot keep a stale live badge
// while a new request is pending. Never rewrite the observation time.
export function displayGame(game,now=Date.now()){
 return game&&game.observedAt&&!game.degraded&&stale(game,now)
   ?{...game,degraded:true}:game;
}
// Keep the provider state intact for refresh and detail logic. A missed
// scheduled start is not evidence that play began or ended.
export function displayState(game,now=Date.now()){
 if(game.degraded&&(game.state==='in'||(game.state==='pre'&&Date.parse(game.start)<=now)))
   return 'unconfirmed';
 return game.state;
}
export function reconcile(feed,prior){
 const older=feed.responseAt&&Date.parse(feed.responseAt)+1000<Date.parse(prior?.responseAt||prior?.observedAt);
 const retain=prior&&!prior.unavailable&&(feed.unavailable||older||
   (feed.degraded&&Date.parse(feed.responseAt||feed.observedAt)<=Date.parse(prior.responseAt||prior.observedAt)));
 const chosen=retain?prior:feed;
 const degraded=Boolean(retain||feed.degraded);
 return {...chosen,error:feed.error,degraded,events:chosen.events.map(game=>({...game,degraded}))};
}
// A zone-less time would be interpreted in the viewer's device time zone.
function validTime(t){
 if(typeof t!=='string'||!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})$/i.test(t))return false;
 if(!Number.isFinite(Date.parse(t)))return false;
 // Date.parse silently rolls some impossible calendar dates into the next month.
 const date=t.slice(0,10);
 return new Date(date+'T00:00:00Z').toISOString().startsWith(date);
}
function numberScore(value){
 if(typeof value==='string'){
  value=value.trim();
  if(!value)return null;
  return /^\d+$/.test(value)?Number(value):NaN;
 }
 return value??null;
}
function directId(value){
 const id=typeof value==='string'?value.trim():Number.isSafeInteger(value)?String(value):'';
 return id.startsWith('bdl:')?'':id;
}
const text=(v,otherwise='')=>typeof v==='string'?v:otherwise;
const stateOf=s=>['pre','in','post'].includes(s)?s:'unknown';
const stateLabel=s=>({pre:'Upcoming',in:'Live',post:'Final'})[s]||'Unknown';
const interruptions=[
 [/POSTPON|\bPPD\b/i,'Postponed'],[/CANCEL/i,'Canceled'],[/SUSPEND/i,'Suspended'],
 [/DELAY/i,'Delayed'],[/ABANDON/i,'Abandoned'],[/INTERRUPT/i,'Interrupted']
];
function gameStatus(raw,name,detail){
 const reason=interruptions.find(([pattern])=>pattern.test(text(name)+' '+text(detail)));
 if(reason)return {state:'interrupted',status:reason[1]};
 const state=stateOf(raw);
 return {state,status:text(detail)||stateLabel(state)};
}
function validTeams(teams){return Array.isArray(teams)&&teams.length===2&&teams.filter(t=>t?.home===true).length===1&&teams.every(t=>t&&typeof t.home==='boolean'&&typeof t.id==='string'&&t.id.trim()&&typeof t.name==='string'&&t.name.trim()&&(t.score===null||(Number.isSafeInteger(t.score)&&t.score>=0)))&&teams[0].id!==teams[1].id}
export function normalizeDirect(payload,league,observedAt){
 if(!Array.isArray(payload?.events))throw Error('Malformed scoreboard');
 const seen=new Set();
 return payload.events.map(e=>{
  const c=e.competitions?.[0], st=e.status?.type??c?.status?.type??{}, id=directId(e.id);
  const teams=c?.competitors?.map(t=>({id:directId(t.team?.id),
    name:text(t.team?.shortDisplayName).trim()||text(t.team?.displayName).trim(),
    score:numberScore(t.score),home:t.homeAway==='home'?true:t.homeAway==='away'?false:null,record:text(t.records?.[0]?.summary),abbr:text(t.team?.abbreviation)}));
  if(!id||seen.has(id)||!validTime(e.date)||!validTeams(teams))throw Error('Malformed game record');
  seen.add(id);
  return {id,league,start:e.date,source:'ESPN direct',observedAt,...gameStatus(st.state,st.name,st.shortDetail),teams,venue:text(c.venue?.fullName),broadcast:c.broadcasts?.flatMap(b=>b.names??[]).join(', ')||''};
 });
}
export function snapshotFeed(payload,league,day){
 if(payload?.schemaVersion!==1||!Array.isArray(payload.feeds))return null;
 // The snapshot contract allows one report per league. Never select by array order.
 const matches=payload.feeds.filter(feed=>feed?.league===league);
 if(matches.length!==1||matches[0].ok!==true)return null;
 const [f]=matches;
 if(!validTime(f.observedAt)||Date.parse(f.observedAt)>Date.now()+60000||!Array.isArray(f.events))return null;
 const alternative=f.source==='BALLDONTLIE';
 if(alternative?(league!=='NBA'||f.day!==day):(f.source!=null&&f.source!=='ESPN'))return null;
 const source=alternative?'BALLDONTLIE snapshot':'ESPN snapshot';
 if(f.day!==undefined&&f.day!==day)return null;
 if(f.responseAt!=null&&(!validTime(f.responseAt)||Date.parse(f.responseAt)>Date.parse(f.observedAt)+60000))return null;
 const seen=new Set(), events=[];
 for(const e of f.events){
  if(!e||e.league!==league||typeof e.id!=='string'||!e.id||seen.has(e.id)||!validTime(e.start)||!validTeams(e.teams)) return null;
  const ids=[e.id,...e.teams.map(t=>t.id)];
  if(alternative){
   if(e.source!==f.source||!ids.every(id=>/^bdl:[1-9]\d*$/.test(id)))return null;
  }else if(ids.some(id=>id.startsWith('bdl:'))||
    (e.source!=null&&!['ESPN','ESPN direct','ESPN snapshot'].includes(e.source)))return null;
  seen.add(e.id);
  if(localDay(e.start)!==day){if(f.day!==undefined)return null;continue;}
  events.push({...e,...gameStatus(e.status,e.statusName,e.statusDetail),source,observedAt:f.observedAt,responseAt:f.responseAt??null,generatedAt:validTime(payload.generatedAt)?payload.generatedAt:null});
 }
 // Legacy snapshots with no matching games cannot establish a confirmed empty day.
 if(!events.length&&f.day!==day)return null;
 return {league,events,responseAt:f.responseAt??null,observedAt:f.observedAt,source,degraded:true};
}
async function request(url,fetcher,ms=10000){const r=await fetcher(url,{cache:'no-store',signal:AbortSignal.timeout(ms)});if(!r.ok)throw Error('HTTP '+r.status);return r}
async function json(...args){return (await request(...args)).json()}
function coversSlate(candidate,events,stamp){
 if(candidate?.source!=='ESPN snapshot'||!candidate.responseAt||
    Math.min(Date.parse(candidate.responseAt),Date.parse(candidate.observedAt))<=stamp)return false;
 const byId=new Map(candidate.events.map(g=>[g.id,g]));
 return events.every(game=>{
   const next=byId.get(game.id);
   if(!next||game.state==='post'&&next.state!=='post'||
      game.state==='in'&&!['in','post','interrupted'].includes(next.state))return false;
   return game.teams.every(t=>next.teams.some(n=>n.id===t.id&&n.home===t.home&&
     (t.score===null||n.score!==null)));
 });
}
export async function loadLeague(league,day,{fetcher=fetch,snapshot=()=>Promise.resolve(null)}={}){
 if(!Object.hasOwn(leagues,league)||!/^\d{4}-\d{2}-\d{2}$/.test(day))throw Error('Invalid league or date');
 try{
  const url=provider+leagues[league]+'/scoreboard?dates='+day.replaceAll('-','')+(league==='NCAAF'?'&groups=80&limit=400':league==='NCAAB'?'&groups=50&limit=400':'');
  const response=await request(url,fetcher);
  const payload=await response.json();
  const observedAt=new Date().toISOString();
  // Cross-origin servers may not expose Date. Never manufacture an origin time.
  const stamp=Date.parse(response.headers?.get?.('date'));
  if(stamp>Date.now()+60000||stamp<Date.now()-1800000)throw Error('Outdated or future scoreboard');
  const responseAt=Number.isFinite(stamp)?new Date(stamp).toISOString():null;
  const games=normalizeDirect(payload,league,observedAt);
  const events=games.filter(g=>localDay(g.start)===day).map(g=>({...g,responseAt}));
  if(games.length&&!events.length)throw Error('No games match requested Eastern date');
  if(responseAt&&events.some(g=>g.state==='in'&&stale(g))){
   // A failed secondary lookup must never discard the direct report.
   const candidate=await snapshot().then(data=>snapshotFeed(data,league,day)).catch(()=>null);
   if(coversSlate(candidate,events,stamp))return candidate;
  }
  return {league,events,responseAt,source:'ESPN direct',observedAt,degraded:false};
 }catch(error){
  const fallback=snapshotFeed(await snapshot().catch(()=>null),league,day);
  if(fallback)return {...fallback,error:String(error.message)};
  throw error;
 }
}
export async function loadSlate(keys,day,fetcher=fetch,priorDay=null){
 let pending;
 const snapshot=()=>pending??=json(snapshotUrl,fetcher,5000);
 const result=await Promise.allSettled(keys.map(league=>loadLeague(league,day,{fetcher,snapshot})));
 // Reuse the same fallback request. Yesterday never counts toward today's availability.
 const payload=priorDay&&pending?await pending.catch(()=>null):null;
 return result.map((r,i)=>{
   if(r.status==='fulfilled')return r.value;
   const league=keys[i];
   const missing={league,events:[],error:String(r.reason?.message??r.reason),unavailable:true};
   if(Array.isArray(payload?.feeds)&&payload.feeds.some(f=>f?.league===league&&f.day===priorDay)){
     const prior=snapshotFeed(payload,league,priorDay);
     if(prior?.events.some(g=>g.state==='in'))missing.overnight=prior;
   }
   return missing;
 });
}
export function normalizeDetail(d,league){
 if(!d||typeof d!=='object'||(!d.header&&!d.boxscore&&!d.gameInfo))throw Error('Malformed game details');
 const stats=(d.boxscore?.teams??[]).map(t=>({name:text(t.team?.displayName,'Team'),rows:(t.statistics??[]).filter(s=>s.displayValue!=null).map(s=>({label:text(s.label)||text(s.name),value:String(s.displayValue)}))}));
 const players=(d.boxscore?.players??[]).flatMap(t=>(t.statistics??[]).map(group=>{
   const athletes=Array.isArray(group.athletes)?group.athletes:[];
   // Unrecognized participation flags cannot confirm a DNP or an appearance.
   const rows=athletes.filter(a=>a&&(a.didNotPlay===false||a.didNotPlay===undefined)&&
     Array.isArray(a.stats)&&a.stats.length).map(a=>({
       id:String(a.athlete?.id??''),name:text(a.athlete?.displayName,'Player'),
       values:a.stats.map(v=>typeof v==='string'||Number.isFinite(v)?String(v):'—')
     }));
   const dnp=athletes.filter(a=>a?.didNotPlay===true&&a.athlete?.id!=null)
     .map(a=>String(a.athlete.id));
   return {teamId:String(t.team?.id??''),team:text(t.team?.displayName,'Team'),
     category:text(group.name),labels:Array.isArray(group.labels)?group.labels:[],dnp,rows};
 }));
 if((league==='EPL'||league==='MLS')&&!players.some(group=>group.rows.length))players.push(...soccerPlayers(d.rosters));
 return {venue:text(d.gameInfo?.venue?.fullName),stats:stats.filter(t=>t.rows.length),players,observedAt:new Date().toISOString()};
}
export async function loadDetail(league,id,fetcher=fetch){
 if(!Object.hasOwn(leagues,league)||!/^\d+$/.test(id))throw Error('Invalid event');
 const response=await request(provider+leagues[league]+'/summary?event='+encodeURIComponent(id),fetcher);
 const payload=await response.json();
 const header=payload?.header;
 if(header?.id!=null&&typeof header.id!=="string"&&!Number.isSafeInteger(header.id))throw Error("Invalid summary event ID");
 if(header?.id!=null&&String(header.id)!==String(id))throw Error('Summary belongs to a different game');
 const detail=normalizeDetail(payload,league);
 // The schedule can be final before the summary cache catches up.
 const status=header?.competitions?.[0]?.status?.type;
 const incomplete=status?.completed!==true||status?.state!=='post'||
   gameStatus(status?.state,status?.name,status?.shortDetail).state==='interrupted';
 if(league==='NBA'&&!incomplete&&header?.id==null)throw Error('Missing final NBA event ID');
 const stamp=Date.parse(response.headers?.get?.('date'));
 if(stamp>Date.now()+60000)throw Error('Future box score timestamp');
 return {...detail,incomplete,responseAt:Number.isFinite(stamp)?new Date(stamp).toISOString():null};
}

export function detailTime(detail){
 const observed=Date.parse(detail.observedAt);
 return Math.min(observed,Date.parse(detail.responseAt||detail.observedAt));
}

export function acceptDetail(next,previous){
 // HTTP dates are precise to seconds. A repeated cached response keeps its origin.
 if(previous&&next.responseAt&&detailTime(next)+1000<detailTime(previous))
   throw Error('Older box score');
 return next;
}
export const demo=[{id:'demo1',league:'NBA',name:'Los Angeles vs Denver',status:'Q3 · 7:42',state:'in',teams:[{name:'Los Angeles',score:78},{name:'Denver',score:82,home:true}]},{id:'demo2',league:'NFL',name:'Kansas City vs Buffalo',status:'Q2 · 6:10',state:'in',teams:[{name:'Kansas City',score:10},{name:'Buffalo',score:14,home:true}]},{id:'demo3',league:'NHL',name:'New York vs Boston',status:'Final',state:'post',teams:[{name:'New York',score:2},{name:'Boston',score:3,home:true}]}].map(g=>({...g,source:'Demo',observedAt:null}));

export async function nbaSchedule(teamId,day,fetcher=fetch){
 if(!/^\d+$/.test(teamId))throw Error('Missing team');
 const season=Number(day.slice(0,4))+Number(Number(day.slice(5,7))>=7);
 const url=provider+'basketball/nba/teams/'+teamId+'/schedule?season='+season+'&seasontype=2';
 const data=await json(url,fetcher);
 if(!Array.isArray(data?.events)||String(data.team?.id)!==teamId)throw Error('Schedule unavailable');
 return data.events.filter(e=>e?.seasonType?.type===2 &&
   e.competitions?.[0]?.status?.type?.completed===true &&
   e.competitions[0].status.type.state==='post' &&
   !interruptions.some(([pattern])=>pattern.test(text(e.competitions[0].status.type.name)+' '+text(e.competitions[0].status.type.shortDetail))) &&
   e.competitions[0].competitors?.some(t=>String(t.team?.id)===teamId) &&
   /^\d+$/.test(e.id)&&validTime(e.date)&&localDay(e.date)<=day)
   .map(e=>({id:String(e.id),start:e.date,state:'post',league:'NBA',name:e.shortName}));
}
