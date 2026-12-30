import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  checkExplanation,
  explanationPlan,
  explanationModel,
  explainLocally,
  localExplanationAvailable,
  proofLabels,
  type ExplanationPlan,
} from '../src/core/generatedExplanation'
import { stories } from '../src/data/stories'
import { archive, evidence } from './fixtures'
import type { Evidence } from '../src/core/types'

const replay = (s: number, at: string, keys: string[], rows = archive) =>
  explanationPlan(stories[s], rows, at, keys)
const storyKeys = ['cls:0', 'tp2:0', 'sanhua:0']
const transferKeys = ['se5:0', 'se5:1']
const paidKeys = [...transferKeys, 'finaldoc:0']
const forecastKeys = ['lin1:0', 'lin2:0', 'lin3:0']
const repurchaseKeys = ['plan:1', 'first:1', 'guo3:0']
const revised = (id: string, fields: Partial<Evidence>) =>
  archive.map((r) => (r.id === id ? { ...r, ...fields } : r))
const payment = () => replay(1, '2025-04-01', transferKeys)!
const example = (plan: ExplanationPlan, index = 0) => ({
  model: explanationModel,
  edition: [...plan.edition],
  request: structuredClone(plan.request),
  phrasing: Object.fromEntries(
    plan.clauses.map((c, i) => [
      'part' + (i + 1),
      { subject: c.subject[index], finding: c.finding[index], basis: proofLabels(plan, c) },
    ]),
  ),
})
const checkText = (plan: ExplanationPlan) => {
  const result = checkExplanation(plan, example(plan))
  if (!result.ok) throw new Error(result.reason)
  return result.lines.map((line) => line.text).join('')
}

