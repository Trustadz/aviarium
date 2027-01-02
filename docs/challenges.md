# Daily challenges

Challenges are a platform-owned, scheduled puzzle drop. **Challenges** is the
menu and page; the daily challenge is the first (and currently only) challenge
type. Aviarium owns the date, reset time, game selection, exact level
persistence, one-attempt claim, leaderboard closure, history and replay. A game
supplies its normal level generation, result interpretation, approved artwork
and palette tokens; no game needs a challenge endpoint, scheduler, leaderboard
or UI. Aviarium renders the Challenges page, cards, labels and layout; game CSS
does not style them. See [presentation ownership](game-contract.md#presentation-ownership).

Admins configure a list of game selections in **Administration → Daily
Challenge**; each selection picks a game, its generation choices, and any
gameplay rules that game exposes. Sudoku exposes hints, Auto notes, automatic
note deletion, mistake highlighting and the timer. Nonograms exposes hints and
the timer. A game may appear more than once with different option sets, but a
day still uses each game at most once. For example, a Classic Sudoku selection
can enable every difficulty while a separate Mini Sudoku selection enables only
Easy and Medium. Sudoku uses a single-choice **Variation** dropdown so future
variants can join the list. A choice may declare which choices in another group
it needs; the admin form disables the incompatible values and the scheduler only
combines valid values. Other pack-rule variants, such as lives and diagonal
Sudoku, remain a future option-group extension.


## How a game becomes challenge-capable

There is no per-game challenge script. A game declares normal generation
(`generation.options` and `generation.generate`) and a comparable
`leaderboard.result`. `GameRegistry.challengeCapable()` derives the eligible
set from those declarations, and `challengeGameFromDefinition` reads the
generation option fields and the optional `challenge.optionGroups` for the
admin UI. The scheduler then calls the same pure generator and result hooks a
normal Quick Play run uses.

Adding a capable game makes it visible in **Administration → Challenge
settings** and available for a selection. It does **not** silently replace the
live rotation: the rotation is the stored `challenge_series.game_selections`
list. A result can be a time (`ms`, lower is better) or a score (`score`,
higher is better); the challenge board and the normal game board use the same
unit.

A game marked `meta.beta` is withheld from production challenge selection and
scheduling even when it declares generation and a leaderboard. A stored
selection for a game that later becomes beta is ignored by the production
scheduler. `TEST_ENVIRONMENT=true` includes beta games so they can be selected
and exercised there; remove the beta flag before enabling the game in
production. Removing the flag makes the game available for production
selection; a stored rotation changes only when an admin adds a selection.

## Entities

- **Series** (`challenge_series`): the configured daily challenge. One row,
  `daily`, with `enabled` (default `true`), `game_limit`, `game_selections`,
  legacy `eligible_games`/`game_options` compatibility fields, `timezone`,
  `reset_minute`, and a generation version. `game_selections` is the list of
  repeatable `{ game, options }` candidates.
- **Occurrence** (`challenge_occurrences`): one local day, `period_key`
  (`YYYY-MM-DD`), absolute `starts_at`/`ends_at`, a timezone/reset snapshot, a
  random seed, and a `settings` snapshot (including game selections) so later
  admin changes cannot reshuffle a day that is already prepared.
- **Slot** (`challenge_slots`): one game in the occurrence. Exactly one slot per
  game per day. It stores the chosen options/choices, the slot seed, and the
  exact `published_levels` revision (`source='Challenge'`,
  `catalog_visible=false`). The challenge level view includes the stored seed and
  generator version through the existing optional level fields so a deterministic
  runtime can reproduce ongoing spawns; the seed is not a user-facing control and
  challenge standings still expose no seed code or exact-board replay. Aviarium
  renders each slot as a compact card in the
  game's colors, with the approved portrait artwork (or the game's mascot/icon for
  other eligible games) beside the puzzle view. Completed slots move to a
  separate **Completed** section at the bottom. Cards show the game title,
  options, the top three inline standings, and the viewer's immediate
  neighbourhood when they have a result. A completion count (completed players
  over distinct players who entered) sits beside the card's Start, Resume or
  Replay action, while the artwork column carries separate **Leaderboard** and
  **view game** labelled icon actions. The leaderboard action reuses the menu's
  trophy icon; the completed-game action uses an eye icon. The card never
  renders the puzzle board;
  boards remain on the puzzle view.
- **Attempt** (`challenge_attempts`): one player's claim. `session_id` is the
  server-issued save id; `(slot_id, owner_id)` is unique.
- **Result** (`leaderboard_results`): one row per completed attempt,
  `board_kind='challenge'`, `board_key='challenge:<slotId>'`, and
  `challenge_slot_id`/`challenge_attempt_id`. The challenge row never uses the
  general 30-day cooldown; a matching normal game row is written alongside it.

