**2048 runs as an isolated game cartridge.** 2048 now uses the platform-owned
gameplay shell for Pause/Resume, test-environment Auto Solve, the result sheet
and offline package restore. The runtime renders the shared game-name header and
page shell, keeps the existing tile slide, merge and spawn motion, swipe and
keyboard controls, current-release light/dark page colours, score and Time to
2048 boards, milestone celebration, continue-after-2048 behavior, historical
saves and Daily Challenges. The platform no longer loads 2048's legacy browser
player, guide or CSS, and an existing 2048 download moves to the packaged
cartridge on the next online check.

**2048 seed sharing is removed.** The 2048 menu no longer offers Play a seed,
gameplay has no Share control, leaderboard rows show no seed code or Play this
board action, and the game no longer offers a History destination. Internal
deterministic seeds, move replay, score verification, challenge data and
historical saves are preserved. 2048 continues to declare no Reset or Hints, and
its legacy seed-code helpers are removed.

**Challenge seeds reach deterministic runtimes.** Daily Challenge levels now
include their stored seed and generator version through the existing optional
level fields, so games whose future play depends on a deterministic sequence can
reproduce it without exposing a user-facing seed surface.
