import Anthropic from '@anthropic-ai/sdk'
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod'
import { z } from 'zod'
import { MODES, signature, TONICS, TYPES } from './music.ts'
import type { Field, Tune } from './types.ts'

export const MODEL = 'claude-opus-5-6'

export const PROMPT = `Voici la partition d'un morceau de musique traditionnelle irlandaise. Lis les notes sur la portée, puis remplis les champs.

Titre : tel qu'il est écrit sur la partition, sans le type ajouté entre parenthèses.

Type rythmique : appuie-toi sur le titre, le nom du fichier, la mesure et le rythme. 4/4 ou 2/2 en croches régulières : reel, ou hornpipe si le rythme est pointé ou si les parties finissent par trois noires. 6/8 : jig, ou slide si l'écriture alterne surtout noires et croches (les slides sont aussi notés en 12/8). 9/8 : slip jig. 2/4 : polka. 3/4 : valse ou mazurka.

Tonalité : l'armure seule ne suffit pas. Deux dièses peuvent indiquer Ré majeur, Mi dorien, La mixolydien ou Si mineur. Cherche le centre tonal :
- la note finale de chaque partie, sans compter la levée qui ramène au début ;
- les notes des temps forts et des débuts de phrase ;
- les accords écrits, s'il y en a ;
- les altérations accidentelles, qui peuvent contredire l'armure.
Beaucoup de morceaux finissent sur une autre note que la tonique, parce qu'ils tournent en boucle : dans ce cas, le centre tonal l'emporte sur la note finale.
Donne le mode réellement entendu. « mineur » désigne le mineur naturel (éolien), « dorien » a la sixte majeure.

Certitude : mets le champ « …Sure » à false dès qu'un musicien pourrait raisonnablement donner une autre réponse, ou si la partition est illisible à cet endroit. Mets null à une valeur que tu ne peux pas lire. Une valeur signalée comme incertaine vaut mieux qu'une erreur.`

export const Analysis = z.object({
  keySignature: z.number().int().describe("Armure écrite : nombre de dièses, négatif pour les bémols"),
  finalNotes: z.string().describe('Note finale de chaque partie, hors levée'),
  tonalEvidence: z.string().describe('Indices du centre tonal, en une ou deux phrases'),
  title: z.string().nullable(),
  titleSure: z.boolean(),
  type: z.enum(TYPES).nullable(),
  typeSure: z.boolean(),
  tonic: z.enum(TONICS).nullable().describe('Tonique en notation anglaise : D = Ré, Bb = Si bémol'),
  mode: z.enum(MODES).nullable(),
  keySure: z.boolean(),
})
export type Analysis = z.infer<typeof Analysis>

const MEDIA = {
  pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png',
} as const
export const mediaType = (fileName: string) =>
  MEDIA[fileName.split('.').pop()!.toLowerCase() as keyof typeof MEDIA] as (typeof MEDIA)[keyof typeof MEDIA] | undefined

function toBase64(data: ArrayBuffer): string {
  const bytes = new Uint8Array(data)
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}

export const createClient = (apiKey: string) =>
  // La clé est celle de l'utilisateur, saisie et gardée sur son propre téléphone.
  new Anthropic({ apiKey, dangerouslyAllowBrowser: true, maxRetries: 4 })

export async function analyze(client: Anthropic, fileName: string, data: ArrayBuffer) {
  const media = mediaType(fileName)
  if (!media) throw new Error('Format non pris en charge')
  const base64 = toBase64(data)
  const response = await client.beta.messages.parse({
    model: MODEL,
    max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'medium', format: betaZodOutputFormat(Analysis) },
    messages: [{
      role: 'user',
      content: [
        media === 'application/pdf'
          ? { type: 'document', source: { type: 'base64', media_type: media, data: base64 } }
          : { type: 'image', source: { type: 'base64', media_type: media, data: base64 } },
        { type: 'text', text: `${PROMPT}\n\nNom du fichier : ${fileName}` },
      ],
    }],
  })
  if (response.stop_reason !== 'end_turn' || !response.parsed_output)
    throw new Error(`Réponse inutilisable (${response.stop_reason})`)
  return { analysis: response.parsed_output, usage: response.usage }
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
