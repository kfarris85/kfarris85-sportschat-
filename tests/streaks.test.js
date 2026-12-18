import test from 'node:test';
import assert from 'node:assert/strict';
import {summarizeStreak} from '../src/streaks.js';
const row=(id,value,extra={})=>({gameId:String(id),start:'2026-12-'+String(id).padStart(2,'0')+'T00:00:00Z',final:true,value,...extra});
test('sorts completed games, includes zero, excludes DNP and missing',()=>{
 const s=summarizeStreak([row(1,0),row(4,12),row(2,10),row(3,null),row(5,20,{didNotPlay:true}),row(6,99,{final:false})],10);
 assert.equal(s.eligibleGames,3);assert.equal(s.excluded,3);assert.equal(s.hits,2);assert.equal(s.current,2);assert.equal(s.hitRate,2/3);
});
test('empty sample is not a zero hit rate',()=>assert.equal(summarizeStreak([],10).hitRate,null));
test('duplicate IDs are rejected',()=>assert.throws(()=>summarizeStreak([row(1,2),row(1,3)],2)));
test('latest eligible miss ends streak',()=>assert.equal(summarizeStreak([row(1,12),row(2,0)],10).current,0));
