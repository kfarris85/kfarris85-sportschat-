import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeDirect,snapshotFeed,loadSlate,normalizeDetail,localDay} from '../src/data.js';
const at='2026-12-18T15:00:00Z',day=localDay(at);
const e={id:'123',date:at,status:{type:{state:'in',shortDetail:'Q2'}},competitions:[{competitors:[{team:{id:'a',displayName:'Away'},homeAway:'away',score:'0'},{team:{id:'b',displayName:'Home'},homeAway:'home',score:null}]}]};
const payload={events:[e]};const events=normalizeDirect(payload,'NBA',at);
const snap={schemaVersion:1,feeds:[{league:'NBA',ok:true,observedAt:at,events:events.map(g=>({...g,status:'in'}))}]};
const response=data=>({ok:true,json:async()=>data});
test('zero and missing score remain distinct',()=>{assert.equal(events[0].teams[0].score,0);assert.equal(events[0].teams[1].score,null)});
test('invalid provider records fail rather than render',()=>{assert.throws(()=>normalizeDirect({},'NBA',at));assert.throws(()=>normalizeDirect({events:[e,e]},'NBA',at));assert.throws(()=>normalizeDirect({events:[{...e,date:'oops'}]},'NBA',at))});
test('direct provider success and true empty slate do not fetch snapshot',async()=>{let calls=0;let f=await loadSlate(['NBA'],day,async()=>{calls++;return response({events:[]})});assert.equal(calls,1);assert.equal(f[0].unavailable,undefined);assert.deepEqual(f[0].events,[])});
test('provider failure uses labeled snapshot fallback',async()=>{const f=await loadSlate(['NBA'],day,async url=>url.includes('raw.githubusercontent')?response(snap):{ok:false,status:503});assert.equal(f[0].degraded,true);assert.equal(f[0].events[0].source,'ESPN snapshot');assert.equal(f[0].events[0].observedAt,at)});
test('malformed or wrong day snapshot cannot masquerade as empty schedule',async()=>{assert.equal(snapshotFeed(snap,'NBA','1999-01-01'),null);assert.equal(snapshotFeed({...snap,schemaVersion:2},'NBA',day),null);const f=await loadSlate(['NBA'],day,async()=>{throw Error('offline')});assert.equal(f[0].unavailable,true)});
test('fallback request is shared across failed leagues',async()=>{let snapshots=0;await loadSlate(['NBA','NFL'],day,async url=>{if(url.includes('raw.githubusercontent')){snapshots++;return response(snap)}return {ok:false,status:503}});assert.equal(snapshots,1)});
test('details include real rows and exclude DNP',()=>{const d=normalizeDetail({boxscore:{teams:[{team:{displayName:'Home'},statistics:[{label:'Shots',displayValue:'10'}]}],players:[{team:{displayName:'Home'},statistics:[{labels:['PTS'],athletes:[{athlete:{id:'1',displayName:'Starter'},stats:['10']},{athlete:{id:'2',displayName:'Reserve'},didNotPlay:true,stats:['0']}]}]}]}});assert.equal(d.stats[0].rows[0].value,'10');assert.equal(d.players[0].rows.length,1);assert.throws(()=>normalizeDetail({}))});

import {reconcile,nbaSchedule} from '../src/data.js';
test('Eastern date respects winter and daylight time',()=>{
 assert.equal(localDay('2026-12-20T04:30Z'),'2026-12-19');
 assert.equal(localDay('2026-07-20T04:30Z'),'2026-07-20');
});
test('older fallback cannot roll scores back or relabel them fresh',()=>{
 const prior={events,observedAt:at};
 const retained=reconcile({events:[],degraded:true,observedAt:'2026-12-17T10:00Z'},prior);
 assert.equal(retained.events[0].observedAt,at);
 assert.equal(retained.events[0].degraded,true);
 assert.equal(reconcile(prior,retained).degraded,false);
});
test('schedule uses season ending year and excludes later or incomplete games',async()=>{
 const game={id:'1',date:at,seasonType:{type:2},competitions:[{competitors:[{team:{id:'2'}}],status:{type:{completed:true,state:'post'}}}]};
 const games=await nbaSchedule('2',day,async url=>{
  assert.match(url,/season=2027&seasontype=2/);
  return response({team:{id:"2"},events:[game,{...game,id:'4',date:'2026-12-17T17:00'},{...game,id:'2',date:'2026-12-22T12:00Z'},{...game,id:'3',competitions:[]}]});
 });
 assert.deepEqual(games.map(g=>g.id),['1']);
});