describe('可选本机解释的公开时点和引用', () => {
  it('同源转述可解释为一组，金额只引用写明该数字的原句', () => {
    const plan = replay(0, '2025-10-15 15:06:28', ['cls:0', 'south:0', 'ths:0'])!
    expect(plan.clauses.map((c) => c.refs)).toEqual([['cls:0'], ['cls:0', 'south:0', 'ths:0']])
    expect(checkText(plan)).toContain('6.85 亿美元')
    expect(checkText(plan)).toContain('只是传闻')
    expect(checkText(plan)).toContain('一组来源')
  })
  it('公司原件未到时，澎湃只可用作转述，不泄露公告编号、来源族和后来的引文', () => {
    const at = '2025-10-15 22:32'
    const plan = replay(0, at, storyKeys.slice(0, 2))!
    expect(checkText(plan)).toContain('转述')
    expect(JSON.stringify(plan)).not.toMatch(/2025-093|notice093|sanhua:0|2025-10-16/)
    expect(replay(0, at, storyKeys)).toBeUndefined()
    expect(replay(0, '2025-10-16 23:59:58', storyKeys)).toBeUndefined()
    expect(replay(0, '2025-10-16', storyKeys)?.clauses.at(-1)?.refs).toEqual(['tp2:0', 'sanhua:0'])
    const unread = {
      ...evidence('sanhua'),
      get quote(): string {
        throw new Error('读取了后续原文')
      },
    }
    expect(replay(0, at, storyKeys.slice(0, 2), [...archive, unread])).toEqual(plan)
  })
  it('未提供官方信息不能等同于明确否认', () => {
    const plan = replay(0, '2025-10-15 17:01:43', ['cls:0', 'yicai:0'])!
    expect(checkText(plan)).toContain('不能当作否认')
    expect(plan.request.refs).not.toContain('sanhua:0')
  })
  it('过户和余款在同一份原件，自当日日末可见。终期付款另需后续原件', () => {
    expect(replay(1, '2025-04-01 10:00', transferKeys)).toBeUndefined()
    expect(checkText(payment())).toContain('34.50 亿元')
    expect(checkText(payment())).not.toContain('已付清')
    expect(replay(1, '2025-09-30 09:00', paidKeys)).toBeUndefined()
    expect(checkText(replay(1, '2025-09-30', paidKeys)!)).toContain('已付清')
    expect(replay(1, '2025-09-30', ['se5:0', 'finaldoc:0'])).toBeUndefined()
  })
  it('协议金额、过户、余款、付清逐项受证据图约束，删去中间一跳或改变股权比例停止生成', () => {
    const keys = ['se2:1', ...paidKeys]
    const plan = replay(1, '2025-09-30', keys)!
    expect(plan.request.refs).toEqual(keys)
    expect(checkText(plan)).toContain('115 亿元')
    expect(checkText(plan)).toContain('34.50 亿元')
    expect(
      replay(
        1,
        '2025-09-30',
        keys.filter((k) => k !== 'se5:1'),
      ),
    ).toBeUndefined()
    expect(
      replay(
        1,
        '2025-09-30',
        keys,
        revised('se5', { quote: evidence('se5').quote.replace('10.00%', '12.00%') }),
      ),
    ).toBeUndefined()
    const other = {
      ...evidence('se2'),
      id: 'other-deal',
      family: 'other-deal',
      number: '2024-091',
      also: ['另一公司10%股权，交易金额为人民币115亿元'],
    }
    expect(replay(1, '2025-09-30', keys, [...archive, other])).toBeUndefined()
  })
  it('修正与年报必须是同一报告期，负号与万元、元的口径各自保留', () => {
    const p = replay(2, '2026-04-29', forecastKeys)!
    expect(checkText(p)).toContain('850 ～ 1,200 万元')
    expect(checkText(p)).toContain('-4,900 ～ -4,500 万元')
    expect(checkText(p)).toContain('-47,440,679.57 元')
    expect(
      replay(2, '2026-04-29', forecastKeys, revised('lin2', { occurred: '2024 年度' })),
    ).toBeUndefined()
    expect(
      replay(2, '2026-04-29', forecastKeys, revised('lin3', { location: '单位为万元' })),
    ).toBeUndefined()
    expect(
      replay(
        2,
        '2026-04-29',
        forecastKeys,
        archive.filter((r) => r.id !== 'lin2'),
      ),
    ).toBeUndefined()
    expect(replay(2, '2026-04-29', ['lin1:0', 'lin3:0'])).toBeUndefined()
  })
  it('期限推算需要董事会日期和适用期限，不能把到期当作完成', () => {
    const partial = repurchaseKeys.slice(0, 2)
    expect(replay(3, '2025-02-04', partial)).toBeUndefined()
    const p = replay(3, '2025-02-05', partial)!
    expect(checkText(p)).toContain('仍待结果公告')
    expect(checkText(p)).toContain('2025-02-04')
    expect(replay(3, '2025-02-05', repurchaseKeys)).toBeUndefined()
    expect(checkText(replay(3, '2025-02-06', repurchaseKeys)!)).toContain('实施完毕')
    expect(replay(3, '2025-02-06', ['plan:2', 'first:1', 'guo3:0'])).toBeUndefined()
    expect(
      replay(3, '2025-02-06', repurchaseKeys, revised('first', { validThrough: '2025-02-03' })),
    ).toBeUndefined()
  })
  it('客户、受让人、余额或转述归属变化后拒绝沿用同一关系', () => {
    const replace = (id: string, from: string, to: string) =>
      revised(id, { quote: evidence(id).quote.replace(from, to) })
    expect(replay(0, '2025-10-16', storyKeys, replace('cls', '特斯拉', '另一公司'))).toBeUndefined()
    expect(
      replay(1, '2025-04-01', transferKeys, replace('se5', '赛力斯汽车', '另一受让方')),
    ).toBeUndefined()
    expect(replay(1, '2025-09-30', paidKeys, replace('finaldoc', '34.5', '31.8'))).toBeUndefined()
    expect(
      replay(0, '2025-10-16', ['cls:0', 'ths:0'], revised('ths', { origin: '来源待核' })),
    ).toBeUndefined()
    expect(replay(0, '2025-10-16', storyKeys, revised('tp2', { origin: '其他转述' }))).toBeUndefined()
  })
  it('缺依赖、公开证据冲突和同一编号重复时都不提供生成入口', () => {
    const conflict: Evidence = { ...evidence('sanhua'), id: 'opposing', role: 'confirm' }
    const ambiguous = [...archive, conflict]
    expect(replay(0, '2025-10-16', storyKeys, ambiguous)).toBeUndefined()
    expect(replay(0, '2025-10-16', storyKeys, [...archive, evidence('sanhua')])).toBeUndefined()
    expect(
      replay(1, '2025-04-01', transferKeys, revised('se5', { requires: ['unknown'] })),
    ).toBeUndefined()
  })
  it('不发送私人材料、未校验正文、越界日期、重复或跨事件引用', () => {
    const secret = {
      ...evidence('se5'),
      id: 'note-test',
      local: true,
      grade: 'U' as const,
      quote: '私人草稿',
    }
    const mixed = [...archive, secret]
    expect(replay(1, '2025-04-01', transferKeys, mixed)).toEqual(payment())
    expect(
      explanationPlan({ ...stories[1], own: true }, mixed, '2025-04-01', transferKeys),
    ).toBeUndefined()
    for (const k of ['note-test:0', 'cls:0', 'se5:0', 'se5:2', 'se5:0\n私人草稿'])
      expect(replay(1, '2025-04-01', [...transferKeys, k], mixed)).toBeUndefined()
    expect(replay(0, '2025-10-16', [...storyKeys, 'tp1:0'])).toBeUndefined()
    for (const at of ['', '2025-02-29', '2999-02-19', '2025-04-01 24:00'])
      expect(replay(1, at, transferKeys)).toBeUndefined()
  })
})

