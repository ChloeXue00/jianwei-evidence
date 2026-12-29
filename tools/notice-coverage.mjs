/** Closed catalog retrieval audit. The 16 titles belong to this index, not a test of generalization. */
import { readFile, writeFile } from 'node:fs/promises'
import { stories } from '../src/data/stories.ts'
import { locateDisclosure } from '../src/core/lookup.ts'
import { compact } from '../src/core/compact.ts'
import { analyze } from '../src/core/analyze.ts'
const docs = JSON.parse(await readFile('public/evidence.json', 'utf8'))
const results = []
for (const e of docs.filter((e) => e.grade === 'A')) {
  const issuer = stories.find((s) => s.id === e.story)
  const q = issuer.code + ' ' + e.title
  const generic = analyze(q, stories, docs, compact(q, stories), '轻量模型')
  const title = locateDisclosure(q, docs)?.matches ?? []
  const date = locateDisclosure(q, docs, e.published)?.matches ?? []
  const number = locateDisclosure(issuer.name + ' ' + e.number, docs)?.matches ?? []
  results.push({
    id: e.id,
    q,
    genericRoute: generic.match?.id === e.story,
    ids: title.map((r) => r.id),
    dateUnique: date.length === 1 && date[0].id === e.id,
    numberUnique: number.length === 1 && number[0].id === e.id,
  })
}
const count = (pred) => results.filter(pred).length
const summary = {
  n: results.length,
  genericRoutes: count((x) => x.genericRoute),
  inTitleList: count((x) => x.ids.includes(x.id)),
  multiple: count((x) => x.ids.length > 1),
  dateUnique: count((x) => x.dateUnique),
  numberUnique: count((x) => x.numberUnique),
}
console.log(summary)
if (process.argv.includes('--write'))
  await writeFile('docs/notice-coverage.json', JSON.stringify({ summary, results }, null, 2) + '\n')
if (
  summary.inTitleList !== summary.n ||
  summary.dateUnique !== summary.n ||
  summary.numberUnique !== summary.n
)
  process.exitCode = 1
