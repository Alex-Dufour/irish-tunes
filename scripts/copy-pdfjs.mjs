// pdf.js charge ces fichiers à la demande : polices standard, et décodeurs des PDF scannés.
import { cpSync, rmSync } from 'node:fs'
rmSync('public/pdfjs', { recursive: true, force: true })
for (const dir of ['wasm', 'standard_fonts']) cpSync(`node_modules/pdfjs-dist/${dir}`, `public/pdfjs/${dir}`, { recursive: true })
