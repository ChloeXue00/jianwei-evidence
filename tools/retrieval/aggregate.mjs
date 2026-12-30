import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { parseArgs } from 'node:util'
import { pathToFileURL } from 'node:url'
import {
  joinGrades,
  methods,
  variants,
  hash,
  distinct,
  score,
  endOf,
  compression,
  pathInfo,
} from './measure.mjs'

const sum = (xs, f) => xs.reduce((n, x) => n + f(x), 0)
const count = (xs, ok) => xs.filter(ok).length
const ids = (xs, ok) => xs.filter(ok).map((x) => x.id)
const ratio = (a, b) => (b ? Number((a / b).toFixed(6)) : null)
const metric = (hit, n) => ({ hit, n, rate: ratio(hit, n) })
const fraction = (xs, predicate) => metric(count(xs, predicate), xs.length)
const by = (names, get) => Object.fromEntries(names.map((name) => [name, get(name)]))
const byKind = (rows) =>
  by(['content', 'number', 'gap', 'outside'], (k) => rows.filter((x) => x.kind === k))
function statistics(values) {
  const a = values.filter(Number.isFinite).sort((a, b) => a - b)
  const q = (p) => (a.length ? Number(a[Math.ceil(p * a.length) - 1].toFixed(4)) : null)
  return { n: a.length, medianMs: q(0.5), p95Ms: q(0.95) }
}
function timings(perf, rows) {
  const keep = new Set(rows.map((x) => x.id))
  const times = perf.times.filter((t) => keep.has(t.id))
  const names = distinct(times.flatMap((t) => Object.keys(t))).filter((k) => k !== 'id')
  return by(names, (k) => statistics(times.map((t) => t[k])))
}
function paired(rows, metric) {
  const better = ids(rows, (r) => metric(r) > 0)
  const worse = ids(rows, (r) => metric(r) < 0)
  return { n: rows.length, better, worse, ties: rows.length - better.length - worse.length }
}
const comparisons = [
  ['fusion', 'keywordBge'],
  ['hybrid', 'fusion'],
  ['hybrid', 'reordered'],
  ['hybridGraph', 'hybrid'],
  ['defaultGraph', 'reordered'],
  ['hybridGraph', 'defaultGraph'],
  ['answer', 'answerNoGraph'],
  ['answerBge', 'answerBgeNoGraph'],
  ['answerBge', 'answer'],
]
function rankingReport(rows) {
  if (!rows.length) return null
  const multi = rows.filter((r) => r.reference.hops?.length >= 2)
  const scoreByMethod = by(methods, (m) => {
    const s = (r) => r.scores[m]
    return {
      n: rows.length,
      recall: ratio(
        sum(rows, (r) => s(r).recall),
        rows.length,
      ),
      documentRecall: ratio(
        sum(rows, (r) => s(r).documentRecall),
        rows.length,
      ),
      full: count(rows, (r) => s(r).recall === 1),
      filesFull: count(rows, (r) => s(r).documentRecall === 1),
      misses: ids(rows, (r) => s(r).recall < 1),
      missingFiles: ids(rows, (r) => s(r).documentRecall < 1),
      versusKeywordBge: paired(rows, (r) => s(r).recall - r.scores.keywordBge.recall),
      ...(multi.length
        ? {
            multi: {
              n: multi.length,
              complete: count(multi, (r) => s(r).recall === 1),
              ordered: count(multi, (r) => s(r).ordered),
              orderMisses: ids(multi, (r) => !s(r).ordered),
              linked: count(multi, (r) => s(r).linked),
              linkMisses: ids(multi, (r) => !s(r).linked),
              ...(variants.includes(m)
                ? {
                    completeAll: count(multi, (r) => s(r).allReturned === 1),
                    orderedAll: count(multi, (r) => s(r).orderedAll),
                  }
                : {}),
            },
          }
        : {}),
    }
  })
  const pairs = {}
  for (const [a, b] of comparisons) {
    pairs[a + '-' + b] = paired(rows, (r) => r.scores[a].recall - r.scores[b].recall)
  }
  const compression = by(methods, (m) => {
    const cells = rows.map((r) => r.compression[m])
    const before = sum(cells, (x) => x.before.found),
      after = sum(cells, (x) => x.after.found)
    const all = sum(cells, (x) => x.before.expected)
    const rawChars = sum(cells, (x) => x.rawChars),
      keptChars = sum(cells, (x) => x.keptChars)
    return {
      n: cells.length,
      all,
      before,
      after,
      beforeRate: ratio(before, all),
      afterRate: ratio(after, all),
      amongRetrieved: ratio(after, before),
      rawChars,
      keptChars,
      remaining: ratio(keptChars, rawChars),
      dropped: ids(rows, (r) => r.compression[m].after.found < r.compression[m].before.found),
      missing: ids(rows, (r) => r.compression[m].after.found < r.compression[m].after.expected),
    }
  })
  return {
    n: rows.length,
    pools: {
      passagesLt3: count(rows, (r) => r.pool.active.length < 3),
      passagesLe3: count(rows, (r) => r.pool.active.length <= 3),
      filesLt3: count(rows, (r) => r.pool.documents.length < 3),
      filesLe3: count(rows, (r) => r.pool.documents.length <= 3),
      unavailable: ids(rows, (r) => r.pool.unavailable.length),
      bgeFallback: ids(rows, (r) => r.fallback?.length),
    },
    scores: scoreByMethod,
    pairs,
    compression,
  }
}

