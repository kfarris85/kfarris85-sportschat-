import { summarizeStreak } from './streaks.js?v=0.3.21';
// Bounded completed-game sample; callers must supply games for the selected team.
// A missing box score is not a zero or a confirmed DNP.
export async function collectPlayerHistory(games, {teamId, playerId, category, label, threshold, loadDetail, limit=10}) {
  if (!Array.isArray(games) || !playerId || !label || !Number.isFinite(threshold) || typeof loadDetail !== 'function' || !Number.isInteger(limit) || limit<1 || limit>20) throw new TypeError('Invalid history request');
  const seen=new Set();
  const selected=games.filter(g=>g.state==='post' && typeof g.id==='string' && g.id && Number.isFinite(Date.parse(g.start))).sort((a,b)=>Date.parse(b.start)-Date.parse(a.start)).filter(g=>{if(seen.has(g.id))return false;seen.add(g.id);return true}).slice(0,limit);
  const logs=[];
  let failed=0;
  for(const g of selected){
    let detail;
    try { detail=await loadDetail(g.league,g.id); } catch { failed++; logs.push({gameId:g.id,start:g.start,final:true,value:null,failed:true}); continue; }
    if(detail?.incomplete){
      logs.push({gameId:g.id,start:g.start,final:false,value:null});
      continue;
    }
    // A traded player can appear on the other side of an earlier matchup.
    const groups=(Array.isArray(detail?.players)?detail.players:[])
      .filter(group=>teamId===undefined||group?.teamId===teamId);
    const didNotPlay=groups.some(p=>p?.dnp?.includes(playerId));
    const matches=groups.filter(p=>p?.category===category && Array.isArray(p.labels) &&
      p.labels.filter(l=>l===label).length===1 && Array.isArray(p.rows))
      .flatMap(p=>p.rows.filter(r=>r?.id===playerId).map(r=>
        Array.isArray(r.values)&&r.values.length===p.labels.length?r.values[p.labels.indexOf(label)]:null));
    const raw=!didNotPlay&&matches.length===1?matches[0]:null;
    const value=typeof raw==='string' && /^\d+$/.test(raw.trim()) &&
      Number.isSafeInteger(Number(raw))?Number(raw):null;
    logs.push({gameId:g.id,start:g.start,final:true,value,didNotPlay});
  }
  return {...summarizeStreak(logs,threshold),requestedGames:selected.length,failed,coverageComplete:failed===0 && logs.every(r=>r.didNotPlay===true||Number.isFinite(r.value)),logs};
}
