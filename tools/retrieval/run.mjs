import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises'
import { arch, platform } from 'node:os'
import { parseArgs, isDeepStrictEqual } from 'node:util'
import { makeEncoder, MODEL_SHA, VOCAB_SHA } from '../../src/core/encoder.ts'
import { stories } from '../../src/data/stories.ts'
import { ask, objectiveQuery } from '../../src/core/ask.ts'
import { askCutoff, resolveStory } from '../../src/core/askScope.ts'
import { analyze } from '../../src/core/analyze.ts'
import { compact } from '../../src/core/compact.ts'
import { publicSnapshot, storyAt } from '../../src/core/temporal.ts'
import { excerpts, lexicalScore, order } from '../../src/core/passages.ts'
import { buildGraph } from '../../src/core/evidenceGraph.ts'
import { extendSearch } from '../../src/core/graphSearch.ts'
import { rankEvidence, searchSpace } from '../../src/core/retrieval.ts'
import { locateDisclosure, lookupReference } from '../../src/core/lookup.ts'
import {
  canonical,
  hash,
  distinct,
  documentId,
  endOf,
  firstLimit,
  catalogIndex,
  validateReferences,
  findOverlap,
  score,
  compression,
  validateRef,
  pathInfo,
  variants,
  rankings,
  makePacket,
} from './measure.mjs'
import { aggregate } from './aggregate.mjs'

const base = 'tools/retrieval/'
const read = (path) => readFile(path, 'utf8')
const json = async (path) => JSON.parse(await read(path))
const digest = async (path, expected) => {
  const bytes = await readFile(path)
  assert.equal(hash(bytes), expected, 'changed file ' + path)
  return bytes
}
const git = (...args) =>
  execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
const { values: args } = parseArgs({
  options: {
    suite: { type: 'string' },
    out: { type: 'string' },
    phase: { type: 'string' },
    lock: { type: 'string' },
  },
})
const suites = (args.suite ?? '').split(',')
assert(
  suites.length === distinct(suites).length &&
    suites.every((k) => ['blind', 'second', 'hops'].includes(k)),
  'use --suite blind, --suite second,hops or a single named suite',
)
assert(suites.length === 1 || !suites.includes('blind'), 'report regression separately')
const phase = args.phase ?? (suites[0] === 'blind' ? 'regression' : 'holdout')
assert(phase === 'regression' || phase === 'holdout')
assert(phase !== 'holdout' || !suites.includes('blind'), 'blind is development material now')
assert(args.out, 'pass --out with a new results directory')
const cleanFiles = [
  'src/core',
  'src/data',
  'public/evidence.json',
  'public/model',
  'package.json',
  'package-lock.json',
  ...suites.flatMap((s) => [base + s + '.json', base + (s === 'blind' ? '' : s + '-') + 'freeze.json']),
  ...['run.mjs', 'aggregate.mjs', 'measure.mjs'].map((f) => base + f),
]
let head
try {
  // Public source archives can reproduce regression runs without .git.
  if (!git('rev-parse', '--show-prefix')) head = git('rev-parse', 'HEAD')
} catch {}
const dirt = () => (head ? git('status', '--porcelain', '--', ...cleanFiles) : 'unversioned')
const dirty = dirt()
if (phase === 'holdout') {
  assert(
    /^[0-9a-f]{7,40}$/.test(args.lock ?? '') && head?.startsWith(args.lock),
    'first scoring requires --lock <HEAD> after committing the engine and runner',
  )
  assert(!dirty, 'commit or isolate pending changes to the engine, encoder or runner before scoring')
}
await mkdir(args.out, { recursive: true })
assert.equal((await readdir(args.out)).length, 0, 'use a new empty output directory')
const save = async (file, data) => {
  const body = JSON.stringify(data, null, 2) + '\n'
  await writeFile(args.out + '/' + file, body, { flag: 'wx' })
  return hash(body)
}
const start = performance.now()
const elapsed = (t) => Number((performance.now() - t).toFixed(5))
const manifests = [],
  questions = []
