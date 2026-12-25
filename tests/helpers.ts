import type { Mode, Tonic, TuneType } from '../src/music.ts'
import type { Tune } from '../src/types.ts'
import type { SetTune } from '../src/sets.ts'

export const tune = (id: string, over: Partial<Tune> = {}): Tune => ({
  id, fileName: `${id}.pdf`, title: `Morceau ${id}`, type: 'reel', tonic: 'D', mode: 'majeur', toVerify: [],
  analysis: 'done', status: null, step: 0, lastPracticed: null, due: null, ...over,
})
export const keyed = (id: string, tonic: Tonic, mode: Mode, type: TuneType = 'reel') =>
  tune(id, { tonic, mode, type }) as SetTune

/** Générateur pseudo-aléatoire reproductible. */
export function seeded(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296
    return seed / 4294967296
  }
}
