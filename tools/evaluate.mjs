import { readFile, writeFile } from 'node:fs/promises'
import { compact } from '../src/core/compact.ts'
import { analyze } from '../src/core/analyze.ts'
import { makeEncoder } from '../src/core/encoder.ts'
import { stories } from '../src/data/stories.ts'
const data = JSON.parse(await readFile('public/evidence.json', 'utf8'))
const challenge = process.argv.includes('--challenge')
const blind = process.argv.includes('--holdout')
const cases = JSON.parse(
  await readFile(
    blind ? 'tools/holdout.json' : challenge ? 'tools/challenge.json' : 'tools/eval-cases.json',
    'utf8',
  ),
)
const encode = await makeEncoder(
  await readFile('public/model/model_quantized.onnx'),
  await readFile('public/model/vocab.txt', 'utf8'),
)
const results = []
for (const [text, story, kind] of cases) {
  const vec = await encode(text)
  const a = analyze(text, stories, data, vec),
    b = analyze(text, stories, data),
    fast = analyze(text, stories, data, compact(text, stories), '轻量模型')
  const got = a.match?.id ?? null
  const baseline = b.match?.id ?? null
  results.push({
    text,
    expected: story,
    got,
    compact: fast.match?.id ?? null,
    compactKind: fast.kind,
    compactMode: fast.method,
    withoutModel: baseline,
    kind,
    predicted: a.kind,
    withoutModelKind: b.kind,
    cosine: a.semantic?.toFixed(3) ?? null,
  })
}
const metric = (key, kind) => {
  const labeled = results.filter((r) => r.kind)
  const count = results.length
  const correct = results.filter((r) => r.expected === r[key]).length
  const correctKind = labeled.filter((r) => r.kind === r[kind]).length
  const negative = results.filter((r) => !r.expected)
  const falseMerge = negative.filter((r) => r[key]).length
  return { correct, count, correctKind, labeled: labeled.length, falseMerge, negatives: negative.length }
}
const summary = {
  hybrid: metric('got', 'predicted'),
  compact: metric('compact', 'compactKind'),
  rules: metric('withoutModel', 'withoutModelKind'),
}
console.log(summary)
console.table(
  results
    .filter(
      (r) =>
        r.got !== r.expected ||
        r.compact !== r.expected ||
        (r.kind && (r.kind !== r.predicted || r.kind !== r.compactKind)),
    )
    .map((r) => [r.text, r.got, r.predicted, r.cosine]),
)
if (process.argv.includes('--write'))
  await writeFile(
    blind ? 'docs/holdout-retest.json' : challenge ? 'docs/challenge.json' : 'docs/evaluation.json',
    JSON.stringify({ summary, results }, null, 2) + '\n',
  )
