import { describe, expect, it } from 'vitest'
import { analyze } from '../src/core/analyze'
import { ask } from '../src/core/ask'
import { resolveStory } from '../src/core/askScope'
import { compact } from '../src/core/compact'
import { decide } from '../src/core/engine'
import { quoteVector } from '../src/core/quoteVector'
import { publicSnapshot, storyAt } from '../src/core/temporal'
import { visibleKey } from '../src/core/time'
import type { Evidence, Story } from '../src/core/types'
import { stories } from '../src/data/stories'
import index from '../src/data/quote-vectors.json'
import oldIndex from '../src/data/vectors.json'
import { after, archive, deal, evidence, order, repurchase, results } from './fixtures'

const evening = '2025-10-15 22:33'
const orderText = '三花智控的机器人订单属实吗？'
const request = (at: string, text = orderText, records = archive, catalog = stories) => ({
  at,
  text,
  records,
  stories: catalog,
  story: catalog[0],
})
const snapshot = (list: Evidence[], when: string, story: Story) => {
  const rows = publicSnapshot(list, when)
  return { rows, story: storyAt(story, rows) }
}
describe('先校验披露边界，后生成可检索材料', () => {
  it.each([
    ['2025-10-15 15:03:51', []],
    ['2025-10-15 15:03:52', ['cls']],
    ['2025-10-15 15:04:58', ['cls']],
    ['2025-10-15 15:04', ['cls', 'south']],
    ['2025-10-15 22:32:58', ['cls', 'south', 'ths', 'daily', 'yicai']],
    ['2025-10-15 22:32:59', ['cls', 'south', 'ths', 'daily', 'yicai', 'tp2']],
    ['2025-10-16 23:59:58', ['cls', 'south', 'ths', 'daily', 'yicai', 'tp2']],
    ['2025-10-16', ['cls', 'south', 'ths', 'daily', 'yicai', 'tp2', 'sanhua']],
  ] as const)('按原始精度到期才可见 %s', (at, expected) => {
    const rows = publicSnapshot(order, at)
    expect(rows.map((r) => r.id)).toEqual(expected)
    expect(publicSnapshot(rows, at)).toEqual(rows)
  })
  it('早发帖晚报道按报道日纳入，采集和更新时间只做审计，私人材料和版本不明正文不参与', () => {
    const record = evidence('yi2')
    const mixed = [...order, { ...evidence('cls'), id: 'note-secret', local: true, grade: 'U' as const }]
    expect(record.occurred).toMatch(/^2025-09-29/)
    expect(publicSnapshot(mixed, '2025-10-18 09:54:53').some((r) => r.id === record.id)).toBe(false)
    const visible = publicSnapshot(mixed, record.published)
    expect(visible.at(-1)).toMatchObject({
      id: record.id,
      capturedAt: record.capturedAt,
      updatedAt: record.updatedAt,
    })
    expect(visible.some((r) => r.id === 'tp1' || r.local)).toBe(false)
    expect(publicSnapshot(mixed, '2025-02-30')).toEqual([])
    expect(publicSnapshot(mixed, '')).toEqual([])
  })
  it('媒体先行时不暴露后一天的公告号、标题和同源组，原件可见后才合并', () => {
    const { rows, story } = snapshot(order, evening, stories[0])
    expect(rows.at(-1)).toMatchObject({ id: 'tp2', family: 'media:tp2' })
    expect(rows.at(-1)?.origin).toBeUndefined()
    expect(story.comparisons).toHaveLength(0)
    const before = JSON.stringify({ rows, story, a: ask(request(evening)) })
    for (const cue of ['2025-093', 'notice093', evidence('sanhua').title])
      expect(before).not.toContain(cue)
    const next = snapshot(order, '2025-10-16', stories[0])
    expect(next.rows.find((r) => r.id === 'tp2')?.family).toBe(next.rows.at(-1)?.family)
    expect(next.story.comparisons).toHaveLength(2)
  })
  it('首次预告不引入后来的修正或亏损，第二版不引用年报终值', () => {
    const first = snapshot(results, '2026-01-30', stories[2])
    expect(first.rows[0].detail).toContain('850 万至 1,200 万元')
    expect(JSON.stringify(first)).not.toMatch(/修正|亏损|预亏|转亏|4,744|4,900|2026-0016/)
    const revised = snapshot(results, '2026-04-28', stories[2])
    expect(revised.rows.at(-1)?.replaces).toBe('lin1')
    expect(JSON.stringify(revised)).not.toMatch(/4,744|47,440|2026-0018/)
  })
  it('交割、登记和尾款按原句分别呈现，若缺少首款依据不累计', () => {
    const delivery = snapshot(deal, '2025-03-01', stories[1])
    expect(delivery.rows.at(-1)?.detail).toMatch(/80.5 亿元.*交割日.*2025年2月28日.*工商变更尚待/)
    expect(JSON.stringify(delivery)).not.toMatch(/已付清|过户|34.50|2025-045|2025-079/)
    const missing = publicSnapshot(
      deal.filter((r) => r.id !== 'se3'),
      '2025-03-01',
    )
    expect(missing.at(-1)?.detail).toContain('缺少')
    expect(missing.at(-1)?.detail).not.toContain('80.5')
    const other = {
      ...evidence('se3'),
      id: 'other',
      published: '2024-10-01',
      quote: evidence('se3').quote.replace('23亿元', '42亿元'),
      mark: '42亿元',
    }
    const stable = publicSnapshot([other, ...deal], '2025-03-01')
    expect(stable.at(-1)?.detail).toBe(delivery.rows.at(-1)?.detail)
    const transfer = snapshot(deal, '2025-04-01', stories[1])
    expect(transfer.rows.at(-1)?.detail).toContain('34.50 亿元待付')
    expect(JSON.stringify(transfer)).not.toMatch(/已付清|支付完毕本次交易的全部|2025-079/)
    const changed = deal.map((r) => (r.id === 'se5' ? { ...r, also: [] } : r))
    expect(publicSnapshot(changed, '2025-04-01').at(-1)?.detail).not.toMatch(/34.50|已付清/)
  })
  it('回购期限须有董事会日期和有效期限原句，届满不当作完成', () => {
    const at = '2025-02-05'
    const rows = publicSnapshot(repurchase, at)
    const first = rows.find((r) => r.id === 'first')
    expect(first?.detail).toContain('回购已开始')
    expect(first?.validThrough).toBe('2025-02-04')
    expect(decide(rows, at).status).toBe('已到期，待核实')
    expect(
      publicSnapshot(
        repurchase.filter((r) => r.id !== 'plan'),
        at,
      ).find((r) => r.id === 'first')?.validThrough,
    ).toBeUndefined()
    const wrong = repurchase.map((r) => (r.id === 'first' ? { ...r, validThrough: '2025-02-03' } : r))
    expect(publicSnapshot(wrong, at).find((r) => r.id === 'first')?.validThrough).toBeUndefined()
  })
})

