import { readFile, writeFile, mkdir } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { platform, arch } from 'node:os'
import { makeEncoder, MODEL_SHA, VOCAB_SHA } from '../../src/core/encoder.ts'
import { stories } from '../../src/data/stories.ts'
import {
  lexicon,
  lexicalScore,
  order,
  excerpts,
  rerank,
  distinctDocuments,
  relevantQuotes,
  sizeOf,
} from '../../src/core/passages.ts'
import { visibleKey, parseWall } from '../../src/core/time.ts'
import { lookupReference, locateDisclosure } from '../../src/core/lookup.ts'
import { compact } from '../../src/core/compact.ts'
import { analyze } from '../../src/core/analyze.ts'
import { ask } from '../../src/core/ask.ts'
import { resolveStory } from '../../src/core/askScope.ts'
import { pageFor } from '../../src/core/data.ts'
import { atTime } from '../../src/core/engine.ts'

const base = 'tools/retrieval/'
const input = process.argv[2] || 'development'
assert(['development', 'blind', 'regression'].includes(input))
const out = process.argv[3] || 'reports/retrieval/' + input
await mkdir(out, { recursive: true })
const json = async (f) => JSON.parse(await readFile(f, 'utf8'))
const hash = (buffer) => createHash('sha256').update(buffer).digest('hex')
const write = (name, value) =>
  writeFile(out + '/' + name + '.json', JSON.stringify(value, null, 2) + '\n')
const start = performance.now()
const since = (t) => +(performance.now() - t).toFixed(4)
const prec = (x) => +x.toFixed(4)
const cutoff = await json(base + 'freeze.json')
assert.equal(hash(await readFile(cutoff.file)), cutoff.sha256)
assert.equal(hash(await readFile(cutoff.evidenceFile)), cutoff.evidenceSha256)
const archive = await json(cutoff.evidenceFile)
const set = await json(input === 'development' ? base + 'development.json' : cutoff.file)
const cases = set.filter((q) => q.kind === 'content')
const oldTexts = await Promise.all(
  [
    'tools/eval-cases.json',
    'tools/challenge.json',
    'tools/holdout.json',
    'tools/boundary.json',
    'tools/review/main.json',
    'tools/review/variants.json',
    'tests/ask.test.ts',
    'tests/askDialogue.test.ts',
    'src/core/askNext.ts',
    'tools/retrieval/development.json',
  ].map((file) => readFile(file, 'utf8')),
)
const canonical = (s) =>
  s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{Letter}\p{Number}]/gu, '')
const past = oldTexts.map(canonical)
if (input !== 'development') {
  const duplicate = set.filter((q) => past.some((s) => s.includes(canonical(q.q)))).map((q) => q.id)
  await write('overlap', { exactOrContained: duplicate, count: set.length, previousFiles: past.length })
  assert.equal(duplicate.length, 0, 'isolate overlaps in a new run before judging')
}
const checkFile = async (path, expected) => {
  const bytes = await readFile(path)
  assert.equal(hash(bytes), expected)
  return bytes
}
const all = stories.flatMap((story) => excerpts(archive, story, '2026-12-30'))
const indexed = new Map(all.map((c) => [c.id, c]))
assert.equal(all.length, 45)
assert.equal(new Set(all.map((p) => p.row.id)).size, 25)
assert.equal(new Set(set.map((q) => q.id)).size, set.length)
for (const q of set) {
  assert(parseWall(q.at))
  assert(q.kind === 'outside' || q.story === q.context)
  for (const key of q.gold) {
    const e = indexed.get(key)
    assert(
      e && e.row.story === q.story && visibleKey(e.row.published) <= visibleKey(q.at),
      'Invalid reference ' + q.id + ' ' + key,
    )
  }
  for (const f of q.fields ?? []) {
    assert(q.gold.includes(f.key))
    for (const t of f.terms) assert(indexed.get(f.key).quote.includes(t), 'Invalid field ' + q.id)
  }
}
const time = {}
const t0 = performance.now()
const model = await checkFile('public/model/model_quantized.onnx', MODEL_SHA)
const vocab = (await checkFile('public/model/vocab.txt', VOCAB_SHA)).toString()
const encode = await makeEncoder(model, vocab)
time.readAndInitModel = since(t0)
const t1 = performance.now()
const vectors = new Map()
for (const p of all) vectors.set(p.id, await encode(p.indexText))
time.embed45 = since(t1)
const t2 = performance.now()
lexicon(all)
time.lexicon45 = since(t2)
const round = (x) => +x.toFixed(3)
const stats = (a) => {
  if (!a.length) return null
  const sorted = a.slice().sort((a, b) => a - b)
  const q = (p) => sorted[Math.ceil(sorted.length * p) - 1]
  return { n: a.length, medianMs: round(q(0.5)), p95Ms: round(q(0.95)) }
}
const timings = [],
  results = []
const byId = (s) => stories.find((x) => x.id === s)
const dot = (a, b) => a.reduce((sum, x, i) => sum + x * b[i], 0)
const percent = (all, chosen) =>
  all.length ? all.filter((x) => chosen.includes(x)).length / all.length : 0
