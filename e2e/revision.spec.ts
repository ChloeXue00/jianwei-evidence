import { test, expect, type Page, type Locator } from '@playwright/test'
import { readFile } from 'node:fs/promises'

const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const start = async (p: Page, path = './') => {
  await p.goto(path)
  await expect(p.getByTestId('status')).toBeVisible()
}
const open = async (p: Page, text: string) => {
  await p.locator('.add').click()
  await p.locator('textarea').fill(text)
  await button(p, 'AI 核对').click()
}
async function run(p: Page, text: string) {
  await open(p, text)
  await expect(p.getByTestId('analysis')).toBeVisible()
}
async function download(p: Page) {
  await button(p, '分享与导出').click()
  const [file] = await Promise.all([p.waitForEvent('download'), button(p, '导出核对报告').click()])
  return readFile(await file.path(), 'utf8')
}
const dialog = (p: Page) => p.getByRole('dialog')
async function visibleTarget(l: Locator) {
  return l.evaluate((el) => {
    const r = el.getBoundingClientRect()
    const front = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
    return !!front && (front === el || el.contains(front))
  })
}
const q1 = '群里转发说，三花智控接到了特斯拉 6.85 亿美元的人形机器人订单。这单属实吗？'
const q2 = '网传三花智控拿到特斯拉机器人大单，哪里有正式合同？'

test('20 指定截止时刻在核对卡、分享、报告中保留，遇模糊时刻拒绝猜测', async ({ page: p, context }) => {
  await start(p)
  await run(p, '截至2025年10月15日，下午五点半，三花智控的特斯拉机器人订单是真的吗？')
  await expect(p.getByLabel('核对时点')).toHaveValue('2025-10-15 17:30')
  await expect(p.locator('.match-proof')).toContainText('尚未证实')
  await expect(p.locator('.match-proof blockquote').first()).toContainText('没有')
  await button(p, '在时间线核对').click()
  await expect(p.locator('.cutoff-note')).toContainText('17:30')
  await expect(p.getByTestId('row-sanhua')).toHaveCount(0)
  await button(p, '分享与导出').click()
  const link = await p.getByLabel('分享地址').inputValue()
  expect(new URLSearchParams(new URL(link).hash.slice(1)).get('t')).toBe('2025-10-15 17:30')
  await p.keyboard.press('Escape')
  const other = await context.newPage()
  await start(other, link)
  await expect(other.getByTestId('status')).toHaveText('尚未证实')
  const body = await download(other)
  expect(body).toContain('2025-10-15 17:30')
  expect(body).not.toMatch(/2025-093|媒体转述否认|2025-10-15 22:32/)
  await open(p, '截至2025年10月15日傍晚，三花智控机器人订单传闻属实吗？')
  await expect(dialog(p).getByRole('alert')).toContainText('核对时间')
  await expect(p.getByTestId('analysis')).toHaveCount(0)
})

