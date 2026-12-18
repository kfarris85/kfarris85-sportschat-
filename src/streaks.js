// Input: completed game logs for one player and one numeric stat, newest or oldest first.
// Missing/DNP rows are excluded, zero is valid. No predictive interpretation.
export function summarizeStreak(logs, threshold) {
  if (!Array.isArray(logs) || !Number.isFinite(threshold)) throw new TypeError('Invalid streak input');
  const seen = new Set();
  const eligible = [];
  let excluded = 0;
  for (const row of logs) {
    if (!row || typeof row.gameId !== 'string' || !row.gameId || seen.has(row.gameId)) throw new Error('Missing or duplicate game ID');
    seen.add(row.gameId);
    if (row.final !== true || row.didNotPlay === true || !Number.isFinite(row.value) || !Number.isFinite(Date.parse(row.start))) { excluded++; continue; }
    eligible.push({ ...row, hit: row.value >= threshold });
  }
  eligible.sort((a,b) => Date.parse(b.start)-Date.parse(a.start) || a.gameId.localeCompare(b.gameId));
  const hits = eligible.filter(r=>r.hit).length;
  let current = 0;
  for (const row of eligible) { if (!row.hit) break; current++; }
  return { threshold, eligibleGames: eligible.length, excluded, hits, hitRate: eligible.length ? hits/eligible.length : null, current, newest: eligible[0]?.start ?? null, oldest: eligible.at(-1)?.start ?? null };
}
