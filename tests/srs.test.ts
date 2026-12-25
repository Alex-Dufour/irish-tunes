import { expect, test } from 'vitest'
import { addDays, localDay, pickDaily, practice, stillToPractice } from '../src/srs.ts'
import { tune } from './helpers.ts'

const day = '2026-12-25'

test('dates locales, passage de mois et heure d’été', () => {
  expect(localDay(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05')
  expect(addDays('2026-12-30', 3)).toBe('2027-01-02')
  expect(addDays('2026-03-28', 3)).toBe('2026-03-31')
})

test('« à répéter » revient toujours avant « prêt », à chaque étape', () => {
  let regular = tune('a'), ready = tune('b'), dR = day, dP = day
  for (let i = 0; i < 5; i++) {
    regular = practice(regular, 'regular', dR)
    ready = practice(ready, 'ready', dP)
    expect(Date.parse(regular.due!) - Date.parse(dR)).toBeLessThan(Date.parse(ready.due!) - Date.parse(dP))
    dR = regular.due!; dP = ready.due!
  }
})

test("les intervalles s'allongent puis plafonnent, et repartent au changement de statut", () => {
  let t = practice(tune('a'), 'regular', day)
  expect(t.due).toBe(addDays(day, 3))
  t = practice(t, 'regular', '2027-01-01'); expect(t.due).toBe('2027-01-07')
  t = practice(t, 'regular', '2027-01-07'); expect(t.due).toBe('2027-01-21')
  t = practice(t, 'regular', '2027-01-21'); expect(t.due).toBe('2027-02-04')
  t = practice(t, 'ready', '2027-02-04'); expect(t.due).toBe('2027-03-06')
})

test('deux appuis le même jour comptent une fois', () => {
  const once = practice(tune('a'), 'regular', day)
  expect(practice(once, 'regular', day)).toEqual(once)
})

test('3 morceaux par jour, stables, et un morceau répété disparaît sans être remplacé', () => {
  const tunes = ['a', 'b', 'c', 'd', 'e'].map((id) => tune(id))
  const daily = pickDaily(tunes, day, null)
  expect(daily.ids).toHaveLength(3)
  tunes[0] = practice(tunes[0], 'regular', day)
  const again = pickDaily(tunes, day, daily)
  expect(again.ids).toEqual(daily.ids)
  expect(stillToPractice(again, tunes, day).map((t) => t.id)).toEqual(['b', 'c'])
})

test("un morceau répété ne revient qu'à son échéance", () => {
  const t = practice(tune('a'), 'regular', day)
  expect(pickDaily([t], addDays(day, 2), null).ids).toEqual([])
  expect(pickDaily([t], addDays(day, 3), null).ids).toEqual(['a'])
  const p = practice(tune('b'), 'ready', day)
  expect(pickDaily([p], addDays(day, 29), null).ids).toEqual([])
  expect(pickDaily([p], addDays(day, 30), null).ids).toEqual(['b'])
})

test('les plus en retard passent devant, avec une place pour un morceau jamais répété', () => {
  const late = (id: string, due: string) => tune(id, { status: 'regular', due, lastPracticed: '2026-12-01' })
  const tunes = [late('x', '2026-12-24'), late('y', '2026-12-10'), late('z', '2026-12-20'), tune('new'), tune('new2')]
  expect(pickDaily(tunes, day, null).ids).toEqual(['y', 'z', 'new'])
  expect(pickDaily(tunes.slice(0, 3), day, null).ids).toEqual(['y', 'z', 'x'])
})

test('un import le jour même complète la sélection', () => {
  const daily = pickDaily([tune('a')], day, null)
  expect(daily.ids).toEqual(['a'])
  expect(pickDaily([tune('a'), tune('b'), tune('c'), tune('d')], day, daily).ids).toHaveLength(3)
})
