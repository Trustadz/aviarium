**Sokoban completes the isolated cartridge migration.** Sokoban's Quick Play,
Play a seed, How to play practice boards and leaderboard rows now use the
platform's shared cartridge surfaces. Seed review and Quick Play prepare the
next puzzle in the background without showing a board preview, guide examples
run in isolated frames, and leaderboards show the declared difficulty, moves,
pushes and undo facts. The game menu, game page and runtime use the game's own
theme background; the Library keeps the Aviarium theme. The top-bar action
buttons are borderless. Back returns immediately, pending Quick Play openings
are cancelled when you leave, and reloading restores saved games and
preferences before the Library renders. The result sheet leaves the game board
and header visible behind its scrim instead of covering them with the game-page
background. Installed-PWA Quick Play advances from “Preparing puzzle…” after a
verified package update. The old browser-only Sokoban implementation is gone.
Test-mode deployments use a distinct “Aviarium Test” icon and label so preview
instances are distinguishable from production.