## Time and reset

- `TZ` sets the instance-wide IANA timezone. Compose defaults it to `UTC`;
  a source checkout uses the process/system timezone when it is unset.
- The admin picks the reset minute (00:00–23:59 local). It is stored in
  `challenge_series.reset_minute`.
- The occurrence label is the local date of the start boundary. A 04:00
  challenge starting 24 November is the 24 November challenge at 02:00 on
  25 November.
- DST: a reset time in a spring-forward gap resolves to the first valid instant
  after the gap; a repeated fall-back time resolves to the earlier instant.
  Day lengths are 23 or 25 hours where applicable. The pure helper lives in
  `apps/server/src/challenges/time.ts` and has a UTC/Amsterdam/New York/
  Kolkata/Chatham/Lord Howe test matrix.
- A day is not created when less than 120 minutes remain. Enabling late shows
  the next reset instead.

## Play lifecycle

- `POST /api/challenges/slots/:slotId/start` claims the attempt while the
  occurrence is open. It is idempotent: a second tab/device receives the same
  server-issued session and level, with `resumed: true`.
- The client creates a local save whose id is the returned `sessionId`, tags it
  with the attempt, and uses the normal game player.
- One attempt per game/day. There is no second attempt and no timer reset.
- The timer measures active play, and the in-game time is the leaderboard time.
  Leaving the puzzle, closing the app, or hiding the tab pauses and persists the
  active clock; resuming continues from the saved time. Time away from the game
  is never added to the result. The server does not use its start timestamp as
  a time floor.
- The board reset action clears the input only. It preserves elapsed time,
  lives, aids, the attempt id and the level/pack revisions. The timer continues.
- A completion posts only if the server verifies and receives it before
  `ends_at`. Late or offline completions are saved but not posted to the closed
  challenge leaderboard; the client is told the run was not ranked.
- The client posts the verified completion as soon as the attempt is saved,
  rather than waiting for navigation. The after-game standings and **View
  leaderboard** therefore show the run without a refresh, and a completion
  near the reset is received as early as possible.
- An ended, non-completed attempt (for example a loss) or an invalid completion
  closes the attempt without a result; the game declares `ended`/`resumable`
  rather than the platform interpreting game fields such as lives.
- Challenge levels are hidden from the catalog and the published-puzzles list. The client refuses to open a `source='Challenge'` level as normal
  practice; the server rejects it with `challenge_required`. A completed
  challenge still writes a normal game result on the matching Quick Play
  difficulty/size board, using the challenge's actual rules.

## Challenge leaderboards and closure

- One challenge leaderboard per occurrence + game. It is open only during
  `[starts_at, ends_at)`; after reset it is read-only.
- A verified completion writes **two** result rows for the same save: the
  challenge row (`board_kind='challenge'`) and the normal game row on the
  matching Quick Play difficulty/size board. The game row carries the same
  recorded active time, aids, rules version and board metadata; the challenge
  row remains excluded from general summaries.
- Standings show the best active result per account (one result per account in a
  challenge), tie ranks, avatars for the top three and the viewer, and the
  viewer's own row when it falls outside the visible list. Compact cards show
  the top three plus the signed-in player's immediate neighbours (one position
  on each side), deduplicating overlaps and drawing a divider when positions
  are skipped. Each row carries its rank and result, including the viewer's
  row; no separate result line or **You** badge is shown. Result columns are
  labelled **Time** or **Score** from the game's scoring model. The completion
  count uses distinct players who started the slot as its denominator and
  completed attempts as its numerator, and exposes an accessible label such as
  “20 of 24 players completed.” The after-game result sheet labels and uses the
  daily challenge leaderboard itself: the top three, a divider, then the
  viewer's place with one neighbour on each side, from the same best-per-player
  ranking as the full board. It highlights the viewer's row and does not add a
  separate current-run label or comparison row. The label distinguishes it from
  the game's general leaderboard. The current player is highlighted in every
  leaderboard table and mini list.
- A completed slot's **view game** action opens the saved attempt as a
  read-only final board with **Back**. It is a review, not a new end screen, so
  it does not open the result sheet. It never writes or re-posts the attempt,
  and it uses a save synced from another device when the local copy is missing.
  Slots the player did not complete do not show the action.
- **Leaderboard** opens the complete standings for that exact game and
  date. The dedicated challenge board returns every active result by default,
  with avatars, tie ranks, the viewer's highlighted row and their result placed
  in the standings without a **You** badge.
- The challenge summary/hub returns a **replay descriptor** for past slots:
  `{ game, seed, options, rules, generatorVersion }`. **Replay** launches
  a normal Quick Play/generated game, not a new challenge attempt. It is a
  separate action from **view game**. Its result posts to the normal general
  board under the existing rules, not to the closed daily board.