const distinct = (array) => [...new Set(array)]
const idOf = (key) => key.split(':')[0]
function metrics(q, passages, docs) {
  const docGold = distinct(q.gold.map(idOf))
  const p = passages.slice(0, 3),
    d = docs.slice(0, 3)
  return { top: p, docs: d, recall: percent(q.gold, p), documentRecall: percent(docGold, d) }
}
function score(q, list) {
  return metrics(
    q,
    list.map((h) => h.chunk.id),
    distinctDocuments(list).map((h) => h.chunk.row.id),
  )
}
function fields(q, keys) {
  const cells = q.fields ?? []
  const wanted = cells.flatMap((f) => f.terms.map((term) => ({ key: f.key, term })))
  const includes = (x) => keys.includes(x.key) && indexed.get(x.key).quote.includes(x.term)
  return {
    expected: wanted.length,
    found: wanted.filter(includes).length,
    lost: wanted.filter((x) => !includes(x)),
  }
}
const mapped = (a) =>
  a.citations.map(
    (c) =>
      all.find(
        (p) =>
          p.row.story === a.storyId && p.row.id === c.id && p.quote === c.quote && p.page === c.page,
      )?.id ?? '?',
  )
const methods = ['keyword', 'bm25', 'keywordBge', 'fusion', 'reordered']
for (const q of set) {
  const stats = { id: q.id }
  const ctx = byId(q.context)
  const raw = { text: q.q, at: q.at, stories, records: archive, story: ctx }
  const allowed = atTime(archive, q.at)
  const typed = compact(q.q, stories)
  const intake = analyze(q.q, stories, allowed, typed, '轻量模型')
  const scope = resolveStory(raw, q.q, archive, q.at)
  const t3 = performance.now()
  const response = ask(raw)
  stats.ask = since(t3)
  const answer = {
    kind: response.kind,
    story: response.storyId,
    at: response.at,
    title: response.title,
    detail: response.detail,
    citations: mapped(response),
    originals: response.citations.map((c) => ({
      text: c.quote,
      published: c.published,
      source: c.source,
      page: c.page,
      label: c.label,
    })),
  }
  const finalKeys = answer.citations
  const qStart = performance.now()
  const vector = await encode(q.q)
  stats.encode = since(qStart)
  const bgeScope = resolveStory({ ...raw, vector }, q.q, archive, q.at)
  const routed = (m) => ('issue' in m ? null : m.story.id)
  const item = {
    id: q.id,
    kind: q.kind,
    q: q.q,
    at: q.at,
    story: q.story,
    gold: q.gold,
    intake: intake.match?.id ?? null,
    event: routed(scope),
    eventBge: routed(bgeScope),
    answer,
    leakage: [],
    scopeErrors: [],
    traceable: !finalKeys.includes('?'),
  }
  const check = (key, stage, bound = q.at) => {
    const p = indexed.get(key)
    if (!p || p.row.story !== q.story) item.scopeErrors.push({ key, stage })
    if (
      p &&
      (visibleKey(p.row.published) > visibleKey(bound) || visibleKey(p.row.published) > visibleKey(q.at))
    )
      item.leakage.push({ key, stage })
  }
  for (const key of finalKeys) check(key, 'answer', answer.at || q.at)
  if (q.kind === 'number') {
    const rows = allowed.filter((e) => e.story === q.story)
    const exact = locateDisclosure(q.q, rows) ?? lookupReference(q.q, rows)
    item.exact = exact?.matches?.map((r) => r.id) ?? []
    item.identified = item.exact.length === 1 && item.exact[0] === idOf(q.gold[0])
  }
  if (q.kind === 'content') {
    const t4 = performance.now()
    const pool = excerpts(archive, byId(q.story), q.at)
    stats.scope = since(t4)
    item.count = pool.length
    item.docCount = new Set(pool.map((c) => c.row.id)).size
    const t5 = performance.now()
    const keyword = pool.map((chunk) => ({ chunk, score: lexicalScore(q.q, chunk) })).sort(order)
    stats.keyword = since(t5)
    const t6 = performance.now()
    const lex = lexicon(pool)
    const bm25 = lex(q.q)
    stats.bm25 = since(t6)
    const t7 = performance.now()
    const dense = pool.map((chunk) => ({ chunk, score: dot(vector, vectors.get(chunk.id)) })).sort(order)
    const cosineTime = since(t7)
    const t8 = performance.now()
    const keywordBge = dense
      .map((h) => ({ chunk: h.chunk, score: 0.75 * h.score + 0.25 * lexicalScore(q.q, h.chunk) }))
      .sort(order)
    stats.keywordBge = stats.encode + cosineTime + since(t8)
    const t9 = performance.now()
    // Do not let a pure zero-match tail vote in the lexical rank.
    const pos = new Map(bm25.map((h, i) => [h.chunk.id, h.score > 0 ? 1 / (61 + i) : 0]))
    const fusion = dense
      .map((h, i) => ({ chunk: h.chunk, score: 1 / (61 + i) + pos.get(h.chunk.id) }))
      .sort(order)
    stats.fusion = stats.encode + cosineTime + stats.bm25 + since(t9)
    const t10 = performance.now()
    const reordered = rerank(q.q, bm25)
    stats.reordered = stats.bm25 + since(t10)
    const lists = { keyword, bm25, keywordBge, fusion, reordered }
    item.scores = {}
    for (const k of methods) {
      const r = score(q, lists[k])
      item.scores[k] = r
      for (const key of r.top) check(key, k)
    }
    const visible = relevantQuotes(q.q, archive, byId(q.story), q.at)
    const user = visible.map((c) => c.id)
    item.scores.folded = metrics(q, user, distinct(user.map(idOf)))
    item.scores.answer = metrics(q, finalKeys, distinct(finalKeys.map(idOf)))
    // Conditional compression uses the exact same selected documents on both
    // sides. Missing relevant documents are counted separately in end-to-end.
    const docs = distinct(user.map(idOf))
    const before = pool.filter((p) => docs.includes(p.row.id))
    const length = (xs) => xs.reduce((s, x) => s + sizeOf(x.quote), 0)
    const preserved = visible.every(
      (p) =>
        p.row.source &&
        p.row.published &&
        p.row.story === q.story &&
        p.page === pageFor(p.row, p.quote) &&
        before.some((orig) => orig.id === p.id && orig.quote === p.quote),
    )
    item.compression = {
      rawChars: length(before),
      keptChars: length(visible),
      selection: user,
      metadata: preserved,
      before: fields(
        q,
        before.map((p) => p.id),
      ),
      after: fields(q, user),
      answer: fields(q, finalKeys),
    }
    for (const key of user) check(key, 'folded')
  }
  timings.push(stats)
  results.push(item)
}
const body = results.filter((q) => q.kind === 'content')
const tally = (m) => body.map((q) => q.scores[m])
const scores = {}
for (const m of [...methods, 'folded', 'answer']) {
  const a = tally(m),
    mean = (v) => prec(v.reduce((s, x) => s + x, 0) / v.length)
  const compared = body.map((q) => q.scores[m].recall - q.scores.keywordBge.recall)
  scores[m] = {
    n: a.length,
    recall: mean(a.map((x) => x.recall)),
    documentRecall: mean(a.map((x) => x.documentRecall)),
    full: a.filter((x) => x.recall === 1).length,
    filesFull: a.filter((x) => x.documentRecall === 1).length,
    betterThanKeywordBge: compared.filter((x) => x > 0).length,
    worse: compared.filter((x) => x < 0).length,
    same: compared.filter((x) => x === 0).length,
    misses: body.filter((q) => q.scores[m].recall < 1).map((q) => q.id),
  }
}
const sum = (fn) => body.reduce((s, x) => s + fn(x.compression), 0)
const totals = {
  all: sum((x) => x.before.expected),
  before: sum((x) => x.before.found),
  after: sum((x) => x.after.found),
  answer: sum((x) => x.answer.found),
  rawChars: sum((x) => x.rawChars),
  keptChars: sum((x) => x.keptChars),
  withMetadata: body.filter((x) => x.compression.metadata).length,
}
const assigned = results.filter((q) => q.story),
  outside = results.filter((q) => q.kind === 'outside')
