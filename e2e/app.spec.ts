import { expect, test, type Page } from '@playwright/test'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'

// Titre, type, tonique, mode. Aucune vraie partition n'est nécessaire : la réponse de Claude est simulée.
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

/** Répond comme Claude au lot affiché. Chaque morceau porte son titre comme nom de fichier. */
async function answer(page: Page, unsure: string[] = []): Promise<string> {
  const batch = await page.evaluate(() => new Promise<{ code: string; names: string[] }>((done) => {
    const open = indexedDB.open('irish-tunes')
    open.onsuccess = () => {
      const tx = open.result.transaction(['meta', 'tunes'])
      const batch = tx.objectStore('meta').get('batch')
      const tunes = tx.objectStore('tunes').getAll()
      tx.oncomplete = () => {
        open.result.close()
        done({ code: batch.result.code, names: batch.result.ids.map((id: string) => tunes.result.find((t) => t.id === id).title) })
      }
    }
  }))
  const morceaux = batch.names.map((name, i) => {
    const [title, type, tonic, mode] = TUNES.find((t) => t[0] === name)!
    return {
      n: i + 1, keySignature: SIGNATURE[`${tonic} ${mode}`], finalNotes: tonic, tonalEvidence: 'test', title, titleSure: true,
      type, typeSure: true, tonic, mode, keySure: !unsure.includes(title),
    }
  })
  return `Voici le résultat :\n${JSON.stringify({ lot: batch.code, morceaux })}`
}

async function paste(page: Page, text: string) {
  await page.getByLabel('Ou colle-la dans ce champ').fill(text)
  await page.getByRole('button', { name: 'Enregistrer la réponse' }).click()
}

const tab = (page: Page, name: string) => page.getByRole('navigation').getByRole('button', { name }).click()

async function importFolder(page: Page, dir: string) {
  page.on('pageerror', (e) => { throw e })
  // Sans feuille de partage, l'app télécharge le fichier : le test peut alors le lire.
  await page.addInitScript(() => { Object.defineProperty(navigator, 'canShare', { value: undefined }) })
  await page.goto('/')
  await tab(page, 'Bibliothèque')
  await page.getByLabel('Importer le dossier').setInputFiles(folder(dir))
  await expect(page.getByRole('status')).toContainText('6 nouveaux morceaux, 1 fichier ignoré')
  await page.getByRole('button', { name: "Préparer l'envoi" }).click()
  await expect(page.getByRole('button', { name: 'Envoyer le PDF à Claude' })).toBeVisible()
}

async function setup(page: Page, dir: string, unsure: string[] = []) {
  await importFolder(page, dir)
  await paste(page, await answer(page, unsure))
  await expect(page.getByRole('status')).toContainText('6 morceaux triés')
}

test('import, second import sans doublon ni nouveau tri, vérification et partition', async ({ page }, info) => {
  const dir = info.outputPath('pdf')
  await setup(page, dir, ['Echo'])
  await expect(page.locator('.list .tune')).toHaveCount(6)

  await page.getByLabel('Importer le dossier').setInputFiles(dir)
  await expect(page.getByRole('status')).toContainText('0 nouveau morceau, 6 déjà dans ta bibliothèque')
  await expect(page.locator('.list .tune')).toHaveCount(6)
  await page.reload()
  await tab(page, 'Bibliothèque')
  await expect(page.locator('.list .tune')).toHaveCount(6)
  await expect(page.getByText('Trier avec Claude')).toBeHidden()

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

test('sauvegarde restaurée puis dossier réimporté : rien à retrier', async ({ page, browser }, info) => {
  const dir = info.outputPath('pdf')
  await setup(page, dir)
  await tab(page, 'Réglages')
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Exporter' }).click()
  const backup = info.outputPath('backup.json')
  await (await download).saveAs(backup)

  const other = await (await browser.newContext()).newPage()
  await other.goto('http://localhost:4173/')
  await tab(other, 'Réglages')
  await other.getByLabel('Restaurer').setInputFiles(backup)
  await expect(other.getByText('6 morceaux restaurés')).toBeVisible()
  await tab(other, 'Bibliothèque')
  await other.getByLabel('Importer le dossier').setInputFiles(dir)
  await expect(other.getByRole('status')).toContainText('6 déjà dans ta bibliothèque')
  await other.getByRole('button', { name: /^Alpha/ }).click()
  await expect(other.locator('#score canvas')).toBeVisible()
  await other.getByRole('button', { name: 'Fermer' }).click()
  await expect(other.getByText('Trier avec Claude')).toBeHidden()
})

test('envoi à Claude : PDF numéroté, app fermée entre-temps, réponse partielle', async ({ page }, info) => {
  await importFolder(page, info.outputPath('pdf'))
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Envoyer le PDF à Claude' }).click()
  const file = info.outputPath('lot.pdf')
  await (await download).saveAs(file)
  const doc = await getDocument({ data: new Uint8Array(readFileSync(file)) }).promise
  expect(doc.numPages).toBe(6)

  const full = await answer(page)
  await page.reload()
  await tab(page, 'Bibliothèque')
  await page.getByRole('button', { name: 'Refaire le PDF' }).click()
  await expect(page.getByRole('button', { name: 'Envoyer le PDF à Claude' })).toBeVisible()
  expect(await answer(page)).toBe(full) // même lot : la réponse déjà reçue reste valable

  await paste(page, full.slice(0, -30))
  await expect(page.getByRole('status')).toContainText('réponse complète')
  await paste(page, full.replace(/"lot":"\w+"/, '"lot":"AUTRE"'))
  await expect(page.getByRole('status')).toContainText('un autre envoi')
  await paste(page, full.replace('"n":2,', '"n":99,'))
  await expect(page.getByRole('status')).toContainText('5 morceaux triés, 1 sans réponse')
  await expect(page.getByText('1 morceau à trier, en 1 envoi')).toBeVisible()
  await page.getByRole('button', { name: "Préparer l'envoi" }).click()
  await expect(page.getByRole('button', { name: 'Envoyer le PDF à Claude' })).toBeVisible()
  await paste(page, await answer(page))
  await expect(page.getByRole('status')).toContainText('1 morceau trié.')
  await expect(page.getByText('Trier avec Claude')).toBeHidden()
})

test('fichier illisible : écarté du lot et signalé', async ({ page }, info) => {
  const broken = info.outputPath('Casse.pdf')
  writeFileSync(broken, 'pas un vrai pdf')
  await page.goto('/')
  await tab(page, 'Bibliothèque')
  await page.getByLabel('Choisir des fichiers').setInputFiles(broken)
  await page.getByRole('button', { name: "Préparer l'envoi" }).click()
  await expect(page.getByRole('status')).toContainText('À remplir à la main, car illisibles : Casse')
  await expect(page.getByRole('heading', { name: 'À vérifier' })).toBeVisible()
})
