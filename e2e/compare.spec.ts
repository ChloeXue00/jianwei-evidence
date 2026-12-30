import { expect, test, type Page } from '@playwright/test'

const article = 'sanhua-order',
  pending = '2025-10-15 17:01:43',
  denied = '2025-10-16'
const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const start = (p: Page) => p.getByLabel('选择起点')
const end = (p: Page) => p.getByLabel('选择终点')
async function compare(p: Page, s: string, t: string, from?: string, to?: string) {
  await p.goto(
    './#' + new URLSearchParams({ view: 'compare', s, t, ...(from && to ? { from, to } : {}) }),
  )
  await expect(p.getByRole('heading', { name: '时点对比', exact: true })).toBeVisible()
}

test('A07.1 从事件进入，核对同源转述和公告，回放起点后能回到原区间', async ({ page: p }) => {
  await p.goto('./#s=sanhua-order&t=2025-10-16&r=sanhua')
  await button(p, '时点对比').click()
  await expect(start(p)).toHaveValue('2025-10-15 22:32')
  await expect(end(p)).toHaveValue(denied)
  await start(p).selectOption(pending)
  await expect(p.locator('.cmp-verdict')).toHaveText(['尚未证实', '公司已否认'])
  await expect(p.locator('.cmp-delta')).toContainText('新增 2 份材料 · 1 组新来源')
  await expect(p.locator('.cmp-attribution')).toHaveText(['澎湃新闻 · 新来源', '三花智控 · 同源原件'])
  await expect(p.getByLabel('终点依据').getByRole('link')).toHaveAttribute(
    'href',
    /disc\.static\.szse\.cn.*pdf#page=1/,
  )
  await p.reload()
  await expect(start(p)).toHaveValue(pending)
  await button(p, '回放起点 ' + pending).click()
  await expect(p.locator('.asof time')).toHaveText(pending)
  await expect(p.getByTestId('status')).toHaveText('尚未证实')
  await expect(p.locator('.reader')).toContainText('第一财经')
  await button(p, '返回时点对比').click()
  await expect(start(p)).toHaveValue(pending)
  await expect(end(p)).toHaveValue(denied)
  await p.locator('.cmp-row').first().click()
  await expect(p.locator('.asof time')).toHaveText('2025-10-15 22:32')
  await expect(p.getByTestId('status')).toHaveText('媒体转述否认')
})

test('A07.2 窄屏同源转载共用原句，起止可分别聚焦，主动越过原回放才显示后续披露', async ({ page: p }) => {
  const tick = '2025-10-15 15:06:28'
  await p.setViewportSize({ width: 320, height: 740 })
  await compare(p, article, tick, '2025-10-15 15:03:52', tick)
  await expect(p.locator('.cmp-delta')).toContainText('新增 2 份材料 · 0 组新来源')
  await expect(p.locator('.cmp-excerpt')).toHaveCount(1)
  await expect(p.getByLabel('共同依据')).toContainText('6.85亿美元')
  await expect(p.locator('.cmp-page')).not.toContainText('公司已否认')
  expect(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  await start(p).focus()
  await p.keyboard.press('Tab')
  await expect(end(p)).toBeFocused()
  await end(p).selectOption(denied)
  await expect(p.locator('.cmp-cutoff')).toContainText('所选终点晚于原回放时点')
  await expect(p.locator('.cmp-verdict').last()).toHaveText('公司已否认')
  await button(p, '回放终点 ' + denied).click()
  await expect(p.locator('.source-dialog:visible')).toContainText('2025-093')
})

test('A07.3 日期精度按日末处理，过户与全部付款分别引证', async ({ page: p }) => {
  await compare(p, 'seres-yinwang', '2025-04-01 10:00')
  await expect(end(p)).toHaveValue('2025-03-01')
  await expect(p.locator('.cmp-cutoff')).toContainText(
    '原回放截至 2025-04-01 10:00。终点取最近披露 2025-03-01。',
  )
  await expect(p.getByLabel('终点依据')).toContainText('57.5亿元')
  await expect(p.locator('.cmp-page')).not.toContainText('34.50亿元')
  await end(p).selectOption('2025-09-30')
  await start(p).selectOption('2025-04-01')
  await expect(p.locator('.cmp-verdict')).toHaveText(['过户已完成，尾款待付', '对价已付清'])
  await expect(p.locator('.cmp-excerpt mark')).toHaveText(['34.50亿元', '已支付完毕本次交易的全部对价'])
  await expect(p.getByLabel('终点依据').getByRole('link')).toHaveAttribute('href', /#page=63$/)
})

test('A07.4 到期不产生新材料，点击期限依据保留到期时点', async ({ page: p }) => {
  await p.setViewportSize({ width: 320, height: 740 })
  const expiry = '2025-02-05 00:00:00'
  await compare(p, 'guoke-buyback', expiry)
  await expect(p.locator('.cmp-delta')).toContainText('新增 0 份材料 · 0 组新来源')
  await expect(p.locator('.cmp-row')).toContainText('期限推算')
  await expect(p.getByLabel('终点依据').locator('mark')).toHaveText('12个月内')
  expect(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  await p.locator('.cmp-row').click()
  await expect(p.locator('.asof time')).toHaveText(expiry)
  await expect(p.getByTestId('status')).toHaveText('已到期，待核实')
  await expect(p.getByRole('dialog')).toContainText('国科微')
})

test('A07.5 预告先更正，再被年报替代，两次变更都可复核', async ({ page: p }) => {
  await compare(p, 'lin-earnings', '2026-04-29', '2026-01-30', '2026-04-29')
  await expect(p.locator('.cmp-verdict')).toHaveText(['初次预告', '年报已披露'])
  await expect(p.locator('.cmp-attribution')).toContainText(['更正旧版', '替代旧版'])
  await p.locator('.cmp-row').first().click()
  await expect(p.getByTestId('status')).toHaveText('预告已修正')
})

test('A07.6 倒序链接和首个节点均不自动显示最新结论', async ({ page: p }) => {
  await compare(p, article, denied, denied, pending)
  await expect(p.locator('.cmp-empty')).toContainText('起点应早于终点')
  await expect(p.locator('.cmp-verdict')).toHaveCount(0)
  await p.locator('.cmp-empty button').click()
  await expect(end(p)).toHaveValue(denied)
  await compare(p, article, '2025-10-15 15:03:52')
  await expect(p.locator('.cmp-empty')).toContainText('尚无更早')
  await expect(p.locator('.cmp-verdict')).toHaveCount(0)
  await button(p, '对比前两个时点').click()
  await expect(end(p)).toHaveValue('2025-10-15 15:04')
  await expect(p.locator('.cmp-cutoff')).toContainText('晚于原回放时点')
})