- The daily board closes when the next one starts. Replaying a seed opens a normal
game with a replay banner and a Back to challenge path. There is no ranked replay of
  a past daily board. The Challenges page shows a month calendar below the cards
  for browsing past days. It uses the series timezone, a single **Played** legend,
  and the same day layout; past days keep their closed standings and **Replay**
  actions and open the archive date without creating a new attempt.

## API

All player routes require an account. Admin routes require the Admin role.
Write requests still require the configured origin. API responses are
`no-store`.

| Route | Purpose |
| --- | --- |
| `GET /api/challenges/summary` | Badge/nav payload: `enabled`, `open`, `serverNow`, current occurrence, series, `nextStart`. Cheap; no full hub. |
| `GET /api/challenges` | Today's hub: occurrence, slots (exact level, options, player status, top three, viewer neighbourhood, completion/entered counts), open count. |
| `GET /api/challenges/:occurrenceId` | Day detail for the current or a past occurrence: slots, final standings, viewer neighbourhood, completion/entered counts, replay descriptors. Future occurrences 404. |
| `GET /api/challenges/:occurrenceId/slots/:gameId/board?limit=` | Dedicated challenge leaderboard. Returns `board`, `slot`, `top`, `you`, `total`, `serverNow`. With no `limit` it returns the complete standings. No seed/All records/Play-this-board. |
| `GET /api/challenges/archive?month=YYYY-MM` | Month calendar for the Challenges page: series timezone, today, first available period, available days with occurrence IDs, and whether the viewer completed at least one challenge that day. |
| `GET /api/challenges/history?before=&limit=20` | Past occurrences, newest first; final top 3, viewer status, replay descriptors. Used by the Leaderboards **Challenges** tab and the past list. |
| `POST /api/challenges/slots/:slotId/start` | Claim/resume while open. Returns `attemptId`, `sessionId`, `startedAt`, `resumed`, occurrence, slot level/options/rules and (on resume) the server save. Errors: `challenge_closed`, `challenge_disabled`, `challenge_already_completed`, `challenge_slot_unavailable`, `challenge_game_unsupported`. |
| `POST /api/progress` | Existing save sync plus optional `challenge: { attemptId }`. Verifies the attempt, writes the challenge result and the matching normal game result, and returns `challenge: { attemptId, status, ranked, invalid? }`. A general mutation for a `source='Challenge'` level is rejected with `challenge_required`. |
| `GET /api/challenges/games` | Registered challenge-capable games and their option groups. Used by admin/discovery; not required by the player UI. |
| `GET /api/admin/challenges/settings` | Series settings, registered games/options, current/next occurrence, `appliesFrom`, minimum window. |
| `PATCH /api/admin/challenges/settings` | Enable/disable, reset minute, game limit and repeatable game selections (`{ game, options }`). Legacy eligible-games/options payloads are accepted for compatibility. `expectedUpdatedAt` guards two-admin edits. Changes apply to the next occurrence. |
| `POST /api/admin/challenges/generate` | **Test environments only.** Applies the current settings to the current occurrence, replaces its attempts/slots and generates new levels. Returns 404 outside `TEST_ENVIRONMENT=true`. |

`GET /api/challenges/summary` returns `200 { enabled: false }` when the feature
is disabled; the nav hides the destination. `CHALLENGES_ENABLED=false` is an
emergency kill switch; the database `enabled` flag is the graceful pause that
still allows in-flight completions.

## Configuration

| Variable | Default | Meaning |
| --- | --- | --- |
| `TZ` | process timezone | IANA timezone for daily boundaries. Compose defaults to `UTC`; invalid values fail startup. |
| `CHALLENGES_ENABLED` | `true` | Emergency kill switch. Set `false` to stop scheduling and writes. |

The reset minute, enabled state, game selections and game limit are admin
settings in the database. `TZ` and `CHALLENGES_ENABLED` are environment
settings.

## Administration

**Administration → Daily Challenge** provides:

- enable/disable;
- games per day;
- repeatable **game selections** in a dedicated **Game content** panel: use
  **Add game selection** to choose a game, its generation choices and its
  game-setting choices, and add the same game again for a different option set
  (for example Nonograms with Easy/Medium and Nonograms with Hard/Extreme, or
  Sudoku Classic with all difficulties and Sudoku Mini with Easy/Medium). Sudoku's **Variation** field is a dropdown so Killer Sudoku and
  later variants can join it. The same game is still used at most once per day.
  The Nonogram grid-size choice is gone; a Nonogram selection is a difficulty
  pick. Active Nonogram selections are cleared when the update is applied, so
  add Nonograms again after updating.
  Added selections are shown as compact rows with their settings and a Remove
  action only;
