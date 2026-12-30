import { compact } from './compact.ts'
import { quoteVector } from './quoteVector.ts'
import {
  excerpts,
  numberMatches,
  lexicon,
  lexicalScore,
  order,
  rerank,
  type Hit,
  type Passage,
} from './passages.ts'
import { parseWall, visibleKey, wall } from './time.ts'
import type { Evidence, Story } from './types.ts'

export type SearchMethod = 'bm25' | 'keywordBge' | 'fusion' | 'reordered' | 'hybrid'
export type RankedSearch = {
  pool: Passage[]
  hits: Hit[]
  exact: boolean
  mode: '编号定位' | 'BM25' | '轻量融合' | 'BGE 融合' | '关键词与 BGE'
  vectors: number
}
const valid = (v?: number[]): v is number[] =>
  !!v && v.length === 512 && v.every(Number.isFinite) && Math.hypot(...v) > 1e-8
export function cosine(query: number[], ref: number[]) {
  const norm = Math.hypot(...query) * Math.hypot(...ref)
  if (!norm || query.length !== ref.length) return 0
  return query.reduce((n, x, i) => n + x * ref[i], 0) / norm
}
// RRF k = 60. A missing vector or a pure zero-match tail has no vote.
export function fuse(bm: Hit[], dense: Hit[]) {
  const lexical = new Map(bm.map((h, i) => [h.chunk.id, h.score > 0 ? 1 / (61 + i) : 0]))
  const vector = new Map(dense.map((h, i) => [h.chunk.id, h.score > 0 ? 1 / (61 + i) : 0]))
  return bm
    .map(({ chunk }) => ({ chunk, score: (vector.get(chunk.id) ?? 0) + (lexical.get(chunk.id) ?? 0) }))
    .sort(order)
}
// Keep copies in the reader, but do not let repeated, verbatim syndication
// change document frequency, result weight or the number of available slots.
export function searchSpace(pool: Passage[], text: string) {
  const seen = new Set<string>()
  return pool.filter((p) => {
    const r = p.row
    const key = JSON.stringify([
      r.story,
      r.family,
      r.role,
      p.quote,
      text.includes(r.source) ? r.source : '',
    ])
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}
export function rankEvidence(
  text: string,
  company: Story,
  pool: Passage[],
  settings: {
    method: SearchMethod
    vector?: number[]
    lightweight?: boolean
    number?: boolean
  },
): RankedSearch {
  const numbered = settings.number === false ? undefined : numberMatches(text, pool)
  const active = searchSpace(numbered ?? pool, text)
  const bm = lexicon(active)(text)
  if (numbered) return { pool, hits: rerank(text, bm), mode: '编号定位', exact: true, vectors: 0 }
  const { method, vector } = settings
  const simple = (hits: Hit[]): RankedSearch => ({ pool, hits, mode: 'BM25', exact: false, vectors: 0 })
  if (method === 'bm25') return simple(bm)
  if (method === 'reordered' || !valid(vector)) return simple(rerank(text, bm))
  const dense = active
    .flatMap((chunk) => {
      const reference = quoteVector(company.name, chunk.id, chunk.quote)
      if (!reference) return []
      return [{ chunk, score: cosine(vector, reference) }]
    })
    .sort(order)
  // A stale projection cannot erase a new or edited passage.
  if (active.length !== dense.length || !dense.length) return simple(rerank(text, bm))
  if (method === 'keywordBge') {
    return {
      pool,
      hits: dense
        .map(({ chunk, score }) => ({ chunk, score: 0.75 * score + 0.25 * lexicalScore(text, chunk) }))
        .sort(order),
      mode: '关键词与 BGE',
      exact: false,
      vectors: dense.length,
    }
  }
  const both = fuse(bm, dense)
  return {
    pool,
    hits: method === 'hybrid' ? rerank(text, both) : both,
    mode: settings.lightweight ? '轻量融合' : 'BGE 融合',
    exact: false,
    vectors: dense.length,
  }
}

// The caller has resolved issuer, intent and disclosure time. The ranking
// boundary is checked again here. Neither a record's caption nor a later
// correction is included when computing term frequencies or embeddings.
export function retrieve(
  text: string,
  subject: Story,
  records: Evidence[],
  at: string,
  options: {
    method?: SearchMethod
    vector?: number[]
    compact?: boolean
  } = {},
): RankedSearch {
  if (!parseWall(at) || visibleKey(at) > visibleKey(wall()) || subject.own)
    return { pool: [], hits: [], exact: false, mode: 'BM25', vectors: 0 }
  const pool = excerpts(records, subject, at)
  const method = options.method ?? (options.vector || options.compact ? 'hybrid' : 'reordered')
  const light = !options.vector && !!options.compact
  const vector = light ? compact(text, [subject], records, at) : options.vector
  return rankEvidence(text, subject, pool, { method, vector, lightweight: light })
}