test('21 移动端读旧版和当时依据，数字之前显示版本，不提前暴露后续披露', async ({ page: p }) => {
  for (const width of [320, 375, 390]) {
    await p.setViewportSize({ width, height: 667 })
    await start(p, './#s=lin-earnings&t=2026-06-22&r=lin1')
    await p.getByTestId('row-lin1').click()
    const sheet = dialog(p)
    const header = sheet.locator('.read-context')
    await expect(header).toContainText('旧版预告')
    await expect(header).toContainText('2026-04-28')
    await expect(header).toBeInViewport({ ratio: 1 })
    const quote = sheet.locator('blockquote mark')
    await expect(quote).toContainText('850')
    expect((await header.boundingBox())!.y).toBeLessThan((await quote.boundingBox())!.y)
    await sheet.getByRole('button', { name: '查看修正公告' }).click()
    await expect(sheet).toContainText('2026-0016')
    await button(p, '关闭').click()
    const pick = p.getByLabel('选择回放时点')
    expect((await pick.boundingBox())!.height).toBeGreaterThanOrEqual(32)
    await pick.selectOption('0')
    await p.getByTestId('row-lin1').click()
    await expect(header).toContainText('2026-01-30')
    await expect(header).toContainText('当时依据')
    await expect(sheet).not.toContainText('2026-04-28')
    await expect(sheet).not.toContainText('旧版预告')
    await button(p, '关闭').click()
  }
})
test('22 同一手机分享同时能读被分享的转载与结论依据', async ({ page: p }) => {
  await p.setViewportSize({ width: 375, height: 667 })
  await start(p, './#s=sanhua-order&t=2025-10-27+08%3A37&r=ths')
  const shared = p.getByRole('button', { name: /查看分享材料/ })
  await expect(shared).toBeInViewport()
  await shared.click()
  await expect(dialog(p)).toContainText('同花顺财经')
  await expect(dialog(p).locator('.read-context')).toContainText('公司已否认')
  await dialog(p).getByRole('button', { name: '查看结论依据' }).click()
  await expect(dialog(p).locator('blockquote mark')).toHaveText('不属实')
  await button(p, '关闭').click()
  await expect(shared).toBeVisible()
  await button(p, '上一条披露').click()
  await expect(shared).toHaveCount(0)
})
test('23 同源两页同时保存、交叉关注和删除，刷新不丢记录且不复活', async ({ page: a, context }) => {
  const b = await context.newPage()
  await Promise.all([start(a), start(b)])
  await run(a, q1)
  await button(a, '保存到此事件').click()
  await expect(a.locator('.local-note')).toBeVisible()
  await b.locator('.library .star').first().click()
  await expect(a.locator('.library .star').first()).toHaveAttribute('aria-pressed', 'true')
  await expect(b.locator('.local-note')).toContainText('1 条本机线索')
  await Promise.all([run(a, q2), run(b, '有人说三花智控已接到特斯拉人形机器人采购订单，是真的吗？')])
  await Promise.all([button(a, '保存到此事件').click(), button(b, '保存到此事件').click()])
  for (const p of [a, b]) await expect(p.locator('.local-note')).toContainText('3 条本机线索')
  await button(a, '删除').click()
  await Promise.all([button(a, '确认删除').click(), b.locator('.library .star').nth(1).click()])
  for (const p of [a, b]) {
    await expect(p.locator('.local-note')).toContainText('2 条本机线索')
    await expect(p.locator('.library .star[aria-pressed=true]')).toHaveCount(2)
  }
  for (const p of [a, b]) {
    await p.reload()
    await p.locator('.side-end button').click()
    await expect(p.locator('.records-foot')).toContainText(/关注 2 个事件.*共 2 条个人记录/)
    await expect(p.locator('.records-page')).not.toContainText(q2)
  }
})
test('24 本机断言无出处时不出现在事实里，补充来源保留原话和首次录入时间', async ({ page: p }) => {
  await start(p)
  const claim = '三花智控公告披露，已确认收到特斯拉人形机器人订单。'
  await run(p, claim)
  await p.getByLabel('归档到').selectOption('sanhua-order')
  await p.getByLabel('信息性质').selectOption('事实')
  await expect(p.locator('input[type=datetime-local]')).toHaveValue('')
  await button(p, '保存到此事件').click()
  await expect(p.locator('.reader .clocks')).toContainText('待补')
  await p.reload()
  await expect(p.locator('.reader')).toContainText(claim)
  await expect(p.locator('.reader')).toContainText('待核说法')
  await p.getByLabel('筛选材料').selectOption('事实')
  await expect(p.locator('.wire')).not.toContainText(claim)
  await p.getByLabel('筛选材料').selectOption('本机线索')
  await expect(p.locator('.wire')).toContainText(claim)
  const note = () => p.evaluate(() => JSON.parse(localStorage.getItem('jianwei:ledger:1')!).extras[0])
  const initial = await note()
  await button(p, '补充来源').click()
  await p.getByLabel('发布主体', { exact: true }).fill('示例材料')
  await p.locator('input[type=datetime-local]').fill('2025-10-18T09:30')
  await p.locator('input[type=url]').fill('https://example.org/source')
  await button(p, '保存来源').click()
  await expect(dialog(p)).toHaveCount(0)
  await expect(p.getByTestId('status')).toHaveText('公司已否认')
  await expect(p.locator('.reader')).toContainText('示例材料')
  const saved = await note()
  expect(saved).toMatchObject({
    id: initial.id,
    quote: claim,
    capturedAt: initial.capturedAt,
    published: '2025-10-18 09:30',
    checked: false,
  })
  expect(saved.recordedOnly).toBeUndefined()
  await expect(p.locator('.local-note')).toContainText('1 条本机线索')
})
test('25 新订单和反向交易不套用旧结论，新建缺项时定位第一个必填字段', async ({ page: p }) => {
  await p.setViewportSize({ width: 375, height: 667 })
  await start(p)
  for (const text of [
    '今天（2026年12月29日）三花智控新签了8亿元人民币的特斯拉机器人订单，是真的吗？',
    '赛力斯把持有的引望10%股权转让给第三方，过户了吗？',
  ]) {
    await run(p, text)
    await expect(p.locator('.match-title')).toContainText('另建')
    await expect(p.locator('.match-proof')).toHaveCount(0)
    await expect(p.getByLabel('归档到')).toHaveValue('')
    await expect(p.locator('.past-event')).toBeVisible()
    await button(p, '关闭').click()
  }
  await run(p, '示例机械公告披露新设备试产计划。')
  await button(p, '新建并保存').click()
  const field = p.getByLabel(/公司或主体/).first()
  await expect(field).toBeFocused()
  await expect(field).toBeInViewport()
  await field.fill('示例机械')
  await button(p, '新建并保存').click()
  await expect(p.getByLabel(/事件名称/).first()).toBeFocused()
})
test('26 追问首发只呈现可见溯源线索，点击直接还原来源视图', async ({ page: p }) => {
  await start(p)
  await run(p, '三花智控机器人订单最早是9月29日东财股吧的帖子传出来的吗？')
  await expect(p.locator('.match-proof strong')).toHaveText('首发仍待核实')
  await expect(p.locator('.match-proof')).toContainText('无法排定先后')
  await expect(p.locator('.match-proof blockquote')).toHaveCount(2)
  await p.getByLabel('核对时点').selectOption('2025-10-15 15:06:28')
  await expect(p.locator('.match-proof')).not.toContainText('已删')
  await button(p, '查看来源追溯').click()
  await expect(p.locator('.originIntro')).toContainText('首发仍待核实')
  await expect(p.locator('.sourceView')).toContainText('3 份材料，归为 1 组')
})
test('27 核对表单键盘焦点和金额时点不被底栏遮挡', async ({ page: p, browserName }) => {
  for (const [width, height] of [
    [1280, 720],
    [375, 667],
  ]) {
    await p.setViewportSize({ width, height })
    await start(p)
    await run(p, q1)
    await expect(p.getByLabel('核对时点')).toBeInViewport()
    await expect(p.locator('.match-proof strong')).toBeInViewport()
    const buttons = [
      button(p, '在时间线核对'),
      p.locator('.match > details').first().locator('summary'),
      p.getByLabel('归档到'),
      p.getByLabel('信息性质'),
    ]
    for (const el of buttons) {
      await el.focus()
      await expect.poll(() => visibleTarget(el)).toBeTruthy()
    }
    if (browserName === 'chromium') {
      await button(p, '修改待核实的原话').focus()
      for (let i = 0; i < 13; i++) {
        await p.keyboard.press('Tab')
        const el = p.locator('dialog :focus')
        if (await el.count()) await expect.poll(() => visibleTarget(el)).toBeTruthy()
      }
    }
    await button(p, '关闭').click()
  }
})

