import { keyDistance, MAX_DISTANCE, type Key, type TuneType } from './music.ts'
import type { Tune } from './types.ts'

export type SetTune = Tune & Key & { type: TuneType }

/** Seuls les morceaux au type et à la tonalité connus et vérifiés entrent dans un set. */
export const isUsable = (t: Tune): t is SetTune =>
  !!t.type && !!t.tonic && !!t.mode && !t.toVerify.includes('type') && !t.toVerify.includes('key')

/** « The Silver Spear » et « Silver spear 2 » : deux versions du même morceau. */
export const normalTitle = (title: string) =>
  title.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/,\s*the\s*$/, '').replace(/^\s*the\s+/, '').replace(/\s*\(?\d+\)?\s*$/, '').replace(/[^a-z0-9]/g, '')

export const sameTune = (a: Tune, b: Tune) =>
  a.id === b.id || (normalTitle(a.title) !== '' && normalTitle(a.title) === normalTitle(b.title))

/** Distance totale d'un set, chaque paire prise dans l'ordre de jeu. Infinity si une paire est incompatible. */
export function setDistance(tunes: Key[]): number {
  let total = 0
  for (let i = 0; i < tunes.length; i++)
    for (let j = i + 1; j < tunes.length; j++) {
      const d = keyDistance(tunes[i], tunes[j])
      if (d > MAX_DISTANCE) return Infinity
      total += d
    }
  return total
}

export const isPlayed = (t: Tune, played: Tune[]) => played.some((p) => sameTune(p, t))

function shuffle<T>(items: T[], random: () => number): T[] {
  const a = [...items]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/** Propose jusqu'à `count` sets sans morceau commun. */
export function proposeSets(
  tunes: Tune[], played: Tune[], type: TuneType | null, count = 5, random = Math.random,
): SetTune[][] {
  let pool = shuffle(tunes.filter(isUsable).filter((t) => (!type || t.type === type) && !isPlayed(t, played)), random)
  const sets: SetTune[][] = []
  for (const first of [...pool]) {
    if (sets.length >= count) break
    if (!pool.includes(first)) continue
    const mates = pool.filter((t) => t.type === first.type && !sameTune(t, first) && setDistance([first, t]) < Infinity)
    let best: SetTune[] | null = null
    let bestCost = Infinity
    for (const b of mates)
      for (const c of mates) {
        if (sameTune(b, c)) continue
        // À proximité égale, un set qui change de tonalité est plus intéressant.
        const monotone = keyDistance(first, b) === 0 && keyDistance(b, c) === 0
        const cost = setDistance([first, b, c]) + (monotone ? 4 : 0)
        if (cost < bestCost) { best = [first, b, c]; bestCost = cost }
      }
    if (!best) continue
    const chosen = best
    sets.push(chosen)
    pool = pool.filter((t) => !chosen.some((c) => sameTune(c, t)))
  }
  return sets
}

/** Remplaçants de set[index], du plus proche au moins proche des deux autres morceaux. */
export function replacements(set: SetTune[], index: number, tunes: Tune[], played: Tune[]): SetTune[] {
  return tunes.filter(isUsable)
    .filter((t) => t.type === set[index].type && !isPlayed(t, played) && !set.some((s) => sameTune(s, t)))
    .map((t) => ({ t, d: setDistance(set.map((s, i) => (i === index ? t : s))) }))
    .filter((x) => x.d < Infinity)
    .sort((a, b) => a.d - b.d || a.t.title.localeCompare(b.t.title))
    .map((x) => x.t)
}