function groupReport(rows, perf, grades) {
  const classes = byKind(rows)
  const positive = rows.filter((r) => r.reference.story)
  const negative = classes.outside
  const event = by(['event', 'eventBge', 'intake', ...variants], (m) => {
    const hit = (r) => r.events[m] === r.reference.story
    return {
      positive: positive.length,
      match: count(positive, hit),
      missed: ids(positive, (r) => !hit(r)),
      abstained: ids(positive, (r) => !r.events[m]),
      wrongStory: ids(positive, (r) => r.events[m] && !hit(r)),
      negative: negative.length,
      overmerged: ids(negative, (r) => !!r.events[m]),
    }
  })
  const exact = classes.number
  const number = exact.length
    ? {
        locator: fraction(exact, (r) => r.number.located),
        notLocated: ids(exact, (r) => !r.number.located),
        returned: by(variants, (m) => ({
          files: fraction(exact, (r) => r.scores[m].documentRecall === 1),
          sentences: fraction(exact, (r) => r.scores[m].recall === 1),
          missing: ids(exact, (r) => r.scores[m].recall < 1),
        })),
      }
    : null
  const byAnswer = by(variants, (m) => {
    const a = (r) => r.answers[m]
    const refs = rows.flatMap((r) => a(r).refs)
    const answered = rows.filter((r) => a(r).kind === 'answer')
    const cited = rows.filter((r) => a(r).refs.length)
    const truncated = (stage) => {
      const selected = (r) => r.stability.find((t) => t.method === m && t.stage === stage)
      const details = rows.filter(selected)
      return { n: details.length, changed: ids(details, (r) => selected(r).changes.length) }
    }
    const auto = {
      answered: answered.length,
      cited: cited.length,
      emptyAnswer: ids(answered, (r) => !a(r).refs.length),
      exact: fraction(refs, (c) => c.exact),
      exactAndTimely: fraction(refs, (c) => c.exact && c.withinTime),
      allRefsValid: fraction(cited, (r) => a(r).refs.every((c) => c.exact && c.withinTime)),
      badRefs: ids(cited, (r) => a(r).refs.some((c) => !c.exact || !c.withinTime)),
      gap: by(['insufficient', 'clarify', 'blocked', 'later', 'answer'], (kind) =>
        ids(classes.gap, (r) => a(r).kind === kind),
      ),
      truncated: truncated('query'),
      narrowed: truncated('answer'),
    }
    if (!grades) return { automatic: auto, reviewed: null }
    const g = (r) => grades.get(r.id)[m]
    const evaluated = (rs) => ({
      accuracy: fraction(rs, (r) => g(r).correct),
      incorrect: ids(rs, (r) => !g(r).correct),
      supported: metric(
        sum(rs, (r) => g(r).supported),
        sum(rs, (r) => g(r).total),
      ),
      unsupported: ids(rs, (r) => g(r).supported !== g(r).total),
    })
    return {
      automatic: auto,
      reviewed: { all: evaluated(rows), ...by(Object.keys(classes), (k) => evaluated(classes[k])) },
    }
  })
  const reviewerPairs = {}
  if (grades) {
    for (const [a, b] of comparisons.filter(([method]) => variants.includes(method))) {
      const compare = (rs) =>
        paired(rs, (r) => Number(grades.get(r.id)[a].correct) - Number(grades.get(r.id)[b].correct))
      reviewerPairs[a + '-' + b] = {
        all: compare(rows),
        content: compare(classes.content),
        gap: compare(classes.gap),
      }
    }
  }
  return {
    n: rows.length,
    counts: by(Object.keys(classes), (k) => classes[k].length),
    event,
    number,
    body: rankingReport(classes.content),
    gapVisibleOnly: rankingReport(classes.gap.filter((r) => r.reference.gold.length)),
    answers: byAnswer,
    reviewerPairs,
    checks: {
      unsafe: ids(rows, (r) => r.leakage.length),
      scopeErrors: ids(rows, (r) => r.scopeErrors.length),
      badRefs: ids(rows, (r) => r.badRefs.length),
      signals: ids(rows, (r) => r.signals.length),
      routeIssue: ids(rows, (r) => r.issue),
      intakeIssue: ids(rows, (r) => r.intakeIssue),
    },
    latencies: timings(perf, rows),
    contentLatencies: timings(perf, classes.content),
  }
}

