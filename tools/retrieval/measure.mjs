/**
 * Independent measurements. These functions consume returned IDs, never a
 * relevance score. The scorer and all reference labels stay outside the app.
 */
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'

export const hash = (data) => createHash('sha256').update(data).digest('hex')
export const distinct = (xs) => [...new Set(xs)]
export const documentId = (key) => key.split(':')[0]
export const variants = ['answer', 'answerNoGraph', 'answerBge', 'answerBgeNoGraph']
export const rankings = [
  'keyword',
  'bm25',
  'keywordBge',
  'fusion',
  'reordered',
  'hybrid',
  'hybridGraph',
  'defaultGraph',
]
export const methods = [...rankings, ...variants]
export const canonical = (s) =>
  s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{Letter}\p{Number}]/gu, '')

// Calculate high bounds independently of the product's visibleKey. Never let a
// date-only record appear in an intraday query on the same date.
export function endOf(stamp) {
  assert.match(stamp, /^\d{4}-\d\d-\d\d(?: \d\d:\d\d(?::\d\d)?)?$/)
  const end = stamp.length === 10 ? stamp + ' 23:59:59' : stamp.length === 16 ? stamp + ':59' : stamp
  const ms = Date.parse(end.replace(' ', 'T') + '+08:00')
  assert(
    Number.isFinite(ms) && new Date(ms + 28800000).toISOString().slice(0, 19).replace('T', ' ') === end,
  )
  return end
}
export function firstLimit(...times) {
  return times.filter(Boolean).reduce((a, b) => (endOf(a) <= endOf(b) ? a : b))
}

export function catalogIndex(archive) {
  const index = new Map()
  for (const r of archive) {
    if (r.local || r.quarantined) continue
    endOf(r.published)
    for (const [i, quote] of [r.quote, ...(r.also ?? [])].entries()) {
      const page = i === 0 ? r.page : (r.alsoPages?.[i - 1] ?? r.page)
      const key = r.id + ':' + i
      assert(!index.has(key))
      index.set(key, {
        key,
        story: r.story,
        id: r.id,
        source: r.source,
        published: r.published,
        quote,
        page,
      })
    }
  }
  return index
}
export function validateReferences(q, index) {
  assert(q.id && q.context && q.q && q.expected && Array.isArray(q.gold))
  assert(['outside', 'number', 'gap', 'content'].includes(q.kind))
  assert(q.kind === 'outside' ? !q.story : q.story)
  endOf(q.at)
  assert.equal(q.gold.length, distinct(q.gold).length)
  if (['number', 'content'].includes(q.kind)) assert(q.gold.length)
  for (const key of q.gold) {
    const ref = index.get(key)
    assert(
      ref && ref.story === q.story && endOf(ref.published) <= endOf(q.at),
      'invalid reference under frozen limit ' + q.id + ' ' + key,
    )
  }
  for (const { key, terms } of q.fields ?? []) {
    assert(q.gold.includes(key))
    for (const term of terms)
      assert(index.get(key).quote.includes(term), 'invalid term ' + q.id + ' ' + key)
  }
  if (q.hops)
    assert.deepEqual(
      q.hops.map((x) => x.key),
      q.gold,
      'gold / hops order ' + q.id,
    )
}
export function isSubsequence(wanted, order) {
  let i = 0
  for (const key of order) if (i < wanted.length && wanted[i] === key) i++
  return wanted.length > 0 && i === wanted.length
}
const ratio = (wanted, seen) =>
  wanted.length ? wanted.filter((key) => seen.includes(key)).length / wanted.length : null
export function score(q, keys, path) {
  const top = keys.slice(0, 3)
  const docs = distinct(keys.map(documentId)).slice(0, 3)
  const wantedDocs = distinct(q.gold.map(documentId))
  const ordered = q.hops?.map((hop) => hop.key)
  return {
    top,
    docs,
    recall: ratio(q.gold, top),
    documentRecall: ratio(wantedDocs, docs),
    missing: q.gold.filter((k) => !top.includes(k)),
    missingDocs: wantedDocs.filter((k) => !docs.includes(k)),
    allReturned: ratio(q.gold, keys),
    ...(ordered?.length
      ? {
          ordered: isSubsequence(ordered, top),
          orderedAll: isSubsequence(ordered, keys),
          linked: path?.valid === true && !path.missing && isSubsequence(ordered, path.keys),
        }
      : {}),
  }
}

export function pathInfo(keys, edges, bound, index, missing) {
  const valid =
    keys.length >= 2 &&
    keys.length <= 4 &&
    edges.length === keys.length - 1 &&
    distinct(keys).length === keys.length &&
    edges.every((edge, i) => {
      const a = keys[i],
        b = keys[i + 1]
      if (
        !edge?.relation ||
        !edge.via ||
        !edge.refs?.includes(a) ||
        !edge.refs.includes(b) ||
        !edge.knownAt ||
        endOf(edge.knownAt) > endOf(bound)
      )
        return false
      if (
        edge.from &&
        !(edge.from === a && edge.to === b) &&
        !(edge.relation === '转引' && edge.from === b && edge.to === a)
      )
        return false
      return edge.refs.every((k) => index.has(k) && endOf(index.get(k).published) <= endOf(edge.knownAt))
    })
  return { keys, edges, valid, missing }
}

