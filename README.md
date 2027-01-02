# SportsChat 0.2.0 beta candidate
Independent app. Run `npm test` and `npm start` (port 8765); browser smoke tests: install Python Playwright 1.51.0 and Chromium, start the server, then `python tests/browser_smoke.py`. Browser fixtures are synthetic, not actual sports data.

Live-first scores use explicit date queries to ESPN with a 45-second foreground refresh; the independent data snapshot is a labeled delayed fallback only when matching games exist for the selected date. Failed feeds retain same-slate last-known values when available; demo mode is explicit. Game details request ESPN summary and show available team and player box scores. The player section shows one selected game, not historical streaks. No production predictions. Advanced models, historical player logs, full Arena and Multiview are deferred. Public endpoint availability, redistribution rights and freshness require ongoing verification. No credentials or paid API required for these candidate adapters.

## Release gate
Branch CI must pass unit and browser tests before merging. Verify the GitHub Pages deployment separately, including actual live scores, game details and mobile navigation. If the release breaks, revert the merge commit and verify the previous Pages version.

## Development log — Dec 18, 2026
Replaced demo-first dashboard with live-first scoreboard, date/league/status filters, robust saved watchlist, 45-second foreground refresh, explicit per-event provenance, direct-provider/snapshot fallback and interactive team/player box score detail. Ten local unit tests pass. Local Chromium executable missing; browser smoke test added to CI for 390/1280px, with synthetic provider fixtures. Historical player analytics and live endpoint validation remain outstanding. Original Game Center and Streak Board remain untouched.

### v0.3.0 beta

Scoreboard dates and tip times use Eastern time. Today follows midnight on the visible board. An explicitly selected date stays pinned. Foreground scoreboards poll every 45 seconds. Delayed results retain their retrieval time and stay out of the Live count. GitHub schedule delivery is best effort.

For Streakboard, choose NBA, select a historical date, open Game details, then open Streakboard. Choose a player, counting stat and inclusive threshold. The sample covers up to ten completed regular-season games for that team through that date within a single season. It excludes other teams after trades, DNPs and unavailable values. A streak describes eligible games only. No forecast is produced.

### v0.3.1 freshness and eligibility

The scoreboard uses US Eastern dates. A delayed active game is marked stale at two minutes, other delayed results at thirty minutes. Snapshot cards show HTTP Date when available, retrieval and assembly separately. Direct ESPN responses do not expose Date through CORS here, so direct timestamps describe retrieval only. The clock is the provider's game clock. A failed box score refresh retains its previous timestamp. Unknown player results suppress the streak count while confirmed DNPs remain excluded.

Rollback rehearsal on a disposable worktree: check out the release merge, run git revert --no-commit on that squash commit, compare the index tree with its parent, then run npm test and the browser smoke suite against a local server. For a live rollback use a new reviewed revert PR and verify Pages and the footer after CI. Never force-push main.

### v0.3.2 dated fallback

A successful snapshot with an explicit matching Eastern day and no events counts as available and delayed. Undated empty feeds remain unavailable. Mixed or mismatched dated results are rejected. HTTP response time takes precedence over the assembly and retrieval clocks when comparing fallback against a cached score.

### v0.3.3 team eligibility

Streakboard verifies the ESPN schedule identity, regular-season marker, completed status and team participation. It matches both player and selected team when reading statistics and DNP flags. Games against a former team cannot contribute an opponent's line to the selected team's history. An absent row remains unknown and prevents a confirmed streak. Confirmed DNPs are excluded without marking the sample incomplete.

### v0.3.4 resumed tabs

When a suspended scoreboard resumes, it checks cached timestamps before waiting for ESPN. An expired direct score is marked stale immediately and excluded from the live count. A successful fresh response restores eligibility. Game details keep the timestamp of the last successful box score and mark overdue live statistics. Manual detail refresh requests the box score once.

### v0.3.5 Premier League player statistics

