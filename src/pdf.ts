// Fabrique un PDF simple : une image JPEG par page.

export interface JpegPage { jpeg: Uint8Array; width: number; height: number }

/** Largeur d'une page A4, en points. */
const PAGE_WIDTH = 595

export function buildPdf(pages: JpegPage[]): Blob {
  const encoder = new TextEncoder()
  const parts: Uint8Array[] = []
  const offsets: number[] = []
  let size = 0
  const write = (part: string | Uint8Array) => {
    const bytes = typeof part === 'string' ? encoder.encode(part) : part
    parts.push(bytes)
    size += bytes.length
  }
  const object = (dict: string, stream?: Uint8Array) => {
    offsets.push(size)
    write(`${offsets.length} 0 obj\n${dict}\n`)
    if (stream) { write('stream\n'); write(stream); write('\nendstream\n') }
    write('endobj\n')
  }
  write('%PDF-1.4\n')
  object('<</Type/Catalog/Pages 2 0 R>>')
  // Chaque page occupe trois objets : la page, son dessin, son image.
  object(`<</Type/Pages/Count ${pages.length}/Kids[${pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}]>>`)
  pages.forEach(({ jpeg, width, height }, i) => {
    const n = 3 + i * 3
    const pageHeight = Math.round((PAGE_WIDTH * height) / width)
    const draw = encoder.encode(`${PAGE_WIDTH} 0 0 ${pageHeight} 0 0 cm /I Do`)
    object(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${PAGE_WIDTH} ${pageHeight}]/Contents ${n + 1} 0 R/Resources<</XObject<</I ${n + 2} 0 R>>>>>>`)
    object(`<</Length ${draw.length}>>`, draw)
    object(`<</Type/XObject/Subtype/Image/Width ${width}/Height ${height}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${jpeg.length}>>`, jpeg)
  })
  const xref = size
  write(`xref\n0 ${offsets.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`)
  write(`trailer\n<</Size ${offsets.length + 1}/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF\n`)
  return new Blob(parts as BlobPart[], { type: 'application/pdf' })
}
