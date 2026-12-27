import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeDetail} from '../src/data.js';
const stat=(name,value)=>({name,value});
const player=(id,appearances,...stats)=>({athlete:{id,displayName:'Player '+id},
  stats:[...stats,stat('appearances',appearances)]});
const match=(...roster)=>({boxscore:{},rosters:[{team:{id:'7',displayName:'Side'},roster}]});

test('EPL match stats align by key and preserve zero and missing values',()=>{
 const d=match(player(1,1,stat('saves',3),stat('totalGoals',0)),
   player(2,'1',stat('totalShots',2),stat('shotsOnTarget',1)));
 const [g]=normalizeDetail(d,'EPL').players;
 assert.deepEqual(normalizeDetail(d,'MLS').players,[g]);
 assert.deepEqual(g.rows[0].values,['0','—','—','—','3','—','—','—']);
 assert.deepEqual(g.rows[1].values.slice(2,5),['2','1','—']);
 assert.equal(normalizeDetail(d,'NBA').players.length,0);
});
test('exclude bench, unknown appearances and duplicate players, suppress ambiguous counts',()=>{
 const line=player(3,1,stat('totalGoals',1),stat('totalGoals',2),stat('goalAssists',0),stat('saves',-1));
 const [group]=normalizeDetail(match(player(1,0,stat('totalGoals',0)),player(2,null,stat('totalGoals',0)),line,line),'EPL').players;
 assert.deepEqual(group.rows.map(p=>p.id),['3']);
 assert.deepEqual(group.rows[0].values.slice(0,5),['—','0','—','—','—']);
});