describe('本机模型返回的逐项校验', () => {
  it('每个允许的分句都能回到实际原句，响应中绝无模型拼出的 URL', () => {
    for (const index of [0, 1]) {
      const plan = payment()
      const result = checkExplanation(plan, example(plan, index))
      expect(result.ok).toBe(true)
      if (result.ok) expect(result.lines.map((l) => l.refs)).toEqual([['se5:0'], ['se5:1']])
      expect(JSON.stringify(result)).not.toContain('http')
    }
  })
  it.each([
    '日期',
    '股票',
    '意图',
    '跨时点缓存',
    '多引',
    '漏引',
    '错引',
    '改写金额',
    '漏单位',
    '反转否定',
    '额外链接',
    '交易建议',
    '模型标识',
  ])('%s 变化时整段退回原句', (variant) => {
    const p = payment()
    const x = example(p)
    switch (variant) {
      case '日期':
        x.request.at = '2025-04-01 12:00'
        break
      case '股票':
        x.request.storyId = stories[3].id
        break
      case '意图':
        x.request.intent = 'origin'
        break
      case '跨时点缓存':
        Object.assign(x, example(replay(1, '2025-09-30', paidKeys)!))
        break
      case '多引':
        x.phrasing.part2.basis = 'A+B'
        break
      case '漏引':
        delete x.phrasing.part2
        break
      case '错引':
        x.phrasing.part2.basis = 'A'
        break
      case '改写金额':
        x.phrasing.part2.finding = x.phrasing.part2.finding.replace('34.50', '35.40')
        break
      case '漏单位':
        x.phrasing.part2.finding = x.phrasing.part2.finding.replace('亿元', '')
        break
      case '反转否定':
        x.phrasing.part2.finding = x.phrasing.part2.finding.replace('待付', '已付')
        break
      case '额外链接':
        Object.assign(x.phrasing.part1, { url: 'https://example.invalid' })
        break
      case '交易建议':
        x.phrasing.part2.finding += ' 建议买入'
        break
      case '模型标识':
        x.model = 'unknown'
        break
    }
    expect(checkExplanation(p, x)).toEqual({ ok: false, reason: expect.stringContaining('保留原句') })
  })
  it('沿用同一引文编号时，材料版本、页码和署名变化会使旧解释失效', () => {
    const plan = payment()
    const prior = example(plan)
    for (const fields of [{ sha256: 'a'.repeat(64) }, { page: 10 }, { location: '另一节原文' }]) {
      const next = replay(1, '2025-04-01', transferKeys, revised('se5', fields))!
      expect(next.request).toEqual(plan.request)
      expect(checkExplanation(next, prior).ok).toBe(false)
    }
  })
  it('多条同源报道中，金额出处多指一条仍然拒绝', () => {
    const p = replay(0, '2025-10-16', ['cls:0', 'ths:0', 'yicai:0', 'tp2:0', 'sanhua:0'])!
    const x = example(p)
    x.phrasing.part1.basis = 'A+B'
    expect(checkExplanation(p, x).ok).toBe(false)
  })
})

