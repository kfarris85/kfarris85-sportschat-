import {nbaSchedule,loadDetail,localDay} from './data.js?v=0.3.14';
import {collectPlayerHistory} from './player-history.js?v=0.3.14';

export function mountHistory(root,game,detail,esc){
 root.innerHTML='<h1>Streakboard</h1><p>NBA · Last 10 completed regular-season team games in the selected season through the selected date (ET).</p><button data-page="games">Choose an NBA game</button><section id="history"></section>';
 const panel=root.querySelector('#history');
 const players=game?.league==='NBA'?detail?.players.flatMap(group=>
   group.rows.filter(row=>row.id&&group.teamId&&group.labels.includes('PTS'))
    .map(row=>({...row,group}))) : [];
 if(!players?.length){
   panel.innerHTML='<p>Open Game details for a completed NBA game, then return here to select a player from its box score.</p>';
   return;
 }
 const day=localDay(game.start);
 panel.innerHTML='<p>Through '+day+' · ESPN box scores, including overtime</p>'+
   '<form class="toolbar"><label>Player<select>'+players.map((p,i)=>
   '<option value="'+i+'">'+esc(p.name)+' · '+esc(p.group.team)+'</option>').join('')+
   '</select></label><label>Stat<select><option value="PTS">Points scored</option><option value="REB">Total rebounds</option><option value="AST">Assists</option></select></label>'+
   '<label>At least<input type="number" min="0" required value="10"></label><button>Load history</button></form>'+
   '<p class="muted">Only appearances for the selected team count. DNP, missing and failed rows are excluded. Zero counts. The streak counts consecutive hits among eligible games, newest first.</p><div role="status"></div>';
 const form=panel.querySelector('form'), output=panel.querySelector('[role=status]');
 form.oninput=()=>{output.textContent=''};
 form.onsubmit=async event=>{
   event.preventDefault();
   const [who,stat,minimum]=form.elements;
   const player=players[who.value], label=stat.value, threshold=minimum.valueAsNumber;
   for(const control of form.elements)control.disabled=true;
   output.textContent='Reading ESPN schedule and box scores…';
   try{
     const games=await nbaSchedule(player.group.teamId,day);
     const result=await collectPlayerHistory(games,{teamId:player.group.teamId,playerId:player.id,category:player.group.category,
        label,threshold,loadDetail:async (...args)=>{
          if(!panel.isConnected)throw Error('Closed');
          return loadDetail(...args);
        }});
     const {eligibleGames:n,hits,current,requestedGames,logs,failed}=result;
     const dnp=logs.filter(r=>r.didNotPlay).length;
     const unknown=requestedGames-n-dnp;
     const streak=unknown?'Streak unavailable (missing results)':'Streak '+current;
     output.innerHTML='<h2>'+esc(player.name)+' · '+label+' ≥ '+threshold+'</h2>'+
       '<p>'+(n?hits+(hits===1?' hit in ':' hits in ')+n+(n===1?' eligible game · ':' eligible games · ')+streak:'No eligible games')+
       ' · '+requestedGames+(requestedGames===1?' team game · ':' team games · ')+dnp+' DNP · '+unknown+' unknown · '+failed+(failed===1?' failed request':' failed requests')+'</p>'+
       (unknown?'<p class="warn">Incomplete sample · See exclusions below.</p>':'')+
       '<div class="table-wrap"><table><thead><tr><th>Date (ET)</th><th>Matchup</th><th>'+label+'</th><th>Result</th></tr></thead><tbody>'+
       logs.map(row=>'<tr><td>'+localDay(row.start)+'</td><td>'+esc(games.find(g=>g.id===row.gameId)?.name||row.gameId)+
         '</td><td>'+(row.value??'—')+'</td><td>'+(row.failed?'Unavailable':!row.final?'Not final':row.didNotPlay?'DNP':row.value===null?'Missing':row.value>=threshold?'Hit':'Miss')+'</td></tr>').join('')+
       '</tbody></table></div>';
   }catch{output.textContent='History unavailable. Please retry.'}
   finally{for(const control of form.elements)control.disabled=false}
 };
}
