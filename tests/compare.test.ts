import { describe, it, expect } from 'vitest'
import { publicSnapshot } from '../src/core/temporal'
import { compareAt, comparisonQuote } from '../src/core/compare'
import { citationLink } from '../src/core/data'
import { stepsFor, atTime, rootGroups, decide } from '../src/core/engine'
import type { Evidence } from '../src/core/types'
import { archive, order, deal, results, repurchase, evidence, after } from './fixtures'

const book = { id: 'sanhua-order' }
const first = evidence('cls').published,
  same = evidence('ths').published
const pending = evidence('yicai').published,
  media = evidence('tp2').published
const denied = evidence('sanhua').published
const expiry = '2025-02-05 00:00:00'
function compare(rows: Evidence[], until: string, from?: string, to?: string) {
  return compareAt({ id: rows[0].story }, rows, until, from, to, after)
}
describe('时点对比', () => {
  it('公开样本的全部区间均按当时可见证据重算，不按节点个数推断材料数', () => {
    let pairs = 0
    for (const rows of [order, deal, results, repurchase]) {
      const points = stepsFor(rows, after)
      for (const [i, a] of points.entries())
        for (const b of points.slice(i + 1)) {
          const { range } = compareAt({ id: rows[0].story }, archive, after, a.at, b.at, after)
          const start = publicSnapshot(rows, a.at),
            end = publicSnapshot(rows, b.at)
          expect(start.map((r) => r.id)).toEqual(atTime(rows, a.at).map((r) => r.id))
          expect(end.map((r) => r.id)).toEqual(atTime(rows, b.at).map((r) => r.id))
          expect(range?.earlier.decision).toEqual(decide(start, a.at))
          expect(range?.later.decision).toEqual(decide(end, b.at))
          expect(range?.added).toBe(end.length - start.length)
          expect(range?.newGroups).toBe(rootGroups(end).length - rootGroups(start).length)
          expect(range?.changes.filter((c) => c.type === 'filing').map((c) => c.source.id)).toEqual(
            end.slice(start.length).map((r) => r.id),
          )
          pairs++
        }
    }
    expect(pairs).toBe(81)
  })
  it('默认终点不晚于回放，起点优先最近一个判断不同的时点', () => {
    const { range, defaultEnd } = compare(order, after)
    expect(defaultEnd).toBe(evidence('jie').published)
    expect(range?.earlier.step.at).toBe(media)
    expect(range?.later.decision.lead?.id).toBe('sanhua')
    expect(compare(order, same).range?.earlier.step.at).toBe(evidence('south').published)
    expect(compare(order, '2025-10-15 20:33').range?.later.step.at).toBe(pending)
  })
  it('日期精度按日末算，提问早于当日披露时不提前显示过户或尾款', () => {
    const before = compare(deal, '2025-04-01 10:00')
    expect(before.defaultEnd).toBe('2025-03-01')
    expect(before.range?.later.decision.lead?.id).toBe('se4')
    expect(JSON.stringify(before.range)).not.toContain('se5')
    expect(compare(deal, '2025-04-01').range?.later.decision.status).toBe('过户已完成')
  })
  it('同一采访的两次转载不重复计组，也不改变判断', () => {
    const { range } = compare(order, same, first, same)
    expect(range).toMatchObject({
      added: 2,
      newGroups: 0,
      earlier: { count: 1, groups: 1 },
      later: { count: 3, groups: 1 },
    })
    expect(range?.explanation).toContain('判断未变')
    expect(range?.changes.map((c) => c.reason)).toEqual(['同源材料', '同源材料'])
  })
  it('媒体转述与公告原件算一组，后者可以更新判断', () => {
    const { range } = compare(order, denied, pending, denied)
    expect(range).toMatchObject({
      added: 2,
      newGroups: 1,
      earlier: { count: 5, groups: 3, decision: { status: '尚未证实' } },
      later: { count: 7, groups: 4, decision: { status: '公司已否认' } },
    })
    expect(range?.changes.map((c) => [c.source.id, c.reason])).toEqual([
      ['tp2', '新来源'],
      ['sanhua', '同源原件'],
    ])
    expect(compare(order, denied, media, denied).range?.newGroups).toBe(0)
  })
  it('只到期时没有新增披露，次日有终期原件才算完成', () => {
    const { range } = compare(repurchase, expiry)
    expect(range).toMatchObject({
      added: 0,
      newGroups: 0,
      later: { decision: { expiry: '2025-02-04', status: '已到期，待核实' } },
    })
    expect(range?.changes).toMatchObject([
      { type: 'expiry', reason: '期限推算', source: { id: 'first' } },
    ])
    const finish = compare(repurchase, after).range
    expect(finish?.earlier.step.at).toBe(expiry)
    expect(finish?.later.decision.status).toBe('回购已完成')
    expect(finish?.added).toBe(1)
  })
  it('预告、修正、年报各自保留，缺前序时拒绝跨版推断', () => {
    const { range } = compare(results, after, '2026-01-30', '2026-04-29')
    expect(range?.changes.map((c) => c.reason)).toEqual(['更正旧版', '替代旧版'])
    expect(range?.later.decision.affected?.id).toBe('lin2')
    const broken = compare(results.slice(1), after, '2026-04-28', '2026-04-29')
    expect(broken.range?.later.decision.status).toBe('依据不全')
    expect(broken.range?.explanation).toContain('缺少前序材料')
    expect(broken.range?.changes[0].reason).toBe('前序待核')
  })
  it('相同披露时点的两份材料合成一个节点，材料仍分别计数', () => {
    const rows = order.map((r) =>
      r.id === 'ths' ? { ...r, published: evidence('south').published } : r,
    )
    const { range } = compare(rows, same)
    expect(range).toMatchObject({ added: 2, newGroups: 0, earlier: { count: 1 }, later: { count: 3 } })
    expect(range?.changes).toHaveLength(2)
  })
  it('隔离项、提问、个人材料及其他事件均不进入公开对比', () => {
    const now = '2025-10-15 18:00'
    const outside = { ...evidence('sanhua'), id: 'outside', published: now }
    const mixed = [...archive, { ...outside, local: true }, { ...outside, kind: '提问' as const }]
    expect(compareAt(book, mixed, denied, pending, denied, after)).toEqual(
      compare(order, denied, pending, denied),
    )
    expect(compareAt(book, mixed, denied, now, denied, after).invalid).toBe(true)
    expect(compareAt(book, mixed, denied, evidence('tp1').published, denied, after).invalid).toBe(true)
  })
  it('自建事件保留本机冲突双方，排除提问及同名公开事件', () => {
    const story = { id: 'local-example', own: true }
    const a: Evidence = {
      ...evidence('sanhua'),
      id: 'a',
      story: story.id,
      local: true,
      checked: true,
      grade: 'U',
      published: first,
    }
    const b: Evidence = { ...a, id: 'b', family: 'b', role: 'confirm', published: pending }
    const { range } = compareAt(
      story,
      [a, b, { ...a, kind: '提问', id: 'q' }, { ...a, id: 'public', local: false }],
      pending,
      undefined,
      undefined,
      after,
    )
    expect(range?.later).toMatchObject({
      count: 2,
      groups: 2,
      decision: { status: '证据冲突', lead: { id: 'b' }, affected: { id: 'a' } },
    })
  })
  it('非法、倒序、缺端点或非节点区间均不退回最新结论', () => {
    for (const [from, to] of [
      [denied, pending],
      [denied, denied],
      [pending, undefined],
      [undefined, denied],
      [first, '2025-10-15 17:01'],
      ['bad', denied],
    ]) {
      const r = compare(order, denied, from, to)
      expect(r.invalid).toBe(true)
      expect(r.range).toBeUndefined()
    }
    expect(compare(order, '2025-02-30').range).toBeUndefined()
    expect(compareAt(book, order, pending, pending, denied, media).range).toBeUndefined()
  })
  it('空事件、单时点、回放早于首次披露时不显示未来证据', () => {
    expect(compareAt(book, [], after).message).toContain('没有')
    expect(compare(order.slice(0, 1), after).message).toContain('一个')
    for (const t of ['2025-10-14', first]) {
      const result = compare(order, t)
      expect(result.range).toBeUndefined()
      expect(result.recovery).toEqual([first, evidence('south').published])
    }
  })
  it('金额及期限选用原句，PDF 页码对应原件，保留原始材料', () => {
    for (const [id, key, page] of [
      ['first', '12个月内', 1],
      ['se4', '57.5亿元', 2],
      ['se5', '34.50亿元', 1],
      ['finaldoc', '已支付完毕本次交易的全部对价', 63],
    ] as const) {
      const original = evidence(id),
        saved = original.quote
      const quote = comparisonQuote(original, id === 'first')
      expect(quote.mark).toBe(key)
      expect(quote.quote).toContain(key)
      expect([saved, ...(original.also ?? [])]).toContain(quote.quote)
      expect(citationLink(original, quote.quote)).toContain('#page=' + page)
      expect(original.quote).toBe(saved)
    }
  })
})
