# Changelog

All notable changes to Aviarium are documented here. Pull requests add
fragments under [changelog.d](changelog.d/README.md) instead of editing this
file. The publish workflow includes only fragments added since the previous
tag; maintainers fold pending fragments into a dated release with
`npm run changelog:release -- X.Y.Z`. Releases before 0.3.0 predate this file;
their notes remain on GitHub Releases.

## Unreleased

## 0.8.0 — 2026-12-09

### Added
- **Zip.** Add the beta Zip puzzle game: draw one unbroken line through every
  playable square and every number in order. Boards are rated into five measured
  difficulty tiers from the easiest valid route, with varied square, rectangle,
  diamond, octagon and L boards served from a pre-generated seed pool. Includes
  shareable seeds, time leaderboards, daily challenges drawn from never-played approved
  seed pool boards, a client-side tier fallback when the pool is unavailable, and a new
  exact-route drag rule.

### Improved
- Zip’s guide uses simpler instructions and has separate examples for filling the board and correcting a line. The practice wall is visible, and the line stays the correct width in Firefox.

  Zip has a turquoise Linnie mascot and a periwinkle theme, a path that grows smoothly as you draw, and a Featured illustration that also appears in its How to play guide. Its Library artwork fits both card layouts. Sudoku, Nonograms, and 2048 show their own artwork in their guides.

## 0.7.2 — 2026-12-08

### Added
- **Beta games.** Games still in testing can be marked as beta, with a Beta badge
  on their Library icon and card and a Beta tag in the card and game menu. Beta
  games are hidden by default; accounts can enable **Show beta games** in Account
  settings. Beta games are also excluded from daily challenges unless the server
  is in test mode. Beta games are not fully tested.
- **Revisit finished daily challenges.** Click the image of a completed daily
  challenge to reopen the exact puzzle with your final board, time and result.
  The view is read-only and works across devices once the save has synced; Back
  returns to the challenge.
- **Nonogram hints.** Nonogram players can request a progressive hint that points out a row or column, highlights the squares its clues force, and reveals one square to fill or cross out. Hints cool down for eight seconds between each step, shown by a progress bar across the hint button and panel. The hint card sits between the board and the tools, stays open while you mark squares, and the phone heading steps aside while it is open. The hint card fades and rises into place while the board eases between layouts, except in e-reader mode. Hints can be switched off per pack or in Quick Play.

## 0.7.1 — 2026-12-07

### Added
- **Cockatiel Landing.** A cockatiel can fly in and settle onto the results card when you win a puzzle.
- **Dark Library icons.** Sudoku, Nonograms, and 2048 use darker artwork palettes in the four-column Library grid when Aviarium is in dark mode.

## 0.7.0 — 2026-12-04

### Added
- **Variation dropdown for daily Sudoku.** Administrators choose Classic Sudoku or Mini Sudoku from a single-choice **Variation** dropdown, ready for Killer Sudoku and other future variants. Mini Sudoku uses its Easy and Medium difficulties, while Classic keeps every difficulty; the admin form disables difficulty values the chosen variation does not support.
- **More ways to browse the Library.** Cycle between full cards, two-column cards, and a four-column grid with illustrated game icons. Favorites sort first and can be changed from the game menu. Hide featured slides individually to make more room for games.

### Changed
- **News removed.** The News page, its navigation link, and the announcement API are gone. The next startup applies a migration that drops the news tables and every stored post, like, translation, and translation job.

### Improved
- Sudoku pencil notes that match a held digit or the digit in the selected cell now stand out in bold with a shaded background.

## 0.6.3 — 2026-12-02

### Improved
- Sudoku celebrates completed rows, columns, and boxes with a quick ripple, then lights up the whole board when you solve the puzzle.

## 0.6.2 — 2026-12-02

### Improved
- **More character for puzzle campaigns.** Each Budgies and Sulphur-crested Cockatoos chapter has its own illustration and more natural Dutch text. Locked chapters show a lock over dimmed artwork, and finished chapters carry a completion badge. The trails show numbered puzzles, clearer completion states, and a compact leaderboard centered on your position. Pack puzzles use a smaller header with the puzzle name. Starter solves keep their credit, the results screen shows real standings, and returning to the trail scrolls to the next puzzle.

## 0.6.1 — 2026-11-29

### Changed
- **Branded selects and menu spacing.** Every dropdown now uses one themed custom picker: a popover on desktop and a bottom sheet on phones, Sudoku Quick Play drops its duplicate seed entry and calls the board choice Variation, and game-menu titles have more room above Quick Play.

### Fixed
- **Completed daily challenges leave Continue.** The Continue row now only
  offers a daily challenge that is still open. Finishing the day's challenges no
  longer leaves a completed card behind with a **View result** action; results
  remain on the Challenges page.

## 0.6.0 — 2026-11-29

