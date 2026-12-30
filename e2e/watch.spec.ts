import { test, expect, type Page, type Locator } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

const button = (p: Page | Locator, name: string) => p.getByRole('button', { name, exact: true })
const sanhuaMark = '2025-10-15 17:01:43'
const sanhuaLast = '2025-10-27 08:37'

async function follow(p: Page) {
  await button(p, '关注本事件').click()
  await expect(button(p, '取消关注本事件')).toHaveAttribute('aria-pressed', 'true')
}
async function setMark(row: Locator, at: string) {
  await button(row, '记录位置').click()
  await row.getByRole('combobox').selectOption(at)
  await button(row, '保存位置').click()
  await expect(button(row, '调整位置')).toBeVisible()
}

test('W01 空态到关注，记住阅读位置后续看，再对比真实起止节点', async ({ page: p }) => {
  await p.goto('./#view=watch')
  await expect(p.getByRole('heading', { name: '还没有关注的事件' })).toBeVisible()
  await button(p, '浏览事件库').click()
  const star = p.locator('.library .star').first()
  await star.click()
  await expect(star).toHaveAttribute('aria-pressed', 'true')
  await button(p, '我的关注').click()
  await button(p, '关注变化').click()
  const row = p.getByTestId('watch-sanhua-order')
  await expect(row).toContainText('未记录')
  await expect(button(row, '接着看')).toHaveCount(0)
  await expect(row).not.toContainText('新增')
  await setMark(row, sanhuaMark)
  await p.reload()
  for (const detail of ['尚未证实', '公司已否认', '新增 5 份材料', '4 组新来源', '1 份同源补充']) {
    await expect(row).toContainText(detail)
  }
  await button(row, '接着看').click()
  await expect(p.getByTestId('status')).toHaveText('媒体转述否认')
  await expect(p.locator('.asof time')).toHaveText('2025-10-15 22:32')
  await button(p, '返回关注变化').click()
  await button(row, '时点对比').click()
  await expect(p.getByLabel('选择起点')).toHaveValue(sanhuaMark)
  await expect(p.getByLabel('选择终点')).toHaveValue(sanhuaLast)
  await button(p, '返回关注变化').click()
  await expect(row).toContainText(sanhuaMark)
})

test('W02 窄屏续看到期限不打开旧原件，记住到期后继续看新披露', async ({ page: p }) => {
  await p.setViewportSize({ width: 360, height: 800 })
  await p.goto('./#s=guoke-buyback&t=2025-01-02&r=guo2')
  await expect(p.getByTestId('status')).toHaveText('进展已披露')
  await follow(p)
  const row = p.getByTestId('watch-guoke-buyback')
  async function recordHere() {
    await button(p, '记到这里').click()
    await expect(button(p, '已记到这里')).toHaveAttribute('aria-pressed', 'true')
    await button(p, '查看关注变化').click()
    await expect(row).toContainText('新增 1 份材料')
  }
  await recordHere()
  await expect(row).toContainText('另有 1 个到期节点')
  await button(row, '接着看').click()
  await expect(p.getByTestId('status')).toHaveText('已到期，待核实')
  await expect(p.locator('.asof time')).toHaveText('2025-02-05 00:00:00')
  await expect(p.getByRole('dialog')).toHaveCount(0)
  await recordHere()
  await expect(row).not.toContainText('到期节点')
  await button(row, '接着看').click()
  await expect(p.getByTestId('status')).toHaveText('回购已完成')
  await expect(p.locator('.source-dialog:visible')).toContainText('国科微')
  await button(p, '关闭').click()
  await button(p, '取消关注本事件').click()
  await expect(button(p, '关注本事件')).toBeVisible()
  await follow(p)
  await button(p, '查看关注变化').click()
  await expect(row).toContainText('未记录')
})

test('W03 键盘设位置和清除，筛选列表变空时焦点可继续操作', async ({ page: p }) => {
  await p.setViewportSize({ width: 320, height: 760 })
  await p.goto('./')
  await follow(p)
  await button(p, '查看关注变化').click()
  const row = p.getByTestId('watch-sanhua-order')
  const filter = (name: RegExp) =>
    p.getByRole('group', { name: '按阅读进度筛选' }).getByRole('button', { name })
  await button(row, '记录位置').press('Enter')
  await p.keyboard.press('Tab')
  const picker = row.getByRole('combobox')
  await expect(picker).toBeFocused()
  await picker.selectOption(sanhuaMark)
  expect((await picker.boundingBox())?.height).toBeGreaterThanOrEqual(40)
  expect(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  const audit = await new AxeBuilder({ page: p })
    .include('.watch-list')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze()
  expect(audit.violations.map((v) => v.id)).toEqual([])
  await button(row, '保存位置').press('Enter')
  await expect(button(row, '调整位置')).toBeFocused()
  await filter(/^有变化/).press('Enter')
  await button(row, '调整位置').press('Enter')
  await button(row, '标至末条').press('Enter')
  await expect(filter(/^有变化/)).toBeFocused()
  await expect(p.getByRole('heading', { name: '没有符合筛选条件的事件' })).toBeVisible()
  await filter(/^已读/).press('Enter')
  await expect(row).toContainText('已读至档案末条')
  await button(row, '调整位置').press('Enter')
  await button(row, '清除位置').press('Enter')
  await expect(filter(/^已读/)).toBeFocused()
  await button(p, '查看全部关注').press('Enter')
  await expect(filter(/^全部/)).toBeFocused()
  await filter(/^未记录/).press('Enter')
  await expect(button(row, '记录位置')).toBeVisible()
})

test('W04 本机存储写入失败，显示未保存并在刷新后保留原来的位置', async ({ page: p }) => {
  await p.setViewportSize({ width: 390, height: 844 })
  await p.goto('./')
  await follow(p)
  await button(p, '查看关注变化').click()
  const row = p.getByTestId('watch-sanhua-order')
  await setMark(row, sanhuaMark)
  await p.evaluate(() => {
    const original = Storage.prototype.setItem
    Storage.prototype.setItem = function (key, value) {
      if (key === 'jianwei:ledger:1') throw new DOMException('存储空间不足', 'QuotaExceededError')
      original.call(this, key, value)
    }
  })
  await button(row, '调整位置').click()
  await button(row, '标至末条').click()
  await expect(row.getByRole('alert')).toContainText('未保存')
  await expect(row).toContainText('有变化')
  await p.reload()
  await expect(row).toContainText(sanhuaMark)
  await expect(row).toContainText('新增 5 份材料')
  await expect(row.getByRole('alert')).toHaveCount(0)
})