const event = Object.fromEntries(
  ['intake', 'event', 'eventBge'].map((k) => [
    k,
    {
      positive: assigned.length,
      match: assigned.filter((q) => q.story === q[k]).length,
      missed: assigned.filter((q) => q.story !== q[k]).map((q) => q.id),
      negative: outside.length,
      overmerged: outside.filter((q) => q[k]).map((q) => q.id),
    },
  ]),
)
const exact = results.filter((q) => q.kind === 'number')
const timingKeys = ['scope', 'keyword', 'bm25', 'keywordBge', 'fusion', 'reordered', 'ask', 'encode']
for (const k of timingKeys) time[k] = stats(timings.map((t) => t[k]).filter((t) => t !== undefined))
time.total = since(start)
const summary = {
  run: input,
  created: new Date().toISOString(),
  env: platform() + ' ' + arch() + ' ' + process.version,
  dataHash: cutoff.evidenceSha256,
  questionHash: hash(await readFile(input === 'development' ? base + 'development.json' : cutoff.file)),
  modelHash: MODEL_SHA,
  read: all.length,
  scored: cases.length,
  smallPools: body.filter((q) => q.count <= 3).length,
  smallDocPools: body.filter((q) => q.docCount <= 3).length,
  event,
  byNumber: { n: exact.length, identified: exact.filter((x) => x.identified).length },
  scores,
  totals,
  scopeErrors: results.filter((x) => x.scopeErrors.length).map((x) => x.id),
  unsafe: results.filter((x) => x.leakage.length).map((x) => x.id),
  untraceable: results.filter((x) => !x.traceable).map((x) => x.id),
  time,
}
await write('summary', summary)
await write('rows', results)
await write('time', timings)
console.log(JSON.stringify(summary, null, 2))
