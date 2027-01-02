import type { BuiltInPack } from '../../game-sdk/src/packs.js'
import { nonogramsId } from './contracts.js'
import { fromColorPicture, fromPicture, pictureColors, starterPack } from './puzzles.js'

const id = 'nonograms-' + starterPack.id
const coverFile = 'packages/nonograms/pack-art/cockatoos-portrait.webp'
const rules = { inOrder: true }

function originalLevel(id: typeof starterPack.puzzles[number]['id']) {
  const { title, puzzle } = starterPack.puzzles.find(level => level.id === id)!
  return { levelId: 'nonograms-' + id, title, content: puzzle, ruleset: 1, levelRevision: 1 }
}

// Campaign IDs are assigned once. Moving an entry never changes its ID.
function pictureLevel(id: number, title: string, rows: string, introduction?: string) {
  return { levelId: 'nonograms-cockatoos-' + id, levelRevision: 2, title, content: fromPicture(rows.split('/')), ruleset: 1, introduction }
}

// Color Nonograms use their own built-in pack so the variation is playable
// without authoring. Different colors may touch, which is why each picture is
// verified with the color solver rather than the monochrome one.
const colorPackId = 'nonograms-color-aviary'

function colorLevel(id: string, title: string, rows: string, introduction?: string) {
  const picture = rows.split('/')
  return {
    levelId: 'nonograms-color-' + id, levelRevision: 1, title,
    content: fromColorPicture(picture, pictureColors(picture)), ruleset: 1, introduction,
  }
}

export const nonogramColorPack = {
  id: colorPackId,
  revision: 1,
  coverFile: 'packages/nonograms/pack-art/color-aviary-portrait.webp',
  data: {
    format: 2 as const, game: nonogramsId,
    title: 'Painted Aviary',
    description: 'Reveal pixel-art birds, blossoms, and pond life in a palette of colors. Different colors may touch, so read each run’s color as well as its length.',
    chapters: [{
      id: 'chapter-1', title: 'Painted Aviary',
      description: 'Six small pixel pictures. Start with the blue egg, then follow the garden down to the water.',
      theme: 'default' as const, rules,
      puzzles: [
        colorLevel('1', 'Blue Egg', '..oo./.obbo/.obbo/..oo./.ggg.'),
        colorLevel('2', 'Garden Frame', '........../..bbbbbb../..b....b../..b.oo.b../..b.oo.b../..b....b../..bbbbbb../....gg..../...gggg.../....gg....'),
        colorLevel('3', 'River Fish', '........../...oooo.../..oooooo../.oobboooo./.oobboooo./..oooooo../...oooo.../.....o..../....o...../..........'),
        colorLevel('4', 'Bottlebrush', '....gg..../...gggg.../....gg..../..rrggrr../.rrrggrrr./..rrggrr../....gg..../....gg..../...gggg.../....gg....'),
        colorLevel('5', 'Red Bird', '.............../.....rrrr....../....rrrrrr...../...rrrrrrrr..../...rr....rr..../...rr.bb.rr..../...rr.bb.rr..../...rrrrrrrr..../....rrrrrr...../.....rrrr....../......gg......./......gg......./.....gggg....../......gg......./...............'),
        colorLevel('6', 'Gum Blossom', '.............../......gg......./......gg......./......gg......./..rr..gg..rr.../.rrrr.gg.rrrr../rrrryyggyyrrrr./.rrrr.gg.rrrr../..rr..gg..rr.../......gg......./......gg......./....gggggg...../......gg......./......gg......./...............', 'The garden ends under a flowering gum. Reveal the blossom at the top of the tree.'),
      ],
    }],
  },
}

