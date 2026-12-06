// Muted identity colours from the manor palette. The same id always gets the
// same token on the TV and the player phone.
const PLAYER_COLORS = [
  '#8f403a',
  '#7d5d28',
  '#52694a',
  '#4f6b82',
  '#7a5570',
  '#8a5a3b',
  '#3f7470',
  '#6b5a86',
]

export function playerColor(id: string): string {
  let hash = 0
  for (let index = 0; index < id.length; index += 1) {
    hash = (hash * 31 + id.charCodeAt(index)) >>> 0
  }
  return PLAYER_COLORS[hash % PLAYER_COLORS.length]
}