EPL details and Players use ESPN match rosters when the standard box score has no player rows. Only confirmed appearances count. Goals, assists, shots, shots on target, saves, fouls committed, yellow and red cards are matched by statistic name. A dash indicates an unavailable or ambiguous count. Streakboard remains NBA-only.

### v0.3.6 schedule changes

The Schedule changes filter groups postponements, cancellations, delays, suspensions and abandoned or interrupted fixtures. These states take precedence over generic pregame, in-progress and postgame flags. NBA regular-season history excludes interrupted contests. Snapshot clocks describe the last reported game state, including overtime, and remain marked delayed.

### Staging and live release checks

Use a clean worktree at the candidate SHA with Node, Python Playwright and Chromium installed. Run `npm test` and serve the tree with `python3 -m http.server 8765 --bind 127.0.0.1`. In another terminal in the same tree run

```sh
python3 tests/browser_smoke.py
LIVE_LEAGUE=NHL python3 tests/live_release.py
SPORTSCHAT_URL=https://kfarris85.github.io/kfarris85-sportschat-/ LIVE_LEAGUE=NHL python3 tests/live_release.py
```

Run the public command after Pages succeeds. Set CHROMIUM to a system browser path if needed. Keep Python assertions enabled. The opt-in check needs a moving game clock or score in any supported league (NFL, NCAAF, NBA, NCAAB, MLB, NHL, EPL or MLS). It compares cards to the actual ESPN responses at 390 and 1280 px across up to three automatic refreshes to allow for minute-resolution clocks. A quiet interval, missing games or provider outage leaves live verification incomplete. Record the HTTP Date separately from game time. Neither establishes when a play occurred. Fixture CI runs independently of live availability.

For a single squash release, rehearse in a separate detached worktree at the release SHA. Run `git revert --no-commit HEAD`, `git diff --cached --exit-code HEAD^` and `git diff --exit-code`, then repeat the local tests against that tree. For an actual rollback use a reviewed revert PR from current main, preserve later work and verify the restored version after Pages completes.

### v0.3.7 direct score freshness

Direct scoreboards preserve HTTP Date when the browser exposes it. When hidden, the app can verify only retrieval time. A game in progress loses its live badge at two minutes. A response older than 30 minutes or more than a minute ahead triggers fallback. An older response cannot replace a newer score beyond one second of HTTP timestamp precision. HTTP Date describes a response, not the last play.
MLS uses the same confirmed match appearance rules as EPL. Empty team tables are omitted when only player data is available.

### Real NBA eligibility check

Run `python3 tests/history_release.py` with the same browser and URL settings as the live check. It uses historical ESPN data and does not require an active game. The ten Orlando team games through April 10, 2026 include zero-point appearances, explicit DNPs and missing players. At one or more points, Noah Penda recorded one hit in seven eligible games and Colin Castleton one in three. Six missing entries for Castleton leave his streak unknown. The test checks individual dates and values in Eastern time while Chromium runs in Tokyo time.

This check is opt-in because the source can be unavailable or revised. If results change, review the original ESPN summaries before changing expectations. In newest-first order the event IDs are 401811032, 401811014, 401810999, 401810993, 401810982, 401810962, 401810954, 401810941, 401810920 and 401810904.

### v0.3.8 box score freshness

Game details and Players show the HTTP Date when the summary response exposes it. During an active game, the older of the retrieval and response timestamps determines whether statistics are at least two minutes old. A failed or older refresh keeps the last available statistics with a warning. Without an exposed Date, only retrieval age is known. This check adds no requests and does not establish the time of a play.

### v0.3.9 unconfirmed game status

The Unconfirmed filter shows delayed in-progress games and delayed pregame reports once their scheduled start arrives. These games remain in All games and on saved watchlists. They do not count as Live or Upcoming. A fresh report restores the provider status. Confirmed finals and schedule changes retain their own filters. This display rule does not change stored observations or infer a result.

