export type GamePhase =
  | 'lobby'
  | 'ready'
  | 'mission'
  | 'mission_complete'
  | 'discussion'
  | 'vote'
  | 'defense'
  | 'revote'
  | 'banishment'
  | 'revealed'
  | 'night'
  | 'blindfold'
  | 'morning'
  | 'finale'

export type PlayerStatus = 'alive' | 'killed' | 'banished'
export type PlayerRole = 'traitor' | 'faithful'
export type Winner = PlayerRole | null
export type Connection = 'connecting' | 'connected' | 'disconnected'
export type SessionKind = 'tv' | 'player'

export interface Player {
  id: string
  name: string
  status: PlayerStatus
  connected: boolean
  role?: PlayerRole
}

export interface SelfPlayer {
  id: string
  name: string
  status: PlayerStatus
  role: PlayerRole | null
}

export interface NightChoice {
  name: string
  targetId: string
  targetName: string
  locked: boolean
}

export interface Session {
  kind: SessionKind
  code: string
  name?: string | null
  token?: string | null
}

export interface JoinResult {
  code: string
  token?: string | null
  name?: string | null
}

export interface GameState {
  phase: GamePhase
  players: Player[]
  candidates: Player[]
  eligible: number
  received: number
  phaseEndsAt: string | null
  selectedPlayer: string | null
  revealedRole: PlayerRole | null
  defender: string | null
  self: SelfPlayer
  fellowTraitors: string[]
  voted: boolean
  nightChoices: NightChoice[]
  nightLocked: boolean
  version: number
  missionNumber: number
  traitorCount?: number
  autoFlow: boolean
  winner: Winner
  canSkipTimer?: boolean
  isSelected?: boolean
  serverTime?: string
  receivedAt: number
}

export type GameStateResponse = Omit<GameState, 'receivedAt'> & {
  serverTime: string
}

export interface ControlResult {
  applied?: boolean
  stale?: boolean
  reason?: string | null
  phase?: GamePhase
  version?: number
  missionNumber?: number
  phaseEndsAt?: string | null
  winner?: Winner
  autoFlow?: boolean
  serverTime?: string
}

export interface TvAudioSnapshot {
  supported: boolean
  ready: boolean
  muted: boolean
  error: string
}

export interface TvAudio extends TvAudioSnapshot {
  enable: () => Promise<boolean>
  toggle: () => Promise<boolean | void>
  play: (cue: string) => void
  stop: () => void
}

export interface TvCommand {
  (action: string, value?: string | null): Promise<unknown>
}
