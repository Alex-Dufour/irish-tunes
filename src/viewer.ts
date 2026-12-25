// Dessine une partition. Safari n'affiche que la première page d'un PDF
// intégré à une page web : on dessine donc les pages avec pdf.js.
import { mediaType } from './analyze.ts'

/** Renvoie une image ou un canvas par page, à la largeur donnée en pixels CSS. */
export async function renderScore(fileName: string, data: ArrayBuffer, cssWidth: number): Promise<HTMLElement[]> {
  const media = mediaType(fileName)!
  if (media !== 'application/pdf') {
    const img = new Image()
    img.alt = 'Partition'
    img.src = URL.createObjectURL(new Blob([data], { type: media }))
    await img.decode().finally(() => URL.revokeObjectURL(img.src))
    return [img]
  }
  const [pdfjs, worker] = await Promise.all([
    import('pdfjs-dist/legacy/build/pdf.min.mjs'),
    import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
  ])
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default
  const assets = new URL('pdfjs/', document.baseURI).href
  const task = pdfjs.getDocument({
    data: new Uint8Array(data.slice(0)), wasmUrl: `${assets}wasm/`, standardFontDataUrl: `${assets}standard_fonts/`,
  })
  const pdf = await task.promise
  const width = cssWidth * Math.min(devicePixelRatio, 3)
  const pages: HTMLElement[] = []
  for (let n = 1; n <= pdf.numPages; n++) {
    const page = await pdf.getPage(n)
    const viewport = page.getViewport({ scale: width / page.getViewport({ scale: 1 }).width })
    const canvas = document.createElement('canvas')
    canvas.width = viewport.width
    canvas.height = viewport.height
    canvas.setAttribute('role', 'img')
    canvas.setAttribute('aria-label', `Partition, page ${n}`)
    await page.render({ canvas, viewport }).promise
    pages.push(canvas)
  }
  await task.destroy()
  return pages
}
