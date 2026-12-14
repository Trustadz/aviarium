**Zip difficulty and uniqueness.** Zip now grades a board by the reasoning it
requires, not by its size, and only accepts puzzles with exactly one solution.
Quick Play seeds are generated for the five measured tiers, Easy through
Genius, and the board label shows the measured tier only.

Quick Play cycles through approved boards; a cold or offline client uses the
bundled approved boards instead of rebuilding a board on the device. Old Zip
leaderboard submissions are cleared because they describe boards and tiers from
the previous engine; saved puzzles and completions remain on the device and in
history.

**Shared seed catalog.** Seed pools now keep a per-account play history and
share approved boards between players instead of consuming them globally. Each
game has one minimum-unplayed target per difficulty, and the catalog grows to
cover the most active player. Approved board content can be stored per game
(on by default, switchable from Seed pools); Zip caches the full set on the
device so starts and offline play are instant.
