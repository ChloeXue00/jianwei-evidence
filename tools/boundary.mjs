/** Directional diagnosis, separate from the development / first-run holdout sets.
 * The original questions and literal expected times live in boundary.json.
 * Keep the literal mismatch for “之前” visible in every run. */
import { readFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { analyze, restricted } from '../src/core/analyze.ts'
import { compact } from '../src/core/compact.ts'
import { makeEncoder } from '../src/core/encoder.ts'
import { stories } from '../src/data/stories.ts'
import { reviewEvidence, askedTime } from '../src/core/review.ts'
import { visibleKey } from '../src/core/time.ts'
import { locateDisclosure, lookupReference } from '../src/core/lookup.ts'
import { atTime, decide } from '../src/core/engine.ts'
const original = await readFile('tools/boundary.json')
const sha256 = createHash('sha256').update(original).digest('hex')
if (sha256 !== '3284a9d085b3ef0589f9e30e087ab62935e147c9a2cdbc0db618bb6422b8dbc6')
  throw Error('Frozen diagnostic questions changed')
const tests = JSON.parse(original)
const data = JSON.parse(await readFile('public/evidence.json', 'utf8'))
const encode = await makeEncoder(
  await readFile('public/model/model_quantized.onnx'),
  await readFile('public/model/vocab.txt', 'utf8'),
)
const routing = [],
  timing = []
for (const [id, query, expected, reason] of tests.routing) {
  const until = askedTime(query)
  const eligible = until ? atTime(data, until) : data
  if (restricted(query) || locateDisclosure(query, eligible) || lookupReference(query, eligible, until))
    throw Error(id + ' bypassed the event matcher')
  const predict = (vec, mode) => analyze(query, stories, eligible, vec, mode).match?.id ?? null
  const lite = predict(compact(query, stories), '轻量模型'),
    bge = predict(await encode(query), 'BGE'),
    rule = predict()
  const row = { id, query, reason, expected, lite, bge, rule }
  if (lite) {
    const r = reviewEvidence(
      query,
      data.filter((e) => e.story === lite),
    )
    row.defaultStatus = r.decision.status + (r.lead?.id === 'se5' ? '，尾款待付' : '')
    row.primarySource = r.lead?.id
    row.at = r.at
  }
  routing.push(row)
}
const order = data.filter((e) => e.story === 'sanhua-order')
for (const [id, prefix, target] of tests.timing) {
  const query = prefix + tests.question
  const time = askedTime(query)
  const candidates = time ? atTime(data, time) : data
  const lite = analyze(query, stories, candidates, compact(query, stories), '轻量模型').match?.id ?? null
  const expected = decide(order, target)
  const actual = reviewEvidence(
    query,
    data.filter((e) => e.story === lite),
  )
  const late = actual.use.filter((e) => visibleKey(e.published) > visibleKey(target)).map((e) => e.id)
  const sameSources =
    atTime(order, target)
      .map((e) => e.id)
      .join() === actual.use.map((e) => e.id).join()
  const sameTime = actual.at === target
  const exclusive =
    prefix.endsWith('之前') &&
    Date.parse(target.replace(' ', 'T') + ':00+08:00') -
      Date.parse(actual.at.replace(' ', 'T') + '+08:00') ===
      1000
  const valid =
    lite === 'sanhua-order' && !late.length && sameSources && expected.status === actual.decision.status
  timing.push({
    id,
    query,
    target,
    expected: expected.status,
    story: lite,
    at: actual.at,
    note: actual.note,
    status: actual.decision.status,
    lead: actual.lead?.id ?? null,
    late,
    sameTime,
    sameSources,
    result: !valid ? 'failed' : sameTime ? 'pass' : exclusive ? 'strictBefore' : 'wrongTime',
  })
}
const summary = {
  routing: {},
  timing: {
    literal: timing.filter((x) => x.sameTime).length,
    sameSources: timing.filter((x) => x.sameSources).length,
    sameStatus: timing.filter((x) => x.expected === x.status).length,
    n: timing.length,
    future: timing.filter((x) => x.late.length).length,
  },
}
for (const mode of ['rule', 'lite', 'bge']) {
  const positives = routing.filter((r) => r.expected),
    negatives = routing.filter((r) => !r.expected)
  const correct = routing.filter((r) => r[mode] === r.expected).length
  summary.routing[mode] = {
    correct,
    n: routing.length,
    sameRight: positives.filter((r) => r[mode] === r.expected).length,
    same: positives.length,
    otherMisassigned: negatives.filter((r) => r[mode]).length,
    other: negatives.length,
  }
  if (correct !== routing.length) process.exitCode = 1
}
for (const r of timing) {
  summary.timing[r.result] = (summary.timing[r.result] ?? 0) + 1
  if (!['pass', 'strictBefore'].includes(r.result)) process.exitCode = 1
}
const results = { sha256, scope: tests.scope, summary, routing, timing }
console.log(summary)
if (process.argv.includes('--write'))
  await writeFile('docs/boundary.json', JSON.stringify(results, null, 2) + '\n')
