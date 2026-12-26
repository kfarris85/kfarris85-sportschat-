// ESPN soccer supplies individual match totals in roster.stats, with
// different ordering and fields for keepers and outfield players.
const columns=[
  ['totalGoals','Goals'],['goalAssists','Assists'],['totalShots','Shots'],
  ['shotsOnTarget','On target'],['saves','Saves'],['foulsCommitted','Fouls'],
  ['yellowCards','Yellow'],['redCards','Red']
];

function count(stats,key){
  const matches=stats.filter(s=>s?.name===key);
  if(matches.length!==1)return null;
  const raw=matches[0].value??matches[0].displayValue;
  const n=typeof raw==='string'&&/^\d+$/.test(raw)?Number(raw):raw;
  return Number.isSafeInteger(n)&&n>=0?n:null;
}

export function soccerPlayers(rosters){
  if(!Array.isArray(rosters))return [];
  const groups=[];
  for(const side of rosters){
    if(!Array.isArray(side?.roster)||!side.team?.id)continue;
    const rows=[],seen=new Set();
    for(const p of side.roster){
      const id=String(p?.athlete?.id??''), name=p?.athlete?.displayName;
      if(!id||seen.has(id)||typeof name!=='string'||!name||!Array.isArray(p.stats))continue;
      // Bench players can have an entire row of provider-supplied zeroes.
      if(count(p.stats,'appearances')!==1)continue;
      const values=columns.map(([key])=>String(count(p.stats,key)??'—'));
      if(values.every(v=>v==='—'))continue;
      rows.push({id,name,values});
      seen.add(id);
    }
    if(rows.length)groups.push({teamId:String(side.team.id),team:side.team.displayName||'Team',
      category:'Match statistics',labels:columns.map(([,label])=>label),rows});
  }
  return groups;
}