### Added
- **Game menu mascots and Library card art.** Sudoku, Nonograms, and 2048 now show their mascot beside the game-menu title and their illustrated 184px artwork panel in the Game library.
- **Redesigned Continue row.** Saved games and the daily challenge now share a compact, horizontally scrollable card strip. The daily challenge comes first with its own warm palette, current status, and a Start, Resume, or View result action; saved games show abstract previews and can be deleted from a desktop card menu or with a swipe on phones.
- **Packs destination.** The game menu now links to an illustrated Packs catalog that shows each pack's cover, range, and progress. Opening a pack leads to its chapter overview and then a chapter trail that starts at the current stop, names the puzzle needed to unlock later stops, and keeps the existing chapter rules and export tools.
- **Shareable game seeds.** Sudoku, Nonograms, and 2048 now use one versioned seed code. A code opens a review screen with editable board settings and played options before the puzzle starts, and the player can copy the code for the run.
- **Shared game menu layout.** Sudoku, Nonograms, and 2048 now use the same single-column game menu, with a title slot for mascot artwork and capability-driven links to the game's supported destinations.
- **Fulfilled clue feedback.** A row or column clue now changes color once its filled squares form exactly the groups it asks for, so you can see which lines already satisfy their clues. This confirms the line's shape, not that its squares match the picture. E-reader mode uses a gray ink tone and a dotted underline instead.

### Changed
- **Quick Play options.** Game menus keep the last Quick Play choices, store the selected presentation options with each generated save, and replace the separate game settings dialog with a compact options disclosure.

### Fixed
- **Daily challenge timing matches the in-game clock.** Leaderboard times now use
  the active elapsed time shown while solving, so leaving the puzzle, closing the
  app, or returning later no longer adds time away from the game to the result.
- **Library hero spacing.** The hero slider now has a clear gap below the Continue/Resume row instead of sitting against it.
- **Held Sudoku digits mark every matching cell.** Pressing and holding a digit
  now highlights all cells that already contain it, including givens and cells in
  the selected row, column, or box. Those cells also get the selection ring so the
  held digit is easy to follow while filling several squares.

### Improved
- **Two 108-puzzle campaigns.** Guide the Budgies home after a storm in Sudoku and help the Sulphur-crested Cockatoos find a nesting grove in Nonograms. Each pack has six chapters, and completed starter puzzles count toward the new trails. Play 6 × 6 Mini Sudoku and 15 × 15 Nonograms in packs or Quick Play. Studio supports both board sizes and per-level challenge rules. Returning to the roadmap keeps the puzzle you just played near the bottom and the next stop in reach.
- **Game menu visual polish.** The daily challenge card uses the matching illustrated artwork, saved cards lift to reveal their delete action, section spacing is more consistent, touch menus omit redundant chevrons, and mascots are anchored to their game titles.
- **Interactive how-to guides.** Learn Sudoku, Nonograms, and 2048 with practice boards and beginner-friendly instructions, including how to hold a Sudoku digit and place it in multiple squares. Swipe to paint Nonogram practice squares, and see 2048 tiles slide, merge, and spawn.

## 0.5.0 — 2026-11-26

### Added
- **2048.** A new seeded 2048 game with a warm yellow and beige theme, score leaderboard, game-over summary, personal best, and a time for reaching the 2048 tile.

### Improved
- **Clearer library cards.** The Play action stays pinned to the bottom-right, tags wrap above it, and every game card uses the same image height.

## 0.4.0 — 2026-11-25

### Added
- **Configurable daily game selections.** Administrators can add the same game more than once with different option sets while a day still uses each game at most once. Game selections can also choose the game's own settings (for example Sudoku Auto notes, hints or timer and the Nonogram timer). The add flow uses a dedicated game-selection screen with switches for true/false game settings, and a compact Game content list with remove-only rows. The confusing Prepare now action was removed; test environments expose a Generate new daily challenges action for generation testing. Challenge settings now save reliably, and Administration is organized into Backups, Users, Leaderboards, Packs and Daily Challenge tabs.
- **Chapters in packs.** Packs now group ordered chapters, each with its own image, description, theme, rules, and level trail. A new chapter overview sits between a pack and its levels, chapters unlock in order, and Studio separates **Pack settings** from **Chapter settings**.
- **Hints without shrinking the board.** Sudoku hints now open in a slide-over panel instead of pushing the board smaller, with a clear step-by-step reveal, a swipe-away dismissal, and a 10-second cooldown before another hint.

  Leaderboard results now show how many hints were used, such as **No hints** or **2 hints**. The count is reported beside the result and never changes a player's rank.

### Changed
- **Challenges follow the standard `TZ`.** Daily challenge boundaries now use the process `TZ` timezone instead of a separate `CHALLENGE_TIMEZONE`; Docker Compose defaults it to UTC.

### Fixed
- **Daily challenge results post immediately.** Completing a daily challenge now
  saves and posts the verified time before the result screen is dismissed, so
  **View leaderboard** and the after-game standings show the run without a
  refresh.
- **Leaderboard highlight.** The current player's row keeps its accent marker on
  phones and other narrow screens, now running the full height of the row instead
  of only beside the rank.

### Improved
- **Pack screens match game navigation.** The pack overview and chapter trail reuse the game menu header—Back, the title block, My packs, and the game tools—inside the app shell. How to play stays on the game menu. The Back/tools row stays pinned while long chapter trails scroll, while the title scrolls with the page.

## 0.3.1 — 2026-11-24

### Added
- Introduced daily challenges in the Library and News, with a dancing parrot to celebrate finishing the day’s puzzles.

### Improved
- **Earlier app update notices.** Aviarium checks for updates every two minutes while open and online, and checks again when you return to the app or reconnect.

## 0.3.0 — 2026-11-24

### Changed
- **Changelog fragments.** User-visible changes now ship with a uniquely named
  file under `changelog.d/` instead of editing `CHANGELOG.md`, so parallel pull
  requests no longer conflict in the changelog.
