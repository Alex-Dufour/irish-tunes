import { mediaType } from './analyze.ts'
import * as db from './db.ts'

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