### v0.3.10 keyboard navigation

Score refreshes preserve keyboard focus on the same game and action. When a focused card leaves the current view, focus returns to the selected filter. Moving to a toolbar control while scores load keeps focus there.

### v0.3.11 Eastern date validation

A direct response containing only games outside the requested Eastern date now triggers fallback. A matching snapshot or prior report remains labeled delayed. With neither available, the feed is unavailable. Mixed responses keep matching games and a genuinely empty list still counts as an empty schedule.

### v0.3.12 NBA history integrity

A summary with a conflicting event ID is rejected. If the schedule marks a game complete but its summary explicitly reports an unfinished or interrupted game, Streakboard marks it “Not final” and withholds the streak. An absent status leaves the existing completed regular-season schedule checks in effect.

### v0.3.13 NBA snapshot compatibility

The snapshot reader accepts dated BALLDONTLIE NBA feeds with matching source labels and separate bdl: event and team IDs. These scores remain delayed, have separate watchlist entries and cannot open ESPN box scores or player history. The change does not enable a feed, store credentials or change the existing collection schedule. Live integration is pending.

### v0.3.14 league filters during outages

The tab keeps each league’s last available report for the selected Eastern date in memory. If a refresh fails after switching leagues, the previous score remains visible with its original timestamp and a delay warning. Changing the date or reloading the page clears this in-memory history.

### v0.3.15 historical eligibility

Streakboard requires a completed postgame summary. Missing or inconsistent completion fields count as unknown and stay out of the sample even if the schedule says final.

### v0.3.16 time zones

Score feeds and NBA schedules require game times with an explicit UTC marker or offset. Invalid snapshot timestamps cannot establish freshness. An ambiguous assembly time is omitted while valid source times remain visible.

### v0.3.17 overnight scores

Today advances at Eastern midnight. If this tab last saw a game in progress yesterday, “View yesterday’s late games” opens yesterday’s slate with the current league and all statuses. During an outage, previously observed scores retain their timestamps and remain outside the live count. Today returns to the current slate. This in-memory history is limited to today, yesterday and the selected date and does not survive a reload.

### v0.3.18 previous-night fallback

On a new visit during an outage, yesterday’s shortcut can also be restored from the existing fallback request if it contains games last reported in progress for the previous Eastern date. These scores stay on their own date, remain unconfirmed and never count as current availability. No browser storage or extra background requests are required.

### v0.3.19 player participation

Only a boolean true confirms a DNP. Ambiguous participation flags and malformed stat cells are unknown and excluded from the sample. A recorded zero remains eligible. A confirmed DNP is accounted for in coverage but never contributes to a hit or miss.

### Release file verification

The unit suite checks the package version against the footer, stylesheet, app entry and versioned static imports. After Pages succeeds, run `VERIFY_SPORTSCHAT_PAGES=1 node --test tests/release.test.js` from the deployed checkout with curl installed. This additionally compares the public HTML and referenced files byte for byte using their browser URLs. A mismatch fails the check. No score provider requests are made.

### v0.3.20 conflicting fallback reports

If a snapshot lists a league twice, that league is unavailable for both current and overnight recovery. Previously accepted scores keep their original timestamps and delayed labels. Other leagues remain usable.

### v0.3.21 stale live responses

When a direct live score is at least two minutes old according to its HTTP Date, the app checks the shared fallback snapshot. A replacement needs a newer source timestamp, matching games and teams, and all previously reported scores. Snapshot scores remain delayed. A missing or unusable snapshot leaves the stale direct report available.

### v0.3.22 score validation

A blank score stays missing. Only nonnegative whole scores and explicit home and away sides are accepted. Invalid direct reports fall back to a usable snapshot or the previous delayed report.

### v0.3.23
Cached live scores expire two minutes after the earlier of observation and HTTP Date. A single display timer updates stale labels between polls without fetching more data.
