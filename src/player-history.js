import { summarizeStreak } from './streaks.js?v=0.3.0';
// Bounded completed-game sample; callers must supply games for the selected team.
// A missing box score is not a zero or a confirmed DNP.
export async function collectPlayerHistory(games, {playerId, category, label, threshold, loadDetail, limit=10}) {
  if (!Array.isArray(games) || !playerId || !label || !Number.isFinite(threshold) || typeof loadDetail !== 'function' || !Number.isInteger(limit) || limit<1 || limit>20) throw new TypeError('Invalid history request');
  const seen=new Set();
  const selected=games.filter(g=>g.state==='post' && typeof g.id==='string' && g.id && Number.isFinite(Date.parse(g.start))).sort((a,b)=>Date.parse(b.start)-Date.parse(a.start)).filter(g=>{if(seen.has(g.id))return false;seen.add(g.id);return true}).slice(0,limit);
  const logs=[];
  let failed=0;
  for(const g of selected){
    let detail;
    try { detail=await loadDetail(g.league,g.id); } catch { failed++; logs.push({gameId:g.id,start:g.start,final:true,value:null,failed:true}); continue; }
    const didNotPlay=detail.players?.some(p=>p.dnp?.includes(playerId))??false;
    const matches=(detail?.players??[]).filter(p=>p.category===category && p.labels?.includes(label)).flatMap(p=>p.rows.filter(r=>r.id===playerId).map(r=>r.values[p.labels.indexOf(label)]));
    const raw=!didNotPlay&&matches.length===1?matches[0]:null;
    const value=typeof raw==='string' && /^-?\d+(?:\.\d+)?$/.test(raw.trim())?Number(raw):null;
    logs.push({gameId:g.id,start:g.start,final:true,value,didNotPlay});
  }
  return {...summarizeStreak(logs,threshold),requestedGames:selected.length,failed,coverageComplete:failed===0 && logs.every(r=>Number.isFinite(r.value)),logs};
}
