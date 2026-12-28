**Tap Three reference cartridge.** Test deployments now include Tap Three, a
permanent test-environment-only reference game where the player taps a button
three times. It implements only the mandatory cartridge requirements and
demonstrates that a compliant game needs no generic platform implementation
change. Production does not list or expose it.

**Final cartridge architecture cleanup.** The obsolete executable browser game
adapter and its temporary exception infrastructure are removed. Cartridge
discovery, boundaries, themes, hints, saves, leaderboards and test-only games are
enforced through the manifest, runtime and server adapter paths. Runtime host
message validation, per-cartridge localization, offline cache identity,
architecture dependency checks and theme collision checks are tightened. Games
now declare generic attempt termination/resumability, leaderboard variants use
game-declared labels, pack support is genuinely optional, and Library
favourites are entirely platform-owned. The previous personal best comes from
the viewer's active best on the game's primary leaderboard board, is cached for
offline starts and is supplied through one generic runtime input; 2048 and the
time-based Quick Play games use it without a second scoring or storage path.
2048's gameplay header shows the previous Best score again.
Back waits for local persistence instead of relying on background flushes. Beta
graduation now wipes that game's saves, completions, Challenge attempts and
leaderboard rows and rejects later progress or results from older cartridge
versions or beta-era completions.