describe('浏览器只在明确启用的本机站点发出请求', () => {
  afterEach(() => vi.unstubAllGlobals())
  function browser(hostname = '127.0.0.1', marked = true) {
    vi.stubGlobal('window', { location: { hostname, port: '4576', protocol: 'http:' } })
    vi.stubGlobal('document', {
      querySelector: () => (marked ? { getAttribute: () => explanationModel } : null),
    })
  }
  it('正式站、未启用的预览和另一个主机均为零请求', async () => {
    const request = vi.fn()
    vi.stubGlobal('fetch', request)
    for (const [host, marked] of [
      ['127.0.0.1', false],
      ['example.invalid', true],
      ['localhost', true],
    ] as const) {
      browser(host, marked)
      expect(localExplanationAvailable()).toBe(false)
      expect((await explainLocally(payment())).ok).toBe(false)
    }
    expect(request).not.toHaveBeenCalled()
  })
  it('只发送严格许可的四个字段，页面中的原句和备注不发送', async () => {
    browser()
    const plan = payment()
    const reply = example(plan)
    Object.assign(plan, { note: '私人草稿' })
    Object.assign(plan.request, { question: '本机用户原问' })
    const send = vi.fn(async (_path: string, _options: RequestInit) => Response.json(reply))
    vi.stubGlobal('fetch', send)
    expect((await explainLocally(plan)).ok).toBe(true)
    expect(send.mock.calls[0][0]).toBe('/api/explain')
    const options = send.mock.calls[0][1]
    expect(options).toMatchObject({
      method: 'POST',
      credentials: 'omit',
      referrerPolicy: 'origin',
      mode: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
    })
    expect(JSON.parse(String(options.body))).toEqual(reply.request)
  })
  it.each([422, 429, 503])('接口错误 %i 可降级且不复述未验证内容', async (status) => {
    browser()
    vi.stubGlobal('fetch', async () => new Response('未经验证的解释', { status }))
    const out = await explainLocally(payment())
    expect(out).toEqual({ ok: false, reason: expect.stringContaining('已保留') })
    expect(JSON.stringify(out)).not.toContain('未经验证')
  })
  it('本机请求超过十九秒时主动终止并保留原句', async () => {
    browser()
    vi.useFakeTimers()
    try {
      vi.stubGlobal(
        'fetch',
        (_url: string, options: RequestInit) =>
          new Promise((_resolve, reject) => {
            options.signal?.addEventListener('abort', () => reject(new Error('timeout')), { once: true })
          }),
      )
      const result = explainLocally(payment())
      await vi.advanceTimersByTimeAsync(19001)
      expect(await result).toEqual({ ok: false, reason: expect.stringContaining('超时') })
    } finally {
      vi.useRealTimers()
    }
  })
  it('网络中断和取消后都不显示旧请求', async () => {
    browser()
    vi.stubGlobal('fetch', async () => {
      throw new Error('unavailable')
    })
    expect((await explainLocally(payment())).ok).toBe(false)
    const controller = new AbortController()
    vi.stubGlobal('fetch', async () => {
      controller.abort()
      return Response.json(example(payment()))
    })
    expect((await explainLocally(payment(), controller.signal)).ok).toBe(false)
  })
})