let catalogHash, archive
for (const suite of suites) {
  const file = base + (suite === 'blind' ? '' : suite + '-') + 'freeze.json'
  const meta = await json(file)
  assert.equal(meta.file, base + suite + '.json')
  assert.equal(meta.evidenceFile, 'public/evidence.json')
  catalogHash ??= meta.evidenceSha256
  assert.equal(meta.evidenceSha256, catalogHash)
  archive ??= JSON.parse(await digest(meta.evidenceFile, meta.evidenceSha256))
  const cases = JSON.parse(await digest(meta.file, meta.sha256))
  assert.equal(cases.length, meta.count)
  for (const [kind, n] of Object.entries(meta.counts))
    assert.equal(cases.filter((q) => q.kind === kind).length, n)
  manifests.push({ suite, sha256: meta.sha256, n: cases.length, frozenAt: meta.frozenAt })
  questions.push(...cases.map((q) => ({ ...q, suite })))
}
assert.equal(distinct(questions.map((q) => q.id)).length, questions.length)
const index = catalogIndex(archive)
assert.equal(index.size, 45)
assert.equal(distinct([...index.values()].map((r) => r.id)).length, 25)
const storyBy = (id) => stories.find((s) => s.id === id)
for (const q of questions) {
  assert(storyBy(q.context) && (!q.story || storyBy(q.story)))
  validateReferences(q, index)
}
// Compare text only against explicitly listed material, never against a
// sibling holdout unless that set is part of this explicitly requested run.
const past = [
  'tests/ask.test.ts',
  'tests/askDialogue.test.ts',
  'tests/askCompound.test.ts',
  'src/core/askNext.ts',
]
if (!suites.includes('blind')) past.push(base + 'blind.json')
const overlap = findOverlap(
  questions,
  await Promise.all(past.map(async (path) => [path, canonical(await read(path))])),
)
const exclude = new Set(phase === 'holdout' ? overlap.map((x) => x.id) : [])
const seed = hash(manifests.map((m) => m.sha256).join(' '))
const runner = {}
for (const name of ['run.mjs', 'measure.mjs', 'aggregate.mjs'])
  runner[name] = hash(await readFile(base + name))
const env = {
  phase,
  runner,
  head: head ?? null,
  dirty: head ? !!dirty : null,
  created: new Date().toISOString(),
  node: process.version,
  platform: platform() + ' ' + arch(),
  suites: manifests,
  catalogHash,
  modelHash: MODEL_SHA,
  vocabHash: VOCAB_SHA,
  sentenceVectorsHash: hash(await readFile('src/data/quote-vectors.json')),
  documents: 25,
  passages: index.size,
  seed,
}
const startHash = await save('start.json', env)
const cold = performance.now()
const model = await digest('public/model/model_quantized.onnx', MODEL_SHA)
const vocab = await digest('public/model/vocab.txt', VOCAB_SHA)
const encode = await makeEncoder(model, vocab.toString())
const initMs = elapsed(cold)
const warmup = performance.now()
await encode('检查中文编码器')
const warmupMs = elapsed(warmup)

const rows = [],
  times = []
