import QRCode from 'qrcode'
import { jsPDF } from 'jspdf'

// `token` is a QR's publicToken — the unguessable value actually printed/scanned —
// not its sequential qrId. See functions/src/services/memoryService.ts's
// resolvePublicQrId for why: qrId is predictable (QR-000001, QR-000002, ...), so
// using it as the public link would let anyone enumerate other people's memories
// just by guessing nearby numbers. Callers building a link for a QrDoc should pass
// `qr.publicToken ?? qr.qrId` (the fallback only matters for pre-migration records
// that haven't been backfilled with a token yet).
export function qrUrlFor(token: string): string {
  const base = import.meta.env.VITE_APP_BASE_URL?.replace(/\/$/, '') || window.location.origin
  // HashRouter is used (see main.tsx) so the app works on static hosts like GitHub
  // Pages that can't rewrite arbitrary paths to index.html — every route lives after
  // the "#", including the ones printed on physical QR codes.
  return `${base}/#/m/${token}`
}

// Same idea, for the single reusable "online order" QR (see pages/admin/OrderQr.tsx)
// — a different route since scanning it offers a choice (add vs. look up a memory)
// instead of landing straight on one gift's status.
export function orderQrUrlFor(token: string): string {
  const base = import.meta.env.VITE_APP_BASE_URL?.replace(/\/$/, '') || window.location.origin
  return `${base}/#/order/${token}`
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = reject
    img.src = src
  })
}

export async function qrPngDataUrlForUrl(url: string): Promise<string> {
  // errorCorrectionLevel 'H' tolerates up to ~30% of the code being obscured and
  // still scanning reliably — the centered "SCAN ME" plate below covers roughly
  // 11% of the image area, well inside that budget with real-world margin.
  const baseDataUrl = await QRCode.toDataURL(url, { width: 1024, margin: 3, errorCorrectionLevel: 'H' })

  const img = await loadImage(baseDataUrl)
  const size = img.width
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) return baseDataUrl

  ctx.drawImage(img, 0, 0, size, size)

  const boxWidth = size * 0.56
  const boxHeight = size * 0.2
  const boxX = (size - boxWidth) / 2
  const boxY = (size - boxHeight) / 2
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(boxX, boxY, boxWidth, boxHeight)

  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = '#141414'
  ctx.font = `bold ${Math.round(size * 0.05)}px Arial, sans-serif`
  ctx.fillText('SCAN ME', size / 2, boxY + boxHeight * 0.38)

  ctx.fillStyle = '#5b5b5b'
  ctx.font = `italic ${Math.round(size * 0.032)}px Arial, sans-serif`
  ctx.fillText("Here's my message", size / 2, boxY + boxHeight * 0.72)

  return canvas.toDataURL('image/png')
}

export function qrPngDataUrl(token: string): Promise<string> {
  return qrPngDataUrlForUrl(qrUrlFor(token))
}

export async function downloadQrPng(qrId: string, token: string): Promise<void> {
  const dataUrl = await qrPngDataUrl(token)
  const a = document.createElement('a')
  a.href = dataUrl
  a.download = `${qrId}.png`
  a.click()
}

export interface PrintableQr {
  qrId: string
  token: string
}

export type QrSheetFormat = 'a4' | 'a3-35mm'

interface SheetPreset {
  pageFormat: 'a4' | 'a3'
  pageMarginMm: number
  cellSizeMm: number
  cellGapMm: number
  qrImageSizeMm: number
  // Room for an optional product-name caption below the code. The a3-35mm preset
  // has none — its cell is exactly the QR's own size, which is what fits 70 per
  // sheet at a true 3.5cm print size; a label would need a taller cell and cut
  // into that count.
  allowLabel: boolean
}

const SHEET_PRESETS: Record<QrSheetFormat, SheetPreset> = {
  a4: { pageFormat: 'a4', pageMarginMm: 15, cellSizeMm: 55, cellGapMm: 8, qrImageSizeMm: 40, allowLabel: true },
  // A3 is 297x420mm. 10mm margins keep every code inside the printer's safe
  // printable area, and a 2mm gap between cells leaves just enough room to cut
  // each code out with scissors without clipping into a neighboring one. That
  // works out to 7 columns x 10 rows = 70 codes per sheet at a true 3.5x3.5cm.
  'a3-35mm': { pageFormat: 'a3', pageMarginMm: 10, cellSizeMm: 35, cellGapMm: 2, qrImageSizeMm: 35, allowLabel: false },
}

// Standard page sizes in mm (A4: 210x297, A3: 297x420) — kept separate from jsPDF
// so the "how many codes fit on one sheet" math can run in plain UI code (e.g. to
// turn "I want N sheets" into a quantity) without constructing a PDF document.
const PAGE_SIZE_MM: Record<'a4' | 'a3', { width: number; height: number }> = {
  a4: { width: 210, height: 297 },
  a3: { width: 297, height: 420 },
}

export function getQrsPerSheet(format: QrSheetFormat): number {
  const preset = SHEET_PRESETS[format]
  const { width, height } = PAGE_SIZE_MM[preset.pageFormat]
  const pitchMm = preset.cellSizeMm + preset.cellGapMm
  const cols = Math.max(1, Math.floor((width - preset.pageMarginMm * 2) / pitchMm))
  const rows = Math.max(1, Math.floor((height - preset.pageMarginMm * 2) / pitchMm))
  return cols * rows
}

export async function downloadQrSheetPdf(
  items: PrintableQr[],
  productName?: string,
  format: QrSheetFormat = 'a4',
): Promise<void> {
  const preset = SHEET_PRESETS[format]
  const pdf = new jsPDF({ unit: 'mm', format: preset.pageFormat })
  const pageWidth = pdf.internal.pageSize.getWidth()
  const pageHeight = pdf.internal.pageSize.getHeight()

  const pitchMm = preset.cellSizeMm + preset.cellGapMm
  const cols = Math.max(1, Math.floor((pageWidth - preset.pageMarginMm * 2) / pitchMm))
  const rows = Math.max(1, Math.floor((pageHeight - preset.pageMarginMm * 2) / pitchMm))
  const perPage = cols * rows

  for (let i = 0; i < items.length; i++) {
    const { token } = items[i]
    const posOnPage = i % perPage
    if (i > 0 && posOnPage === 0) pdf.addPage()

    const col = posOnPage % cols
    const row = Math.floor(posOnPage / cols)
    const cellX = preset.pageMarginMm + col * pitchMm
    const cellY = preset.pageMarginMm + row * pitchMm

    // The "SCAN ME" caption is baked into the QR image itself (see qrPngDataUrl) —
    // nothing about the internal QR ID is printed here, only an optional product
    // label below the code.
    const dataUrl = await qrPngDataUrl(token)
    const imgX = cellX + (preset.cellSizeMm - preset.qrImageSizeMm) / 2
    pdf.addImage(dataUrl, 'PNG', imgX, cellY, preset.qrImageSizeMm, preset.qrImageSizeMm)

    if (productName && preset.allowLabel) {
      pdf.setFontSize(8)
      pdf.setTextColor(120)
      pdf.text(productName, cellX + preset.cellSizeMm / 2, cellY + preset.qrImageSizeMm + 5, { align: 'center' })
      pdf.setTextColor(0)
    }
  }

  pdf.save(items.length === 1 ? `${items[0].qrId}.pdf` : `qr-sheet-${items[0].qrId}-to-${items[items.length - 1].qrId}.pdf`)
}
