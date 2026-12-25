// Teste l'extraction réelle : npm run extract -- fichier1.pdf fichier2.pdf
import { readFile } from 'node:fs/promises'
import { basename } from 'node:path'
import { analyze, createClient } from '../src/analyze.ts'

const client = createClient(process.env.ANTHROPIC_API_KEY!)
let cost = 0
await Promise.all(process.argv.slice(2).map(async (path) => {
  const { analysis, usage } = await analyze(client, basename(path), new Uint8Array(await readFile(path)).buffer)
  cost += (usage.input_tokens * 4 + usage.output_tokens * 20) / 1e6
  console.log(basename(path), analysis)
}))
console.log(`Coût total : ${cost.toFixed(3)} $`)