import {stale} from '../src/data.js';
test('response time survives reassembly and governs stale status',()=>{
 const responseAt='2026-12-18T14:50:00Z';
 const f=snapshotFeed({...snap,generatedAt:at,feeds:[{...snap.feeds[0],responseAt}]},'NBA',day);
 assert.equal(f.events[0].responseAt,responseAt);
 assert.equal(f.events[0].generatedAt,at);
 assert.equal(stale(f.events[0],Date.parse(at)),true);
 assert.equal(stale({...f.events[0],state:'pre'},Date.parse(at)),false);
 assert.equal(stale({state:'in',observedAt:at},Date.parse(at)+120000),true);
});
test('only a dated, matching snapshot can establish an empty slate',()=>{
 const empty={...snap.feeds[0],day,events:[]};
 assert.deepEqual(snapshotFeed({...snap,feeds:[empty]},'NBA',day).events,[]);
 for(const date of [undefined,'1999-12-31']){
   assert.equal(snapshotFeed({...snap,feeds:[{...empty,day:date}]},'NBA',day),null);
 }
 const other={...snap.feeds[0],day:'1999-12-31'};
 assert.equal(snapshotFeed({...snap,feeds:[other]},'NBA',day),null);
 assert.equal(snapshotFeed({...snap,feeds:[other]},'NBA',other.day),null);
});
test('fresh assembly cannot overwrite a newer score with an older HTTP response',()=>{
 const fallback=snapshotFeed({...snap,feeds:[{...snap.feeds[0],day,responseAt:'2026-12-18T14:52Z'}]},'NBA',day);
 const prior={observedAt:'2026-12-18T14:56Z',events,source:'ESPN direct'};
 assert.equal(reconcile(fallback,prior).source,prior.source);
});
test('team history rejects a different schedule and skips playoffs or unrelated games',async()=>{
 const competition={status:{type:{state:'post',completed:true}},competitors:[{team:{id:'2'}}]};
 const game={id:'88',date:at,seasonType:{type:2},competitions:[competition]};
 const read=id=>nbaSchedule('2',day,async()=>response({team:{id},events:[
   game,{...game,id:'89',seasonType:{type:3}},
   {...game,id:'90',competitions:[{...competition,competitors:[{team:{id:'3'}}]}]}
 ]}));
 await assert.rejects(read('3'),/Schedule unavailable/);
 assert.deepEqual((await read('2')).map(g=>g.id),['88']);
});
import {displayGame} from '../src/data.js';
test('suspended direct scores lose live status on read without changing provenance',()=>{
 const original={state:'in',observedAt:at,source:'ESPN direct',degraded:false};
 const now=Date.parse(at);
 assert.equal(displayGame(original,now+119999),original);
 assert.deepEqual(displayGame(original,now+120000),{...original,degraded:true});
 assert.equal(original.degraded,false);
 assert.equal(displayGame({...original,state:'pre'},now+120000).degraded,false);
 assert.equal(displayGame(null),null);
});

