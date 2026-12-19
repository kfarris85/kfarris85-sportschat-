import test from 'node:test';
import assert from 'node:assert/strict';
import {loadSlate,localDay} from '../src/data.js';

test('failed direct feeds share one snapshot and preserve its retrieval time', async () => {
 const start='2026-12-19T18:00:00Z', observedAt='2026-12-19T17:00:00Z';
 const teams=[{id:'1',name:'A',home:true,score:1},{id:'2',name:'B',home:false,score:0}];
 let reads=0;
 const fetcher=async url=>{
  if(!url.includes('raw.githubusercontent.com')) return {ok:false,status:503};
  reads++;
  return {ok:true,json:async()=>({schemaVersion:1,feeds:[{league:'NBA',ok:true,observedAt,events:[{id:'123',league:'NBA',start,status:'in',teams}]}]})};
 };
 const [nba,nhl]=await loadSlate(['NBA','NHL'],localDay(start),fetcher);
 assert.equal(reads,1);
 assert.equal(nba.degraded,true);
 assert.equal(nba.observedAt,observedAt);
 assert.equal(nba.events[0].observedAt,observedAt);
 assert.equal(nhl.unavailable,true);
 assert.deepEqual(nhl.events,[]);
});
