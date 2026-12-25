import { expect, test, type Page } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

// Titre, type, tonique, mode. Aucune vraie partition n'est nécessaire : l'API est simulée.
const TUNES = [
  ['Alpha', 'reel', 'D', 'majeur'], ['Bravo', 'reel', 'G', 'majeur'], ['Charlie', 'reel', 'E', 'dorien'],
  ['Delta', 'reel', 'B', 'mineur'], ['Echo', 'reel', 'A', 'mixolydien'], ['Foxtrot', 'jig', 'G', 'majeur'],
] as const
const SIGNATURE: Record<string, number> = { 'D majeur': 2, 'G majeur': 1, 'E dorien': 2, 'B mineur': 2, 'A mixolydien': 2 }

/** Un PDF minimal d'une page, avec une police non incorporée. */
function pdf(text: string): string {
  const stream = `BT /F1 24 Tf 40 340 Td (${text}) Tj ET`
  const objects = [
    '<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R]/Count 1>>',
    '<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 400]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>',
    `<</Length ${stream.length}>>stream\n${stream}\nendstream`, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>',
  ]
  let out = '%PDF-1.4\n'
  const offsets = objects.map((o, i) => { const at = out.length; out += `${i + 1} 0 obj${o}endobj\n`; return at })
  const xref = out.length
  return `${out}xref\n0 6\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer<</Size 6/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF`
}

function folder(path: string): string {
  mkdirSync(path, { recursive: true })
  for (const [title] of TUNES) writeFileSync(join(path, `${title}.pdf`), pdf(title))
  writeFileSync(join(path, 'notes.txt'), 'pas une partition')
  return path
}

/** Simule l'API Claude et compte les appels. */
async function mockApi(page: Page, unsure: string[] = []) {
  const calls: string[] = []
  await page.route('https://api.anthropic.com/**', async (route) => {
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*, x-api-key, anthropic-version, anthropic-beta, content-type' }
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 200, headers })
    const body = route.request().postDataJSON()
    const name = body.messages[0].content[1].text.match(/Nom du fichier : (.*)\.pdf$/)[1]
    calls.push(name)
    const [title, type, tonic, mode] = TUNES.find((t) => t[0] === name)!
    const answer = {
      keySignature: SIGNATURE[`${tonic} ${mode}`], finalNotes: tonic, tonalEvidence: 'test', title, titleSure: true,
      type, typeSure: true, tonic, mode, keySure: !unsure.includes(title),
    }
    await route.fulfill({
      status: 200, headers, contentType: 'application/json',
      body: JSON.stringify({
        id: 'msg', type: 'message', role: 'assistant', model: body.model, stop_reason: 'end_turn', stop_sequence: null,
        content: [{ type: 'text', text: JSON.stringify(answer) }], usage: { input_tokens: 1, output_tokens: 1 },
      }),
    })
  })
  return calls
}

const tab = (page: Page, name: string) => page.getByRole('navigation').getByRole('button', { name }).click()

async function setup(page: Page, dir: string, unsure: string[] = []) {
  page.on('pageerror', (e) => { throw e })
  const calls = await mockApi(page, unsure)
  await page.goto('/')
  await tab(page, 'Réglages')
  await page.getByLabel('Clé').first().fill('sk-ant-test')
  await page.getByRole('button', { name: 'Enregistrer la clé' }).click()
  await expect(page.getByText('Clé enregistrée.')).toBeVisible()
  await tab(page, 'Bibliothèque')
  await page.getByLabel('Importer le dossier').setInputFiles(folder(dir))
  await expect(page.getByRole('status')).toContainText('6 nouveaux morceaux, 1 fichier ignoré')
  await expect(page.getByText('Analyse en cours')).toBeHidden()
  return calls
}

test('import, second import sans doublon ni appel, vérification et partition', async ({ page }, info) => {
  const dir = info.outputPath('pdf')
  const calls = await setup(page, dir, ['Echo'])
  expect([...calls].sort()).toEqual(TUNES.map((t) => t[0]))
  await expect(page.locator('.list .tune')).toHaveCount(6)

  await page.getByLabel('Importer le dossier').setInputFiles(dir)
  await expect(page.getByRole('status')).toContainText('0 nouveau morceau, 6 déjà dans ta bibliothèque')
  await expect(page.locator('.list .tune')).toHaveCount(6)
  await page.reload()
  await tab(page, 'Bibliothèque')
  await expect(page.locator('.list .tune')).toHaveCount(6)
  expect(calls).toHaveLength(6)

  await expect(page.getByRole('heading', { name: 'À vérifier' })).toBeVisible()
  await page.getByRole('button', { name: /^Echo/ }).click()
  await expect(page.locator('#score canvas')).toBeVisible()
  await expect(page.getByLabel(/Tonique/)).toHaveValue('A')
  await page.getByRole('button', { name: 'Confirmer' }).click()
  await expect(page.getByRole('heading', { name: 'À vérifier' })).toBeHidden()
  await expect(page.getByRole('button', { name: /^Echo.*La mixolydien/ })).toBeVisible()
})

