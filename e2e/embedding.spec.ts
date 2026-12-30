import { expect, test, type Page } from '@playwright/test'

const card = (page: Page) => page.frameLocator('iframe[title="见微事件核对"]')
const stock = (page: Page, name: string) => page.locator('#stockset button').filter({ hasText: name })
const start = async (page: Page, hash: string) => {
  await page.goto('./integration.html#' + hash)
  await expect(card(page).locator('.event-card, .pocket-note')).not.toHaveText(/正在/)
}
const submit = async (page: Page, text: string) => {
  await page.locator('#question').fill(text)
  await page.locator('#search button').click()
}
const typeInCard = async (page: Page, text: string) => {
  const box = card(page).locator('.embedded-chat input')
  await box.fill(text)
  await box.press('Enter')
}

test('默认问题仅为示例，锁定回放后须主动退出才能查看末条披露', async ({ page }) => {
  await start(page, 'wencai')
  for (const company of ['赛力斯', '三花智控', '国科微', '林州重机', '赛力斯']) {
    await stock(page, company).click()
    await expect(card(page).locator('.card-issuer')).toContainText(company)
    await expect(page.locator('#bounded')).toBeHidden()
    await expect(page).not.toHaveURL(/&t=/)
  }
  await page.locator('#tab-news').click()
  await expect(page.locator('#versions button')).toHaveCount(3)
  await page.locator('[data-id="se5"]').click()
  await expect(page.locator('#versions button')).toHaveCount(2)
  await page.locator('#tab-wencai').click()
  await expect(page).toHaveURL(/wencai&s=seres-yinwang&t=2025-04-01$/)
  await expect(card(page).locator('.event-card')).toContainText('34.50 亿元待付')
  await page.locator('#latest').click()
  await expect(card(page).locator('.event-card')).toContainText('2025-09-30')
  await expect(card(page).locator('.card-conclusion')).toContainText('已付清')
  await expect(page).not.toHaveURL(/&t=/)
  await page.reload()
  await expect(card(page).locator('.card-conclusion')).toContainText('已付清')
})

for (const tab of ['wencai', 'news']) {
  test(tab + ' 外链时点不随切股、手动自选或未收录股票而放宽', async ({ page }) => {
    await start(page, tab + '&s=seres-yinwang&t=2025-03-01')
    await expect(card(page).locator('.event-card')).toContainText('80.5')
    await stock(page, '三花智控').click()
    await expect(card(page).locator('.pocket-note')).toContainText(/未找到|暂无收录/)
    await expect(page.locator('#counts')).toContainText('2/5')
    await expect(page.locator('#versions button')).toHaveCount(0)
    await expect(page.locator('body')).not.toContainText(/2025[-.]10|2025-093|订单传闻|4\/5/)
    await expect(page.locator('#latest')).toBeVisible()
    await page.reload()
    await expect(card(page).locator('.pocket-note')).toContainText(/未找到|暂无收录/)
    await expect(page.locator('#home')).toHaveAttribute('href', /s=sanhua-order&t=2025-03-01/)
    await stock(page, '贵州茅台').click()
    await expect(page).toHaveURL(/scope=uncovered&t=2025-03-01/)
    await page.locator('#edit summary').click()
    await page.locator('#codes').fill('002535，601127')
    await page.locator('#apply').click()
    await expect(page.locator('#counts')).toContainText('1/2')
    await expect(page.locator('body')).not.toContainText(/2026|修正|预告/)
    await expect(page.locator('#latest')).toHaveText('回到档案末条')
    await page.locator('#latest').click()
    await expect(card(page).locator('.card-issuer')).toContainText('林州重机')
    await expect(page.locator('#bounded')).toBeHidden()
  })
}

test('空范围跨入口、切股、刷新不暴露节点及标签，且始终能退出', async ({ page }) => {
  await start(page, 'wencai&s=lin-earnings&scope=empty')
  await stock(page, '三花智控').click()
  await page.locator('#tab-news').click()
  await page.reload()
  await expect(page).toHaveURL(/news&s=sanhua-order&scope=empty$/)
  await expect(card(page).locator('.pocket-note')).toContainText('未找到')
  await expect(page.locator('#versions button')).toHaveCount(0)
  await expect(page.locator('body')).not.toContainText(/2025|2026|订单|修正|4\/5/)
  await expect(page.locator('#home')).toHaveAttribute('href', /scope=empty/)
  await page.locator('#latest').click()
  await expect(card(page).locator('.event-card')).toContainText('公司已否认')
  await expect(page.locator('#versions button')).toHaveCount(3)
})

