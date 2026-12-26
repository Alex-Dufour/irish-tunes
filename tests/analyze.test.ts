import { expect, test } from 'vitest'
import { applyAnalysis, mediaType, parseAnswer, prompt, type Analysis } from '../src/analyze.ts'
import { tune } from './helpers.ts'

const a: Analysis = {
  keySignature: 2, title: "Cooley's Reel", titleSure: true,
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

const answer = (morceaux: unknown[]) => JSON.stringify({ lot: 'K7F2', morceaux })
test('la réponse est lue même entourée de texte', () => {
  const { code, analyses } = parseAnswer(`Voici :\n\`\`\`json\n${answer([{ n: 1, ...a, finalNotes: 'E' }])}\n\`\`\`\nBonne musique !`)
  expect(code).toBe('K7F2')
  expect(analyses.get(1)).toEqual(a)
})
test('une entrée invalide n’empêche pas de lire les autres', () => {
  const { analyses } = parseAnswer(answer([{ n: 1, ...a, mode: 'phrygien' }, { n: 2, ...a }, null]))
  expect([...analyses.keys()]).toEqual([2])
})
test('réponse coupée, autre texte ou consigne collée par erreur : refus', () => {
  for (const text of ['', 'bonjour', answer([{ n: 1, ...a }]).slice(0, -20), '{"lot": 3}', prompt('K7F2', 25)])
    expect(() => parseAnswer(text)).toThrow('réponse complète')
})
