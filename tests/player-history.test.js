import test from 'node:test';
import assert from 'node:assert/strict';
import {collectPlayerHistory} from '../src/player-history.js';
const games=[{id:'1',league:'NBA',state:'post',start:'2026-12-01T00:00:00Z'},{id:'2',league:'NBA',state:'post',start:'2026-12-02T00:00:00Z'},{id:'3',league:'NBA',state:'post',start:'2026-12-03T00:00:00Z'},{id:'4',league:'NBA',state:'in',start:'2026-12-04T00:00:00Z'}];
test('zero is eligible; failed requests and live games are not',async()=>{
 const r=await collectPlayerHistory(games,{playerId:'p',category:'stats',label:'PTS',threshold:10,loadDetail:async(_,id)=>{if(id==='3')throw Error('offline');return {players:[{category:'stats',labels:['PTS'],rows:[{id:'p',values:[id==='1'?'0':'12']}]}]}}});
 assert.equal(r.eligibleGames,2);assert.equal(r.hits,1);assert.equal(r.failed,1);assert.equal(r.requestedGames,3);assert.equal(r.coverageComplete,false);
});
test('missing player is excluded, not a zero',async()=>{
 const r=await collectPlayerHistory(games,{playerId:'p',category:'stats',label:'PTS',threshold:0,limit:1,loadDetail:async()=>({players:[]})});
 assert.equal(r.eligibleGames,0);assert.equal(r.hitRate,null);assert.equal(r.coverageComplete,false);
});
test('explicit DNP overrides placeholder zero',async()=>{
 const r=await collectPlayerHistory(games,{playerId:'p',category:'stats',label:'PTS',threshold:0,limit:1,loadDetail:async()=>({players:[{category:'stats',labels:['PTS'],dnp:['p'],rows:[{id:'p',values:['0']}]}]})});
 assert.equal(r.eligibleGames,0);
 assert.equal(r.logs[0].didNotPlay,true);
});
test('misaligned columns, duplicate labels, negatives and invalid counts are unknown',async()=>{
 for(const [labels,values] of [[['PTS','AST'],['10']],[['PTS','PTS'],['10','11']],[['PTS'],['-1']],[['PTS'],['1.2']],[['PTS'],['DNP']]]){
  const r=await collectPlayerHistory(games,{playerId:'p',category:'stats',label:'PTS',threshold:0,limit:1,loadDetail:async()=>({players:[{category:'stats',labels,rows:[{id:'p',values}]}]})});
  assert.equal(r.eligibleGames,0);
  assert.equal(r.logs[0].value,null);
 }
});
test('opposing team stats and DNP markers never count for the selected team',async()=>{
 const group=(teamId,rows,dnp=[])=>({teamId,rows,dnp,labels:['PTS'],category:'stats'});
 const player={id:'p',values:['18']};
 const request=players=>collectPlayerHistory(games,{teamId:'2',playerId:'p',label:'PTS',category:'stats',
   threshold:10,limit:1,loadDetail:async()=>({players})});
 const opponent=await request([group('1',[player]),group('2',[])]);
 assert.equal(opponent.eligibleGames,0);
 assert.equal(opponent.logs[0].value,null);
 const home=await request([group('1',[],['p']),group('2',[player])]);
 assert.equal(home.hits,1);
 assert.equal(home.logs[0].didNotPlay,false);
});

test('a non-final box score cannot supply a hit for a completed schedule entry',async()=>{
 const result=await collectPlayerHistory(games,{playerId:'p',label:'PTS',category:'stats',
  threshold:10,limit:1,loadDetail:async()=>({incomplete:true,players:[
   {category:'stats',labels:['PTS'],rows:[{id:'p',values:['18']}]}]})});
 assert.equal(result.eligibleGames,0);
 assert.equal(result.logs[0].value,null);
 assert.equal(result.coverageComplete,false);
 assert.equal(result.failed,0);
});

import {normalizeDetail} from '../src/data.js';
test('box score parsing distinguishes confirmed DNP, unknown participation and a real zero',async()=>{
 const read=async athlete=>collectPlayerHistory(games,{
  teamId:'2',playerId:'p',category:'stats',label:'PTS',threshold:0,limit:1,
  loadDetail:async()=>normalizeDetail({boxscore:{players:[{team:{id:'2'},statistics:[{
   name:'stats',labels:['PTS'],athletes:[{athlete:{id:'p'},stats:[0],...athlete}]
  }]}]}},'NBA')
 });
 for(const athlete of [{didNotPlay:'false'},{didNotPlay:1},{didNotPlay:null},{stats:[[0]]},{stats:[null]}]){
  const r=await read(athlete);
  assert.equal(r.logs[0].didNotPlay,false);
  assert.equal(r.eligibleGames,0);
  assert.equal(r.coverageComplete,false);
 }
 const absent=await read({didNotPlay:true});
 assert.equal(absent.logs[0].didNotPlay,true);
 assert.equal(absent.eligibleGames,0);
 assert.equal(absent.coverageComplete,true);
 for(const athlete of [{didNotPlay:false},{}]){
  const zero=await read(athlete);
  assert.equal(zero.eligibleGames,1);
  assert.equal(zero.logs[0].value,0);
 }
});
