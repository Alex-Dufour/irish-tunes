import type { Status, Tune } from './types.ts'

/** Jours avant la prochaine échéance, à chaque répétition successive avec le même statut. */
export const INTERVALS: Record<Status, number[]> = { regular: [3, 6, 14], ready: [30, 60, 120] }
export const PER_DAY = 3

export function localDay(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}
export function addDays(day: string, n: number): string {
  return new Date(Date.parse(day) + n * 864e5).toISOString().slice(0, 10)
}
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5)

export function practice(tune: Tune, status: Status, today: string): Tune {
  // Deux appuis le même jour ne comptent que pour une répétition.
  if (tune.lastPracticed === today && tune.status === status) return tune
  const step = tune.status === status ? Math.min(tune.step + 1, INTERVALS[status].length - 1) : 0
  return { ...tune, status, step, lastPracticed: today, due: addDays(today, INTERVALS[status][step]) }
}

const isDue = (t: Tune, today: string) => t.due === null || t.due <= today

/** Retard rapporté à l'intervalle : 3 jours de retard pèsent plus sur un morceau revu tous les 3 jours. */
const urgency = (t: Tune, today: string) => daysBetween(t.due!, today) / INTERVALS[t.status!][t.step]

export interface Daily { day: string; ids: string[] }

/**
 * Les 3 morceaux du jour. La sélection reste stable toute la journée.
 * Une place est gardée pour un morceau jamais répété : sinon les révisions
 * occuperaient tout et une partie de la bibliothèque ne sortirait jamais.
 */
export function pickDaily(tunes: Tune[], today: string, previous: Daily | null): Daily {
  const known = new Set(tunes.map((t) => t.id))
  const ids = previous?.day === today ? previous.ids.filter((id) => known.has(id)) : []
  const due = tunes.filter((t) => isDue(t, today) && !ids.includes(t.id))
  const reviews = due.filter((t) => t.due !== null)
    .sort((a, b) => urgency(b, today) - urgency(a, today) || a.id.localeCompare(b.id))
  // L'id est une empreinte : ce tri donne un ordre varié, mais stable.
  const fresh = due.filter((t) => t.due === null).sort((a, b) => a.id.localeCompare(b.id))
  const hasFresh = tunes.some((t) => ids.includes(t.id) && (t.due === null || (t.lastPracticed === today && t.step === 0)))
  const queue = [...reviews.slice(0, PER_DAY - 1), ...(hasFresh ? [] : fresh.slice(0, 1))]
  for (const t of [...queue, ...reviews, ...fresh]) {
    if (ids.length >= PER_DAY) break
    if (!ids.includes(t.id)) ids.push(t.id)
  }
  return { day: today, ids }
}

export const stillToPractice = (daily: Daily, tunes: Tune[], today: string) =>
  daily.ids.map((id) => tunes.find((t) => t.id === id)).filter((t): t is Tune => !!t && isDue(t, today))
