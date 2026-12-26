import { openDB, type DBSchema } from 'idb'
import type { TuneType } from './music.ts'
import type { Daily } from './srs.ts'
import type { Tune } from './types.ts'

export interface Session {
  /** Morceaux signalés comme déjà joués : jamais proposés avant une nouvelle session. */
  played: string[]
  sets: string[][]
  filter: TuneType | null
}

/** Lot envoyé à Claude, gardé ici car iOS peut fermer l'app pendant l'échange. */
export interface Batch {
  code: string
  /** Le morceau numéro n du PDF est ids[n - 1]. */
  ids: string[]
}

interface Schema extends DBSchema {
  tunes: { key: string; value: Tune }
  files: { key: string; value: ArrayBuffer }
  meta: { key: string; value: unknown }
}

const db = openDB<Schema>('irish-tunes', 1, {
  upgrade(d) {
    d.createObjectStore('tunes', { keyPath: 'id' })
    d.createObjectStore('files')
    d.createObjectStore('meta')
  },
})

export const allTunes = async () => (await db).getAll('tunes')
export const getTune = async (id: string) => (await db).get('tunes', id)
export const putTune = async (t: Tune) => { await (await db).put('tunes', t) }
export const getFile = async (id: string) => (await db).get('files', id)
export const fileIds = async () => (await db).getAllKeys('files')

/** Enregistre un fichier et, s'il est nouveau, son morceau, en une seule transaction. */
export async function addFile(id: string, data: ArrayBuffer, tune: Tune | null) {
  const tx = (await db).transaction(['tunes', 'files'], 'readwrite')
  if (tune) tx.objectStore('tunes').put(tune)
  tx.objectStore('files').put(data, id)
  await tx.done
}

const getMeta = async <T>(key: string) => (await (await db).get('meta', key)) as T | undefined
const setMeta = async (key: string, value: unknown) => { await (await db).put('meta', value, key) }

export const getBatch = async () => (await getMeta<Batch>('batch')) ?? null
export const setBatch = (b: Batch | null) => setMeta('batch', b)
export const getDaily = async () => (await getMeta<Daily>('daily')) ?? null
export const setDaily = (d: Daily) => setMeta('daily', d)
export const getSession = async (): Promise<Session> =>
  (await getMeta<Session>('session')) ?? { played: [], sets: [], filter: null }
export const setSession = (s: Session) => setMeta('session', s)

/** Sauvegarde sans les partitions (elles sont sur iCloud). */
export const exportBackup = async () =>
  JSON.stringify({ app: 'irish-tunes', version: 1, tunes: await allTunes(), daily: await getDaily() })

export async function importBackup(json: string): Promise<number> {
  const backup = JSON.parse(json)
  if (backup?.app !== 'irish-tunes' || backup.version !== 1 || !Array.isArray(backup.tunes))
    throw new Error("Ce fichier n'est pas une sauvegarde de l'application.")
  const tx = (await db).transaction(['tunes', 'meta'], 'readwrite')
  for (const t of backup.tunes as Tune[]) tx.objectStore('tunes').put(t)
  if (backup.daily) tx.objectStore('meta').put(backup.daily, 'daily')
  await tx.done
  return backup.tunes.length
}