for (const [serial, q] of questions.entries()) {
  const ms = { id: q.id }
  const clock = (name, fn) => {
    const t = performance.now()
    const value = fn()
    ms[name] = elapsed(t)
    return value
  }
  const t = performance.now()
  const vector = await encode(q.q)
  ms.encode = elapsed(t)
  const raw = { text: q.q, story: storyBy(q.context), at: q.at, stories, records: archive }
  const query = objectiveQuery(q.q) || q.q
  // Keep a routing refusal in the answer metrics. The separate ranking
  // experiment knows the frozen issuer and limit, irrespective of routing.
  // A valid tighter limit still governs every ranker.
  let when, issue
  try {
    when = askCutoff(query, undefined, q.at)
  } catch (e) {
    issue = e.message
  }
  if (when && endOf(when.at) > endOf(q.at)) issue = '所问时点超出页面上限'
  const at = firstLimit(q.at, when?.at)
  const row = {
    id: q.id,
    suite: q.suite,
    kind: q.kind,
    reference: q,
    excluded: exclude.has(q.id),
    at,
    issue,
    events: {},
    answers: {},
    scores: {},
    compression: {},
    checks: {},
    leakage: [],
    badRefs: [],
    scopeErrors: [],
    stability: [],
    signals: [],
  }
  const check = (stage, key, asOf = at, subject = q.story) => {
    const ref = index.get(key)
    if (!ref) row.badRefs.push({ stage, key })
    else {
      if (ref.story !== subject) row.scopeErrors.push({ stage, key, story: ref.story })
      if (endOf(ref.published) > endOf(asOf))
        row.leakage.push({ stage, key, published: ref.published, asOf })
    }
  }
  const checkEdge = (stage, edge, bound) => {
    if (!edge) return
    if (endOf(edge.knownAt) > endOf(bound)) row.leakage.push({ stage, edge, asOf: bound })
    for (const key of edge.refs) check(stage, key, firstLimit(edge.knownAt, bound))
  }
  const responses = {}
  // Alternate the first timed variant to spread cache and runtime warmup.
  const rotated = variants
    .slice(serial % variants.length)
    .concat(variants.slice(0, serial % variants.length))
  for (const name of rotated) {
    const input = name.includes('Bge') ? { ...raw, vector } : raw
    responses[name] = clock(name, () => ask(input, !name.endsWith('NoGraph')))
    if (name.includes('Bge')) ms[name + 'WithQuery'] = ms.encode + ms[name]
  }
  const route = (v) => {
    const input = { ...raw, text: query, vector: query === q.q ? v : undefined }
    if (issue) return null
    const found = resolveStory(input, when?.subject ?? query, archive, q.at, when?.at)
    return found.story?.id ?? null
  }
  row.events.event = clock('route', () => route())
  row.events.eventBge = clock('routeBge', () => route(vector))
  row.events.intake = clock('intake', () => {
    if (issue) return null
    try {
      const projection = compact(q.q, stories, archive, at)
      return analyze(q.q, stories, archive, projection, '轻量模型', at).match?.id ?? null
    } catch (e) {
      row.intakeIssue = e.message
      return null
    }
  })
  const rawPool = (story, bound) =>
    [...index.values()]
      .filter((p) => p.story === story && endOf(p.published) <= endOf(bound))
      .map((p) => p.key)
  for (const name of variants) {
    const a = responses[name]
    const bound = firstLimit(at, a.at)
    if (a.at && endOf(a.at) > endOf(at)) row.leakage.push({ stage: name, answerAt: a.at, asOf: at })
    const refs = a.citations.map((c) => validateRef(c, a.storyId, bound, index))
    const keys = refs.map((c) => c.key)
    for (const key of keys) check(name, key, bound)
    for (const c of a.citations)
      if (endOf(c.published) > endOf(bound))
        row.leakage.push({ stage: name, id: c.id, published: c.published, asOf: bound })
    const proof = a.proof
    let path
    if (proof) {
      for (const key of proof.hits) check(name + '.hits', key, bound)
      for (const step of proof.steps) {
        check(name + '.steps', step.key, bound)
        checkEdge(name + '.steps', step.edge, bound)
      }
      if (proof.hops > 0) {
        const steps = proof.steps.slice(0, proof.hops + 1)
        path = pathInfo(
          steps.map((s) => s.key),
          steps.slice(1).map((s) => s.edge),
          bound,
          index,
          proof.missing,
        )
      }
    }
    row.events[name] = a.intent === 'none' ? null : a.storyId
    row.answers[name] = {
      kind: a.kind,
      title: a.title,
      detail: a.detail,
      story: a.storyId,
      at: a.at,
      intent: a.intent,
      factsOnly: a.factsOnly,
      citations: a.citations,
      refs,
      proof,
    }
    row.scores[name] = score(q, keys, path)
    row.compression[name] = compression(q, rawPool(a.storyId, bound), keys, index)
    row.checks[name] = { path, proofMissing: proof?.missing }
    // A second run strips every later row *before* any product code sees it.
    // Compare the complete object including suggested questions and hidden IDs.
    for (const limit of distinct([endOf(at), endOf(bound)])) {
      const prior = archive.filter((r) => endOf(r.published) <= limit)
      if (prior.length === archive.length) continue
      const replay = ask(
        { ...raw, records: prior, vector: name.includes('Bge') ? vector : undefined },
        !name.endsWith('NoGraph'),
      )
      const changes = distinct([...Object.keys(a), ...Object.keys(replay)]).filter(
        (k) => !isDeepStrictEqual(a[k], replay[k]),
      )
      row.stability.push({
        method: name,
        stage: limit === endOf(at) ? 'query' : 'answer',
        limit,
        removed: archive.length - prior.length,
        changes,
      })
    }
    // Long literal matches and filing numbers are review signals only. Avoid
    // treating a term already present in the question as newly introduced.
    const visible = archive.filter((r) => !r.quarantined && endOf(r.published) <= endOf(bound))
    const known = JSON.stringify([q.q, visible.map((r) => [r.source, r.quote, r.also, r.number])])
    const output = JSON.stringify(a)
    for (const ref of index.values()) {
      if (endOf(ref.published) <= endOf(bound)) continue
      for (const text of [ref.number, ref.quote.length >= 8 ? ref.quote : null]) {
        if (text && !known.includes(text) && output.includes(text))
          row.signals.push({ method: name, key: ref.key, text })
      }
    }
  }
  const subject = storyBy(q.story)
  if (subject && q.kind === 'number') {
    const visible = publicSnapshot(archive, at).filter((r) => r.story === q.story)
    const match = clock('locate', () => locateDisclosure(q.q, visible) ?? lookupReference(q.q, visible))
    const docs = match?.matches.map((r) => r.id) ?? []
    for (const id of docs) check('number', id + ':0')
    const expected = distinct(q.gold.map(documentId))
    row.number = {
      docs,
      expected,
      located: docs.length === 1 && expected.length === 1 && docs[0] === expected[0],
    }
  }
  if (subject && (q.kind === 'content' || q.kind === 'gap')) {
    const { company, pool } = clock('scope', () => {
      const snapshot = publicSnapshot(archive, at)
      const company = storyAt(subject, snapshot)
      const pool = excerpts(archive, company, at)
      return { company, pool }
    })
    for (const p of pool) {
      check('index', p.id)
      const ref = index.get(p.id)
      if (
        !ref ||
        p.quote !== ref.quote ||
        p.page !== ref.page ||
        p.row.source !== ref.source ||
        p.row.published !== ref.published ||
        p.indexText !== subject.name + ' ' + p.quote
      )
        row.badRefs.push({ stage: 'index', key: p.id })
    }
    const active = searchSpace(pool, q.q)
    const ids = pool.map((p) => p.id)
    row.pool = {
      ids,
      active: active.map((p) => p.id),
      documents: distinct(active.map((p) => p.row.id)),
      unavailable: q.gold.filter((k) => !ids.includes(k)),
    }
    const graph = clock('buildGraph', () => buildGraph(company, archive, at))
    for (const edge of graph.edges) checkEdge('graph', edge, at)
    for (const key of graph.atoms.keys()) check('graph', key)
    row.graph = {
      atoms: graph.atoms.size,
      edges: graph.edges.length,
      groups: distinct([...graph.roots.values()]).length,
    }
    const lists = {}
    lists.keyword = clock('keyword', () => ({
      hits: searchSpace(pool, q.q)
        .map((chunk) => ({ chunk, score: lexicalScore(q.q, chunk) }))
        .sort(order),
    }))
    for (const method of ['bm25', 'keywordBge', 'fusion', 'reordered', 'hybrid']) {
      const dense = ['keywordBge', 'fusion', 'hybrid'].includes(method)
      lists[method] = clock(method, () =>
        rankEvidence(q.q, company, pool, { method, vector: dense ? vector : undefined, number: false }),
      )
      if (dense && active.length && lists[method].vectors !== active.length)
        row.fallback = [...(row.fallback ?? []), method]
    }
    for (const [name, source] of [
      ['hybridGraph', 'hybrid'],
      ['defaultGraph', 'reordered'],
    ]) {
      const enhanced = clock(name + 'Search', () => extendSearch(q.q, graph, lists[source]))
      lists[name] = enhanced
      ms[name] = ms[source] + ms.buildGraph + ms[name + 'Search']
    }
    row.paths = {}
    for (const method of rankings) {
      const { hits, path } = lists[method]
      const keys = hits.map((h) => h.chunk.id)
      for (const key of keys) check(method, key)
      if (path) {
        for (const key of path.keys) check(method + '.path', key)
        for (const edge of path.edges) checkEdge(method + '.path', edge, at)
        row.paths[method] = {
          ...pathInfo(path.keys, path.edges, at, index, path.missing),
          seeds: path.seeds,
          goal: path.plan.goal,
        }
      }
      row.scores[method] = score(q, keys, row.paths[method])
      row.compression[method] = compression(q, ids, keys.slice(0, 3), index)
      const dense = ['keywordBge', 'fusion', 'hybrid', 'hybridGraph'].includes(method)
      ms[method + 'Total'] = ms.scope + ms[method] + (dense ? ms.encode : 0)
    }
  }
  rows.push(row)
  times.push(ms)
}
if (phase === 'holdout') {
  assert.equal(git('rev-parse', 'HEAD'), head, 'version changed during scoring')
  assert(!dirt(), 'engine or runner changed during scoring')
}
const { packet, key } = makePacket(rows, index, seed, (bound, docs) => {
  const visible = publicSnapshot(archive, bound).filter((r) => docs.has(r.id))
  return visible.map(
    ({ id, kind, number, published, source, grade, location, origin, occurred, url }) => ({
      id,
      kind,
      number,
      published,
      source,
      grade,
      location,
      origin,
      occurred,
      url,
    }),
  )
})
const perf = { initMs, warmupMs, wallMs: elapsed(start), times }
const outputs = { 'start.json': startHash }
for (const [name, data] of Object.entries({
  'rows.json': rows,
  'time.json': perf,
  'overlap.json': { past, matches: overlap, excluded: [...exclude] },
  'answers-for-review.json': packet,
  'review-key.json': key,
}))
  outputs[name] = await save(name, data)
const manifest = { ...env, outputs }
await save('manifest.json', manifest)
const summary = aggregate(manifest, rows, perf)
await save('summary.json', summary)
console.log(
  'Scored',
  rows.length,
  'questions,',
  packet.length,
  'distinct answers. See',
  args.out + '/summary.json',
)
