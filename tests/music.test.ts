import { expect, test } from 'vitest'
import { keyDistance, keyName, MAX_DISTANCE, signature, type Key, type Mode, type Tonic } from '../src/music.ts'

const k = (tonic: Tonic, mode: Mode): Key => ({ tonic, mode })

test('deux dièses : Ré majeur, Mi dorien, La mixolydien et Si mineur', () => {
  for (const key of [k('D', 'majeur'), k('E', 'dorien'), k('A', 'mixolydien'), k('B', 'mineur')])
    expect(signature(key)).toBe(2)
  expect(signature(k('G', 'majeur'))).toBe(1)
  expect(signature(k('A', 'dorien'))).toBe(1)
  expect(signature(k('G', 'mineur'))).toBe(-2)
})

test('noms français', () => {
  expect(keyName(k('E', 'dorien'))).toBe('Mi dorien')
  expect(keyName(k('Bb', 'majeur'))).toBe('Si♭ majeur')
})

test('du plus proche au moins proche', () => {
  const D = k('D', 'majeur')
  expect(keyDistance(D, D)).toBe(0)
  expect(keyDistance(D, k('B', 'mineur'))).toBe(1) // tonalité relative
  expect(keyDistance(D, k('G', 'majeur'))).toBe(1) // enchaînement courant
  expect(keyDistance(k('E', 'dorien'), D)).toBe(1) // enchaînement courant
  expect(keyDistance(D, k('A', 'dorien'))).toBe(2) // armures voisines
  expect(keyDistance(D, k('D', 'mineur'))).toBe(2) // même tonique
  expect(keyDistance(D, k('F', 'majeur'))).toBeGreaterThan(MAX_DISTANCE)
})

test("le sens de l'enchaînement compte", () => {
  expect(keyDistance(k('G', 'majeur'), k('A', 'majeur'))).toBe(1)
  expect(keyDistance(k('A', 'majeur'), k('G', 'majeur'))).toBeGreaterThan(MAX_DISTANCE)
})
