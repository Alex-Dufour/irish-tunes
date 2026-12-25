import { expect, test } from 'vitest'
import { applyAnalysis, mediaType, type Analysis } from '../src/analyze.ts'
import { tune } from './helpers.ts'

const a: Analysis = {
  keySignature: 2, finalNotes: 'E, E', tonalEvidence: '', title: "Cooley's Reel", titleSure: true,
  type: 'reel', typeSure: true, tonic: 'E', mode: 'dorien', keySure: true,
}
const blank = tune('x', { analysis: 'pending', title: 'fichier', type: null, tonic: null, mode: null })

test('une analyse sûre et cohérente ne laisse rien à vérifier', () => {
  expect(applyAnalysis(blank, a)).toMatchObject({ title: "Cooley's Reel", tonic: 'E', mode: 'dorien', toVerify: [], analysis: 'done' })
})
test('incertain, absent ou contraire à l’armure : à vérifier', () => {
  expect(applyAnalysis(blank, { ...a, keySure: false }).toVerify).toEqual(['key'])
  expect(applyAnalysis(blank, { ...a, mode: 'majeur' }).toVerify).toEqual(['key'])
  expect(applyAnalysis(blank, { ...a, title: null, type: null, tonic: null })).toMatchObject({ title: 'fichier', toVerify: ['title', 'type', 'key'] })
})
test('formats', () => {
  expect(mediaType('a.b.PDF')).toBe('application/pdf')
  expect(mediaType('x.JPEG')).toBe('image/jpeg')
  expect(mediaType('.DS_Store')).toBeUndefined()
})
