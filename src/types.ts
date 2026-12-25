import type { Mode, Tonic, TuneType } from './music.ts'

export type Status = 'regular' | 'ready'
export type Field = 'title' | 'type' | 'key'

export interface Tune {
  /** SHA-256 du contenu du fichier : un même fichier n'est jamais importé deux fois. */
  id: string
  fileName: string
  title: string
  type: TuneType | null
  tonic: Tonic | null
  mode: Mode | null
  /** Valeurs dont l'IA n'est pas sûre. */
  toVerify: Field[]
  /** Une fois « done », le morceau n'est plus jamais envoyé à l'IA. */
  analysis: 'pending' | 'done'
  status: Status | null
  step: number
  lastPracticed: string | null
  due: string | null
}
