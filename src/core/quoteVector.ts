import payload from '../data/quote-vectors.json' with { type: 'json' }

// Retrieval code must first establish which raw passages are visible. The
// index is read by that passage's exact key only; it is never a candidate list.
const index: Record<string, { text: string; bytes: string }> = payload.index
const decoded = new Map<string, { bytes: string; values: number[] }>()
export function quoteVector(issuer: string, id: string, quote: string): number[] | undefined {
  const entry = Object.hasOwn(index, id) ? index[id] : undefined
  if (!entry || !issuer || !quote || entry.text !== issuer + ' ' + quote) return
  try {
    const hit = decoded.get(id)
    if (hit && hit.bytes === entry.bytes) return hit.values.slice()
    const bytes = atob(entry.bytes)
    if (bytes.length !== 512) return
    const values = Array.from(bytes, (c) => {
      const b = c.charCodeAt(0)
      return b >= 128 ? b - 256 : b
    })
    const norm = Math.hypot(...values)
    if (!norm) return
    const unit = values.map((v) => v / norm)
    decoded.set(id, { bytes: entry.bytes, values: unit })
    return unit.slice()
  } catch {
    // A corrupt or stale vector cannot be silently associated with a new text.
    return
  }
}
