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
