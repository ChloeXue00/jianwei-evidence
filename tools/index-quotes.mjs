/** Build identity-checked vectors of verbatim quotations, independent of
 * late editorial labels, event descriptions, questions and version history.
 * Run from the repository root with node --experimental-strip-types.
 */
import { readFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { makeEncoder, MODEL_SHA, VOCAB_SHA } from '../src/core/encoder.ts'
import { stories } from '../src/data/stories.ts'
import { isRecord } from '../src/core/data.ts'

const path = 'src/data/quote-vectors.json'
const sha = (value) => createHash('sha256').update(value).digest('hex')
const rows = JSON.parse(await readFile('public/evidence.json', 'utf8'))
const model = await readFile('public/model/model_quantized.onnx')
const vocab = await readFile('public/model/vocab.txt', 'utf8')
assert.equal(sha(model), MODEL_SHA)
assert.equal(sha(vocab), VOCAB_SHA)
const encode = await makeEncoder(model, vocab)
const entries = rows
  .filter((r) => !r.quarantined && !r.local)
  .flatMap((row) => {
    assert(isRecord(row), '缺少可复查的出处 ' + row.id)
    const issuer = stories.find((s) => s.id === row.story && !s.own)?.name
    assert(issuer, '未找到发行人 ' + row.id)
    return [row.quote, ...(row.also ?? [])].map((quote, index) => [
      row.id + ':' + index,
      issuer + ' ' + quote,
    ])
  })
assert(entries.length > 0 && new Set(entries.map(([key]) => key)).size === entries.length)
const output = { model: MODEL_SHA, vocab: VOCAB_SHA, inputs: sha(JSON.stringify(entries)), index: {} }
const check = process.argv.includes('--check')
const previous = check ? JSON.parse(await readFile(path, 'utf8')) : undefined
if (previous) {
  for (const tag of ['model', 'vocab', 'inputs']) assert.equal(previous[tag], output[tag], tag)
  assert.equal(Object.keys(previous.index).length, entries.length)
}
// Signed int8 storage per quotation. The vector is re-normalised on read;
// only relative component scale matters.
let minCosine = 1
for (const [id, text] of entries) {
  const vector = await encode(text)
  const scale = Math.max(...vector.map(Math.abs))
  const bytes = Buffer.from(Int8Array.from(vector, (v) => Math.round((v * 127) / scale)).buffer)
  output.index[id] = { text, bytes: bytes.toString('base64') }
  const saved = (previous ?? output).index[id]
  assert.equal(saved.text, text, id)
  const stored = Buffer.from(saved.bytes, 'base64')
  assert.equal(stored.length, 512, id)
  const array = new Int8Array(stored.buffer, stored.byteOffset, stored.length)
  const cosine = vector.reduce((sum, v, i) => sum + v * array[i], 0) / Math.hypot(...array)
  assert(cosine > 0.999, '摘录向量与编码结果不符 ' + id)
  minCosine = Math.min(minCosine, cosine)
}
const file = JSON.stringify(output) + '\n'
if (!check) await writeFile(path, file)
console.log(
  JSON.stringify({
    passages: entries.length,
    inputs: output.inputs,
    minCosine,
    bytes: Buffer.byteLength(file),
  }),
)
