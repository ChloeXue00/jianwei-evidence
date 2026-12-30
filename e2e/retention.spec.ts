import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'

const btn = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const start = async (p: Page) => {
  await p.goto('./')
  await expect(p.getByTestId('status')).toBeVisible()
}
for (const width of [1440, 390]) {
  test('R01 二级页往返保留页签、筛选和排序，换事件清空 ' + width, async ({ page: p }) => {
    await p.setViewportSize({ width, height: 860 })
    await start(p)
    await btn(p, '来源追溯').click()
    await btn(p, '时点对比').click()
    await expect(p.getByLabel('选择终点')).toBeVisible()
    await p.goBack()
    await expect(btn(p, '来源追溯')).toHaveAttribute('aria-pressed', 'true')
    await btn(p, '证据时间线').click()
    await p.getByLabel('筛选材料').selectOption('仅看原件')
    await btn(p, '最早在前').click()
    await btn(p, '公告库').click()
    await expect(p.locator('.page-heading')).toContainText('公告库')
    await p.goBack()
    await expect(p.getByLabel('筛选材料')).toHaveValue('仅看原件')
    await expect(btn(p, '最新在前')).toBeVisible()
    if (width < 800) await btn(p, '切换事件').click()
    await p.getByTestId('story-seres-yinwang').click()
    await expect(p.getByLabel('筛选材料')).toHaveValue('全部来源')
    await expect(btn(p, '最早在前')).toBeVisible()
  })
}
test('R02 手机后退逐层关闭原文、事件库和说法对照，保留当前事件', async ({ page: p }) => {
  await p.setViewportSize({ width: 390, height: 844 })
  await start(p)
  const actions = [
    p.getByTestId('row-sanhua'),
    btn(p, '切换事件'),
    p.getByRole('button', { name: /说法对照/ }),
    p.getByTestId('row-yicai'),
  ]
  for (const a of actions) {
    await a.click()
    await expect(p.getByRole('dialog')).toBeVisible()
    await p.goBack()
    await expect(p.getByRole('dialog')).toHaveCount(0)
    await expect(p.getByTestId('status')).toHaveText('公司已否认')
    await expect(p.getByTestId('row-sanhua')).toBeVisible()
  }
})
test('R03 混合意图按上午时点核对，保存、回访和导出都不带交易请求或未来披露', async ({ page: p }) => {
  await start(p)
  const box = p.locator('.composer input')
  await box.fill('截至 2025 年 4 月 1 日上午 10 点，赛力斯入股引望，钱付清了吗？要不要加仓？')
  await box.press('Enter')
  const a = p.getByTestId('turn').last()
  await expect(a).toContainText('80.5')
  await expect(a).toContainText('不提供买卖建议')
  await expect(a).not.toContainText('加仓')
  await btn(p, '保存提问').click()
  await expect(p.getByRole('dialog')).toContainText('2025-04-01 10:00')
  await btn(p, '确认保存').click()
  await btn(p, '本机记录').click()
  await p.locator('.records-item').first().click()
  await expect(p.getByTestId('summary')).toContainText('80.5')
  await expect(p.getByTestId('row-se5')).toHaveCount(0)
  await btn(p, '分享与导出').click()
  const [d] = await Promise.all([p.waitForEvent('download'), btn(p, '导出核对报告').click()])
  const report = await readFile(await d.path(), 'utf8')
  expect(report).toContain('2025-04-01 10:00')
  expect(report).not.toMatch(/加仓|2025-045|2025-079|2025-09-30|三笔对价已付清/)
  expect(await p.evaluate(() => localStorage.getItem('jianwei:ledger:1'))).not.toContain('加仓')
})
