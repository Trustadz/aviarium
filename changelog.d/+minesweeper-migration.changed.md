**Minesweeper runs as an isolated game cartridge.** Minesweeper now uses the
platform-owned gameplay shell for Pause/Resume, Share, test-environment Auto
Solve, the result sheet and offline package restore. The runtime renders the
shared game-name header and page shell, keeps the existing board, flag mode,
chording, long-press, keyboard controls, Fit board, overview minimap, guide
example, light/dark page colours and reader mode, and retains its seeded Quick
Play, Play Seed, seeds-played reporting, leaderboards, History and Daily
Challenges. The platform no longer loads Minesweeper's legacy browser player,
guide demo, CSS or adapter, and an existing Minesweeper download moves to the
packaged cartridge on the next online check.

**Minesweeper no longer offers Reset.** The top bar shows Back, Auto Solve in
test environments, Share and Pause/Resume, but no Reset control or keyboard
reset. Leaderboard rows use the declared `Flags` completion fact for the flag
count.
