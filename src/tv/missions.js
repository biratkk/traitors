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
    siteKey: 'pattern',
    pitch: 'Three teams study one coloured pattern, then rebuild it from memory.',
    players: 'Everyone plays in three teams. Split the group evenly.',
    prepLead:
      'A guest draws three grids and splits the counters before play. That guest can still play.',
    roomTimer:
      'The room timer covers the brief and play. The study and build clock is separate.',
    activity: [
      { kind: 'study', label: 'Study', seconds: 25 },
      { kind: 'build', label: 'Build', seconds: 90 },
    ],
    materials: [
      'Three 4 × 4 grids on A4 paper',
      'Three identical sets of 36 counters',
      'Six counters each in red, blue, green, yellow, white and black',
    ],
    prep: [
      'Draw one 4 × 4 grid on each of three A4 sheets.',
      'Split the counters into three identical sets. Each set needs six of each colour.',
      'Put one grid and one set at each team table.',
      'Leave the pattern to the TV. It appears when the group starts the 25-second study.',
    ],
    play: [
      'Study the pattern for 25 seconds. The TV hides it when the study ends.',
      'Each team rebuilds its grid from memory in 90 seconds.',
      'Count matching squares across all three teams. Colour and position must both match.',
      'Agree the score as a group and write it down.',
    ],
    scoring:
      'One point for every five correct squares across all three teams. Maximum nine. A perfect set is 48 squares.',
    note:
      'The TV shows the pattern for the study. The group counts matching squares together.',
  },
  {
    id: 'hunt',
    number: 2,
    title: 'The House Ledger',
    siteKey: 'hunt',
    pitch:
      'Find numbered cards around the house and copy their letters into the right order.',
    players: 'Everyone fetches letters. One guest stays at the TV as the writer.',
    prepLead:
      'A guest writes and places the cards before play. That guest can still play.',
    roomTimer:
      'Use the room timer. There is no separate activity clock.',
    activity: [],
    prepKey:
      '1 M · 2 T · 3 K · 4 A · 5 V · 6 E · 7 L · 8 R · 9 O · 10 P · 11 N · 12 S',
    materials: [
      '12 cards numbered 1 to 12',
      'One letter on each card',
      'One pen and paper at the TV',
    ],
    prep: [
      'Number 12 cards from 1 to 12.',
      'Write the matching letter on each card. The letter key is in this checklist.',
      'Put the cards around the room before play. Leave them there.',
      'Put a pen and paper beside the TV.',
      'Leave the six-number order to the TV. It appears when play starts.',
    ],
    play: [
      'The TV gives six numbers in order.',
      'Runners find each numbered card and call back its letter.',
      'The writer fills six slots in the TV order. Position and letter must both match.',
      'After time, check the six slots against the letters on the TV.',
      'Leave every card where it is.',
    ],
    scoring:
      'One point for each correct slot. Three bonus points when all six slots are correct. Maximum nine.',
    note:
      'The TV shows six numbers. The group checks the letters together.',
  },
  {
    id: 'words',
    number: 3,
    title: 'The Coded Letter',
    siteKey: 'words',
    pitch: 'Ten letters, two minutes, three words of at least four letters.',
    players: 'Everyone plays, in one group or in small teams.',
    prepLead: 'A guest sets out paper and pens. No props need making.',
    roomTimer:
      'The room timer covers the brief and play. The word clock is separate.',
    activity: [{ kind: 'write', label: 'Writing', seconds: 120 }],
    materials: ['Paper and pens for the group', 'A dictionary for disputes'],
    prep: [
      'Set out paper and pens for the group.',
      'Agree what counts as a word and a name before the clock starts.',
      'Leave the ten letters to the TV. They appear when play starts.',
    ],
    play: [
      'Use the ten letters on the TV.',
      'Write three different English words in two minutes.',
      'Each word needs at least four letters.',
      'Use a letter only as often as it appears in the set. You can reuse the set for each word.',
      'No names and no abbreviations. Agree the words as a group.',
    ],
    scoring: 'Three points for each valid word. Maximum nine for three words.',
    note:
      'The TV shows ten letters. The group agrees which words count.',
  },
  {
    id: 'toss',
    number: 4,
    title: 'The Courtyard Toss',
    siteKey: 'toss',
    pitch: 'Sink four numbered cups in the order the TV gives you.',
    players: 'Everyone plays, taking turns at the throw line.',
    prepLead:
      'A guest numbers the cups and sets the throw line before play. That guest can still play.',
    roomTimer:
      'Use the room timer. There is no separate activity clock.',
    activity: [],
    materials: [
      'Six stable cups or bowls, numbered 1 to 6',
      'Three soft beanbags or rolled socks',
      'Tape for the throw line',
    ],
    prep: [
      'Number six stable cups or bowls from 1 to 6. Put the numbers on the side facing the throw line.',
      'Clear the floor behind and beside the cups.',
      'Tape a throw line a comfortable distance in front.',
      'Put three beanbags or rolled socks at the line.',
      'Leave the four-cup order to the TV. It appears when play starts.',
    ],
    play: [
      'The TV gives four cups in order.',
      'Throw one at a time from behind the line.',
      'Only a hit on the next cup in the order counts. A miss or a wrong cup scores nothing.',
      'Stop when all four are hit or the room timer ends.',
    ],
    scoring:
      'Two points for each cup hit in order. One bonus point for all four. Maximum nine.',
    note:
      'Agree the tipped-cup rule before the first throw. The group counts the sequence together.',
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
