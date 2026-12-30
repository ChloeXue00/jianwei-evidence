import { expect, test, type Locator, type Page } from '@playwright/test'

const mobile = { width: 390, height: 844 }
const input = (p: Page) => p.getByLabel('问事件或粘贴消息')
const review = (p: Page) => p.getByRole('region', { name: '逐句核对' })
const passages = (root: Locator) => root.locator(':scope > [data-passage]')
const ids = (rows: Locator) =>
  rows.evaluateAll((els) => els.map((el) => el.getAttribute('data-passage')))
const button = (root: Page | Locator, name: string) => root.getByRole('button', { name, exact: true })
const sanhua = '三花智控从传闻到公司公告，媒体的说法怎么变的？'
const seres = '赛力斯从协议到最终付清，过户时还剩多少钱？'

async function start(p: Page, story: string, question: string, at = '') {
  const params = new URLSearchParams({ s: story })
  if (at) params.set('t', at)
  await p.goto('./#' + params, { waitUntil: 'domcontentloaded', timeout: 45_000 })
  await expect(input(p)).toBeVisible({ timeout: 45_000 })
  await input(p).fill(question)
  await input(p).press('Enter')
  const first = p.getByTestId('turn').first()
  await expect(button(first, '如何得出')).toBeVisible({ timeout: 20_000 })
  await button(first, '如何得出').click()
  await expect(review(p)).toBeVisible()
  return first
}

async function chain(p: Page, expected: string[]) {
  const rows = passages(review(p))
  await expect(rows).toHaveCount(expected.length)
  expect(await ids(rows)).toEqual(expected)
  return rows
}

test.describe.configure({ timeout: 90_000 })

test('EP01 三花转述与原件同源，连续追问只出现在最新回答，默认不请求推理', async ({
  page: p,
  baseURL,
}) => {
  const outbound: string[] = []
  const origin = new URL(baseURL!).origin
  p.on('request', (r) => {
    const url = new URL(r.url())
    if (!/^https?:$/.test(url.protocol)) return
    if (
      url.origin !== origin ||
      r.method() !== 'GET' ||
      /\/api\/|\/model\/model_quantized\.onnx$|\/runtime\/.*\.wasm$/.test(url.pathname) ||
      decodeURIComponent(url.search).includes('三花智控')
    )
      outbound.push(r.method() + ' ' + r.url())
  })
  p.on('websocket', (ws) =>
    ws.on('framesent', ({ payload }) => {
      if (String(payload).includes(sanhua)) outbound.push(ws.url())
    }),
  )
  const first = await start(p, 'sanhua-order', sanhua)
  const rows = await chain(p, ['cls:0', 'tp2:0', 'sanhua:0'])
  await expect(rows.nth(0)).toContainText(/3 份材料.*合计 1 组来源/)
  await expect(rows.nth(1)).toContainText('2025-10-15 22:32')
  await expect(rows.nth(2)).toContainText(/2025-10-16 日末.*同一出处/)
  await expect(rows.nth(2).getByRole('link', { name: '原文' })).toHaveAttribute(
    'href',
    /szse\.cn\/.*#page=1$/,
  )
  const asked = [sanhua]
  for (let i = 1; i <= 2; i++) {
    const suggestions = p.getByLabel('继续追问', { exact: true })
    await expect(suggestions).toHaveCount(1)
    const current = p.getByTestId('turn').last()
    const choices = current.locator('.next-prompts button')
    const texts = await choices.allTextContents()
    expect(texts.length).toBeGreaterThan(0)
    expect(new Set([...asked, ...texts]).size).toBe(asked.length + texts.length)
    asked.push(texts.at(-1)!)
    await choices.last().click()
    await expect(p.getByTestId('turn')).toHaveCount(i + 1)
    await expect(first.locator('.next-prompts')).toHaveCount(0)
  }
  await expect(p.locator('.asked')).toHaveText(asked)
  expect(outbound).toEqual([])
})

