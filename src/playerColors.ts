// Pastel identity colours. The same id always gets the same token on the TV
// and the player phone. Dark ink keeps the initial readable on each swatch.
const PLAYER_COLORS = [
  '#c3a0fa',
  '#79bdf5',
  '#8fd4a2',
  '#ffc85a',
  '#ff8a80',
  '#f7a6c8',
  '#9fe3d5',
  '#f5c99b',
]

export function playerColor(id: string): string {
  let hash = 0
  for (let index = 0; index < id.length; index += 1) {
    hash = (hash * 31 + id.charCodeAt(index)) >>> 0
  }
  return PLAYER_COLORS[hash % PLAYER_COLORS.length]
}