test('28 括号里的钟点不丢失，直接问公告编号也不能提前获得原件', async ({ page: p }) => {
  await start(p)
  await run(p, '截至2025年10月15日（下午五点半），三花智控的特斯拉机器人订单是否已被否认？')
  await expect(p.getByLabel('核对时点')).toHaveValue('2025-10-15 17:30')
  await expect(p.locator('.match-proof strong')).toHaveText('尚未证实')
  await expect(p.locator('.precision-note')).toContainText('当天结束')
  await button(p, '关闭').click()
  await open(p, '截至2025年10月15日下午五点半，三花智控 2025-093 澄清公告中写了金额吗？')
  const box = p.getByTestId('notice-matches')
  await expect(box).toContainText('未定位到对应公告')
  await expect(box).toContainText('2025-10-15 17:30')
  await expect(box.locator('a')).toHaveCount(0)
  await expect(box).not.toContainText('2025-10-16')
  await expect(p.locator('.match-proof')).toHaveCount(0)
})
test('29 同句话更换金额，只在明确等值的美元金额下关联历史传闻', async ({ page: p }) => {
  await start(p)
  for (const amount of ['十个亿', '10个亿', '十亿元人民币', '十亿美元', '68500万美元']) {
    await run(p, '群里说三花智控特斯拉机器人订单有' + amount + '，消息靠谱吗？')
    if (amount === '68500万美元') {
      await expect(p.locator('.match-proof strong')).toHaveText('公司已否认')
      await expect(p.locator('.amount-note')).toContainText('6.85 亿美元仅为传闻')
    } else {
      await expect(p.locator('.match-proof')).toHaveCount(0)
      await expect(p.getByTestId('analysis')).toContainText('币种')
      await expect(p.getByTestId('analysis')).not.toContainText('公司已否认')
    }
    await button(p, '关闭').click()
  }
})
test('30 提问保存后不增加材料或来源，刷新仍保留问题', async ({ page: p }) => {
  await start(p)
  const text = '请核实赛力斯收购引望股权的尾款是不是已经付清了。'
  await run(p, text)
  await expect(p.locator('.match-title')).toContainText('输入 · 提问')
  await expect(p.getByLabel('信息性质')).toHaveValue('提问')
  await button(p, '保存到此事件').click()
  await expect(dialog(p)).toHaveCount(0)
  await p.reload()
  await expect(p.getByTestId('status')).toHaveText('对价已付清')
  await expect(p.locator('.evidence-total')).toHaveText('6 份材料 · 6 组来源')
  await expect(p.locator('.reader')).toContainText(text)
  await expect(p.locator('.saved-question')).toContainText('2025-09-30')
  await expect(p.locator('.wire')).not.toContainText(text)
  await button(p, '来源追溯').click()
  await expect(p.locator('.sourceView')).toContainText('6 份材料，归为 6 组')
  await expect(p.locator('.sourceView')).not.toContainText(text)
  await expect(p.locator('.sourceView .root-group')).toHaveCount(6)
})
test('31 盘中提问保存、刷新、从本机记录打开、导出都停在原来时点', async ({ page: p }) => {
  await start(p)
  const text = '赛力斯入股引望，2025年4月1日上午10点是否已经付清全部115亿元？'
  await run(p, text)
  const proof = p.locator('.match-proof')
  await expect(proof).toContainText('80.5')
  await expect(proof.locator('blockquote').first()).toContainText('57.5亿元')
  await expect(proof.locator('blockquote').last()).toContainText('23亿元')
  await expect(proof.locator('a')).toHaveCount(2)
  await expect(proof.locator('.precision-note')).toBeVisible()
  await button(p, '保存到此事件').click()
  await expect(p.locator('.saved-question')).toContainText('2025-04-01 10:00')
  const verify = async () => {
    await expect(p.getByTestId('status')).toHaveText('进展已披露')
    await expect(p.getByTestId('summary')).toContainText('80.5')
    await expect(p.locator('.evidence-total')).toHaveText('4 份材料 · 4 组来源')
    await expect(p.getByTestId('row-se5')).toHaveCount(0)
    await expect(p.getByTestId('row-finaldoc')).toHaveCount(0)
    await expect(p.locator('.reader .read-context')).toContainText('提问时点 2025-04-01 10:00')
    await expect(p.locator('.reader')).not.toContainText('对价已付清')
    expect(new URL(p.url()).hash).toBe('')
  }
  await verify()
  await p.reload()
  await verify()
  const body = await download(p)
  expect(body).toContain('共 4 份材料')
  expect(body).toContain('本机提问')
  expect(body).toContain('2025-04-01 10:00')
  expect(body).not.toMatch(/对价已付清|2025-079|2025-045/)
  await button(p, '回到末条').click()
  await expect(p.getByTestId('status')).toHaveText('对价已付清')
  await p.locator('.side-end button').click()
  await p.locator('.records-item').filter({ hasText: '2025-04-01' }).click()
  await verify()
  await button(p, '查看当时依据').click()
  await expect(p.locator('.reader')).toContainText('2025-023')
  await expect(p.locator('.reader .quote mark')).toHaveText('57.5亿元')
  await expect(p.locator('.reader .same-filing')).toContainText('交割日')
  await expect(p.getByTestId('status')).toHaveText('进展已披露')
})
test('32 手机上保存早于首条披露的提问不跳转到已知结局', async ({ page: p }) => {
  await p.setViewportSize({ width: 375, height: 667 })
  await start(p)
  await run(p, '截至2025年10月15日上午10点，三花智控特斯拉机器人订单是否已被否认？')
  await expect(p.locator('.match-proof strong')).toHaveText('暂无依据')
  await button(p, '保存到此事件').click()
  await expect(p.locator('.saved-question')).toContainText('2025-10-15 10:00')
  await p.reload()
  await expect(p.getByTestId('status')).toHaveText('暂无依据')
  await expect(p.locator('.evidence-total')).toHaveText('0 份材料 · 0 组来源')
  await expect(p.locator('.wire')).toContainText('还没有可用的披露')
  await expect(button(p, '查看全部来源')).toHaveCount(0)
  await p.locator('.saved-question').click()
  await expect(dialog(p)).not.toContainText('公司已否认')
  await button(p, '关闭').click()
  await button(p, '查看首条披露').click()
  await expect(p.getByTestId('status')).toHaveText('传闻待核')
})
test('33 合订本的首两笔和第三笔分别跳到摘句所在页', async ({ page: p }) => {
  await start(p)
  await run(p, '赛力斯汽车受让华为持有的引望一成股权，钱分几次给？')
  const refs = p.locator('.match-proof a')
  await expect(refs).toHaveCount(2)
  await expect(refs.first()).toHaveAttribute('href', /#page=63$/)
  await expect(refs.last()).toHaveAttribute('href', /#page=62$/)
  await button(p, '在时间线核对').click()
  await expect(p.locator('.reader-heading a')).toHaveAttribute('href', /#page=63$/)
  await p.locator('.reader .more summary').click()
  await expect(p.locator('.reader .more a')).toHaveCount(2)
  await expect(p.locator('.reader .more a').first()).toHaveAttribute('href', /#page=62$/)
  const body = await download(p)
  expect(body.match(/#page=62/g)).toHaveLength(2)
  expect(body).toContain('#page=63')
})

test('34 关注或取消后在写入排队期间立刻刷新，恢复本页意图且不丢另一页的关注', async ({
  page: a,
  context,
}) => {
  const b = await context.newPage()
  await Promise.all([start(a), start(b)])
  const star = a.locator('.library .star').first()
  for (const desired of [true, false]) {
    // Hold the real lock in a second page until the first tab has reloaded.
    await b.evaluate(
      () =>
        new Promise<void>((ready) => {
          void navigator.locks.request(
            'jianwei:ledger:1',
            () =>
              new Promise<void>((release) => {
                window.addEventListener('release-test-lock', () => release(), { once: true })
                ready()
              }),
          )
        }),
    )
    await star.click()
    if (desired) await b.locator('.library .star').nth(2).click()
    await a.reload()
    await expect(a.getByTestId('status')).toBeVisible()
    await b.evaluate(() => window.dispatchEvent(new Event('release-test-lock')))
    for (const p of [a, b]) {
      await expect(p.locator('.library .star').first()).toHaveAttribute('aria-pressed', String(desired))
      await expect(p.locator('.library .star').nth(2)).toHaveAttribute('aria-pressed', 'true')
    }
    await expect
      .poll(() =>
        a.evaluate(() =>
          Object.keys(sessionStorage).filter((key) => key.startsWith('jianwei:ledger:1:follow:')),
        ),
      )
      .toEqual([])
    await a.reload()
    await expect(star).toHaveAttribute('aria-pressed', String(desired))
  }
})
test('35 浏览器返回旧快照时等待本机版本一致，持续读旧则拒绝覆盖', async ({ page: p }) => {
  await start(p)
  const stars = p.locator('.library .star')
  await stars.first().click()
  await expect(stars.first()).toHaveAttribute('aria-pressed', 'true')
  const stale = async (reads: number) =>
    p.evaluate((n) => {
      const original = Storage.prototype.getItem
      Storage.prototype.getItem = function (k) {
        if (k === 'jianwei:ledger:1' && this === localStorage && n-- > 0) return null
        return original.call(this, k)
      }
    }, reads)
  await stale(6)
  await stars.nth(1).click()
  await expect(stars.nth(1)).toHaveAttribute('aria-pressed', 'true')
  await expect(stars.first()).toHaveAttribute('aria-pressed', 'true')
  await stale(3000)
  await stars.nth(2).click()
  await expect(p.getByRole('alert')).toContainText('尚未同步')
  await p.reload()
  await expect(p.locator('.library .star[aria-pressed=true]')).toHaveCount(2)
  await expect(stars.nth(2)).toHaveAttribute('aria-pressed', 'false')
})

test('36 会话存储和版本库不可用时仍可单页关注，过期或破损的操作不能重放', async ({ page: p }) => {
  await start(p)
  await p.evaluate(() => {
    const prefix = 'jianwei:ledger:1:follow:'
    sessionStorage.setItem(
      prefix + 'sanhua-order',
      JSON.stringify({ id: 'sanhua-order', desired: true, created: Date.now() - 121000 }),
    )
    sessionStorage.setItem(prefix + 'seres-yinwang', '{')
  })
  await p.reload()
  await expect(p.getByTestId('status')).toBeVisible()
  await expect.poll(() => p.evaluate(() => sessionStorage.length)).toBe(0)
  await expect(p.locator('.library .star[aria-pressed=true]')).toHaveCount(0)
  await p.evaluate(() => {
    for (const k of ['indexedDB', 'sessionStorage'])
      Object.defineProperty(window, k, {
        configurable: true,
        get() {
          throw new Error('denied')
        },
      })
  })
  const first = p.locator('.library .star').first()
  await first.click()
  await expect(first).toHaveAttribute('aria-pressed', 'true')
  await p.reload()
  await expect(first).toHaveAttribute('aria-pressed', 'true')
})