test('schedule changes override generic provider states on both paths',()=>{
 for(const [name,label] of [['STATUS_POSTPONED','Postponed'],['STATUS_CANCELLED','Canceled'],['STATUS_DELAYED','Delayed'],['STATUS_SUSPENDED','Suspended']]){
  const [direct]=normalizeDirect({events:[{...e,status:{type:{name,state:'post'}}}]},'NBA',at);
  const feed=snapshotFeed({...snap,feeds:[{...snap.feeds[0],events:[{...events[0],status:'unknown',statusName:name}]}]},'NBA',day);
  for(const g of [direct,feed.events[0]]){
   assert.equal(g.state,'interrupted');
   assert.equal(g.status,label);
  }
 }
});
test('snapshot preserves overtime text but remains delayed, matching IDs despite abbreviation changes',()=>{
 const game={...events[0],status:'in',statusDetail:'2OT 0:24',teams:events[0].teams.map(t=>({...t,abbr:'XYZ'}))};
 const feed=snapshotFeed({...snap,feeds:[{...snap.feeds[0],events:[game]}]},'NBA',day);
 assert.equal(feed.events[0].status,'2OT 0:24');
 assert.equal(feed.degraded,true);
 assert.deepEqual(feed.events[0].teams.map(t=>t.id),['a','b']);
});
test('cached direct game loses live status and cannot replace newer scores',async()=>{
 const date=new Date(Date.now()-150000).toUTCString();
 const [feed]=await loadSlate(['NBA'],day,async()=>({...response(payload),headers:new Headers({date})}));
 assert.equal(feed.responseAt,new Date(date).toISOString());
 assert.equal(displayGame(feed.events[0]).degraded,true);
 const prior={...feed,responseAt:feed.observedAt,events:[]};
 assert.deepEqual(reconcile(feed,prior).events,[]);
});
test('invalid clock skew or expired HTTP Date triggers fallback, hidden Date stays unknown',async()=>{
 for(const delta of [120000,-1900000]){
  const date=new Date(Date.now()+delta).toUTCString();
  const [feed]=await loadSlate(['NBA'],day,async url=>url.includes('scoreboard')?
   {...response(payload),headers:new Headers({date})}:response(snap));
  assert.equal(feed.source,'ESPN snapshot');
 }
 const [direct]=await loadSlate(['NBA'],day,async()=>response(payload));
 assert.equal(direct.responseAt,null);
});
test('empty team tables do not mask unavailable statistics',()=>{
 assert.deepEqual(normalizeDetail({boxscore:{teams:[{statistics:[]}] }},'MLB').stats,[]);
});

import {loadDetail,acceptDetail,detailTime} from '../src/data.js';
test('box scores preserve exposed HTTP dates and reject regressions',async()=>{
 const now=Date.now();
 const read=ms=>loadDetail('NBA','123',async()=>({
  ...response({boxscore:{}}),headers:new Headers(ms==null?{}:{date:new Date(ms).toUTCString()})
 }));
 const cached=await read(now-240000);
 assert.equal(detailTime(cached),Math.floor((now-240000)/1000)*1000);
 assert.equal(stale({...cached,state:'in'}),true);
 const hidden=await read(null);
 assert.equal(hidden.responseAt,null);
 assert.equal(detailTime(hidden),Date.parse(hidden.observedAt));
 assert.throws(()=>acceptDetail(cached,hidden),/Older/);
 assert.equal(acceptDetail(cached,cached),cached);
 assert.equal(acceptDetail(hidden,cached),hidden);
 await assert.rejects(read(now+120000),/Future/);
});

import {displayState} from '../src/data.js';
test('unconfirmed games do not imply live play or a final result',()=>{
 const game={state:'pre',start:at,observedAt:at,degraded:true};
 const now=Date.parse(at);
 assert.equal(displayState(game,now-1),'pre');
 assert.equal(displayState(game,now),'unconfirmed');
 assert.equal(displayState({...game,degraded:false},now),'pre');
 assert.equal(displayState({...game,state:'in'},now),'unconfirmed');
 for(const state of ['post','interrupted'])assert.equal(displayState({...game,state},now),state);
 assert.equal(game.state,'pre');
 assert.equal(displayState(displayGame({...game,degraded:false},now+1800000),now+1800000),'unconfirmed');
});

test('wrong-day direct scores cannot erase games or claim an empty day',async()=>{
 const other={...e,id:'456',date:'2026-12-19T05:00:00Z'};
 const read=async fallback=>(await loadSlate(['NBA'],day,async url=>
  url.includes('scoreboard')?response({events:[other]}):fallback))[0];
 const covered=await read(response(snap));
 assert.equal(covered.degraded,true);
 assert.equal(covered.events[0].observedAt,at);
 const missing=await read({ok:false,status:503});
 assert.equal(missing.unavailable,true);
 const retained=reconcile(missing,{league:'NBA',observedAt:at,events});
 assert.equal(retained.events[0].id,e.id);
 assert.equal(retained.events[0].degraded,true);
});

