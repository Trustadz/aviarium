**Zip runs as an isolated game cartridge.** Zip now uses the platform-owned
gameplay shell for Pause/Resume, Reset confirmation, Share, Auto Solve in test
environments, the result sheet and offline package restore. Quick Play keeps
the five measured difficulty tiers and the platform-rated seed pool, Play a seed
reopens shared boards, and the next-step hint keeps its seven-second,
pause-aware cooldown with its bottom-fill button. Hints and Show timer now live
in the platform-owned **Game settings** surface. The play screen uses the shared
game-name header and shared control styling, and Zip leaderboard rows annotate
hints used with the declared presentation fact. The platform no longer loads
Zip's legacy browser player, board, guide, client fallback, leaderboard tags or
CSS, and an existing Zip download moves to the packaged cartridge on the next
online check.

**Zip path, saves and results are unchanged.** The line, wall, checkpoint,
drag-and-tap, undo and reset rules, board shapes, save format 2, ruleset 2,
generator version 8, seed codes, historical saves, and time results on the
measured-tier boards are preserved. The runtime gains optional hint-cooldown
timestamps in its own save so Pause freezes the cooldown and Resume continues
from the same remaining time; historical saves without them still load.