test('EP02 同一过户公告的登记与尾款分别还原 f=0、f=1，回到问答保留草稿和已展开的依据', async ({
  page: p,
}) => {
  const first = await start(p, 'seres-yinwang', seres)
  await expect(first.locator('.answer-line > p').first()).toContainText(
    /115 亿元.*34\.50 亿元待付.*2025-09-30.*付清/,
  )
  const rows = await chain(p, ['se2:1', 'se5:0', 'se5:1', 'finaldoc:0'])
  await expect(rows.last().getByRole('link', { name: '原文' })).toHaveAttribute('href', /#page=63$/)
  const draft = '第二笔和尾款分别在哪一页？'
  await input(p).fill(draft)
  for (const [f, wording] of ['已登记至赛力斯汽车名下', '剩余第三期交易价款34.50亿元'].entries()) {
    const row = rows.nth(f + 1)
    await expect(row).toContainText('2025-045')
    await button(row, '回到当时').click()
    await expect(button(p, '返回问答')).toBeVisible()
    await expect
      .poll(() => Object.fromEntries(new URLSearchParams(new URL(p.url()).hash.slice(1))))
      .toMatchObject({ s: 'seres-yinwang', r: 'se5', t: '2025-04-01', f: String(f) })
    await expect(p.getByTestId('status')).toHaveText('过户已完成')
    await expect(p.getByTestId('summary')).toContainText(/34\.50 亿元待付/)
    await expect(p.getByTestId('reader').locator('blockquote')).toContainText(wording)
    await button(p, '返回问答').click()
    await expect(input(p)).toHaveValue(draft)
    await expect(button(first, '收起依据')).toHaveAttribute('aria-expanded', 'true')
    await expect(row).toBeVisible()
    await expect(p.getByTestId('turn')).toHaveCount(1)
  }
})

test('EP03 手机查看林州预告更正和年报上下文，保留负号、元与万元及对应页码', async ({ page: p }) => {
  await p.setViewportSize(mobile)
  const first = await start(p, 'lin-earnings', '林州重机从最初预告到修正再到年报，数字怎么变的？')
  await expect(first.locator('.answer-line > p').first()).toContainText(
    /850 万.*1,200 万元.*[-−]4,900 万.*[-−]4,500 万元.*[-−]47,440,679\.57 元/,
  )
  const rows = await chain(p, ['lin1:0', 'lin2:0', 'lin3:0'])
  await expect(rows.nth(1)).toContainText(/更正.*2026-0016/)
  await expect(rows.last()).toContainText(/最终数据.*2026-0018/)
  for (const [index, quote, page] of [
    [1, '-4,900', '1'],
    [2, '-47,440,679.57', '3'],
  ] as const) {
    await rows
      .nth(index)
      .getByRole('button', { name: /查看上下文/ })
      .click()
    const dialog = p.getByRole('dialog')
    await expect(dialog.locator('blockquote')).toContainText(quote)
    await expect(dialog.getByRole('link', { name: '查看原文', exact: true })).toHaveAttribute(
      'href',
      new RegExp('#page=' + page + '$'),
    )
    await p.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await expect(review(p)).toBeVisible()
  }
})

test('EP04 手机国科微区分董事会通过、推算到期与实施结果，回到期限材料不能提前完成', async ({
  page: p,
}) => {
  await p.setViewportSize(mobile)
  const first = await start(p, 'guoke-buyback', '国科微从董事会通过、回购期限到结果公告，分别是哪天？')
  await expect(first.locator('.answer-line > p').first()).toContainText(
    /2024年2月4日.*12 个月.*2025-02-04.*2025-02-06/,
  )
  const rows = await chain(p, ['plan:1', 'first:1', 'guo3:0'])
  await expect(rows.nth(1)).toContainText('12个月内')
  await expect(rows.last()).toContainText('本次股份回购方案实施完毕')
  await rows
    .nth(1)
    .getByRole('button', { name: /查看上下文/ })
    .click()
  const dialog = p.getByRole('dialog')
  await expect(dialog.locator('blockquote')).toContainText('12个月内')
  await dialog.locator('.time-jump').click()
  await expect(button(p, '返回问答')).toBeVisible()
  await expect
    .poll(() => Object.fromEntries(new URLSearchParams(new URL(p.url()).hash.slice(1))))
    .toMatchObject({ s: 'guoke-buyback', t: '2024-03-19', r: 'first', f: '1' })
  await expect(p.getByTestId('status')).not.toHaveText('回购已完成')
  await expect(p.getByTestId('row-guo3')).toHaveCount(0)
  await button(p, '返回问答').click()
  await expect(rows.nth(1)).toContainText('12个月内')
  await expect(p.getByTestId('turn')).toHaveCount(1)
})

test('EP05 换说法问过户时点，不推荐已问的付款状态，追问出处仍在同份公告', async ({ page: p }) => {
  const first = await start(p, 'seres-yinwang', '转到赛力斯名下那一刻，三笔钱都到位了吗？')
  await expect(first.locator('h3')).toContainText('尾款待付')
  await expect(p.locator('.dialogue-context')).toContainText('2025-04-01')
  await expect(first.locator('.next-prompts button').first()).toBeVisible()
  await expect(first.locator('.next-prompts')).not.toContainText(/股权过户时，钱付清了吗|过户.*尾款/)
  await expect(passages(review(p))).toContainText(['已登记', '34.50亿元'])
  await input(p).fill('给我看这两句原文。')
  await input(p).press('Enter')
  const latest = p.getByTestId('turn').last()
  await expect(p.getByTestId('turn')).toHaveCount(2)
  await expect(latest.locator('.answer-by')).toContainText('2025-04-01')
  await expect(first.locator('.next-prompts')).toHaveCount(0)
  await expect(latest.locator('.answer-source')).toHaveCount(2)
  const quotes: string[] = []
  for (const source of await latest.locator('.answer-source').all()) {
    await source.click()
    const reader = p.getByTestId('reader')
    await expect(reader).toContainText('2025-045')
    quotes.push(await reader.locator('blockquote').innerText())
  }
  expect(quotes).toEqual(
    expect.arrayContaining([expect.stringContaining('已登记'), expect.stringContaining('34.50亿元')]),
  )
})

test('EP06 深度检索加载失败后能重试，收起再展开保留复查排序与原回答', async ({ page: p }) => {
  test.setTimeout(200_000)
  let attempts = 0
  await p.route('**/model/model_quantized.onnx', (route) =>
    ++attempts === 1 ? route.fulfill({ status: 503, body: 'offline' }) : route.continue(),
  )
  const first = await start(p, 'sanhua-order', sanhua)
  const rows = passages(review(p)),
    extra = review(p).locator('details')
  const answer = first.locator('h3, .answer-line > p, .answer-source')
  const initial = await answer.allTextContents()
  const chosen = await ids(rows)
  await extra.locator('summary').click()
  const more = passages(extra)
  const before = await ids(more)
  expect(before.length).toBeGreaterThan(0)
  expect(attempts).toBe(0)
  await button(extra, '深度检索').click()
  await expect(extra.getByRole('status')).toContainText('失败', { timeout: 30_000 })
  expect(await ids(more)).toEqual(before)
  await button(extra, '深度检索').click()
  const checked = extra.getByRole('status')
  await expect(checked).toContainText('已用 BGE', { timeout: 135_000 })
  const after = await ids(more)
  expect(after.length).toBeGreaterThan(0)
  // 重排可以随模型与索引版本改变，界面提示必须与这一次实际排序相符。
  const changed = after.join('/') !== before.join('/')
  await expect(checked).toContainText(changed ? '已重新排序' : '排序一致')
  await button(first, '收起依据').click()
  await expect(review(p)).toHaveCount(0)
  await button(first, '如何得出').click()
  await expect(checked).toBeVisible()
  await expect(checked).toContainText('已用 BGE')
  expect(await ids(more)).toEqual(after)
  expect(await ids(rows)).toEqual(chosen)
  expect(await answer.allTextContents()).toEqual(initial)
  expect(attempts).toBe(2)
})

test('EP07 三花同一分钟内回放与分钟末，展开的依据只纳入当时已披露的原句', async ({ page: p }) => {
  await p.setViewportSize(mobile)
  for (const [time, allowed] of [
    ['2025-10-15 22:32:17', ['cls:0']],
    ['2025-10-15 22:32', ['cls:0', 'tp2:0']],
  ] as const) {
    const first = await start(p, 'sanhua-order', sanhua, time)
    await expect(first.locator('.answer-line')).toHaveAttribute('data-kind', 'insufficient')
    await expect(review(p).locator('.excerpt-title')).toContainText(time)
    await chain(p, [...allowed])
    await expect(review(p).locator('[data-passage^="sanhua:"], [data-passage^="tp1:"]')).toHaveCount(0)
    if (allowed.length === 1) {
      await expect(review(p).locator('[data-passage^="tp2:"]')).toHaveCount(0)
    } else {
      await expect(first.locator('.answer-line > p').first()).toContainText(/媒体转述.*公司原件/)
      await expect(review(p).locator('[data-passage="tp2:0"] .passage-open')).toContainText(
        '该传言不属实',
      )
    }
    // 新文档重开，避免复用同一标签中上个回放时点的对话。
    await p.goto('about:blank')
  }
})

test('EP08 第二条原文跟随引用编号，第二步依据跟随如何得出的步骤编号', async ({ page: p }) => {
  const prompt = '转到赛力斯名下那一刻，三笔钱都到位了吗？'
  const quote = p.getByTestId('reader').locator('blockquote')
  for (const q of ['第二条原文', '第二步依据']) {
    const first = await start(p, 'seres-yinwang', prompt)
    // 同一公告中，引用按回答列出，步骤按证据关系列出。用用户点出的原句作对照。
    const target =
      q === '第二条原文'
        ? first.locator('.answer-source').nth(1)
        : passages(review(p)).nth(1).locator('.passage-open')
    await target.click()
    await expect(quote).toContainText(/已登记至赛力斯汽车名下|第三期交易价款34\.50亿元/)
    // Chromium 的 innerText 会在标记前插入排版换行，与 toHaveText 统一使用 textContent。
    const original = (await quote.textContent())!
    await input(p).fill(q)
    await input(p).press('Enter')
    const second = p.getByTestId('turn').nth(1)
    await expect(second.locator('.answer-source')).toHaveCount(1)
    await expect(second.locator('.answer-by')).toContainText('2025-04-01')
    await second.locator('.answer-source').click()
    await expect(quote).toHaveText(original)
    await p.goto('about:blank')
  }
})