- reset time as 24-hour hour/minute selects;
- read-only timezone from the environment, rendered as static text rather than
  an input;
- the global **Enable daily challenges** toggle at the top (default on); turning
  it off removes the **Challenges** menu item;
- current/next occurrence status.

The scheduler follows four steps:

1. create `games per day` slots;
2. assign distinct games to the slots;
3. choose one configured selection profile for each game, then one enabled value
   for each option group;
4. generate the resulting levels deterministically from the occurrence seed so
   every player receives the same puzzles.

Administration is organized into **Backups**, **Users**, **Leaderboards**,
**Packs** and **Daily Challenge** tabs.

There is no challenge editor and no manual prepare action. Puzzle content is
generated from the game and selected options; an admin cannot pin or author a
daily puzzle. In production, settings changes apply from the next occurrence. A
test environment additionally exposes **Generate new daily challenges**, which
applies the current settings and replaces the current occurrence so generation
can be exercised end to end.

## First-release scope and deferred work

Shipped in this slice: Sudoku and Nonograms daily challenges, X 1–2 with one
slot per game, one attempt, input-only reset, closed-at-reset challenge leaderboards,
after-game challenge standings, nav/badge with the count on the top-right of
the calendar icon (including the sidebar), **Challenges** naming, game-colored
compact cards with approved portrait art (or the game mascot/icon), inline top
three standings plus the viewer's immediate neighbourhood, a completion count
with an accessible label, labelled **Leaderboard** and **view game** actions,
a **Completed** section at the bottom, an all-completed message with a flat
parrot that works in light, dark and e-reader modes, the first unresolved daily
challenge as the first **Continue** card with the daily mascot and countdown
(a completed challenge leaves the row; its result remains in the day's
**Completed** section and leaderboard), **Replay** of a closed seed to the
general leaderboard as a separate action from reviewing a finished attempt, a
month calendar for all available history with a single **Played** legend,
the Leaderboards **General | Challenges** tabs with the search below the tabs
and tab-style underline controls, a meta countdown in place of the reset label,
both challenge and normal-game leaderboard results, the Leaderboards a current-day and paginated past list, all-mode
after-game standings on the played level's board with a secondary
pack-leaderboard link, active-time challenge results (time away does not
count), games-in-rotation admin controls,
English/Dutch, mobile and offline/error states. Starting a run no longer shows a
confirmation alert or one-attempt/timed-run copy; the server still enforces one
attempt. Challenge cards put the top-three and viewer neighbourhood inline and
offer icon actions for the full leaderboard and the finished puzzle; the
after-game result sheet keeps a **Leaderboard** action. There is no **Play the
other challenge** button. Every leaderboard view highlights the current player.

Challenge results for time-based games use the active elapsed time from the
saved attempt for both the challenge row and the matching game row. That is the
same value the in-game timer shows, so pausing by leaving the puzzle, closing
the app, or hiding the tab cannot inflate the result. Resuming keeps the
accumulated active time; it neither resets nor adds time away. The server keeps
the attempt's start and completion timestamps for the occurrence lifecycle but
does not derive the score from them.

Deferred: the secondary pack aggregate panel; pack-rule variants
(hints/Auto notes/lives/timer/diagonal); admin recovery UI; per-game custom
challenge profiles; tab keyboard/roving-focus polish; offline sync retry.

## Verification

- Unit: timezone/DST matrix; navigation trails; save reset helpers.
- Manual API checks: two accounts see the same level; concurrent start returns
  one attempt; a second start after completion is rejected; late completion is
  saved but not posted; duplicate sync is idempotent; the challenge level is
  rejected by a normal progress mutation; challenge rows do not affect general
  cooldowns, player summaries or the busiest board; a challenge completion also
  appears on the matching Quick Play board with the right difficulty/size. The browser suite now runs
  `tests/challenges-smoke.mjs`, which covers two slots, one claim, the second
  start rejection, an active-time result after a long pause, a late close,
  history, replay, the nav badge using the test clock, and that **View
  leaderboard** waits for a delayed completion post before showing the player's
  row.
- Manual browser: nav/badge, today/day/closed/replay, start/resume, input-only reset,
  full leaderboard, after-game panel, Continue daily card with the daily mascot
  and View challenges navigation, Completed section, all-completed banner, inline
  standings with a viewer outside the top three and a rank gap, completion
  counts, time and score boards, full leaderboard with more than twenty rows,
  view game, Replay, archive month navigation across a month boundary,
  admin settings, en/nl, 360/393/200%, offline/error states.
- Existing suites: `npm run typecheck`, `npm test`, `npm run build`,
  `npm run test:browser` against disposable PostgreSQL.
