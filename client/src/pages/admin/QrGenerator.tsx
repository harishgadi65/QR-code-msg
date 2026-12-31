import { useState } from 'react'
import toast from 'react-hot-toast'
import { apiGet, apiPost } from '../../services/api'
import { downloadQrSheetPdf, getQrsPerSheet, type PrintableQr, type QrSheetFormat } from '../../qr/qrDownload'
import type { QrDoc } from '../../types/qr'

const SHEET_FORMAT_LABELS: Record<QrSheetFormat, string> = {
  a4: 'A4 (8 per sheet, with label)',
  'a3-35mm': 'A3 (3.5cm codes, 70 per sheet)',
}

interface GenerateResult {
  batchId: string
  startQrId: string
  endQrId: string
  quantity: number
}

interface ListResponse {
  items: QrDoc[]
  nextCursor: string | null
}

// The printed QR image encodes each QR's publicToken, not its sequential qrId
// (see qrDownload.ts's qrUrlFor) — so building the sheet means fetching every
// QR the server just created for this batch, not just re-deriving id strings
// client-side from the start/end numbers.
async function fetchBatchQrs(batchId: string): Promise<PrintableQr[]> {
  const items: PrintableQr[] = []
  let cursor: string | null = null
  do {
    const params = new URLSearchParams({ batchId, limit: '200' })
    if (cursor) params.set('cursor', cursor)
    const res: ListResponse = await apiGet<ListResponse>(`/admin/qr?${params.toString()}`)
    items.push(...res.items.map((item) => ({ qrId: item.qrId, token: item.publicToken ?? item.qrId })))
    cursor = res.nextCursor
  } while (cursor)
  return items
}

export function QrGenerator() {
  const [sheetFormat, setSheetFormat] = useState<QrSheetFormat>('a4')
  const [quantityMode, setQuantityMode] = useState<'codes' | 'sheets'>('codes')
  const [quantity, setQuantity] = useState(10)
  const [sheetCount, setSheetCount] = useState(1)
  const [batchLabel, setBatchLabel] = useState('')
  const [result, setResult] = useState<GenerateResult | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const qrsPerSheet = getQrsPerSheet(sheetFormat)
  const effectiveQuantity = quantityMode === 'sheets' ? sheetCount * qrsPerSheet : quantity

  const onGenerate = async () => {
    setSubmitting(true)
    setResult(null)
    try {
      const res = await apiPost<GenerateResult>('/admin/qr/generate', {
        quantity: effectiveQuantity,
        batchLabel: batchLabel || undefined,
      })
      setResult(res)
      toast.success(`Generated ${res.quantity} QR codes (${res.startQrId} → ${res.endQrId})`)
    } catch {
      toast.error('Failed to generate QR codes. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  const [preparingSheet, setPreparingSheet] = useState<QrSheetFormat | null>(null)

  const onDownloadSheet = async (format: QrSheetFormat) => {
    if (!result) return
    if (result.quantity > 2000) {
      toast.error('Batches over 2,000 QR codes are too large to render as one PDF in the browser. Download from the QR Bank in smaller chunks instead.')
      return
    }
    setPreparingSheet(format)
    try {
      const items = await fetchBatchQrs(result.batchId)
      await downloadQrSheetPdf(items, batchLabel || undefined, format)
    } catch {
      toast.error('Failed to prepare the PDF sheet. Please try again.')
    } finally {
      setPreparingSheet(null)
    }
  }

  return (
    <div className="max-w-lg">
      <h1 className="mb-6 text-2xl font-semibold">Create QR Codes</h1>

      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <label className="mb-1 block text-sm font-medium text-slate-700">Paper format (for the printable sheet)</label>
        <select
          value={sheetFormat}
          onChange={(e) => setSheetFormat(e.target.value as QrSheetFormat)}
          className="mb-4 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-rose-400 focus:outline-none"
        >
          {(Object.keys(SHEET_FORMAT_LABELS) as QrSheetFormat[]).map((f) => (
            <option key={f} value={f}>
              {SHEET_FORMAT_LABELS[f]}
            </option>
          ))}
        </select>

        <label className="mb-1 block text-sm font-medium text-slate-700">I want to specify</label>
        <div className="mb-4 flex gap-4 text-sm text-slate-700">
          <label className="flex items-center gap-1.5">
            <input type="radio" checked={quantityMode === 'codes'} onChange={() => setQuantityMode('codes')} />
            Exact number of QR codes
          </label>
          <label className="flex items-center gap-1.5">
            <input type="radio" checked={quantityMode === 'sheets'} onChange={() => setQuantityMode('sheets')} />
            Number of printed sheets
          </label>
        </div>

        {quantityMode === 'codes' ? (
          <>
            <label className="mb-1 block text-sm font-medium text-slate-700">Quantity</label>
            <input
              type="number"
              min={1}
              max={100000}
              value={quantity}
              onChange={(e) => setQuantity(Number(e.target.value))}
              className="mb-4 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-rose-400 focus:outline-none"
            />
          </>
        ) : (
          <>
            <label className="mb-1 block text-sm font-medium text-slate-700">Number of sheets</label>
            <input
              type="number"
              min={1}
              max={Math.floor(100000 / qrsPerSheet)}
              value={sheetCount}
              onChange={(e) => setSheetCount(Number(e.target.value))}
              className="mb-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-rose-400 focus:outline-none"
            />
            <p className="mb-4 text-xs text-slate-500">
              = {effectiveQuantity} QR codes ({qrsPerSheet} per {sheetFormat === 'a4' ? 'A4' : 'A3'} sheet)
            </p>
          </>
        )}

        <label className="mb-1 block text-sm font-medium text-slate-700">Batch label (optional)</label>
        <input
          type="text"
          value={batchLabel}
          onChange={(e) => setBatchLabel(e.target.value)}
          placeholder="e.g. Diwali Chocolate Boxes"
          className="mb-4 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-rose-400 focus:outline-none"
        />

        <button
          onClick={() => void onGenerate()}
          disabled={submitting || effectiveQuantity < 1}
          className="w-full rounded-lg bg-rose-600 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
        >
          {submitting ? 'Generating...' : `Generate ${effectiveQuantity} QR Codes`}
        </button>
      </div>

      {result && (
        <div className="mt-6 rounded-2xl border border-emerald-200 bg-emerald-50 p-6">
          <p className="font-medium text-emerald-800">
            Created {result.quantity} QR codes: {result.startQrId} → {result.endQrId}
          </p>
          <p className="text-sm text-emerald-700">Batch: {result.batchId}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {([sheetFormat, sheetFormat === 'a4' ? 'a3-35mm' : 'a4'] as QrSheetFormat[]).map((f, idx) => (
              <button
                key={f}
                onClick={() => void onDownloadSheet(f)}
                disabled={preparingSheet !== null}
                className={
                  idx === 0
                    ? 'rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50'
                    : 'rounded-lg border border-emerald-300 bg-white px-4 py-2 text-sm font-medium text-emerald-700 hover:bg-emerald-100 disabled:opacity-50'
                }
              >
                {preparingSheet === f ? 'Preparing…' : `Download ${SHEET_FORMAT_LABELS[f]}`}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