// Seed the original revision first so old saves and links can still resolve.
export const nonogramBuiltInPacks: readonly BuiltInPack[] = [{
  id, revision: starterPack.revision, coverFile,
  data: {
    format: 2, game: nonogramsId, title: starterPack.title, description: starterPack.description,
    chapters: [{
      id: 'chapter-1', title: starterPack.title, description: starterPack.description,
      theme: 'cockatoos', rules,
      puzzles: starterPack.puzzles.map(({ id, title, puzzle }) => ({
        levelId: 'nonograms-' + id, title, content: puzzle, ruleset: 1,
      })),
    }],
  },
}, {
  id, revision: 2, coverFile,
  chapterCoverFiles: {
    'chapter-1': 'packages/nonograms/pack-art/chapter-art/cockatoos-in-the-nest-hollow.webp',
    'chapter-2': 'packages/nonograms/pack-art/chapter-art/cockatoos-first-flight.webp',
    'chapter-3': 'packages/nonograms/pack-art/chapter-art/cockatoos-along-the-water.webp',
    'chapter-4': 'packages/nonograms/pack-art/chapter-art/cockatoos-a-trail-of-seeds.webp',
    'chapter-5': 'packages/nonograms/pack-art/chapter-art/cockatoos-over-the-ridge.webp',
    'chapter-6': 'packages/nonograms/pack-art/chapter-art/cockatoos-the-new-grove.webp',
  },
  data: {
    format: 2, game: nonogramsId, title: starterPack.title,
    description: "From a hatchling’s first flight to a grove of its own, reveal the pictures that lead the cockatoos to a new nest.",
    chapters: [
      { id: 'chapter-1', title: "In the Nest Hollow", description: "A chick hatches high in a gum tree. Reveal the shapes around the nest, then spot the first sign of a storm.", theme: 'cockatoos', rules, puzzles: [
        originalLevel('egg'),
        originalLevel('nest'),
        pictureLevel(3, "Seed", '...../####./.##../##.../#....'),
        pictureLevel(4, "Shell Chip", '##.##/##.##/####./.###./..#..'),
        pictureLevel(5, "Gum Leaf", '...##/..###/####./####./#....'),
        originalLevel('feather'),
        pictureLevel(7, "Morning Sun", '...../.###./#####/.###./.....'),
        pictureLevel(8, "Bark Flake", '..######../...###.#../####...#../####....../####.#..../#.####..../..####..../..####..../....####../....####..'),
        pictureLevel(9, "Bud", '.###./#####/.###./...../.....'),
        pictureLevel(10, "Perching Foot", '##..##..##/##..#...##/##..###.##/##..##..##/#######.##/##########/##.###..../....###.../...###..../...##.....'),
        pictureLevel(11, "Chick", '...#./..###/.###./###.#/.###.'),
        pictureLevel(12, "Raindrop", '...../.###./.###./#####/.###.'),
        pictureLevel(13, "Wind in the Leaves", '...##/#####/.###./..###/....#'),
        pictureLevel(14, "Storm Cloud", '....###.../...#####../...#####../..######../.########./########.#/#########./########../..##..##../...#..#...', "A storm rolls in. Find the hollow the flock can shelter in until the sky clears."),
      ] },
      { id: 'chapter-2', title: "First Flight", description: "The rain has passed, but the old nest is exposed. Follow the shapes the young cockatoo sees on its first flight.", theme: 'cockatoos', rules, puzzles: [
        originalLevel('wings'),
        pictureLevel(16, "Small Branch", '....#/...##/...#./####./##...'),
        pictureLevel(17, "Wind Vane", '....##..../....##..../..####.###/..########/########../########../.....#..../.....##.../..######../..######..'),
        pictureLevel(18, "Sloped Roof", '...../.###./##.##/.#.#./.###.'),
        originalLevel('cockatoo'),
        pictureLevel(20, "Sunbeam", '###../.##../..#../...##/....#'),
        pictureLevel(21, "Seed Pod", '......##../.....###../....####../..#.####../..######../..######../#.######../########../.#####..../..####....'),
        pictureLevel(22, "Low Fence", '##..##..##/##..##..##/##########/##########/##..##..##/#...##..##/##########/######.###/##..###.##/##..##...#'),
        { ...pictureLevel(23, "Wheelbarrow", '.......###/........##/####.###../######.#../.#.###..../..####..../..###...../..##.#..../####.##.../######....'), rules: { hideClueConflicts: true } },
        pictureLevel(24, "Soft Moss", '...../..##./.###./#####/#####'),
        pictureLevel(25, "Bee", '..##..##../..##...#../####.####./########.#/..######../..######../..##..##../..##..###./....##..../....##....'),
        pictureLevel(26, "Flower Pot", '....##..../....##..../..######../..######../....##..../....##..#./########../########.#/..######../..######..'),
        pictureLevel(27, "Garden Trowel", '..###/...##/.###./.##../##...'),
        pictureLevel(28, "Gate Latch", '###......./####.....#/##########/########.#/#...###.../....####../....##..../....##..../...##.#.../..####....'),
        pictureLevel(29, "Laundry Peg", '#.......##/###.....##/#......###/####.#..##/..######../..######../....##.#../......#.../....####../.....##...'),
        pictureLevel(30, "Hanging Cloth", '#####/.####/.####/.####/..##.'),
        pictureLevel(31, "Hilltop", '........../....#.##../......####/...#.#####/....######/..#.######/....######/..########/..########/##########'),
        pictureLevel(32, "Above the Canopy", '##......##/###.....##/####..####/###....###/...##.##../..#####.../.....#.#../.....#..../..######../..######..', "From above the trees, you can see a line of pools. Follow the water inland."),
      ] },
      { id: 'chapter-3', title: "Along the Water", description: "Keep the creek in sight. Pictures in the shallows point to a place where the flock can drink and rest.", theme: 'cockatoos', rules, puzzles: [
        pictureLevel(33, "Round Pebble", '...../.####/#####/.####/..###'),
        pictureLevel(34, "Water Reed", '......####/......####/....####../...#####.#/....##..##/....#...##/....####../.....###../....##..../....##....'),
        pictureLevel(35, "Little Fish", '##....##../##....###./####..####/..########/..########/.########./.#######../..#.####../.....#..../....##....'),
        pictureLevel(36, "Smooth Ripple", '...../.###./##.##/.###./.....'),
        pictureLevel(37, "Creek Snail", '....####../....####.#/.#.######./..########/..########/..########/.#########/##########/########../########..'),
        pictureLevel(38, "Lily Pad", '#####/###../#####/.####/..##.'),
        pictureLevel(39, "Dragonfly", '##...#..##/##..##..##/######.###/#########./..######../..#.##.#../...###..../....##..../...##...../....###...'),
        pictureLevel(40, "Foam Pool", '....##..../...###..../..######../..######../########../########../##########/########.#/##..###..#/....####..'),
        pictureLevel(41, "Frog", '..##..##../..###.##../..######../..#####.../#########./###.######/##..##..##/##..##..##/#..#####../..######..'),
        { ...pictureLevel(42, "Parted Reeds", '##......##/##......##/..##..##../.###..##../..##..##../..##..#.../.....#..../..#.##..../...#####../..######..'), rules: { timeTrial: true } },
        pictureLevel(43, "Small Waterfall", '.........######/........#######/.......########/.......########/........#######/.........######/.........######/........######./.......######../.....#######.../...########..../..########...../.##########..../############.../.##########....'),
        pictureLevel(44, "River Shell", '....##..../....###.../.######..#/##########/##########/##########/..######../..######../..######../..#####...'),
        pictureLevel(45, "Duck", '...###..../...##...../....####../.....###../.....#####/.#..######/##########/##########/#.######../..#####...'),
        pictureLevel(46, "Wet Footprints", '###......./#.###...../..####..../..####..../........../......#.../.....#####/......####/.....###../....#####.'),
        pictureLevel(47, "Sand Scoop", '....#/...../#.##./###../##...'),
        pictureLevel(48, "Bank Ramp", '........##/......#.##/......####/.....#.###/....#.####/....######/..########/..########/########../########..', "The tracks leave the water here. Follow them up the bank into the woodland."),
      ] },
      { id: 'chapter-4', title: "A Trail of Seeds", description: "The creek bends away. Look for opened pods and dropped seeds to trace where other cockatoos have been feeding.", theme: 'cockatoos', rules, puzzles: [
        pictureLevel(49, "Gum Blossom", '.###./.####/#####/...../.##..'),
        pictureLevel(50, "Open Pod", '#......###/###.....##/####..####/####..####/..########/..########/..######../..######../.#####..../..####....'),
        pictureLevel(51, "Ant", '##......##/##......##/..######../...#####../....##..../....##..../.#######../..######../##########/##########'),
        pictureLevel(52, "Fallen Acorn", '....##..../....##..../..#.####../########../#########./##########/..######../..######../....##..../...#......'),
        pictureLevel(53, "Seed Cup", '...../#####/.###./.###./..#..'),
        pictureLevel(54, "Torn Husk", '##....####/##....####/###...####/###...####/..#######./..#####.../....####../....####../.....#..../...#.#....'),
        pictureLevel(55, "Green Sprout", '.....#####/......####/.#..####../##..####../######..../######..../..####..../.#####..../....##..../.....#....'),
        pictureLevel(56, "Grass Head", '..#../.###./..#../..#../#.#..'),
        pictureLevel(57, "Thick Cone", '......#.../.....###../....######/....######/..#######./..######../##########/#########./..#####.../..#####...'),
        pictureLevel(58, "Beetle", '##......##/##.##...##/..#####..#/..######../##########/##########/..######../..######../##..##...#/#....#..##'),
        pictureLevel(59, "Round Mushroom", '...../.###./#####/...../..#..'),
        pictureLevel(60, "Rain on a Leaf", '......##../......##../.#....#.##/##......##/###...####/####..####/..######../..######../....###.../....##....'),
        pictureLevel(61, "Seed Scatter", '.##.#...../..##....../.###.#..##/######..##/.###..####/...#...###/....##..../....##..../..######../..######..'),
        pictureLevel(62, "Split Twig", '##.....###/.#......##/#.##..####/..##..####/..######.#/..######../....####../....####../....##..../....##....'),
        pictureLevel(63, "Resting Moth", '#...#/#####/.###./#####/.####'),
        pictureLevel(64, "Burr", '##..##..##/##..##..##/..####.#../..#######./#########./##########/##########/###.######/##..##..##/##..##..##'),
        pictureLevel(65, "Seed Fan", '##..##..##/##..##..##/##.#######/#.########/...######./..######../..#.####../....####../.....##.#./......##..'),
        pictureLevel(66, "White Petal", '...##/..###/.####/...../..#..'),
        pictureLevel(67, "Flower Spike", '..######../..######../....#####./....####../..######../..#.#####./....####../....##.##./....##..../....#.....'),
        pictureLevel(68, "Tea Tree", '....##..../.#..##..../#.######../########../..######.#/..########/...###..##/....##...#/...#####../..######..'),
        pictureLevel(69, "Freshly Cracked Pod", '####....../####....../####....##/####....##/####....##/..##.#..##/.###.#####/..########/.....###../....####..'),
        pictureLevel(70, "Feeding Branch", '............##./..........####./.......######../......######.../.....######..../...#######...../..##########.../#############../##############./...###########./.....########../......####...../......####...../.....#####...../.....####......', "The freshest feeding signs are below the ridge. Climb to see where the other birds went."),
      ] },
      { id: 'chapter-5', title: "Over the Ridge", description: "Climb out of the woodland and use landmarks to keep your bearings. On the far slope, search for signs of a flock.", theme: 'cockatoos', rules, puzzles: [
        pictureLevel(71, "Trail Arrow", '....##..../....##..../......##../......##../##########/##########/..#...##../....####../....#...../....##....'),
        pictureLevel(72, "Lone Gum", '..######../..######../.########./#########./..######../..######../....###.../....##..../.#.#####../..######..'),
        pictureLevel(73, "Lookout Cairn", '..#../.##../.###./.####/#####'),
        pictureLevel(74, "Lizard", '##.....###/##....####/##########/##########/..######../..###.#.../.....###../...#####../.....####./......####'),
        pictureLevel(75, "Rock Shelf", '##########/##########/########../########../#....###../...#####../....######/.....####./....#..#../..........'),
        pictureLevel(76, "Bracken", '##..##..##/##..#..###/..#######./..######../...####.../....##..../....####../..#######./..#.##..../.....#....'),
        pictureLevel(77, "Leaf Shadow", '......####/....#.####/....######/....######/....####../....####../...####.../##.###..../#..##...../##........'),
        pictureLevel(78, "Wide Sky", '.####/#####/..###/...../.....'),
        pictureLevel(79, "Fork in the Trail", '###.....##/#.....#..#/##.#...###/.##...####/.#..#####./....####../....####../..#..###../.#######../..######..'),
        pictureLevel(80, "Gully", '####..####/####..####/####..####/####.#####/.####.####/.#########/...#..####/.#########/...#####../....#####.'),
        pictureLevel(81, "Windblown Grass", '........##/.......###/...#..#.##/.#.##.####/....#.####/....######/..########/.#########/.########./########..'),
        pictureLevel(82, "Hawk in the Distance", '####....../####....../..##.#..#./..####..##/#.########/##########/..######../..######../...###..../....##....'),
        pictureLevel(83, "Quiet Cove", '#..##/##.../##..#/####./#####'),
        pictureLevel(84, "Torn Feather", '......####/......####/..#.######/..########/...#####.#/...#.###../..#.####../..##.#.#../...##...../.#.#......'),
        pictureLevel(85, "Hanging Bark", '##########/#.########/..######../.#######../...####.../..######../..#.#####./....##.#../..####.#../..#####...'),
        pictureLevel(86, "Stone Arch", '..######../..#####.#./########.#/####.#####/###..#####/####..#.##/#.......##/##....#.##/####..####/####...###'),
        pictureLevel(87, "Cloud Break", '..##./.####/#####/...../...#.'),
        pictureLevel(88, "Gum Tree Crown", '....####../....######/#.########/##########/##########/##########/..#######./..######../....##..../....##....'),
        { ...pictureLevel(89, "Crest on the Far Slope", '....##..##/..#.###.##/....######/..########/.#########/#########./..######../...######./...#.###../....###...'), rules: { hideClueConflicts: true } },
        pictureLevel(90, "The Lookout Bird", '.......##....../......###....../.......###...../........####.../.......######../.......#####.../......######.../....#######..../..########...../############.../##############./......#####..../.....#####...../....####......./...###.........', "A white crest catches the light on the far slope. The flock is close."),
      ] },
      { id: 'chapter-6', title: "The New Grove", description: "The flock has found a grove with room to settle. Check the hollows and reveal the neighbors before choosing a new nest.", theme: 'cockatoos', rules, puzzles: [
        pictureLevel(91, "Open Clearing", '#...#/##.##/...../#####/.....'),
        pictureLevel(92, "Tree Hollow", '##########/#####.####/####..####/##########/#.....####/##...#.###/####..####/####...###/####..####/##########'),
        pictureLevel(93, "Old Knothole", '..#####.../..######../###...####/####..####/##......##/##.....###/####..####/###...####/..######../...#####..'),
        pictureLevel(94, "Perch Pair", '########../########../....##..../...##.#.../..#####.../..####..../..########/..#.####.#/....##..../....##....'),
        pictureLevel(95, "Tail Feather", '.####/..###/..##./.##../.#...'),
        pictureLevel(96, "Kookaburra", '....######/...#.#####/....######/.....#####/..#.##..../...###..../########../########../####....../####......'),
        pictureLevel(97, "Woven Grasses", '##########/..########/..######../...####.../#########./##########/##########/.#..######/.#..#...../....###...'),
        pictureLevel(98, "Hollow Entrance", '....######/....######/..####...#/..##.#..##/..##....##/...#....##/###....###/###.#..###/########../########..'),
        pictureLevel(99, "Quiet Pool", '...../..###/.####/#####/.####'),
        pictureLevel(100, "Rainbow Lorikeet", '....##..../....##..../....######/....######/..######../...####.../..###...../..####..../####....../###.#.....'),
        pictureLevel(101, "Roost Branch", '........##/........##/......####/......####/#########./###.####../.#..####../....####../......###./......##..'),
        pictureLevel(102, "Moonrise", '....###.../....####../..####..../..####..../.####...../..####..../..######.#/..########/....####../....####..'),
        pictureLevel(103, "Leaning Gum", '...#######/..######.#/..######../..#.####../....###.../...#####../..#.#.#.../.#.###..../#####...../#######...'),
        pictureLevel(104, "Pair of Crests", '#.....##../##....##../###...####/#####.####/##########/##########/..######../..######../..####..../.#####....'),
        { ...pictureLevel(105, "Sheltered Nest", '##......##/##.....###/#.#.....##/##.#....##/####..####/####.#####/##########/##########/..######../..######..'), rules: { timeTrial: true, hideClueConflicts: true } },
        pictureLevel(106, "Night Star", '..#../..#../#####/..#../..#..'),
        pictureLevel(107, "The Flock Gathers", '#.....#.....#../##....##....##./###...###...###/####..####..###/###...###..###./.###...###..###/..###...###..##/..###....###.##/...###...###.##/...####.#######/..#############/.#############./############.../#######......../####...........'),
        pictureLevel(108, "Home Together", '....##..../....#.#.../.##.####../...#####../##########/##########/##.###..##/##...#..##/##.#######/##########', "The grove has room for everyone. Find the flock gathered above the new nest."),
      ] },
    ],
  },
}, nonogramColorPack]
