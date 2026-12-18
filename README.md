# SportsChat 0.2.0 beta candidate
Independent app. Run `npm test` and `npm start` (port 8765); browser smoke tests: install Python Playwright 1.51.0 and Chromium, start the server, then `python tests/browser_smoke.py`. Browser fixtures are synthetic, not actual sports data.

Live-first scores use explicit date queries to ESPN with a 45-second foreground refresh; the independent data snapshot is a labeled delayed fallback only when matching games exist for the selected date. Failed feeds retain same-slate last-known values when available; demo mode is explicit. Game details request ESPN summary and show available team and player box scores. The player section shows one selected game, not historical streaks. No production predictions. Advanced models, historical player logs, full Arena and Multiview are deferred. Public endpoint availability, redistribution rights and freshness require ongoing verification. No credentials or paid API required for these candidate adapters.

## Release gate
Branch CI must pass unit and browser tests before merging. Verify the GitHub Pages deployment separately, including actual live scores, game details and mobile navigation. If the release breaks, revert the merge commit and verify the previous Pages version.

## Development log — Dec 18, 2026
Replaced demo-first dashboard with live-first scoreboard, date/league/status filters, robust saved watchlist, 45-second foreground refresh, explicit per-event provenance, direct-provider/snapshot fallback and interactive team/player box score detail. Ten local unit tests pass. Local Chromium executable missing; browser smoke test added to CI for 390/1280px, with synthetic provider fixtures. Historical player analytics and live endpoint validation remain outstanding. Original Game Center and Streak Board remain untouched.
