/** Browser regression, separate from accuracy measurement. The two input files
 * predate their fixes. snapshot.json is the later, reviewed output, NOT a blind
 * reference answer. Deliberately no "accept current output" switch. */
import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { strict as assert } from 'node:assert'
import { chromium } from '@playwright/test'
import { preview } from 'vite'

const read = (name) => readFile(new URL('./review/' + name + '.json', import.meta.url))
const expected = JSON.parse(await read('snapshot'))
const cases = []
for (const [name, sha] of [
  ['main', 'e6f5d06c745a7ce84a80fa820526998df6ac7ad0e8cd29fd54cb5f61a4c103a4'],
  ['variants', 'ad8ca769070e96dc5d8c0f67bbc5a49d06289125716f8b5e477fd4fef0d7f568'],
]) {
  const bytes = await read(name)
  assert.equal(createHash('sha256').update(bytes).digest('hex'), sha, name)
  cases.push(...JSON.parse(bytes).cases)
}
assert.deepEqual(
  cases.map(([id]) => id),
  Object.keys(expected),
)
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
})
let server
try {
  if (!process.env.JIANWEI_SITE) server = await preview({ preview: { host: '127.0.0.1', port: 4399 } })
  const root = process.env.JIANWEI_SITE || server.resolvedUrls.local[0]
  const p = await browser.newPage({
    viewport: { width: 1360, height: 1020 },
    timezoneId: 'Asia/Shanghai',
    locale: 'zh-CN',
    reducedMotion: 'reduce',
  })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  await p.goto(root, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await p.getByTestId('status').waitFor()
  const button = (name) => p.getByRole('button', { name, exact: true })
  console.log(
    root,
    browser.version(),
    await p.locator('script[type=module]').first().getAttribute('src'),
  )
  let quotes = 0,
    links = 0
  for (const [id, query, destination, , time] of cases) {
    await p.locator('button.add').click()
    await p.locator('textarea').fill(query)
    await button('AI 核对').click()
    await p
      .locator('dialog :is([role=alert],[data-testid=analysis],[data-testid=notice-matches])')
      .first()
      .waitFor()
    const actual = await p.getByRole('dialog').evaluate((el) => {
      const text = (sel) => el.querySelector(sel)?.innerText
      const row = {
        dest: el.querySelector('.decision-controls select')?.value,
        title: text('.match h3'),
        label: text('.match-title'),
        kind: el.querySelectorAll('.decision-controls select')[1]?.value,
        role: el.querySelector('.two select')?.value,
        time: el.querySelector('.asof-select select')?.value,
        status: text('.match-proof strong'),
        proof: text('.match-proof p'),
        quotes: Array.from(el.querySelectorAll('.match-proof blockquote'), (x) => x.innerText),
        proofLinks: Array.from(el.querySelectorAll('.match-proof a'), (x) => x.href),
        error: text('[role=alert]'),
        notice: text('[data-testid=notice-matches]'),
      }
      return Object.fromEntries(
        Object.entries(row).filter(([, v]) => v !== undefined && (!Array.isArray(v) || v.length)),
      )
    })
    try {
      // "ask" accepts explicit clarification or an exact answer at the specified cutoff.
      if (destination !== 'ask') assert.equal(actual.dest, destination ?? '')
      if (time) assert.equal(actual.time ?? (actual.notice?.includes(time) ? time : null), time)
      assert.deepEqual(actual, expected[id])
      quotes += actual.quotes?.length ?? 0
      links += actual.proofLinks?.length ?? 0
    } catch (e) {
      console.error(id, query, e.message)
      errors.push(id)
    }
    await button('关闭').click()
  }
  console.log(JSON.stringify({ cases: cases.length, quotes, links, errors }))
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
  if (server) await server.close()
}
