import { test, expect, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { readFile } from 'node:fs/promises'

const exact = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const workerPath = process.env.JIANWEI_NOTICE_PDF
async function ready(p: Page, offline = true) {
  if (offline) await p.route('**/model/**', (r) => r.abort('failed'))
  await p.goto('./')
  await expect(p.getByTestId('status')).toBeVisible()
}
async function enter(p: Page, txt: string) {
  await p.locator('.add').click()
  await p.locator('textarea').fill(txt)
  await exact(p, 'AI 核对').click()
  await expect(p.getByTestId('analysis')).toBeVisible()
}
async function verify(p: Page, published: string, path: string) {
  await p.getByLabel('发布主体', { exact: true }).fill('测试企业')
  await p.locator('input[type=datetime-local]').fill(published)
  await p.locator('input[type=url]').fill('https://example.org/' + path)
  await p.locator('dialog input[type=checkbox]').check()
}
test('09 新建自己的事件，再补一条更正，同一时间线保留旧版，关闭重开仍在', async ({ page: p }) => {
  await ready(p)
  await enter(p, '示例公司公告披露新厂房项目计划。')
  await expect(p.locator('.match-title')).toContainText('建议另建事件')
  await p.getByLabel('公司或主体').fill('示例公司')
  await p.getByLabel('事件名称').fill('新厂房项目')
  await verify(p, '2024-05-20T11:01', '1')
  await exact(p, '新建并保存').click()
  await expect(p.getByTestId('status')).toContainText('本机核对')
  await enter(p, '示例公司新厂房项目更正公告，工期改为十二个月。')
  await expect(p.locator('.match-title')).toContainText('建议归入已有事件')
  await verify(p, '2024-06-20T10:11', '2')
  await p.getByLabel('被更正的本人记录').selectOption({ index: 1 })
  await exact(p, '保存到此事件').click()
  await expect(p.getByTestId('status')).toContainText('更正记录')
  await expect(p.locator('.replaced')).toHaveCount(1)
  await exact(p, '上一条披露').click()
  await expect(p.getByTestId('status')).toContainText('方案已披露')
  await expect(p.locator('.dispatch-body')).toHaveCount(1)
  await p.reload()
  await expect(p.locator('.case-button')).toHaveCount(5)
  await p.locator('.side-end button').click()
  await expect(p.locator('h1')).toHaveText('本机记录')
  await expect(p.locator('.records-foot')).toContainText('共 2 条个人记录')
  await exact(p, '清空记录').click()
  await exact(p, '确认清空线索和关注').click()
  await expect(p.locator('.records-item')).toHaveCount(0)
  await exact(p, '事件追踪').click()
  await expect(p.locator('.case-button')).toHaveCount(4)
})
test('10 伪 PDF、坏索引和符合约定的测试索引，对标题不冒充正文', async ({ page: p }) => {
  await ready(p)
  await p.locator('.add').click()
  const input = p.locator('input[type=file]')
  await input.setInputFiles({ name: 'bad.pdf', mimeType: 'application/pdf', buffer: Buffer.from('no') })
  await expect(p.getByRole('alert')).toContainText('文件头')
  await input.setInputFiles({
    name: 'invalid.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{}'),
  })
  await expect(p.getByRole('alert')).toContainText('不支持')
  const sample = {
    provider: 'fuyao',
    schema: 1,
    thscode: '002050.SZ',
    items: [
      {
        seq: '10001',
        url: 'https://news.10jqka.com.cn/fixture',
        date: '2025-10-16',
        title: '三花智控机器人订单澄清公告',
      },
    ],
  }
  await input.setInputFiles({
    name: 'fixture.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(sample)),
  })
  await p.getByLabel('选择一项公告').selectOption('0')
  await expect(p.locator('textarea')).toHaveValue('002050.SZ 三花智控机器人订单澄清公告')
  await expect(p.locator('.advice')).toContainText('目前只有标题')
  await exact(p, 'AI 核对').click()
  await expect(p.getByTestId('analysis')).toContainText('建议归入已有事件')
  await expect(p.locator('dialog input[type=checkbox]')).not.toBeChecked()
})
test('11 明确截止时间不引用之后的材料，复核页无障碍扫描', async ({ page: p }) => {
  await ready(p, false)
  await enter(p, '截至2025年10月15日17:30，三花智控的机器人订单到底签了吗？')
  await expect(p.locator('.match-proof')).toContainText('尚未证实')
  await expect(p.locator('.match-proof')).not.toContainText('2025-093')
  await expect(p.getByLabel('核对时点')).toHaveValue('2025-10-15 17:30')
  const result = await new AxeBuilder({ page: p }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()
  expect(result.violations.map((v) => [v.id, v.nodes[0].target])).toEqual([])
  await exact(p, '在时间线核对').click()
  await expect(p.getByTestId('status')).toHaveText('尚未证实')
  await expect(p.locator('.asof')).toContainText('2025-10-15 17:01')
  await enter(p, '请帮我核对三花智控机器人大额订单')
  await expect(p.locator('.match-proof')).toContainText('沿用当前回放时点')
})
test('12 预填案例可逐个切换，允许修改类别，自己的消息不能覆盖公开结论', async ({ page: p }) => {
  await ready(p)
  await p.locator('.add').click()
  for (const [sample, result] of [
    ['过户和付款', '过户已完成'],
    ['业绩修正', '预告已修正'],
    ['机器人订单', '公司已否认'],
  ]) {
    await exact(p, sample).click()
    await exact(p, 'AI 核对').click()
    await expect(p.locator('.match-proof')).toContainText(result)
  }
  await p.getByLabel('信息性质').selectOption('事实')
  await p.getByLabel('事项变化').selectOption('confirm')
  await verify(p, '2025-11-18T16:10', 'test')
  await exact(p, '保存到此事件').click()
  await expect(p.getByTestId('status')).toHaveText('公司已否认')
  await expect(p.locator('.local-note')).toContainText('相反')
})
if (workerPath) {
  test('13 指纹命中真实公告。字节改变后走本地 PDF 文本提取，不自动授予原件等级', async ({ page: p }) => {
    const inputPath = workerPath!
    await ready(p)
    await p.locator('.add').click()
    const input = p.locator('input[type=file]')
    const raw = await readFile(inputPath)
    await input.setInputFiles({ name: 'any.pdf', mimeType: 'application/pdf', buffer: raw })
    await expect(p.locator('.match')).toContainText('2025-093')
    await expect(p.locator('.advice')).toContainText('指纹')
    await exact(p, '在时间线打开').click()
    await expect(p.locator('.reader .quote')).toContainText('不属实')
    await p.locator('.add').click()
    await input.setInputFiles({
      name: 'unseen.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.concat([raw, Buffer.from('\n% local-check\n')]),
    })
    await expect(p.locator('.advice')).toContainText('提取本机 PDF', { timeout: 25000 })
    const txt = await p.locator('textarea').inputValue()
    expect(txt.replace(/\s+/g, '')).toContain('以上关于三花智控获得机器人大额订单的传言不属实')
    await expect(p.getByText('文件指纹与已核验的公开原件完全一致。', { exact: false })).toHaveCount(0)
    await exact(p, '按编号查原件').click()
    await expect(p.getByTestId('notice-matches')).toContainText('不能证明本机文件与原件一致')
    await expect(p.locator('.notice-link')).toContainText('2025-093')
    await expect(p.locator('.intake-body')).not.toContainText('已核对原件')
  })
}

test('14 首次核对不请求大模型，金额限于传闻，回放不能提前引用澄清', async ({ page: p }) => {
  const traffic: string[] = []
  p.on('request', (r) => {
    if (/(\.onnx|\.wasm|vocab\.txt)/.test(r.url())) traffic.push(r.url())
  })
  await ready(p)
  await p.locator('.add').click()
  await exact(p, '机器人订单').click()
  await expect(p.locator('textarea')).toHaveValue(/6\.85 亿美元/)
  await exact(p, 'AI 核对').click()
  await expect(p.locator('.run')).toContainText('轻量模型')
  await expect(p.locator('.match-title')).toContainText('传闻')
  await expect(p.locator('.amount-note')).toContainText('6.85 亿美元仅为传闻。公告未列客户和金额')
  await expect(p.locator('.amount-note a')).toHaveAttribute('href', /cls\.cn\/detail\/2170071/)
  await p.getByLabel('核对时点').selectOption('2025-10-15 17:01:43')
  await expect(p.locator('.amount-note')).not.toContainText('公告未列')
  await expect(p.locator('.match-proof')).toContainText('尚未证实')
  await expect(p.locator('.match')).not.toContainText('50 亿元')
  expect(traffic).toEqual([])
  await exact(p, '修改待核实的原话').click()
  await expect(p.locator('textarea')).toHaveValue(/6\.85 亿美元/)
  await p.locator('textarea').fill('三花智控新工厂项目投产了吗？')
  await exact(p, 'AI 核对').click()
  await expect(p.locator('.match-title')).toContainText('建议另建事件')
})
test('15 正在加载时切换回轻量，延迟的失败不会覆盖新结果', async ({ page: p }) => {
  await ready(p, false)
  let release!: () => void
  const block = new Promise<void>((ok) => {
    release = ok
  })
  await p.route('**/model/**', async (r) => {
    await block
    await r.abort()
  })
  await p.locator('.add').click()
  await exact(p, '机器人订单').click()
  await p.getByLabel('核对模型').selectOption('bge')
  const request = p.waitForRequest(/model_quantized.onnx/)
  await exact(p, 'AI 核对').click()
  await request
  await exact(p, '停止下载，使用轻量模型').click()
  await expect(p.locator('.run')).toContainText('轻量模型')
  await exact(p, '过户和付款').click()
  await exact(p, 'AI 核对').click()
  release()
  await expect(p.locator('.match-proof')).toContainText('尚需')
  await expect(p.locator('.match')).not.toContainText('BGE 加载或推理失败')
})
test('16 无模型特征不能伪造语义结果', async ({ page: p }) => {
  await ready(p)
  await enter(p, 'ZQQQXXXXZZZXX ABCQQQQXXXZZZ')
  await expect(p.locator('.match')).toContainText('仅用关键词和规则')
  await expect(p.locator('.match')).toContainText('建议另建事件')
  await expect(p.locator('.match')).not.toContainText('语义相似度')
})

test('19 真实公告同题三版可选，回放中隐去之后披露的文件', async ({ page: p }) => {
  await ready(p)
  const query = '601127.SH 关于重大资产购买的进展公告'
  await p.locator('.add').click()
  await p.locator('textarea').fill(query)
  await exact(p, 'AI 核对').click()
  await expect(p.getByTestId('notice-matches')).toContainText('3 份同名公告')
  await expect(p.getByTestId('notice-matches')).not.toContainText('对价已付清')
  await p.locator('.notice-link').nth(1).click()
  await expect(p.locator('.reader')).toContainText('2025-023')
  await expect(p.locator('.primary-pane')).not.toContainText('对价已付清')
  await p.locator('.add').click()
  await p.locator('textarea').fill(query)
  await exact(p, 'AI 核对').click()
  await expect(p.locator('.notice-link')).toHaveCount(2)
  await expect(p.locator('.notice-lookup')).not.toContainText('2025-079')
  await p.locator('textarea').fill('赛力斯 2025-079')
  await exact(p, 'AI 核对').click()
  await expect(p.locator('.notice-lookup')).toContainText('未定位到对应公告')
  await p.locator('textarea').fill('三花智控 2025-093')
  await exact(p, 'AI 核对').click()
  // The replay bound is shared across companies. A missing document must
  // not unlock later evidence until the user deliberately changes scope.
  await expect(p.locator('.notice-lookup')).toContainText('未定位到对应公告')
  await expect(p.locator('.notice-link')).toHaveCount(0)
  await expect(p.locator('.notice-lookup')).not.toContainText('2025-10-16')
  await exact(p, '切换到档案末条').click()
  await expect(p.locator('.notice-link')).toHaveCount(1)
  await expect(p.locator('.notice-link')).toContainText('2025-093')
  await p.locator('.notice-link').click()
  await expect(p.locator('.reader .metadata')).toContainText('2025-093')
  await expect(p.locator('.asof')).toContainText('2025-10-16')
})

test('回拨时点后重算同句和相似材料，主动展开其他日期后才能跨日', async ({ page: p }) => {
  await ready(p)
  await enter(p, '以上关于三花智控获得机器人大额订单的传言不属实')
  const at = p.getByLabel('核对时点')
  const body = p.getByTestId('analysis')
  await expect(body).toContainText('已收录该原话')
  await expect(exact(p, '打开已有出处')).toBeVisible()
  await at.selectOption('2025-10-15 17:01:43')
  await expect(body).not.toContainText('已收录该原话')
  await expect(exact(p, '打开已有出处')).toHaveCount(0)
  await expect(body).not.toContainText('公司公告否认')
  await expect(body).not.toContainText('2025-093')
  await expect(at.locator('option[value="2025-10-16"]')).toHaveCount(0)
  await expect(p.locator('.match-proof')).toContainText('尚未证实')
  // Opening the list reveals dates only. The old answer is still in effect.
  await at.selectOption('more')
  await expect(at.locator('option[value="2025-10-16"]')).toHaveCount(1)
  await expect(body).not.toContainText('2025-093')
  await expect(p.locator('.match-proof')).toContainText('尚未证实')
  await at.selectOption('2025-10-16')
  await expect(body).toContainText('已收录该原话')
  await expect(body).toContainText('公司已否认')
  await expect(exact(p, '打开已有出处')).toBeVisible()
  await at.selectOption('2025-10-15 17:01:43')
  await expect(body).not.toContainText('已收录该原话')
  await expect(body).not.toContainText('2025-093')
})
test('日期上限、手动放开和编辑后复查均不自动使用新披露', async ({ page: p }) => {
  await ready(p)
  await enter(p, '三花智控机器人订单属实吗？')
  const at = p.getByLabel('核对时点')
  await at.selectOption('2025-10-15 17:01:43')
  await exact(p, '修改待核实的原话').click()
  await exact(p, '接入说明').click()
  await expect(p.locator('.intake-body')).not.toContainText('2025-093')
  await expect(p.locator('.intake-body')).not.toContainText('业绩修正')
  await p.locator('textarea').fill('截至2025-10-16，三花智控机器人订单属实吗？')
  await exact(p, 'AI 核对').click()
  await expect(p.getByRole('alert')).toContainText('尚未使用之后的材料')
  await expect(p.locator('.match-proof')).toHaveCount(0)
  await exact(p, '切换到 2025-10-16 核对').click()
  await expect(p.locator('.match-proof')).toContainText('公司已否认')
  // A date in the submitted text must not override a later manual selection.
  await at.selectOption('2025-10-15 17:01:43')
  await expect(p.locator('.match-proof')).toContainText('尚未证实')
  await expect(p.getByTestId('analysis')).not.toContainText('2025-093')
  await at.selectOption('more')
  await at.selectOption('2025-10-18 09:54:54')
  await expect(at).toHaveValue('2025-10-18 09:54:54')
  await expect(p.locator('.match-proof')).toContainText('公司已否认')
})
test('库中没有可见摘句时不提供完整模型，不预告后续案例或公告', async ({ page: p }) => {
  await ready(p)
  await p.locator('.add').click()
  await p.locator('textarea').fill('截至2025年4月1日，三花智控机器人订单有公告吗？')
  // Other issuers have records by now. None of those is evidence for this one.
  await expect(p.getByLabel('核对模型')).toBeDisabled()
  await p.locator('textarea').fill('截至2020年1月1日，三花智控机器人订单有公告吗？')
  await expect(p.getByLabel('核对模型')).toBeDisabled()
  await expect(p.getByLabel('核对模型').locator('option[value="bge"]')).toHaveCount(0)
  await expect(p.locator('.samples')).toHaveCount(0)
  await exact(p, '接入说明').click()
  await expect(p.locator('.how')).not.toContainText('2025-093')
  await exact(p, 'AI 核对').click()
  await expect(p.getByTestId('analysis')).not.toContainText('2025-093')
  await expect(p.getByTestId('analysis')).not.toContainText('2025-10-16')
  await expect(p.getByRole('button', { name: /用 BGE 重新核对/ })).toHaveCount(0)
})
if (workerPath)
  test('回放时输入后续版本 PDF 或标题索引，核对前不显示后来的原文与标题', async ({ page: p }) => {
    await ready(p)
    await enter(p, '截至2025年10月15日17:30，三花智控的机器人订单属实吗？')
    await exact(p, '在时间线核对').click()
    await p.locator('.add').click()
    const upload = p.getByLabel('读取 PDF 或扶摇索引')
    await upload.setInputFiles({
      name: 'test.json',
      mimeType: 'application/json',
      buffer: Buffer.from(
        JSON.stringify({
          provider: 'fuyao',
          schema: 1,
          thscode: '002050.SZ',
          items: [
            {
              seq: '10001',
              url: 'https://news.10jqka.com.cn/fixture',
              date: '2025-10-16',
              title: '只有未来才出现的测试标题',
            },
          ],
        }),
      ),
    })
    await expect(p.getByRole('alert')).toContainText('当前时点没有可见的公告标题')
    await expect(p.locator('.intake-body')).not.toContainText('只有未来才出现的测试标题')
    await upload.setInputFiles({
      name: 'local.pdf',
      mimeType: 'application/pdf',
      buffer: await readFile(workerPath),
    })
    await expect(p.locator('.match')).toContainText('原件晚于当前回放时点')
    await expect(p.locator('.intake-body')).not.toContainText('2025-093')
    await expect(p.locator('.intake-body')).not.toContainText('传言不属实')
    await exact(p, '切换到原件披露时').click()
    await expect(p.locator('.reader .metadata')).toContainText('2025-093')
    await expect(p.locator('.asof')).toContainText('2025-10-16')
  })
test('本机同句只影响保存，不覆盖公开判断，也不重复写入', async ({ page: p }) => {
  await ready(p)
  const text = '听说三花智控的机器人订单传言尚未证实。'
  await enter(p, text)
  const proof = p.locator('.match-proof')
  await expect(proof).toContainText('公司已否认')
  const original = await proof.locator('blockquote').first().innerText()
  await exact(p, '保存到此事件').click()
  await expect(p.locator('.local-note')).toContainText('1 条本机线索')
  await p.reload()
  await enter(p, text)
  await expect(p.getByTestId('analysis')).toContainText('本机已收录该原话')
  await expect(p.getByTestId('analysis')).toContainText('不计入公开证据')
  await expect(exact(p, '保存到此事件')).toHaveCount(0)
  await expect(proof).toContainText('公司已否认')
  await expect(proof.locator('blockquote').first()).toHaveText(original)
  await p.getByLabel('核对时点').selectOption('2025-10-15 17:01:43')
  await expect(proof).toContainText('尚未证实')
  await expect(proof).not.toContainText('2025-093')
  await expect(exact(p, '保存到此事件')).toHaveCount(0)
  await p.keyboard.press('Escape')
  await expect(p.locator('.local-note')).toContainText('1 条本机线索')
})
