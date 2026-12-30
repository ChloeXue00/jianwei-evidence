// Independently reconstruct both machine summaries and the joined reviewer report.
// Output is a readable per-answer index. This program does not assign any grades.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { aggregate } from '../../tools/retrieval/aggregate.mjs'
import { hash, joinGrades } from '../../tools/retrieval/measure.mjs'

const read = (f) => readFileSync(new URL(f, import.meta.url))
const json = (f) => JSON.parse(read(f))
for (const prefix of ['', 'regression/']) {
  const { outputs, ...start } = json(prefix + 'manifest.json')
  assert.deepEqual(start, json(prefix + 'start.json'))
  for (const [file, digest] of Object.entries(outputs)) {
    assert.equal(hash(read(prefix + file)), digest, file)
  }
  const rows = json(prefix + 'rows.json')
  const perf = json(prefix + 'time.json')
  assert.deepEqual(aggregate(start, rows, perf), json(prefix + 'summary.json'))
}
const manifest = json('manifest.json')
const rows = json('rows.json')
const grades = json('grades.json')
const key = json('review-key.json')
const packet = json('answers-for-review.json')
const reviewed = json('reviewed.json')
const report = aggregate(manifest, rows, json('time.json'), joinGrades(key, grades))
assert.deepEqual({ ...report, reviewer: 'agent', gradesHash: hash(read('grades.json')) }, reviewed)
assert.equal(new Set(packet.map((x) => x.id)).size, grades.length)
assert.equal(rows.length, 56)
assert.equal(key.length, 58)
const lookup = (entries, id) => entries.find((x) => x.id === id)
const index = [
  '# 逐题判读记录',
  '',
  '按题号展开 56 道题的 58 份不同答复，保留独立 Agent 的原始理由。表内编号省略相同前缀 `Jc71c8-`。同一道题四路输出相同则合并。两路均指对应的默认和完整 BGE 查询版本。未引表示无引用，不计入引用支持率。',
  '',
  '[评测报告](../RETRIEVAL.md) · [原句和出处](answers-for-review.json) · [方法映射](review-key.json) · [判读原件](grades.json) · [逐题前三与路径](rows.json)',
  '',
]
const clean = (s) => String(s).replaceAll('|', '｜').replaceAll('\n', ' ')
for (const row of rows) {
  const ref = row.reference
  index.push('## ' + row.id + '　' + ref.q, '', '**截止** ' + ref.at + '　**参考** ' + ref.expected, '')
  if (ref.gold.length) index.push('**参考原句** ' + ref.gold.map((k) => '`' + k + '`').join('、'), '')
  index.push(
    '|编号|适用问答|实际截止|标题和正文|结论|引用支持|判读理由|',
    '|---|---|---|---|---|---|---|',
  )
  for (const k of key.filter((x) => x.caseId === row.id)) {
    const g = lookup(grades, k.id),
      p = lookup(packet, k.id)
    assert.equal(p.answer.citations.length, g.total)
    assert.equal(p.question, ref.q)
    assert.equal(p.at, ref.at)
    for (const method of k.methods) {
      const a = row.answers[method]
      for (const part of ['at', 'title', 'detail', 'citations', 'story', 'kind'])
        assert.deepEqual(a[part], p.answer[part])
    }
    const mode =
      k.methods.length === 4 ? '全部四路' : k.methods.includes('answer') ? '启图两路' : '关图两路'
    index.push(
      '|' +
        [
          k.id.slice(-3),
          mode,
          p.answer.at,
          p.answer.title + '。' + p.answer.detail,
          g.correct ? '对' : '错',
          g.total ? g.supported + '/' + g.total : '未引',
          g.reason,
        ]
          .map(clean)
          .join('|') +
        '|',
    )
  }
  index.push('')
}
console.log(index.join('\n'))