test('精确提问时间留在内存，跳产品、模块链接、刷新仅携带可见公开节点', async ({ page }) => {
  await start(page, 'wencai')
  await submit(page, '截至2025年4月1日10:00，赛力斯收购引望的尾款付清了吗？')
  const frame = card(page)
  await expect(frame.locator('.event-card')).toContainText('80.5')
  await expect(frame.locator('.event-card')).not.toContainText(/过户已完成|2025-045|已付清/)
  await expect(page.locator('#time')).toContainText('10:00')
  await expect(page).toHaveURL(/wencai&s=seres-yinwang&t=2025-03-01$/)
  for (const link of [
    page.locator('#home'),
    page.locator('#tab-news'),
    frame.locator('.card-actions a'),
  ]) {
    await expect(link).toHaveAttribute('href', /s=seres-yinwang&t=2025-03-01(?:&r=se[34])?$/)
  }
  const popup = page.waitForEvent('popup')
  await frame.locator('.card-actions a').click()
  const detail = await popup
  await expect(detail).toHaveURL(/s=seres-yinwang&t=2025-03-01/)
  await expect(detail.locator('body')).toContainText('80.5')
  await detail.close()
  await page.locator('#tab-news').click()
  await expect(page.locator('#versions button')).toHaveCount(1)
  await expect(page.locator('#time')).toContainText('10:00')
  await page.reload()
  await expect(frame.locator('.event-card')).toContainText('80.5')
  await expect(page.locator('#time')).toContainText('2025-03-01')
})

test('资讯卡内跨股提问后，标题、卡片与事件库引用同一笔付款进展', async ({ page }) => {
  await start(page, 'news&s=sanhua-order')
  const frame = card(page)
  await frame.getByText('追问这条消息').click()
  await typeInCard(page, '赛力斯收购引望尾款付清了吗？')
  await expect(page.locator('#byline')).toContainText('2025-079')
  await frame.getByText('返回', { exact: true }).click()
  await expect(frame.locator('.card-conclusion')).toContainText('已付清')
  for (const link of [page.locator('#home'), frame.locator('.card-actions a')])
    await expect(link).toHaveAttribute('href', /s=seres-yinwang&t=2025-09-30&r=finaldoc/)
  await page.locator('#tab-wencai').click()
  await expect(frame.locator('.card-conclusion')).toContainText('已付清')
})

test.describe('手机接入', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  test('第一轮追问到跨股问答，返回卡片、继续对话、切资讯、回拨保持同股同时点', async ({ page }) => {
    await start(page, 'wencai')
    const frame = card(page)
    await frame.locator('.card-next').click()
    await expect(frame.locator('.next-prompts').last()).toBeVisible()
    await typeInCard(page, '赛力斯股权过户当天，全部尾款是否已经付清？')
    await expect(page).toHaveURL(/wencai&s=seres-yinwang&t=2025-04-01$/)
    await expect(frame.locator('.embedded-chat')).not.toContainText(/2025-10|6\.85|三花智控/)
    await frame.getByText('返回', { exact: true }).click()
    await expect(frame.locator('.event-card')).toContainText('待付')
    await expect(frame.locator('.card-issuer')).toContainText('赛力斯')
    await expect(page.locator('#question')).toHaveValue('')
    await expect(frame.locator('.card-actions a')).toHaveAttribute(
      'href',
      /s=seres-yinwang&t=2025-04-01/,
    )
    await frame.getByText('继续对话').click()
    await frame.getByText('新对话').click()
    await expect(frame.locator('.dialogue-context')).toContainText('2025-04-01')
    await typeInCard(page, '赛力斯尾款付清了吗？')
    await expect(frame.locator('.embedded-chat')).toContainText('34.50')
    await page.locator('#tab-news').click()
    await page.reload()
    await expect(page.locator('#byline')).toContainText('2025-045')
    await expect(page.locator('#versions button')).toHaveCount(2)
    await page.locator('[data-id="se4"]').click()
    await page.reload()
    await expect(page.locator('#versions button')).toHaveCount(1)
    await expect(frame.locator('.event-card')).toContainText('80.5')
    await expect(page.locator('#home')).toHaveAttribute('href', /s=seres-yinwang&t=2025-03-01&r=se4/)
    await expect(page.locator('body')).not.toContainText(/2025[.-]04|2025[.-]09/)
  })

  test('分钟级回放下拒绝越界追问，切股及切资讯看不到后来的资讯标题', async ({ page }) => {
    await start(page, 'wencai&s=sanhua-order&t=2025-10-15+15%3A05')
    await expect(card(page).locator('.event-card')).toContainText('传闻待核')
    await submit(page, '截至2025年10月16日，三花智控有什么澄清公告？')
    await expect(card(page).locator('.event-card')).toContainText('超出当前回放范围')
    await page.locator('#tab-news').click()
    await expect(page.locator('#versions button')).toHaveCount(1)
    await expect(page.locator('#byline')).toContainText('财联社')
    await expect(page.locator('body')).not.toContainText(/澄清公告|22:32|2025-093|2025.10.16/)
    await stock(page, '林州重机').click()
    await expect(card(page).locator('.pocket-note')).toContainText('未找到')
    await expect(page.locator('body')).not.toContainText(/2026|修正|年报/)
    await expect(page.locator('#latest')).toBeVisible()
  })
})
