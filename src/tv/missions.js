// Mission briefs shown on the TV. The site text is the source for the rules.
// The dashboard generates sample material and shows timing guidance. It does
// not record, send, or score a result.

export const PATTERN_COLORS = [
  { name: 'red', hex: '#e5484d' },
  { name: 'blue', hex: '#4d7cff' },
  { name: 'green', hex: '#3ddc97' },
  { name: 'yellow', hex: '#ffd166' },
  { name: 'white', hex: '#f6f7fb' },
  { name: 'black', hex: '#15171d' },
]

export const LEDGER_LETTERS = {
  1: 'M',
  2: 'T',
  3: 'K',
  4: 'A',
  5: 'V',
  6: 'E',
  7: 'L',
  8: 'R',
  9: 'O',
  10: 'P',
  11: 'N',
  12: 'S',
}

export const MISSION_PAGES = [
  { id: 'setup', title: 'Setup' },
  { id: 'play', title: 'How to play' },
  { id: 'scoring', title: 'Scoring' },
  { id: 'timing', title: 'Timing' },
  { id: 'challenge', title: 'Challenge' },
]

export const MISSION_PAGE_COUNT = MISSION_PAGES.length

// Each set has at least three common English words of four or more letters.
// The dashboard does not check the words the group writes.
const WORD_SETS = [
  ['A', 'D', 'E', 'I', 'N', 'O', 'P', 'R', 'S', 'T'],
  ['A', 'E', 'G', 'I', 'L', 'N', 'O', 'R', 'S', 'T'],
  ['A', 'C', 'E', 'H', 'L', 'O', 'P', 'R', 'S', 'T'],
  ['A', 'B', 'E', 'I', 'L', 'N', 'O', 'R', 'S', 'T'],
]

export const MISSION_CYCLE = [
  {
    id: 'pattern',
    number: 1,
    title: 'The Portrait Grid',
    setup: [
      'Split into three teams.',
      'Give each team a 4 × 4 grid and six counters in each colour: red, blue, green, yellow, white and black.',
    ],
    roomTimer:
      'The room timer covers the mission. The challenge clock is separate.',
    activity: [
      { kind: 'study', label: 'Study', seconds: 25 },
      { kind: 'build', label: 'Build', seconds: 90 },
    ],
    materials: [
      'Three 4 × 4 grids on A4 paper',
      'Three identical sets of 36 counters',
      'Six counters each in red, blue, green, yellow, white and black',
    ],
    play: [
      'Study the pattern for 25 seconds.',
      'Each team rebuilds its grid in 90 seconds.',
    ],
    scoring:
      'One point per five matching squares across all teams, up to nine. Colour and position must both match.',
  },
  {
    id: 'hunt',
    number: 2,
    title: 'The House Ledger',
    setup: [
      'Number 12 cards and write one letter on each. Use the key in Mission supplies.',
      'Place the cards around the room.',
      'Put a pen and paper by the TV.',
    ],
    roomTimer: 'Use the room timer. There is no separate activity clock.',
    activity: [],
    materials: [
      '12 cards numbered 1 to 12',
      'One letter on each card',
      'One pen and paper at the TV',
    ],
    play: [
      'The TV gives six numbers in order.',
      'Find each card and call back its number and letter.',
      'The writer fills the slots in that order.',
      'Leave the cards in place.',
    ],
    scoring:
      'One point per correct slot. Position and letter must both match. Three bonus points for all six. Maximum nine.',
  },
  {
    id: 'words',
    number: 3,
    title: 'The Coded Letter',
    setup: [
      'Set out paper and pens.',
      'Agree what counts as a word before the clock starts.',
    ],
    roomTimer:
      'The room timer covers the mission. The word clock is separate.',
    activity: [{ kind: 'write', label: 'Writing', seconds: 120 }],
    materials: ['Paper and pens for the group', 'A dictionary for disputes'],
    play: [
      'Use the ten letters on the TV.',
      'Write three different English words in two minutes.',
      'Use four or more letters in each word.',
      'Use each tile once per word.',
      'No names or abbreviations.',
    ],
    scoring: 'Three points per valid word. Maximum nine.',
  },
  {
    id: 'toss',
    number: 4,
    title: 'The Courtyard Toss',
    setup: [
      'Number six cups 1 to 6.',
      'Tape a throw line a comfortable distance away.',
      'Put three soft beanbags or rolled socks at the line.',
    ],
    roomTimer: 'Use the room timer. There is no separate activity clock.',
    activity: [],
    materials: [
      'Six stable cups or bowls, numbered 1 to 6',
      'Three soft beanbags or rolled socks',
      'Tape for the throw line',
    ],
    play: [
      'The TV gives four cups in order.',
      'Throw one at a time from behind the line.',
      'Only the next cup in order counts.',
      'Agree the tipped-cup rule before the first throw.',
      'Stop when all four are hit or the room timer ends.',
    ],
    scoring:
      'Two points per cup hit in order. One bonus point for all four. Maximum nine.',
  },
]

export function normalizeMissionNumber(value) {
  const number = Number(value)
  return Number.isInteger(number) && number > 0 ? number : 1
}

export function missionForNumber(value) {
  const number = normalizeMissionNumber(value)
  return MISSION_CYCLE[(number - 1) % MISSION_CYCLE.length]
}

function mulberry32(seed) {
  let value = seed >>> 0
  return function random() {
    value = (value + 0x6d2b79f5) >>> 0
    let mixed = value
    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1)
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61)
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}

function shuffled(items, random) {
  const copy = [...items]
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(random() * (index + 1))
    ;[copy[index], copy[swap]] = [copy[swap], copy[index]]
  }
  return copy
}

function hashSeed(value) {
  const text = String(value ?? '')
  let hash = 2166136261
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

export function missionMaterial(mission, missionNumber, seed = '') {
  const number = normalizeMissionNumber(missionNumber)
  const random = mulberry32(
    hashSeed(`${seed}:${number}`) + mission.number * 97,
  )

  if (mission.id === 'pattern') {
    // Six counters of each colour make 36. Draw 16, so no colour is ever
    // needed more than six times.
    const bag = PATTERN_COLORS.flatMap((color, index) =>
      Array.from({ length: 6 }, () => index),
    )
    return {
      kind: 'pattern',
      squares: shuffled(bag, random).slice(0, 16),
    }
  }

  if (mission.id === 'hunt') {
    return {
      kind: 'slots',
      numbers: shuffled(
        Array.from({ length: 12 }, (_, index) => index + 1),
        random,
      ).slice(0, 6),
    }
  }

  if (mission.id === 'words') {
    return {
      kind: 'letters',
      letters: WORD_SETS[Math.floor(random() * WORD_SETS.length)],
    }
  }

  return {
    kind: 'order',
    numbers: shuffled(
      Array.from({ length: 6 }, (_, index) => index + 1),
      random,
    ).slice(0, 4),
  }
}