function fields(q, keys) {
  const expected = (q.fields ?? []).flatMap(({ key, terms }) => terms.map((term) => ({ key, term })))
  const lost = expected.filter((x) => !keys.includes(x.key))
  return { expected: expected.length, found: expected.length - lost.length, lost }
}
// Original fields are taken only from the *same* documents that contributed
// at least one selection. No grant of retention for a field in another file.
export function compression(q, pool, selected, index) {
  const chosen = distinct(selected)
  const docs = distinct(chosen.map(documentId))
  const before = pool.filter((key) => docs.includes(documentId(key)))
  const length = (keys) => keys.reduce((n, key) => n + Array.from(index.get(key)?.quote ?? '').length, 0)
  return {
    selected: chosen,
    files: docs,
    rawChars: length(before),
    keptChars: length(chosen),
    before: fields(q, before),
    after: fields(
      q,
      chosen.filter((key) => before.includes(key)),
    ),
  }
}

export function validateRef(c, story, bound, index) {
  const entries = [...index.values()].filter((r) => r.id === c.id && r.quote === c.quote)
  const ok = entries.find(
    (r) =>
      r.story === story && r.page === c.page && r.published === c.published && r.source === c.source,
  )
  // Use '?' instead of crediting an ambiguous or fabricated passage.
  return { key: ok?.key ?? '?', exact: !!ok, withinTime: !!ok && endOf(ok.published) <= endOf(bound) }
}

export function findOverlap(cases, prior) {
  const matches = []
  const seen = new Map()
  for (const q of cases) {
    const key = canonical(q.q)
    const files = prior.filter(([, text]) => text.includes(key)).map(([name]) => name)
    if (seen.has(key)) files.push(seen.get(key))
    if (files.length) matches.push({ id: q.id, files })
    seen.set(key, q.id)
  }
  return matches
}

// Grade one instance of each unique question + displayed answer, using the
// exact evidence the answer cited. Retrieval names and method counts are kept
// in the private join table. Hash sorting makes the permutation reproducible.
export function makePacket(rows, index, seed, contextFor) {
  const units = []
  for (const row of rows) {
    const { reference: q, answers } = row
    const unique = new Map()
    for (const method of variants) {
      const { kind, title, detail, story, at, citations, factsOnly } = answers[method]
      const output = { kind, title, detail, story, at, citations, factsOnly }
      const key = JSON.stringify(output)
      const unit = unique.get(key) ?? {
        serial: hash(seed + ' ' + q.id + ' ' + key),
        caseId: q.id,
        methods: [],
        prompt: {
          context: q.context,
          question: q.q,
          at: q.at,
          expected: q.expected,
          evidence: q.gold.map((k) => index.get(k)),
          hops: q.hops,
          missing: q.missing,
          fields: q.fields,
          sources: contextFor(
            row.at,
            new Set([...q.gold.map(documentId), ...citations.map((c) => c.id)]),
          ),
          answer: output,
        },
      }
      unit.methods.push(method)
      unique.set(key, unit)
    }
    units.push(...unique.values())
  }
  units.sort((a, b) => a.serial.localeCompare(b.serial))
  const packet = [],
    key = []
  for (const unit of units) {
    const id = 'J' + seed.slice(0, 5) + '-' + String(packet.length + 1).padStart(3, '0')
    packet.push({ id, ...unit.prompt })
    key.push({
      id,
      caseId: unit.caseId,
      methods: unit.methods,
      citations: unit.prompt.answer.citations.length,
    })
  }
  return { packet, key }
}

export function joinGrades(key, grades) {
  assert(Array.isArray(grades), 'grades must be an array')
  assert.equal(grades.length, key.length, 'incomplete or extra grades')
  const table = new Map(grades.map((g) => [g.id, g]))
  assert.equal(table.size, grades.length, 'duplicate grade ids')
  const byCase = new Map()
  for (const { id, caseId, methods, citations } of key) {
    const g = table.get(id)
    assert(g && typeof g.correct === 'boolean', 'missing or invalid grade ' + id)
    assert(
      g.correct || (typeof g.reason === 'string' && g.reason.trim()),
      'incorrect answers require a reason ' + id,
    )
    assert(
      Number.isInteger(g.supported) &&
        g.supported >= 0 &&
        g.supported <= citations &&
        g.total === citations,
      'bad citation count ' + id,
    )
    const entry = byCase.get(caseId) ?? {}
    for (const method of methods) {
      assert(!entry[method], 'duplicate variant ' + id)
      entry[method] = g
    }
    byCase.set(caseId, entry)
  }
  return byCase
}
