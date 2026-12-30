import type { LevelJson, ThemeId } from './types.ts'

export const chaptersEn = {
  dawn: ['Dawn', 'Meet the wind between heat and cold'],
  ember: ['Ember', 'Ride the heat over the hills'],
  frost: ['Frost', 'Find a path across the ice'],
  night: ['Night', 'Sail between islands in the sky'],
  candy: ['Candy', 'Pop a path through the balloons'],
  cosmos: ['Stars', 'Bend your flight around the stars'],
} satisfies Record<ThemeId, [string, string]>

function copy(name: string, tagline: string, text: string, hint?: string) {
  return { name, tagline, win: { title: name, text }, hint }
}

export const levelsEn: Record<string, Pick<LevelJson, 'name' | 'tagline' | 'win' | 'hint'>> = {
  'luo-yu': copy(
    'Feather',
    'Warm air rises',
    'A little heat lifts a feather. That is how a breeze begins.',
    'Tap the hill to lift the plane with heat.',
  ),
  'fu-yao': copy(
    'Soar',
    'Ride the updraft',
    'With the sky at your back, the south is calling.',
    'Heat the foot of the hill to send wind uphill.',
  ),
  'chen-bi': copy(
    'Dive',
    'Cold air sinks',
    'A moon sinks into still water. Cold can guide you, too.',
    'Tap to bring the plane down with cold air.',
  ),
  'chao-xi': copy('Tides', 'Time the changing wind', 'You left at high tide and landed at low tide.'),
  'hui-gui': copy('Return', 'Catch the wind home', 'However far you fly, the wind remembers the way home.'),
  'ying-huo': copy('Embers', 'Use the campfire', 'Someone left a fire burning. You borrowed its glow.'),
  'bing-jiao': copy('Ice Pit', 'Skirt the cold air', 'Where the cold blocked your path, warmth found a way around.'),
  'gu-feng': copy('Gust', 'Dodge the headwind', 'When the wind stood in your way, you flew over it.'),
  'zhong-bai': copy('Swing', 'Find the rhythm', 'Tick, tock, tick… now!'),
  'fen-feng': copy('Blaze', 'Fan the flames', 'A warm wind spills over the ridge.'),
  'chu-shuang': copy('Frost', 'Mind the sinking air', 'The leaves felt it first. Then came the wind.'),
  'bing-chuan': copy('Glacier', 'Climb three icy steps', 'Ice takes ages to climb a step. You did it in a breath.'),
  'xue-dong': copy('Cave', 'Fly through the mountain', 'The wind knew the mountain was hollow.'),
  'ni-lu': copy('Drift', 'Turn against the wind', 'Flying against the wind showed you its shape.'),
  'tian-qian': copy('Gorge', 'Cross the deep valley', 'You found a way down and a way back up.'),
  'zhui-xing': copy('Comet', 'Rise above fallen stars', 'You lit the fallen stars again.'),
  'hui-yin': copy('Echo', 'Listen inside the hill', 'You called to the wind. It answered three times.'),
  'tian-ti': copy('Steps', 'Climb the stone pillars', 'Step by step, the wind carried you skyward.'),
  'chuan-tang': copy('Draft', 'Catch a passing breeze', 'Leave the door open and the wind will find its way in.'),
  'gui-xu': copy('Haven', 'Find the hidden passage', 'All winds meet here, each giving as much as it takes.'),
  'luo-ying': copy('Bloom', 'Dive into the colors', 'Pop, pop, pop! A path opens in the clouds.'),
  'feng-ling': copy('Chime', 'Bounce to turn', 'Every little chime marks a turn.'),
  'kou-men': copy('Knock', 'Pop balloons to find the gate', 'Knock, knock. The gate swings open.'),
  'yun-tan': copy('Leap', 'Jump between the clouds', 'Nothing under your feet, a sky full of joy.'),
  'man-tian': copy('Glow', 'Light up the sky', 'You set a whole sky free.'),
  'xing-huan': copy(
    'Halo',
    'Fly through a ring',
    'A circle of light tossed you into the sky.',
    'Fly through the ring to change direction.',
  ),
  'dan-gong': copy('Sling', 'Chain two boosts', 'Gravity gives a free ride.'),
  'gui-dao': copy('Orbit', 'Circle the star', 'What felt like falling was an orbit.'),
  'shuang-xing': copy(
    'Twins',
    'Follow the pull of two stars',
    'Across the night sky, two stars hold each other close.',
  ),
  'xing-hai': copy(
    'Galaxy',
    'Use all you have learned',
    'The wind started in your hands and swept across a sea of stars.',
  ),
}
