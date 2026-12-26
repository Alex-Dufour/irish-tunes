import { z } from 'zod'
import { MODES, signature, TONICS, TYPES } from './music.ts'
import type { Field, Tune } from './types.ts'

// L'analyse est faite par l'app Claude de l'utilisateur : il lui envoie un PDF
// qui regroupe plusieurs partitions, avec cette consigne, puis colle la réponse ici.

/**
 * Consigne à coller dans Claude avec le PDF du lot.
 * Son exemple n'est pas du JSON valide : collée par erreur à la place de la réponse, elle est refusée.
 */
export const prompt = (code: string, count: number) => `Ce PDF regroupe ${count > 1 ? `${count} partitions` : 'une partition'} de musique traditionnelle irlandaise. En haut de chaque page, un bandeau donne le numéro du morceau et le nom de son fichier. Un morceau peut occuper plusieurs pages.

Traite chaque morceau séparément, dans l'ordre, avec la même attention du premier au dernier. Regarde vraiment ses notes sur la portée, sans te fier à ta mémoire du morceau : la version écrite peut être dans une autre tonalité.

Titre : tel qu'il est écrit sur la partition, sans le type ajouté entre parenthèses.

Type rythmique : appuie-toi sur le titre, le nom du fichier, la mesure et le rythme. 4/4 ou 2/2 en croches régulières : reel, ou hornpipe si le rythme est pointé ou si les parties finissent par trois noires. 6/8 : jig, ou slide si l'écriture alterne surtout noires et croches (les slides sont aussi notés en 12/8). 9/8 : slip jig. 2/4 : polka. 3/4 : valse ou mazurka.

Tonalité : l'armure seule ne suffit pas. Deux dièses peuvent indiquer Ré majeur, Mi dorien, La mixolydien ou Si mineur. Cherche le centre tonal :
- la note finale de chaque partie, sans compter la levée qui ramène au début ;
- les notes des temps forts et des débuts de phrase ;
- les accords écrits, s'il y en a ;
- les altérations accidentelles, qui peuvent contredire l'armure.
Beaucoup de morceaux finissent sur une autre note que la tonique, parce qu'ils tournent en boucle : dans ce cas, le centre tonal l'emporte sur la note finale.
Donne le mode réellement entendu. « mineur » désigne le mineur naturel (éolien), « dorien » a la sixte majeure.

Certitude : mets le champ « …Sure » à false dès qu'un musicien pourrait raisonnablement donner une autre réponse, ou si la partition est illisible à cet endroit. Mets null à une valeur que tu ne peux pas lire. Une valeur signalée comme incertaine vaut mieux qu'une erreur.

Réponds directement dans la conversation, sans artefact, sans fichier et sans poser de question, par un seul bloc de code JSON de cette forme, avec un objet par morceau, tous présents :
{"lot": "${code}", "morceaux": [
{"n": 1, "keySignature": 2, "finalNotes": "E, E", "tonalEvidence": "Mi sur les temps forts, sixte majeure", "title": "…", "titleSure": true, "type": "reel", "typeSure": true, "tonic": "E", "mode": "dorien", "keySure": true},
…
]}
- n : numéro du morceau.
- keySignature : armure écrite, en nombre de dièses, négatif pour les bémols (deux bémols : -2).
- finalNotes : note finale de chaque partie, sans la levée.
- tonalEvidence : indices du centre tonal, en une phrase courte, sans guillemets.
- type : ${TYPES.join(', ')}.
- tonic : en notation anglaise, parmi ${TONICS.join(', ')}.
- mode : ${MODES.join(', ')}.`

export const Analysis = z.object({
  keySignature: z.number().int().nullable(),
  title: z.string().nullable(),
  titleSure: z.boolean(),
  type: z.enum(TYPES).nullable(),
  typeSure: z.boolean(),
  tonic: z.enum(TONICS).nullable(),
  mode: z.enum(MODES).nullable(),
  keySure: z.boolean(),
})
export type Analysis = z.infer<typeof Analysis>

const MEDIA = {
  pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png',
} as const
export const mediaType = (fileName: string) =>
  MEDIA[fileName.split('.').pop()!.toLowerCase() as keyof typeof MEDIA] as (typeof MEDIA)[keyof typeof MEDIA] | undefined

/** Lit la réponse copiée depuis Claude. Une entrée illisible est laissée de côté : son morceau reste à trier. */
export function parseAnswer(text: string): { code: string; analyses: Map<number, Analysis> } {
  let answer
  try {
    answer = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1))
  } catch { /* même message que pour un autre texte */ }
  if (typeof answer?.lot !== 'string' || !Array.isArray(answer.morceaux))
    throw new Error('Ce texte n’est pas une réponse complète de Claude. Copie tout le bloc de code, puis recommence.')
  const analyses = new Map<number, Analysis>()
  for (const entry of answer.morceaux) {
    const parsed = Analysis.safeParse(entry)
    if (parsed.success && Number.isInteger(entry.n)) analyses.set(entry.n, parsed.data)
  }
  return { code: answer.lot, analyses }
}

/** Applique l'analyse et marque « à vérifier » ce qui est incertain, absent ou incohérent. */
export function applyAnalysis(tune: Tune, a: Analysis): Tune {
  const toVerify: Field[] = []
  if (!a.title || !a.titleSure) toVerify.push('title')
  if (!a.type || !a.typeSure) toVerify.push('type')
  const key = a.tonic && a.mode ? { tonic: a.tonic, mode: a.mode } : null
  // Contrôle sans IA : une tonalité qui contredit l'armure écrite mérite un coup d'œil.
  if (!key || !a.keySure || signature(key) !== a.keySignature) toVerify.push('key')
  return { ...tune, title: a.title || tune.title, type: a.type, tonic: a.tonic, mode: a.mode, toVerify, analysis: 'done' }
}
