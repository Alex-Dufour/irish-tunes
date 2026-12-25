import Anthropic from '@anthropic-ai/sdk'
import { analyze, applyAnalysis, createClient, mediaType } from './analyze.ts'
import * as db from './db.ts'
import type { Tune } from './types.ts'

async function sha256(data: ArrayBuffer): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', data)
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export interface ImportReport { added: number; known: number; ignored: number; failed: string[] }

export async function importFiles(files: File[], onProgress: (done: number) => void): Promise<ImportReport> {
  const report: ImportReport = { added: 0, known: 0, ignored: 0, failed: [] }
  const tuneIds = new Set((await db.allTunes()).map((t) => t.id))
  const stored = new Set(await db.fileIds())
  for (const [i, file] of files.entries()) {
    onProgress(i)
    if (file.name.startsWith('.') || !mediaType(file.name)) { report.ignored++; continue }
    try {
      const data = await file.arrayBuffer()
      if (!data.byteLength) throw new Error('fichier vide')
      const id = await sha256(data)
      if (tuneIds.has(id)) {
        report.known++
        // Après restauration d'une sauvegarde : on récupère la partition, sans nouvelle analyse.
        if (!stored.has(id)) await db.addFile(id, data, null)
      } else {
        await db.addFile(id, data, {
          id, fileName: file.name, title: file.name.replace(/\.[^.]+$/, ''), type: null, tonic: null, mode: null,
          toVerify: [], analysis: 'pending', status: null, step: 0, lastPracticed: null, due: null,
        })
        tuneIds.add(id)
        report.added++
      }
      stored.add(id)
    } catch {
      // Souvent un fichier resté sur iCloud, pas encore téléchargé.
      report.failed.push(file.name)
    }
  }
  return report
}

const PARALLEL = 4
let running = false
export const isAnalyzing = () => running

function explain(e: unknown): string {
  if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError)
    return "Clé d'API refusée. Vérifie-la dans les réglages."
  if (e instanceof Anthropic.RateLimitError) return "Limite de l'API atteinte. Réessaie plus tard."
  if (e instanceof Anthropic.APIConnectionError) return 'Connexion perdue. Relance quand tu as du réseau.'
  return e instanceof Error ? e.message : String(e)
}

/** Une erreur qui se répéterait à l'identique sur tous les autres morceaux : on s'arrête. */
const isFatal = (e: unknown) =>
  e instanceof Anthropic.APIConnectionError || e instanceof Anthropic.AuthenticationError ||
  e instanceof Anthropic.PermissionDeniedError || e instanceof Anthropic.RateLimitError ||
  (e instanceof Anthropic.APIError && /credit balance|usage limit/i.test(e.message))

/** Analyse les morceaux en attente, et eux seuls. Renvoie un message d'erreur, ou null. */
export async function analyzePending(onChange: () => void): Promise<string | null> {
  if (running) return null
  const apiKey = await db.getApiKey()
  if (!apiKey) return "Ajoute d'abord ta clé d'API Claude dans les réglages."
  running = true
  let stop = false
  let error: string | null = null
  const lock = await navigator.wakeLock?.request('screen').catch(() => null)
  try {
    const client = createClient(apiKey)
    const queue = (await db.allTunes()).filter((t) => t.analysis === 'pending')
    onChange()
    const worker = async () => {
      for (let tune: Tune | undefined; !stop && (tune = queue.shift()); ) {
        try {
          const data = await db.getFile(tune.id)
          if (!data) continue
          const { analysis } = await analyze(client, tune.fileName, data)
          const current = await db.getTune(tune.id)
          // Rempli à la main entre-temps : la saisie l'emporte.
          if (current?.analysis === 'pending') await db.putTune(applyAnalysis(current, analysis))
        } catch (e) {
          error = isFatal(e) ? explain(e) : `${tune.title} : ${explain(e)}`
          if (isFatal(e)) stop = true
        }
        onChange()
      }
    }
    await Promise.all(Array.from({ length: PARALLEL }, worker))
  } finally {
    running = false
    await lock?.release()
    onChange()
  }
  return error
}
