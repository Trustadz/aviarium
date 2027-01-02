# Game menu and Library design

This reference supplements the [game menu UX contract](game-contract.md#game-menu-ux-contract).
The editable Penpot reference is **Main → Game menu**. The page shows the
game menu designs in light and dark, the horizontal Continue row, seed review,
Sudoku's pack catalog and Budgies trail, and a pack-primary game concept.
**Main → Library game cards** shows the artwork panels in the Game library grid.

## Mascots and Library game-card artwork

| Game | Mascot | Library card artwork |
| --- | --- | --- |
| Sudoku | [Sage budgie](design/game-menu/mascots/sudoku-mascot.svg) | [Grid and budgie](design/game-menu/library-cards/sudoku-card-art.svg) |
| Nonograms | [Slate-blue cockatoo](design/game-menu/mascots/nonograms-mascot.svg) | [Picture grid and cockatoo](design/game-menu/library-cards/nonograms-card-art.svg) |
| 2048 | [Amber macaw](design/game-menu/mascots/2048-mascot.svg) | [Merge tiles and macaw](design/game-menu/library-cards/2048-card-art.svg) |
| Minesweeper | [Ember cockatoo](design/game-menu/mascots/minesweeper-mascot.png) | [Ember and tilted board](design/game-menu/library-cards/minesweeper-card-art.png) |

Aviarium owns each Library game card (`GameCatalog` and `.game-card-image`):
its panel background, height, layout, body and actions. The game supplies only
the artwork file; Aviarium places it. Center the art within the 184 px panel and
preserve its aspect ratio. Keep the game name, description, favorites, Play, and
download management in the card body; the game does not supply card markup or
CSS. The card body shows no game tags or e-reader badge; a beta game keeps its
Beta badge on the artwork and four-column icon. The featured carousel
(`LibraryHero`) is platform chrome too; it uses the game's static manifest
artwork (`wideArt`/`cardArt`), not a game preview component.

Each game uses its own light and dark palette. At increased text sizes, let the
card body reflow beneath the art. In the game menu, use the same title hierarchy
and icon alignment across games. The bird can perch, tap, or nudge the title at
its edge. Place it so the letters stay legible and it clears the app header.

## Continue cards

The Continue row uses one card layout for daily and saved games. Each card has
its square artwork on the right and its copy on the left. Saved cards use the
game name as the title. Quick Play cards show their variant (when available)
and difficulty on separate detail lines; pack cards show the level title. The
daily challenge card keeps **Daily challenge** as its visible title and exposes
the game name to assistive technology. Its **View challenges** action opens the
Challenges page instead of starting the first unresolved challenge. The
chevron controls move one card at a time with an ease-out animation, switching
instantly when reduced motion is
requested. Aviarium owns the card layout, sizing and delete controls; games
supply the square artwork as `artwork.continueArt` in the manifest.

## Game settings and menu action icons

The Game menu uses the shared platform-owned icon mapping for its declared
actions (Play a seed, Packs, Leaderboards, History, How to play). Equivalent
actions use the same icon and wording across games. The Quick Play
card heading uses the shared Quick Play icon. Icons are action signifiers, not
decoration; do not add an icon to a menu row because it looks empty.

**Game settings** is a platform-owned destination, not a manifest menu action.
Render it only when the game's approved `options.playOptions` declarations are
non-empty. It uses the shared settings icon and is placed after the game's
declared destinations. Its surface contains the game's genuine declared
settings, their current values and no invented controls. Quick Play and Play
Seed no longer carry gameplay switches. Sokoban currently declares no settings
and therefore has no Game settings destination.

## Back interaction priority

Mascot and title artwork may visually overlap the Back control, but decorative
artwork must never intercept pointer or touch input intended for navigation.
The shared menu title row excludes decorative content from hit testing and the
Back control retains priority for its complete hit area; keyboard access is
unchanged. Resolve this in shared menu layout code, not with per-game
positioning or z-index overrides.

## Before handing over a preview

- In the Game library grid, check all game cards in light and dark at
  320 px, 390 px, and desktop widths. Verify that the art fits, the link has an
  accessible name, and the card body reflows with larger text. Check favorites,
  offline availability, and the existing e-reader behavior.
- In each game menu, confirm that the Daily Challenge appears first when
  available, then the most recent save. With multiple saves, scroll the row
  with touch and keyboard. Check that a new challenge starts and an in-progress
  challenge resumes its own attempt. Click the full Back hit area, including
  where the mascot/title overlaps it, in each game menu.
- Check generated play, the raw-code Play Seed intake (automatic preparation,
  puzzle information and Start only after success), exact-board replay, and the
  Game settings capture for new attempts. Confirm that existing attempts keep
  their original settings and that packs/daily challenges keep their own rules.
  Check that menu actions use the shared icons and that Game settings appears
  only where the game declares settings.
- Open Sudoku → Packs → Budgies → Follow the trail. Verify that the trail opens
  at the current stop, later stops explain how to unlock, and Back follows the
  navigation path. Use the pack-primary Penpot concept to check that the menu
  also works with Packs as the main way to play.

## Library app icons

The search row has a favorites-first toggle beside the layout button. When it
is on, favorite games sort first and each group stays alphabetical;
non-favorites remain visible. The layout button cycles full cards, two columns
and four columns. Full cards are one column on phones and two on desktop. The
two-column layout is two-up on phones; on desktop it uses a flexible grid with a
minimum card width so the artwork grows with the card. The four-column layout
shows square icons with the game name: four columns on phones, and a wrapping
flex row on desktop. Icons stay capped at 90 CSS pixels. The shared game menu
offers the same favorite control as the card layouts.

Use a square composition of the existing Library banner artwork. Keep its
illustrated bird mascot, softly tinted background, and slightly tilted game
board or tiles. Enlarge the bird and puzzle motif and overlap them diagonally,
with the bird in front of the board or tiles. Favor broad shapes and restrained
detail. Keep game titles outside the artwork and leave enough margin for the
UI's rounded corners. Give each game a distinct palette drawn from its banner.
Sudoku uses sage green, Nonograms slate blue, 2048 warm amber, Zip deep teal, and
Minesweeper Ember lavender and plum.

Save the square artwork at `packages/<game>/art/game-menu/app-icons/<game-id>.svg`
or `.png` and register it as `artwork.appIcon` in the manifest. Save the
matching dark variant as `<game-id>-dark.svg` or `-dark.png` and register it as
`artwork.darkAppIcon`. Keep the mascot and
composition consistent. Use a deeper shade of the game's palette for the
background and retain enough contrast to distinguish the board and tiles.
The Library selects the variant using the active app theme.

SVG stays sharp at 90 CSS pixels on high-DPI displays. If a game requires
raster art, export each variant at 180 × 180 pixels or larger. Check both
variants at their actual size in the four-column grid.

## Beta games

A game declared with `meta.beta: true` is not fully tested. Add a small Beta
badge to the upper corner of its Library card art and four-column icon, and a
Beta badge in the game menu. Keep the badge clear of the
artwork's focal point and use readable text; reader mode uses an outlined badge.
Account settings has **Show beta games**, off by default outside test mode and
on by default with `TEST_ENVIRONMENT=true`, with the explainer that beta games
are not fully tested. An explicit choice wins in either mode. Enabling it shows
beta games with the badge and tag; disabling it removes them from the Library,
Continue, the featured carousel, and the leaderboard catalog while direct links
remain available.

## Featured slides

The featured carousel is platform chrome derived from manifest data; it does not
contain a game-id list. A game with `wideArt` or `hero` artwork appears in the
carousel, using its manifest title and description. The Daily challenges slide
appears when challenges are enabled and the player has an eligible action. Slide
IDs are stable per game and announcement, so a dismissal persists for that game
and the space is reclaimed when all eligible slides are dismissed. To feature a
game, supply manifest artwork; do not edit platform code or add a game id.