test('mixed dates keep only games on the selected Eastern day across DST',async()=>{
 for(const [selected,inside,outside] of [
  ['2026-03-08','2026-03-09T03:59:59Z','2026-03-09T04:00:00Z'],
  ['2026-11-01','2026-11-02T04:59:59Z','2026-11-02T05:00:00Z']
 ]){
  const [feed]=await loadSlate(['NBA'],selected,async()=>response({events:[
   {...e,date:inside},{...e,id:'456',date:outside}
  ]}));
  assert.deepEqual(feed.events.map(g=>g.id),[e.id]);
  assert.equal(feed.degraded,false);
 }
});

test('summary event identity must match the game requested when supplied',async()=>{
 const read=id=>loadDetail('NBA','123',async()=>response({header:{id},boxscore:{}}));
 await assert.rejects(read('456'),/different game/);
 await read(123);
 await read('123');
});

test('summary status distinguishes interrupted, unfinished and final reports',async()=>{
 const read=type=>loadDetail('NBA','123',async()=>response({header:{id:'123',competitions:[{status:{type}}]}}));
 for(const type of [undefined,{}, {state:'post'}, {completed:true}, {state:'post',completed:'false'}, {state:'in'},{state:'pre'},{completed:false},{state:'post',completed:true,name:'STATUS_POSTPONED'}])
  assert.equal((await read(type)).incomplete,true);
 assert.equal((await read({state:'post',completed:true})).incomplete,false);
});

test('alternative NBA snapshots preserve source and require isolated IDs',()=>{
 const source='BALLDONTLIE';
 const event={...snap.feeds[0].events[0],source,id:'bdl:123',
   teams:events[0].teams.map((team,i)=>({...team,id:'bdl:'+(i+1)}))};
 const read=(game,provider=source)=>snapshotFeed({schemaVersion:1,feeds:[{
  ...snap.feeds[0],day,source:provider,events:[game]}]},'NBA',day);
 const result=read(event);
 assert.equal(result.source,'BALLDONTLIE snapshot');
 assert.equal(result.events[0].source,result.source);
 assert.equal(result.events[0].id,'bdl:123');
 assert.equal(result.degraded,true);
 assert.equal(read({...event,id:'123'}),null);
 assert.equal(read({...event,teams:events[0].teams}),null);
 assert.equal(read({...event,source:'ESPN'}),null);
 assert.equal(read(event,'ESPN'),null);
 assert.equal(read(event,'unknown'),null);
});

test('scores require absolute timestamps regardless of the device time zone',()=>{
 const feed=snap.feeds[0];
 for(const invalid of ['2026-12-18T15:00:00','2026-12-18','2026-02-30T14:00Z','1']){
  assert.throws(()=>normalizeDirect({events:[{...e,date:invalid}]},'NBA',at));
  for(const field of ['observedAt','responseAt']){
   assert.equal(snapshotFeed({...snap,feeds:[{...feed,[field]:invalid}]},'NBA',day),null);
  }
  assert.equal(snapshotFeed({...snap,feeds:[{...feed,events:[{...feed.events[0],start:invalid}]}]},'NBA',day),null);
 }
 const offset='2026-12-18T10:00-05:00';
 const result=snapshotFeed({...snap,generatedAt:'2026-12-18T15:03',feeds:[{...feed,observedAt:offset}]},'NBA',day);
 assert.equal(result.events[0].observedAt,offset);
 assert.equal(result.events[0].generatedAt,null);
});

test('one fallback request recovers only yesterday’s active games outside today’s slate',async()=>{
 let requests=0;
 const fetcher=async url=>{
  if(!url.includes('raw.githubusercontent.com'))throw Error('offline');
  requests++;
  return response({...snap,feeds:[{...snap.feeds[0],day}]});
 };
 const [nba,nfl]=await loadSlate(['NBA','NFL'],'2026-12-19',fetcher,day);
 assert.equal(requests,1);
 assert.equal(nba.unavailable,true);
 assert.deepEqual(nba.events,[]);
 assert.equal(nba.overnight.observedAt,at);
 assert.equal(nba.overnight.degraded,true);
 assert.equal(nfl.overnight,undefined);
 const [later]=await loadSlate(['NBA'],'2026-12-20',fetcher,'2026-12-19');
 assert.equal(later.overnight,undefined);
});

