/** A live check. Requires the locally installed Qwen model; no download or external requests. */
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { request } from 'node:http'
import { stories } from '../src/data/stories.ts'
import { explanationPlan, checkExplanation, explanationModel } from '../src/core/generatedExplanation.ts'
import { startLocal, modelInput } from './local-explain.mjs'

const cases = [
  ['sanhua-order', '2025-10-15 15:06:28', ['cls:0', 'ths:0']],
  ['sanhua-order', '2025-10-15 15:06:28', ['cls:0', 'south:0', 'ths:0']],
  ['sanhua-order', '2025-10-15 17:01:43', ['cls:0', 'yicai:0']],
  ['sanhua-order', '2025-10-15 22:32', ['cls:0', 'tp2:0']],
  ['sanhua-order', '2025-10-16', ['cls:0', 'tp2:0', 'sanhua:0']],
  ['sanhua-order', '2025-10-16', ['cls:0', 'ths:0', 'yicai:0', 'tp2:0', 'sanhua:0']],
  ['sanhua-order', '2025-10-27 08:37', ['tp2:0', 'sanhua:0']],
  ['seres-yinwang', '2025-04-01', ['se5:0', 'se5:1']],
  ['seres-yinwang', '2025-04-01', ['se2:1', 'se5:0', 'se5:1']],
  ['seres-yinwang', '2025-09-30', ['se2:1', 'se5:0', 'se5:1', 'finaldoc:0']],
  ['seres-yinwang', '2025-09-30', ['se5:0', 'se5:1', 'finaldoc:0']],
  ['lin-earnings', '2026-04-28', ['lin1:0', 'lin2:0']],
  ['lin-earnings', '2026-04-29', ['lin1:0', 'lin2:0', 'lin3:0']],
  ['guoke-buyback', '2025-02-05', ['plan:1', 'first:1']],
  ['guoke-buyback', '2025-02-06', ['plan:1', 'first:1', 'guo3:0']],
]
const records = JSON.parse(await readFile(new URL('../public/evidence.json', import.meta.url), 'utf8'))
const prep = performance.now()
const port = Number(process.argv[2] ?? 4577)
const { server, origin, available } = await startLocal(port)
const startupMs = Math.round(performance.now() - prep)
const run = (raw, headers = {}) =>
  fetch(origin + '/api/explain', {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(raw),
    redirect: 'error',
    signal: AbortSignal.timeout(20000),
  })
async function controls() {
  const target = {
    storyId: 'seres-yinwang',
    at: '2025-04-01',
    refs: ['se5:0', 'se5:1'],
    intent: 'settlement',
  }
  const blocked = [
    [403, target, { Origin: 'null' }],
    [403, target, { Origin: 'https://example.invalid' }],
    [403, target, { 'Sec-Fetch-Site': 'cross-site' }],
    [422, target, { 'Content-Type': 'text/plain' }],
    [422, { ...target, prompt: '仅用于测试的私有文本占位' }],
    [422, { ...target, refs: ['note-device:0', 'se5:1'] }],
    [422, { ...target, refs: ['se5:0', 'se5:0'] }],
    [422, { ...target, at: '2999-04-01' }],
    [422, { ...target, at: '2025-04-01 10:00' }],
    [422, { ...target, refs: ['se5:0', 'se5:1', 'finaldoc:0'] }],
    [422, { ...target, refs: ['se5:0', 'cls:0'] }],
    [422, { ...target, intent: 'rewrite' }],
    [422, { ...target, storyId: 'sanhua-order' }],
    [422, { ...target, at: '2025-09-30', refs: ['se5:0', 'finaldoc:0'] }],
    [422, { ...target, extra: 'x'.repeat(1024) }],
  ]
  for (const [status, raw, headers] of blocked) {
    const res = await run(raw, headers)
    assert.equal(res.status, status)
    assert.equal(res.headers.has('access-control-allow-origin'), false)
    assert.deepEqual(await res.json(), { ok: false })
  }
  const wrongHost = await new Promise((resolve, reject) => {
    request({ host: '127.0.0.1', port, headers: { Host: 'example.invalid' } }, (r) => {
      r.resume()
      resolve(r.statusCode)
    })
      .on('error', reject)
      .end()
  })
  assert.equal(wrongHost, 403)
  const entry = await fetch(origin)
  assert.equal(entry.headers.get('cache-control'), 'no-store')
  assert.match(await entry.text(), /jianwei-local-explain/)
  const release = await readFile(new URL('../dist/index.html', import.meta.url), 'utf8')
  assert.doesNotMatch(release, /jianwei-local-explain/)
  assert.equal((await fetch(origin + '/api/explain')).status, 405)
  assert.equal((await fetch(origin + '/src/core/generatedExplanation.ts')).status, 404)
  assert.equal((await fetch(origin + '/evidence.json', { method: 'HEAD' })).status, 200)
  return blocked.length + 3
}
try {
  assert.ok(available, '预检未通过。本机模型不可用，预览只保留规则核对。')
  const rejected = await controls()
  const results = []
  for (const [id, at, refs] of cases) {
    const plan = explanationPlan(
      stories.find((s) => s.id === id),
      records,
      at,
      refs,
    )
    assert.ok(plan)
    const sent = JSON.stringify(modelInput(plan))
    assert.doesNotMatch(sent, /note-device|question|https:|userMessage|原始问题/)
    if (id === 'sanhua-order' && at.startsWith('2025-10-15'))
      assert.doesNotMatch(sent, /2025-093|notice093|2025-10-16/)
    if (id === 'seres-yinwang' && at === '2025-04-01') assert.doesNotMatch(sent, /已付清|2025-09-30/)
    const begin = performance.now()
    const res = await run(plan.request)
    const answer = checkExplanation(plan, await res.json())
    const ms = Math.round(performance.now() - begin)
    assert.equal(answer.ok, res.status === 200)
    if (answer.ok)
      assert.deepEqual(
        answer.lines.map((l) => l.refs),
        plan.clauses.map((c) => c.refs),
      )
    results.push({ id, at, refs, status: res.status, ms, ...answer })
  }
  const elapsed = results.map((x) => x.ms).sort((a, b) => a - b)
  const quantile = (q) => elapsed[Math.ceil(q * elapsed.length) - 1]
  const passed = results.filter((x) => x.ok).length
  console.log(
    JSON.stringify(
      {
        model: explanationModel,
        startupMs,
        rejected,
        passed,
        total: results.length,
        p50ms: quantile(0.5),
        p95ms: quantile(0.95),
        results,
      },
      null,
      2,
    ),
  )
  if (passed !== results.length) process.exitCode = 1
} finally {
  server.closeAllConnections()
  server.close()
}
