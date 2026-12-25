import { expect, test } from 'vitest'
import { keyDistance, MAX_DISTANCE, MODES, TONICS } from '../src/music.ts'
import { normalTitle, proposeSets, replacements, sameTune, setDistance } from '../src/sets.ts'
import { keyed, seeded, tune } from './helpers.ts'

test('chaque set : 3 morceaux différents, même type, tonalités compatibles', () => {
  const rnd = seeded(7)
  const pick = <T,>(a: readonly T[]) => a[Math.floor(rnd() * a.length)]
  const tunes = Array.from({ length: 300 }, (_, i) =>
    keyed(`t${i}x`, pick(TONICS), pick(MODES), pick(['reel', 'jig', 'polka'] as const)))
  for (let run = 0; run < 20; run++) {
    const sets = proposeSets(tunes, [], null, 5, seeded(run))
    expect(sets).toHaveLength(5)
    expect(new Set(sets.flat().map((t) => t.id)).size).toBe(15)
    for (const set of sets) {
      expect(set).toHaveLength(3)
      expect(new Set(set.map((t) => t.type)).size).toBe(1)
      expect(setDistance(set)).toBeLessThan(Infinity)
      for (const [i, j] of [[0, 1], [0, 2], [1, 2]])
        expect(keyDistance(set[i], set[j])).toBeLessThanOrEqual(MAX_DISTANCE)
    }
  }
})

test('pas de set sans 3 morceaux compatibles', () => {
  expect(proposeSets([keyed('a', 'D', 'majeur'), keyed('b', 'G', 'majeur')], [], null)).toEqual([])
  expect(proposeSets([keyed('a', 'D', 'majeur'), keyed('b', 'G', 'majeur'), keyed('c', 'Eb', 'majeur')], [], null)).toEqual([])
  expect(proposeSets([keyed('a', 'D', 'majeur'), keyed('b', 'G', 'majeur'), keyed('c', 'D', 'majeur', 'jig')], [], null)).toEqual([])
})

test('les morceaux à vérifier et déjà joués restent hors des sets', () => {
  const [a, b, c] = [keyed('a', 'D', 'majeur'), keyed('b', 'G', 'majeur'), keyed('c', 'E', 'dorien')]
  expect(proposeSets([a, b, c], [], 'reel')).toHaveLength(1)
  expect(proposeSets([a, b, { ...c, toVerify: ['key'] }], [], 'reel')).toEqual([])
  expect(proposeSets([a, b, c], [c], 'reel')).toEqual([])
})

const set = [keyed('a', 'D', 'majeur'), keyed('b', 'E', 'dorien'), keyed('c', 'G', 'majeur')]
const library = [
  ...set,
  keyed('same', 'D', 'majeur'), keyed('relative', 'B', 'mineur'), keyed('near', 'A', 'dorien'),
  keyed('far', 'Eb', 'majeur'), keyed('jig', 'D', 'majeur', 'jig'), tune('unknown', { tonic: null, mode: null }),
]

test('remplaçants : même type, compatibles, du plus proche au moins proche', () => {
  const found = replacements(set, 1, library, [set[1]])
  expect(found.map((t) => t.id)).toEqual(['same', 'relative', 'near'])
  const costs = found.map((t) => setDistance([set[0], t, set[2]]))
  expect(costs).toEqual([...costs].sort((a, b) => a - b))
  for (const t of found) expect(setDistance([set[0], t, set[2]])).toBeLessThan(Infinity)
})

test("un morceau déjà joué n'est plus jamais proposé, même sous une autre version", () => {
  const other = { ...keyed('v2', 'D', 'majeur'), title: 'The Morceau same 2' }
  const played = [set[1], library[3]]
  expect(sameTune(other, library[3])).toBe(true)
  expect(replacements(set, 1, [...library, other], played).map((t) => t.id)).toEqual(['relative', 'near'])
})

test('titres équivalents', () => {
  expect(normalTitle('The Silver Spear')).toBe(normalTitle('Silver spear 2'))
  expect(normalTitle('Silver Spear, The')).toBe(normalTitle('The Silver Spear'))
  expect(normalTitle("Cooley's")).not.toBe(normalTitle('The Concertina Reel'))
})