export function aggregate(manifest, rows, perf, grades) {
  const keep = rows.filter((r) => !r.excluded)
  if (grades) {
    assert.equal(grades.size, rows.length)
    for (const r of rows)
      for (const m of variants) assert(grades.get(r.id)?.[m], 'missing grade for ' + r.id + ' ' + m)
  }
  return {
    phase: manifest.phase,
    head: manifest.head,
    dirty: manifest.dirty,
    created: manifest.created,
    assessed: !!grades,
    total: rows.length,
    excluded: ids(rows, (r) => r.excluded),
    setup: { initMs: perf.initMs, warmupMs: perf.warmupMs, wallMs: perf.wallMs },
    combined: groupReport(keep, perf, grades),
    ...(manifest.suites.length > 1
      ? {
          suites: by(
            manifest.suites.map((m) => m.suite),
            (s) =>
              groupReport(
                keep.filter((r) => r.suite === s),
                perf,
                grades,
              ),
          ),
        }
      : {}),
  }
}

function selfTest() {
  const q = {
    gold: ['a:0', 'a:1', 'b:0'],
    hops: [{ key: 'a:0' }, { key: 'a:1' }, { key: 'b:0' }],
    fields: [
      { key: 'a:0', terms: ['5元'] },
      { key: 'a:1', terms: ['未付款'] },
      { key: 'b:0', terms: ['付款'] },
    ],
  }
  const at = '2025-01-01'
  assert.equal(endOf(at), '2025-01-01 23:59:59')
  assert.equal(endOf(at + ' 12:30'), '2025-01-01 12:30:59')
  const refs = new Map(q.gold.map((key) => [key, { quote: '原文', published: at }]))
  const edges = q.gold
    .slice(1)
    .map((k, i) => ({ refs: [q.gold[i], k], relation: '同份披露', via: '规则', knownAt: at }))
  const path = pathInfo(q.gold, edges, at, refs)
  assert(path.valid)
  assert(!pathInfo(q.gold, edges, '2024-12-31', refs).valid)
  assert(!pathInfo(q.gold, edges.slice(1), at, refs).valid)
  assert(!pathInfo(q.gold, edges.toReversed(), at, refs).valid)
  const missing = score(q, ['a:1', 'a:0', 'x:0', 'b:0'])
  assert.equal(missing.recall, 2 / 3)
  assert.equal(missing.documentRecall, 1)
  assert.equal(missing.ordered, false)
  assert.equal(score(q, []).recall, 0)
  assert.equal(score(q, q.gold, path).linked, true)
  assert.equal(score(q, q.gold.toReversed()).ordered, false)
  const fold = compression(q, q.gold, ['a:0'], refs)
  assert.equal(fold.before.found, 2)
  assert.equal(fold.after.found, 1)
  assert.equal(fold.before.expected, 3)
  assert.equal(statistics(Array.from({ length: 20 }, (_, i) => i + 1)).p95Ms, 19)
  const key = [{ id: 'X', caseId: 'T', methods: variants, citations: 1 }]
  const grade = { id: 'X', correct: true, supported: 1, total: 1 }
  assert.throws(() => joinGrades(key, []))
  assert.throws(() => joinGrades(key, [{ ...grade, total: 2 }]))
  assert.equal(joinGrades(key, [grade]).get('T').answerBge.correct, true)
  console.log('Measurement checks passed')
}

async function main() {
  const { values: args } = parseArgs({
    options: {
      input: { type: 'string' },
      grades: { type: 'string' },
      reviewer: { type: 'string', default: 'agent' },
      out: { type: 'string' },
      'self-test': { type: 'boolean' },
    },
  })
  if (args['self-test']) return selfTest()
  assert(args.input, 'use --input RESULTS_DIR')
  const read = (file) => readFile(args.input + '/' + file)
  const manifest = JSON.parse(await read('manifest.json'))
  const contents = {}
  for (const name of [
    'start.json',
    'rows.json',
    'time.json',
    'overlap.json',
    'answers-for-review.json',
    'review-key.json',
  ]) {
    const bytes = await read(name)
    assert.equal(hash(bytes), manifest.outputs[name], 'output changed ' + name)
    contents[name] = JSON.parse(bytes)
  }
  const { outputs, ...metadata } = manifest
  assert.deepEqual(metadata, contents['start.json'], 'run metadata mismatch')
  const gradeBytes = args.grades ? await readFile(args.grades) : null
  const grades = gradeBytes ? joinGrades(contents['review-key.json'], JSON.parse(gradeBytes)) : null
  const summary = aggregate(manifest, contents['rows.json'], contents['time.json'], grades)
  if (gradeBytes) {
    assert(['agent', 'human', 'mixed'].includes(args.reviewer), 'reviewer must be agent, human or mixed')
    summary.reviewer = args.reviewer
    summary.gradesHash = hash(gradeBytes)
  }
  const output = JSON.stringify(summary, null, 2) + '\n'
  if (args.out) await writeFile(args.out, output, { flag: 'wx' })
  else if (grades) await writeFile(args.input + '/reviewed.json', output, { flag: 'wx' })
  else assert.equal(hash(output), hash(await read('summary.json')), 'summary differs from recomputation')
  console.log(grades ? 'Grades joined' : 'Summary verified')
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) await main()
