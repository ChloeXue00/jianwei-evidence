// Post-disclosure diagnostics. No grading, model training or original-result writes.
// Run at the repository root with Node.js 22.13+ and --experimental-strip-types.
import { readFileSync } from 'node:fs'
import { isDeepStrictEqual as same } from 'node:util'
import { createHash } from 'node:crypto'
import { ask } from '../../src/core/ask.ts'
import { buildGraph } from '../../src/core/evidenceGraph.ts'
import { publicSnapshot } from '../../src/core/temporal.ts'
import { retrieve } from '../../src/core/retrieval.ts'
import { locateDisclosure, lookupReference } from '../../src/core/lookup.ts'
import { stories } from '../../src/data/stories.ts'
import { endOf } from '../../tools/retrieval/measure.mjs'

const read = (file) => readFileSync(file, 'utf8')
const records = JSON.parse(read('public/evidence.json'))
const questions = ['second', 'hops'].flatMap((name) =>
  JSON.parse(read('tools/retrieval/' + name + '.json')),
)
const story = (id) => stories.find((s) => s.id === id)
const get = (id) => records.find((r) => r.id === id)
const reply = (id, text, at, rows = records) =>
  ask({ story: story(id), stories, text, at, records: rows })
const facts = (a) => ({
  at: a.at,
  title: a.title,
  detail: a.detail,
  kind: a.kind,
  cites: a.citations.map((c) => [c.id, c.page ?? null, c.published, c.quote]),
  path: a.proof?.steps.map((s) => s.key),
  gap: a.proof?.missing,
})
// Immutable inputs used to determine whether a checkout reproduces the diagnostics.
const files = [
  'public/evidence.json',
  'tools/retrieval/second.json',
  'tools/retrieval/hops.json',
  ...[
    'ask',
    'review',
    'askScope',
    'verifyAnswer',
    'lookup',
    'evidenceGraph',
    'graphSearch',
    'retrieval',
    'temporal',
  ].map((k) => 'src/core/' + k + '.ts'),
]
const sha256 = Object.fromEntries(
  files.map((f) => [f, createHash('sha256').update(read(f)).digest('hex')]),
)
const when = '2025-10-15 15:06:28'
const id = 'sanhua-order'
const q = '多家报道算几组来源？'
const copies = [
  ...records,
  ...Array.from({ length: 80 }, (_, i) => ({ ...get('cls'), id: 'extra-' + i, source: '复制件' + i })),
]
function repetition(rows) {
  const a = reply(id, q, when, rows)
  const scores = retrieve(q, story(id), rows, when).hits.map((h) => [h.chunk.quote, h.score])
  const state = reply(id, '三花智控机器人订单属实吗？', when, rows)
  const graph = buildGraph(story(id), rows, when)
  return {
    groups: a.proof?.groups,
    repeats: a.proof?.repeats,
    origin: a.proof?.origin,
    title: a.title,
    roots: new Set(graph.roots.values()).size,
    claim: state.title,
    scores,
  }
}
const original = repetition(records),
  copied = repetition(copies)
const syndication = {
  question: q,
  at: when,
  added: 80,
  original,
  copied,
  identicalScores: same(original.scores, copied.scores),
}

const cutoff = questions
  .filter((x) => ['S25', 'H06', 'H07', 'H13'].includes(x.id))
  .map((x) => {
    const first = reply(x.context, x.q, x.at)
    const trimmed = records.filter((r) => endOf(r.published) <= endOf(first.at))
    const second = reply(x.context, x.q, x.at, trimmed)
    const dated = reply(x.context, '截至' + x.at + '，' + x.q, x.at)
    const keys = new Set([...Object.keys(first), ...Object.keys(second)])
    return {
      id: x.id,
      requested: x.at,
      question: x.q,
      returned: facts(first),
      trimmedAt: first.at,
      removed: records.length - trimmed.length,
      changes: [...keys].filter((k) => !same(first[k], second[k])),
      trimmedResponseAt: second.at,
      withExplicitDate: facts(dated),
    }
  })
const numbers = questions
  .filter((x) => x.kind === 'number')
  .map((x) => {
    const pool = publicSnapshot(records, x.at).filter((r) => r.story === x.story)
    const docs = (text) =>
      (locateDisclosure(text, pool) ?? lookupReference(text, pool))?.matches.map((r) => r.id) ?? []
    const directoryQuery = story(x.story).name + ' ' + x.q.match(/20\d\d-\d{3,5}/)[0]
    return {
      id: x.id,
      at: x.at,
      question: x.q,
      fullQuestion: docs(x.q),
      directoryQuery,
      directoryOnly: docs(directoryQuery),
    }
  })
const cases = [
  [
    'sanhua-order',
    '三花智控从传闻到公司公告，媒体的说法怎么变的？',
    'tp2',
    '2025-10-15 22:32',
    'sanhua',
    '2025-10-16',
  ],
  [
    'seres-yinwang',
    '赛力斯从协议到最终付清，过户时还剩多少钱？',
    'se5',
    '2025-04-01',
    'finaldoc',
    '2025-09-30',
  ],
  [
    'lin-earnings',
    '林州重机从最初预告到修正再到年报，数字怎么变的？',
    'lin2',
    '2026-01-31',
    'lin2',
    '2026-04-29',
  ],
  [
    'guoke-buyback',
    '国科微从董事会通过、回购期限到结果公告，分别是哪天？',
    'first',
    '2025-02-05',
    'guo3',
    '2025-02-06',
  ],
]
const perturbations = cases.map(([id, text, omit, at, later, until]) => {
  const full = reply(id, text, until)
  const missing = reply(
    id,
    text,
    until,
    records.filter((r) => r.id !== omit),
  )
  const early = records.filter((r) => endOf(r.published) <= endOf(at))
  const before = reply(id, text, at, early)
  // A future disclosure can describe a much earlier occurrence.
  const injected = { ...get(later), id: 'future-copy', occurred: '2020-01-01', published: '2026-11-30' }
  const expanded = [...records, injected]
  retrieve(text, story(id), records, until, { compact: true })
  const after = reply(id, text, at, expanded)
  const search = (rows) => retrieve(text, story(id), rows, at, { compact: true })
  return {
    id,
    text,
    full: facts(full),
    omitted: omit,
    withoutIntermediate: facts(missing),
    cutoff: at,
    before: facts(before),
    injectedFrom: later,
    injectedPublished: injected.published,
    injectedOccurred: injected.occurred,
    stableReply: same(before, after),
    stableGraph: same(buildGraph(story(id), early, at), buildGraph(story(id), expanded, at)),
    stableSearch: same(search(early), search(expanded)),
  }
})
console.log(
  JSON.stringify(
    { phase: 'diagnostic-regression', sha256, syndication, cutoff, numbers, perturbations },
    null,
    2,
  ),
)
