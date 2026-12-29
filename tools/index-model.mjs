import { readFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { makeEncoder, MODEL_SHA, VOCAB_SHA } from '../src/core/encoder.ts'
import { stories } from '../src/data/stories.ts'
import { topics } from '../src/data/topics.ts'
import { examples } from '../src/data/exemplars.ts'
const records = JSON.parse(await readFile('public/evidence.json', 'utf8'))
const model = await readFile('public/model/model_quantized.onnx')
const vocab = await readFile('public/model/vocab.txt', 'utf8')
const sha = (data) => createHash('sha256').update(data).digest('hex')
if (sha(model) !== MODEL_SHA || sha(vocab) !== VOCAB_SHA) throw Error('模型文件不匹配')
const encode = await makeEncoder(model, vocab)
const entries = [
  ...stories.map((s) => [s.id, s.description]),
  ...records
    .filter((r) => !r.quarantined)
    .map((r) => [r.id, stories.find((s) => s.id === r.story).name + ' ' + r.label + ' ' + r.quote]),
  ...Object.entries(topics).flatMap(([key, group]) =>
    Object.entries(group).flatMap(([tag, lines]) => lines.map((t, i) => [key + tag + i, t])),
  ),
  ...Object.entries(examples).flatMap(([tag, lines]) => lines.map((t, i) => [tag + i, t])),
]
const index = {}
for (const [key, value] of entries) {
  const v = await encode(value)
  index[key] = v.map((x) => Math.round(x * 10000))
}
const payload = JSON.stringify({ model: MODEL_SHA, texts: sha(JSON.stringify(entries)), index }) + '\n'
if (process.argv.includes('--check')) {
  const old = JSON.parse(await readFile('src/data/vectors.json', 'utf8'))
  if (old.texts !== sha(JSON.stringify(entries)) || old.model !== MODEL_SHA)
    throw Error('索引与输入文本不一致')
  for (const [key, v] of Object.entries(index)) {
    const x = old.index[key]
    const cosine = x?.reduce((sum, a, i) => sum + a * v[i], 0) / (Math.hypot(...x) * Math.hypot(...v))
    if (!(cosine > 0.999)) throw Error('索引漂移 ' + key)
  }
} else await writeFile('src/data/vectors.json', payload)
console.log(entries.length, 'vectors,', payload.length, 'bytes')