test('un morceau répété disparaît puis revient à son échéance', async ({ page }, info) => {
  await page.clock.setFixedTime(new Date('2026-12-25T18:00'))
  await setup(page, info.outputPath('pdf'))
  await tab(page, 'Entraînement')
  await expect(page.locator('.card')).toHaveCount(3)
  const names = await page.locator('.card .tune b').evaluateAll((els) => els.map((e) => e.firstChild!.textContent!))
  const card = (n: string) => page.locator('.card', { hasText: n })
  await card(names[0]).getByRole('button', { name: 'À répéter régulièrement' }).click()
  await expect(card(names[0])).toHaveCount(0)
  await card(names[1]).getByRole('button', { name: 'Prêt' }).click()
  await card(names[2]).getByRole('button', { name: 'Prêt' }).click()
  await expect(page.locator('.card')).toHaveCount(0)
  await expect(page.getByText(`${names[0]} revient lundi 28 décembre`)).toBeVisible()
  await expect(page.getByText(`${names[1]} revient dimanche 24 janvier`)).toBeVisible()

  await page.clock.setFixedTime(new Date('2026-12-27T18:00'))
  await page.reload()
  await expect(page.locator('.card')).toHaveCount(3)
  for (const n of names) await expect(card(n)).toHaveCount(0)
  await page.clock.setFixedTime(new Date('2026-12-28T18:00'))
  await page.reload()
  await expect(card(names[0])).toHaveCount(1)
  await expect(card(names[1])).toHaveCount(0)
})

test('set, morceau déjà joué, remplacement, nouvelle session', async ({ page }, info) => {
  await setup(page, info.outputPath('pdf'))
  await tab(page, 'Sets')
  await page.getByRole('button', { name: 'Proposer des sets' }).click()
  const set = page.getByLabel('Set 1', { exact: true })
  await expect(set.locator('.slot')).toHaveCount(3)
  const title = (i: number) => set.locator('.slot b').nth(i).evaluate((e) => e.firstChild!.textContent!)
  const gone = await title(1)
  await set.getByRole('button', { name: 'Déjà joué' }).nth(1).click()
  await expect(set.locator('.options .tune')).toHaveCount(2)
  await expect(set.locator('.options')).not.toContainText(gone)
  await expect(set.locator('.options')).not.toContainText('Foxtrot') // une jig dans un set de reels
  const first = await set.locator('.options b').first().evaluate((e) => e.firstChild!.textContent!)
  await set.locator('.options .tune').first().click()
  await expect(set.locator('.options')).toHaveCount(0)
  expect(await title(1)).toBe(first)

  await set.getByRole('button', { name: 'Déjà joué' }).nth(0).click()
  await expect(set.locator('.options .tune')).toHaveCount(1)
  await expect(set.locator('.options')).not.toContainText(gone)
  await page.reload()
  await tab(page, 'Sets')
  await expect(page.getByText('2 morceaux déjà joués')).toBeVisible()
  page.on('dialog', (d) => d.accept())
  await page.getByRole('button', { name: 'Nouvelle session' }).click()
  await expect(page.getByText('déjà joués dans cette session')).toBeHidden()
  await expect(set.locator('.slot')).toHaveCount(3)
})

test('sauvegarde restaurée puis dossier réimporté : aucune nouvelle analyse', async ({ page, browser }, info) => {
  const dir = info.outputPath('pdf')
  await page.addInitScript(() => { Object.defineProperty(navigator, 'canShare', { value: undefined }) })
  await setup(page, dir)
  await tab(page, 'Réglages')
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Exporter' }).click()
  const backup = info.outputPath('backup.json')
  await (await download).saveAs(backup)

  const other = await (await browser.newContext()).newPage()
  const calls = await mockApi(other)
  await other.goto('http://localhost:4173/')
  await tab(other, 'Réglages')
  await other.getByLabel('Restaurer').setInputFiles(backup)
  await expect(other.getByText('6 morceaux restaurés')).toBeVisible()
  expect(await other.getByText('Clé enregistrée').count()).toBe(0)
  await tab(other, 'Bibliothèque')
  await other.getByLabel('Importer le dossier').setInputFiles(dir)
  await expect(other.getByRole('status')).toContainText('6 déjà dans ta bibliothèque')
  await other.getByRole('button', { name: /^Alpha/ }).click()
  await expect(other.locator('#score canvas')).toBeVisible()
  expect(calls).toEqual([])
})

test('clé refusée : message clair, et rien de perdu', async ({ page }, info) => {
  await setup(page, info.outputPath('pdf'))
  await page.unroute('https://api.anthropic.com/**')
  await page.route('https://api.anthropic.com/**', (r) => r.fulfill({
    status: 401, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, contentType: 'application/json',
    body: '{"type":"error","error":{"type":"authentication_error","message":"invalid x-api-key"}}',
  }))
  const extra = info.outputPath('Nouveau.pdf')
  writeFileSync(extra, pdf('Nouveau'))
  await page.getByLabel('Choisir des fichiers').setInputFiles(extra)
  await expect(page.getByRole('status')).toContainText("Clé d'API refusée")
  await expect(page.getByRole('button', { name: 'Analyser 1 morceau' })).toBeVisible()
})
