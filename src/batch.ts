// Tri par lots : un PDF de partitions numérotées part vers Claude, sa réponse revient par collage.
import { applyAnalysis, parseAnswer } from './analyze.ts'
import * as db from './db.ts'
import { buildPdf, type JpegPage } from './pdf.ts'
import type { Tune } from './types.ts'
import { renderScore } from './viewer.ts'

export const BATCH_SIZE = 25
/** Quelques partitions très longues ne doivent pas rendre le PDF trop lourd. */
const MAX_PAGES = 50
const WIDTH = 1200
const BANNER = 64

/** Dessine une page de partition sous un bandeau qui donne son numéro. */
async function toPage(source: HTMLElement, label: string): Promise<JpegPage> {
  const image = source as HTMLCanvasElement | HTMLImageElement
  const [w, h] = image instanceof HTMLImageElement ? [image.naturalWidth, image.naturalHeight] : [image.width, image.height]
  const canvas = document.createElement('canvas')
  canvas.width = WIDTH
  canvas.height = BANNER + Math.round((h * WIDTH) / w)
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, WIDTH, canvas.height)
  ctx.drawImage(image, 0, BANNER, WIDTH, canvas.height - BANNER)
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, WIDTH, BANNER - 8)
  ctx.fillStyle = '#fff'
  ctx.font = 'bold 32px sans-serif'
  ctx.fillText(label, 16, 39, WIDTH - 32)
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.8))
  const page = { width: canvas.width, height: canvas.height }
  // Safari limite la mémoire des canvas : on la rend tout de suite.
  canvas.width = canvas.height = 0
  if (image instanceof HTMLCanvasElement) image.width = image.height = 0
  if (!blob) throw new Error('Image impossible à créer')
  return { ...page, jpeg: new Uint8Array(await blob.arrayBuffer()) }
}

/** Prépare le PDF du prochain lot, avec des morceaux jamais triés et eux seuls. */
export async function prepareBatch(onProgress: (n: number, total: number) => void) {
  const pending = (await db.allTunes()).filter((t) => t.analysis === 'pending')
  const previous = await db.getBatch()
  // Même lot que la dernière fois si rien n'a changé : une réponse déjà en route reste valable.
  const again = previous?.ids.map((id) => pending.find((t) => t.id === id))
  const same = !!again?.length && again.every((t) => !!t)
  const queue = same ? (again as Tune[]) : pending
  const total = Math.min(BATCH_SIZE, queue.length)
  const code = same ? previous!.code : Math.random().toString(36).slice(2, 6).toUpperCase()
  const ids: string[] = []
  const pages: JpegPage[] = []
  const unreadable: string[] = []
  for (const tune of queue) {
    if (ids.length === BATCH_SIZE) break
    const data = await db.getFile(tune.id)
    if (!data) continue
    onProgress(ids.length + 1, total)
    let score: HTMLElement[]
    try {
      score = await renderScore(tune.fileName, data, WIDTH / Math.min(devicePixelRatio, 3))
    } catch {
      await db.putTune({ ...tune, analysis: 'done', toVerify: ['title', 'type', 'key'] })
      unreadable.push(tune.title)
      continue
    }
    if (ids.length && pages.length + score.length > MAX_PAGES) break
    ids.push(tune.id)
    for (const [i, page] of score.entries())
      pages.push(await toPage(page, `N° ${ids.length}${score.length > 1 ? ` (page ${i + 1} sur ${score.length})` : ''} · ${tune.fileName}`))
  }
  await db.setBatch(ids.length ? { code, ids } : null)
  const file = ids.length ? new File([buildPdf(pages)], `partitions-${code}.pdf`, { type: 'application/pdf' }) : null
  return { file, unreadable }
}

/** Enregistre la réponse de Claude. Les morceaux qu'elle oublie restent à trier. */
export async function applyAnswer(text: string) {
  const { code, analyses } = parseAnswer(text)
  const batch = await db.getBatch()
  if (batch?.code !== code) throw new Error('Cette réponse correspond à un autre envoi. Copie la dernière réponse de Claude.')
  let sorted = 0
  let verify = 0
  let left = 0
  for (const [i, id] of batch.ids.entries()) {
    const tune = await db.getTune(id)
    // Rempli à la main entre-temps : la saisie l'emporte.
    if (tune?.analysis !== 'pending') continue
    const analysis = analyses.get(i + 1)
    if (!analysis) { left++; continue }
    const next = applyAnalysis(tune, analysis)
    await db.putTune(next)
    sorted++
    if (next.toVerify.length) verify++
  }
  if (!sorted && left) throw new Error('Aucun morceau lisible dans cette réponse. Demande à Claude de la refaire.')
  await db.setBatch(null)
  return { sorted, left, verify }
}