describe('可见原句向量和历史路由', () => {
  it('每条可见原句只有逐字匹配发行人、原句、序号后才能取向量', () => {
    const material = publicSnapshot(archive, after)
    let count = 0
    for (const r of material) {
      const issuer = stories.find((s) => s.id === r.story)!.name
      for (const [i, q] of [r.quote, ...(r.also ?? [])].entries()) {
        const k = r.id + ':' + i
        const v = quoteVector(issuer, k, q)!
        expect(v).toHaveLength(512)
        expect(Math.hypot(...v)).toBeCloseTo(1, 8)
        expect(quoteVector(issuer, k, q + ' ')).toBeUndefined()
        expect(quoteVector(issuer + '甲', k, q)).toBeUndefined()
        expect(quoteVector(issuer, k + 'x', q)).toBeUndefined()
        v[0] = 900
        expect(quoteVector(issuer, k, q)![0]).not.toBe(900)
        count++
      }
    }
    expect(count).toBe(Object.keys(index.index).length)
    expect(quoteVector('三花智控', 'tp1:0', evidence('tp1').quote)).toBeUndefined()
  })
  it('缓存以截止点和可见版本分区，同一编号原句变更后不复用旧向量', () => {
    const row = evidence('cls')
    const before = compact(orderText, stories, [row], row.published)
    expect(before).toHaveLength(512)
    expect(compact(orderText, stories, [row], '2025-10-15 15:03:51')).toBeUndefined()
    const edited = { ...row, sha256: '3'.repeat(64), quote: row.quote + '（内容已更新）' }
    expect(compact(orderText, stories, [edited], row.published)).toBeUndefined()
    expect(compact(orderText, stories, archive, after)).not.toEqual(before)
    expect(compact(orderText, stories, [row], row.published)).toEqual(before)
    expect(compact(orderText, stories, [], evening)).toBeUndefined()
  })
  it('问题中更早的时点优先于当前回放，完整档案与物理截断结果一致', () => {
    const text = '截至 2025 年 10 月 15 日 17:30 三花订单证实了吗？'
    const at = '2025-10-15 17:30'
    const raw = archive.filter((r) => visibleKey(r.published) <= visibleKey(at))
    const a = ask(request('', text))
    expect(a).toMatchObject({ at, title: '尚未证实' })
    expect(a.citations.map((c) => c.id)).toContain('yicai')
    expect(a).toEqual(ask(request('', text, raw)))
    expect(compact(text, stories, archive, after)).toEqual(compact(text, stories, raw, at))
    const r = resolveStory(request(after, text), text, archive, after)
    expect('issue' in r ? r.issue : r.limit).toEqual(at)
    expect('rows' in r && r.rows.every((e) => visibleKey(e.published) <= visibleKey(at))).toBe(true)
  })
  it('不读取后来公告、跨期关键词或向量，修改后编标题、别名和关系不能改写过去', () => {
    const at = '2025-10-15 17:32:01'
    const alias = '隐含后见词'
    const raw = archive.filter((e) => visibleKey(e.published) <= visibleKey(at))
    const future = { ...evidence('sanhua'), id: 'future' } as Evidence
    const hardFail = () => {
      throw Error('未披露的值被读取')
    }
    for (const prop of ['label', 'quote', 'title', 'origin', 'also', 'detail'])
      Object.defineProperty(future, prop, { get: hardFail })
    const edited = stories.map((s) => ({
      ...s,
      description: alias,
      terms: [alias],
      question: alias,
      short: alias,
      links: [
        ...s.links,
        { basis: 'future', name: alias, code: '881199.SZ', role: alias, detail: alias },
      ],
      comparisons: [...s.comparisons, { a: 'cls', b: 'future', title: alias, analysis: alias }],
    }))
    const expected = analyze(orderText, stories, raw, undefined, '轻量模型', at)
    const expectedAnswer = ask(request(at, orderText, raw))
    expect(expected.method).toBe('轻量模型')
    const hidden = index.index['sanhua:0']
    const bytes = Object.getOwnPropertyDescriptor(hidden, 'bytes')!
    const original = Object.getOwnPropertyDescriptor(oldIndex.index, 'sanhua-order')!
    try {
      Object.defineProperty(hidden, 'bytes', { get: hardFail, configurable: true })
      Object.defineProperty(oldIndex.index, 'sanhua-order', { get: hardFail, configurable: true })
      const rows = [...raw, future, ...archive.filter((e) => visibleKey(e.published) > visibleKey(at))]
      const result = analyze(orderText, edited, rows, Array(512).fill(1), '轻量模型', at)
      expect(result).toEqual(expected)
      expect(ask(request(at, orderText, rows, edited))).toEqual(expectedAnswer)
      const before = '2025-10-15 17:32:02'
      expect(compact(orderText, edited, rows, before)).toEqual(compact(orderText, stories, raw, at))
      expect(
        analyze(alias + ' 881199.SZ 机器人订单', edited, rows, undefined, '轻量模型', at).match,
      ).toBeUndefined()
    } finally {
      Object.defineProperty(hidden, 'bytes', bytes)
      Object.defineProperty(oldIndex.index, 'sanhua-order', original)
    }
  })
  it('原始主体可路由到空档案，H股代码须等共同列示的材料出现', () => {
    const at = '2024-01-01'
    const early = analyze(orderText, stories, archive, undefined, '轻量模型', at)
    expect(early.match).toMatchObject({ name: '三花智控', short: '公开材料', links: [] })
    expect(early.nearest).toBeUndefined()
    expect(ask(request(at))).toMatchObject({ kind: 'insufficient', citations: [] })
    const hk = '02050.HK 机器人订单确认了吗？'
    expect(ask(request('2025-10-15 15:06:27', hk)).kind).toBe('clarify')
    expect(ask(request('2025-10-15 15:06:28', hk)).citations.length).toBeGreaterThan(0)
  })
  it('未公开的交易比例和独立金额不作为交易编号', () => {
    for (const q of ['赛力斯收购引望10%股权，是否已经过户？', '赛力斯支付115亿元了吗？']) {
      const early = analyze(q, stories, archive, undefined, '轻量模型', '2024-08-01')
      expect(early.match).toBeUndefined()
      expect(early.reason).not.toMatch(/115|10%/)
      expect(analyze(q, stories, archive, undefined, '轻量模型', '2024-08-26').match?.id).toBe(
        stories[1].id,
      )
    }
  })
  it('交易金额检索跟随原句，禁止把巧合同额的另一笔项目归进来', () => {
    const modified = deal.map((r) =>
      r.id === 'se2' ? { ...r, also: ['引望10%股权，交易金额为人民币92亿元'] } : r,
    )
    const route = (q: string) =>
      analyze(q, stories, modified, undefined, '轻量模型', '2024-08-26').match?.id
    expect(route('赛力斯支付115亿元了吗？')).toBeUndefined()
    expect(route('赛力斯支付92亿元了吗？')).toBe('seres-yinwang')
    expect(route('赛力斯的92亿元贷款支付了吗？')).toBeUndefined()
    expect(route('赛力斯支付92亿美元了吗？')).toBeUndefined()
  })
  it('媒体对照不能当作买家，同源不加权，一篇尚未披露时不虚构另一篇', () => {
    const q = '财联社和同花顺的机器人订单金额是几亿？这两家算独立确认吗？'
    const earlier = ask(request('2025-10-15 15:05', q))
    expect(earlier.kind).toBe('insufficient')
    expect(earlier.citations.map((c) => c.id)).toEqual(['cls'])
    const later = ask(request('2025-10-15 15:08', q))
    expect(later.kind).toBe('answer')
    expect(later.title).toContain('6.85 亿美元仅为传闻')
    expect(later.detail).toContain('只计一组')
    expect(later.citations.map((c) => c.id)).toEqual(['cls', 'ths'])
    expect(
      ask(request('2025-10-15 15:08', '财联社和同花顺报道三花智控接到丰田的机器人订单，属实吗？')).kind,
    ).toBe('clarify')
  })
})
