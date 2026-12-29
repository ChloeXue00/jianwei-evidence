import { test, expect, type Page } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { readFile } from 'node:fs/promises'

const btn = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
test('17 单文件直接打开，不允许联网，核对、回放、导出、分享与本机保存', async ({ page: p, context }) => {
  const net: string[] = [],
    errors: string[] = []
  p.on('request', (r) => {
    if (/^https?:/.test(r.url())) net.push(r.url())
  })
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 200))
  })
  const file = pathToFileURL(resolve(process.env.JIANWEI_PORTABLE || 'dist/offline.html'))
  await context.route(/^https?:/, (r) => r.abort('internetdisconnected'))
  await p.goto(file.href)
  await expect(p.getByTestId('status')).toHaveText('公司已否认')
  await btn(p, '回放至 2025-10-15 17:01:43').click()
  await expect(p.getByTestId('status')).toHaveText('尚未证实')
  await btn(p, '分享与导出').click()
  expect(await p.getByLabel('分享地址').inputValue()).toMatch(
    /^https:\/\/chloexue00\.github\.io\/jianwei-evidence\/#s=sanhua-order&t=.*r=yicai$/,
  )
  const [download] = await Promise.all([p.waitForEvent('download'), btn(p, '导出核对报告').click()])
  const txt = await readFile(await download.path(), 'utf8')
  expect(txt).toContain('尚未证实')
  expect(txt).not.toContain('2025-093')
  await btn(p, '回到末条').click()
  await p.locator('.add').click()
  await expect(p.getByLabel('核对模型').locator('option')).toHaveCount(1)
  await btn(p, '机器人订单').click()
  await btn(p, 'AI 核对').click()
  await expect(p.locator('.run')).toContainText('轻量模型')
  await expect(p.locator('.match-proof')).toContainText('公司已否认')
  await btn(p, '保存到此事件').click()
  await expect(p.locator('.local-note')).toBeVisible()
  await p.reload()
  await expect(p.locator('.local-note')).toBeVisible()
  expect(net).toEqual([])
  expect(errors).toEqual([])
})
test('18 传入非节点、无效或过早的分享日期，绝不跳到未来结论，分享剥离外部参数', async ({ page: p }) => {
  await p.goto('./?source=private#s=sanhua-order&t=2025-10-15+17%3A30')
  await expect(p.getByTestId('status')).toHaveText('尚未证实')
  await btn(p, '分享与导出').click()
  expect(await p.getByLabel('分享地址').inputValue()).not.toContain('private')
  await p.keyboard.press('Escape')
  for (const q of ['s=sanhua-order&t=2025-09-01', 's=xx-invalid', 's=sanhua-order&t=2025-02-31']) {
    await p.goto('./#' + q)
    await expect(p.getByRole('alert')).toContainText('无法还原')
    await expect(p.getByTestId('status')).toHaveCount(0)
    await btn(p, '打开事件库').click()
    await expect(p.getByTestId('status')).toHaveText('公司已否认')
  }
})