test('duplicate league reports fail in either order without losing other leagues or prior scores',async()=>{
 const nba={...snap.feeds[0],day};
 const nfl={league:'NFL',ok:true,day,observedAt:at,events:[]};
 const previous=snapshotFeed(snap,'NBA',day);
 for(const other of [{...nba,events:[]},{...nba,ok:false},{...nba,day:'2026-12-17'}]){
  for(const feeds of [[nba,other,nfl],[other,nba,nfl]]){
   const offline=async url=>{
    if(url.includes('raw.githubusercontent.com'))return response({...snap,feeds});
    throw Error('offline');
   };
   const [missing,available]=await loadSlate(['NBA','NFL'],day,offline);
   assert.equal(missing.unavailable,true);
   assert.equal(available.source,'ESPN snapshot');
   const retained=reconcile(missing,previous);
   assert.equal(retained.observedAt,at);
   assert.equal(retained.events[0].degraded,true);
   const [next]=await loadSlate(['NBA'],'2026-12-19',offline,day);
   assert.equal(next.overnight,undefined);
  }
 }
});

test('stale live responses use only a newer snapshot covering the same games and teams',async()=>{
 const date=new Date(Date.now()-240000).toUTCString();
 const observedAt=new Date(Date.now()-30000).toISOString();
 const game=snap.feeds[0].events[0];
 const read=async overrides=>{
  const [feed]=await loadSlate(['NBA'],day,async url=>{
   if(url.includes('scoreboard'))return {...response(payload),headers:new Headers({date})};
   if(!overrides)throw Error('offline');
   return response({...snap,feeds:[{...snap.feeds[0],day,observedAt,responseAt:observedAt,...overrides}]});
  });
  return feed;
 };
 const newer=await read({});
 assert.equal(newer.source,'ESPN snapshot');
 assert.equal(newer.degraded,true);
 assert.equal(newer.responseAt,observedAt);
 for(const invalid of [null,{responseAt:null},{responseAt:new Date(date).toISOString()},
   {events:[]},{events:[{...game,id:'999'}]},{events:[{...game,status:'pre'}]},
   {events:[{...game,teams:game.teams.map(t=>({...t,score:null}))}]},
   {events:[{...game,teams:game.teams.map(t=>({...t,id:t.id+'x'}))}]}]){
  const direct=await read(invalid);
  assert.equal(direct.source,'ESPN direct');
  assert.equal(displayGame(direct.events[0]).degraded,true);
 }
});

test('blank scores stay missing and malformed direct scores never become points',()=>{
 const read=score=>{
  const game=structuredClone(e);
  game.competitions[0].competitors[0].score=score;
  return normalizeDirect({events:[game]},'NBA',at)[0].teams[0].score;
 };
 assert.equal(read('  '),null);
 assert.equal(read(' 0 '),0);
 for(const bad of ['0x10','1e2',-1,1.5,Number.MAX_SAFE_INTEGER+1,true,[],{}])
  assert.throws(()=>read(bad),/Malformed/);
});

test('invalid sides and IDs cannot identify a matchup',()=>{
 for(const field of [{homeAway:'neutral'},{homeAway:null},{team:{id:[],displayName:'A'}},
    {team:{id:'bdl:123',displayName:'A'}},{team:{id:' ',displayName:'A'}}]){
  const game=structuredClone(e);
  Object.assign(game.competitions[0].competitors[0],field);
  assert.throws(()=>normalizeDirect({events:[game]},'NBA',at),/Malformed/);
 }
 const broken=structuredClone(snap);
 broken.feeds[0].events[0].teams[0].score=1.5;
 assert.equal(snapshotFeed(broken,'NBA',day),null);
});

test('final NBA summaries need a scalar event identity before use in history',async()=>{
 const read=id=>loadDetail('NBA','123',async()=>response({header:{id,competitions:[
  {status:{type:{state:'post',completed:true}}}
 ]}}));
 for(const id of [undefined,null,['123'],['123',null],{}])
  await assert.rejects(read(id),/event ID/);
 for(const id of ['123',123])assert.equal((await read(id)).incomplete,false);
});
