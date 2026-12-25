// Tonalités : noms, armures et règles de proximité. Aucune IA ici.

export const TYPES = [
  'reel', 'jig', 'slip jig', 'slide', 'hornpipe', 'polka', 'barndance', 'valse',
  'strathspey', 'highland', 'mazurka', 'marche', 'set dance', 'air', 'autre',
] as const
export type TuneType = (typeof TYPES)[number]

export const MODES = ['majeur', 'dorien', 'mixolydien', 'mineur'] as const
export type Mode = (typeof MODES)[number]

export const TONICS = [
  'C', 'C#', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'Gb', 'G', 'G#', 'Ab', 'A', 'Bb', 'B',
] as const
export type Tonic = (typeof TONICS)[number]

export interface Key { tonic: Tonic; mode: Mode }

const FRENCH: Record<string, string> = { C: 'Do', D: 'Ré', E: 'Mi', F: 'Fa', G: 'Sol', A: 'La', B: 'Si' }

export const tonicName = (t: Tonic) => FRENCH[t[0]] + (t[1] === '#' ? '♯' : t[1] === 'b' ? '♭' : '')
export const keyName = (k: Key) => `${tonicName(k.tonic)} ${k.mode}`

/** Position sur le cycle des quintes = nombre de dièses (+) ou bémols (−) de la gamme majeure. */
const FIFTHS: Record<Tonic, number> = {
  Gb: -6, Db: -5, Ab: -4, Eb: -3, Bb: -2, F: -1, C: 0, G: 1, D: 2, A: 3, E: 4, B: 5, 'F#': 6, 'C#': 7, 'G#': 8,
}
const MODE_OFFSET: Record<Mode, number> = { majeur: 0, mixolydien: -1, dorien: -2, mineur: -3 }

/** Armure de la tonalité : 2 = deux dièses, −1 = un bémol. */
export const signature = (k: Key) => FIFTHS[k.tonic] + MODE_OFFSET[k.mode]

/** Enchaînements courants en session, dans le sens où on les joue. */
const SESSION_CHAINS = new Set([
  'D majeur>G majeur', 'G majeur>D majeur', 'D majeur>A majeur', 'G majeur>A majeur', 'A majeur>D majeur',
  'E dorien>D majeur', 'D majeur>E dorien', 'E mineur>D majeur', 'E mineur>G majeur', 'E dorien>G majeur',
  'A dorien>G majeur', 'G majeur>A dorien', 'A dorien>D majeur', 'A mixolydien>D majeur',
  'D mixolydien>G majeur', 'B mineur>D majeur', 'D majeur>B mineur', 'B mineur>G majeur',
  'E dorien>A dorien', 'A dorien>E dorien', 'E mineur>A dorien', 'G majeur>E mineur',
  'A dorien>A majeur', 'D dorien>G majeur', 'D dorien>D majeur',
])

/** Au-delà, l'enchaînement n'est pas proposé. */
export const MAX_DISTANCE = 2

/**
 * Distance d'un enchaînement, du plus proche au moins proche :
 * 0  même tonalité
 * 1  même armure (tonalités relatives) ou enchaînement courant en session
 * 2  armures voisines (une altération d'écart) ou même tonique
 * 3+ incompatible
 */
export function keyDistance(from: Key, to: Key): number {
  if (from.tonic === to.tonic && from.mode === to.mode) return 0
  const gap = Math.abs(signature(from) - signature(to))
  if (gap === 0 || SESSION_CHAINS.has(`${from.tonic} ${from.mode}>${to.tonic} ${to.mode}`)) return 1
  if (gap === 1 || from.tonic === to.tonic) return 2
  return gap + 1
}
