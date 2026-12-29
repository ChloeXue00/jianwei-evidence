import { describe, it, expect } from 'vitest'
import {
  atTime,
  chronicle,
  decide,
  rootGroups,
  pairsFor,
  stepsFor,
  trackChanges,
} from '../src/core/engine'
import { askedTime, reviewEvidence } from '../src/core/review'
import { parseWall, wall, addDay, visibleKey } from '../src/core/time'
import { stories } from '../src/data/stories'
import { report } from '../src/core/export'
import { order, deal, results, repurchase, evidence, after } from './fixtures'
import type { Evidence } from '../src/core/types'

describe('发生、披露、抓取和更新', () => {
  it('不让本机时区改变北京时间', () => {
    expect(wall(new Date('2025-12-31T16:00:00Z'))).toBe('2026-01-01 00:00:00')
    expect(addDay('2024-02-28')).toBe('2024-02-29')
    expect(addDay('2024-12-31')).toBe('2025-01-01')
  })
  it('保留原始粒度，只到日和分钟的材料按区间末尾纳入', () => {
    expect(visibleKey('2025-10-16')).toBe('2025-10-16 23:59:59')
    expect(visibleKey('2025-10-15 15:04')).toBe('2025-10-15 15:04:59')
    expect(visibleKey('2025-10-15 15:04:03')).toBe('2025-10-15 15:04:03')
  })
  it.each(['2025-02-29', '2025-12-31 24:00', '2024-10-03 20:99', '', null, '2024年', '20240203'])(
    '拒绝无效日期 %s',
    (s) => expect(parseWall(s)).toBe(false),
  )
  it('时间打乱和重抓都不会改变结论', () => {
    const changed = [...order]
      .reverse()
      .map((e) => ({ ...e, capturedAt: '2026-11-04T12:00:00Z', updatedAt: '2026-12-01T00:00:00Z' }))
    expect(chronicle(changed).map((e) => e.id)).toEqual(chronicle(order).map((e) => e.id))
    expect(decide(changed, after).lead?.id).toBe('sanhua')
  })
})
describe('三花智控的传播链和否认', () => {
  it.each([
    ['2025-09-29', '暂无依据'],
    ['2025-10-15 15:03:51', '暂无依据'],
    ['2025-10-15 15:03:52', '传闻待核'],
    ['2025-10-15 16:57:07', '传闻待核'],
    ['2025-10-15 17:01:43', '尚未证实'],
    ['2025-10-15 20:33', '尚未证实'],
    ['2025-10-15 22:32', '媒体转述否认'],
    ['2025-10-16 12:00', '媒体转述否认'],
    ['2025-10-16', '公司已否认'],
    ['2025-10-27 08:37', '公司已否认'],
  ])('回放至 %s 得到 %s', (t, status) => expect(decide(order, t).status).toBe(status))
  it('传播路径的二次调查不回填成历史原帖', () => {
    expect(atTime(order, '2025-10-15').find((e) => e.id === 'yi2')).toBeUndefined()
    expect(atTime(order, after).find((e) => e.id === 'tp1')).toBeUndefined()
    expect(stepsFor(order, after)).toHaveLength(10)
    expect(pairsFor(stories[0], atTime(order, '2025-10-15'))).toHaveLength(0)
    expect(pairsFor(stories[0], atTime(order, '2025-10-16'))).toHaveLength(2)
    expect(pairsFor(stories[0], atTime(order, after))).toHaveLength(3)
  })
  it('3 家媒体的同一原始采访及报道和公告分别合并计数', () => {
    const groups = rootGroups(chronicle(order))
    expect(groups).toHaveLength(7)
    expect(groups[0].map((e) => e.id)).toEqual(['cls', 'south', 'ths'])
    expect(groups.find((g) => g[0].id === 'sanhua')?.map((e) => e.id)).toEqual(['sanhua', 'tp2'])
    const repeated = Array.from({ length: 200 }, (_, i) => ({
      ...evidence('cls'),
      id: 'copy' + i,
      published: '2025-10-30',
    }))
    expect(decide([...order, ...repeated], after).lead?.id).toBe('sanhua')
  })
  it('只在关键判断或依据改变时记入变化', () => {
    expect(trackChanges(order, stepsFor(order, after)).map((e) => e.after.lead?.id)).toEqual([
      'cls',
      'yicai',
      'tp2',
      'sanhua',
    ])
  })
  it('同等证据相反且无替代关系时暂停判断', () => {
    const other: Evidence = {
      ...evidence('sanhua'),
      role: 'confirm',
      id: 'other',
      family: 'f2',
      published: '2025-10-29',
    }
    expect(decide([...order, other], after).status).toBe('证据冲突')
    expect(decide([...order, { ...other, replaces: 'sanhua' }], after).status).toBe('已确认')
  })
  it('本人标记的消息不能夺取公司原件的权限，也不能改写原件之前的历史', () => {
    const self: Evidence = {
      ...evidence('cls'),
      id: 'note-1',
      family: 'note-1',
      local: true,
      grade: 'U',
      checked: true,
      kind: '事实',
      role: 'confirm',
      published: '2025-10-15 15:33',
    }
    expect(decide([...order, self], '2025-10-15 16:00').status).toBe('传闻待核')
    expect(decide([...order, self], after).status).toBe('公司已否认')
  })
  it('按当时可见证据导出，不提前泄露后续原句', () => {
    const cut = '2025-10-15 17:01:43',
      rows = atTime(order, cut)
    const md = report(stories[0], rows, decide(rows, cut), cut)
    expect(md).toContain('尚未证实')
    expect(md).toContain(evidence('yicai').url)
    expect(md).not.toContain('2025-093')
    expect(md).not.toContain(evidence('yi2').quote)
    expect(md).not.toContain('谁更早')
  })
})
describe('进展、更正和过期', () => {
  it('过户当天没有把次日入档的公告当作已知，股权登记后仍有尾款', () => {
    expect(decide(deal, '2025-03-31').lead?.id).toBe('se4')
    expect(decide(deal, '2025-04-01').summary).toContain('34.50 亿元')
    expect(decide(deal, after).status).toBe('对价已付清')
    expect(evidence('finaldoc').number).toBe('2025-079')
    expect(evidence('finaldoc').page).toBe(63)
    expect(23 + 57.5 + 34.5).toBe(115)
  })
  it('归母净利润按相同报告期对比，保留负号和单位', () => {
    expect(decide(results, '2026-01-30').status).toBe('初次预告')
    expect(decide(results, '2026-04-28').affected?.id).toBe('lin1')
    expect(decide(results, '2026-04-28').status).toBe('预告已修正')
    expect(decide(results, '2026-04-29').affected?.id).toBe('lin2')
    expect(decide(results, after).lead?.id).toBe('lin3')
    expect((-47440679.57 / 10000).toFixed(2)).toBe('-4744.07')
  })
  it('前序材料缺失时停止跨版本判断，含间接依赖', () => {
    for (const key of ['lin1', 'lin2']) {
      const d = decide(
        results.filter((e) => e.id !== key),
        after,
      )
      expect(d.status).toBe('依据不全')
      expect(d.missing).toContain(key)
    }
    expect(
      decide(
        deal.filter((e) => e.id !== 'se3'),
        '2025-03-15',
      ).status,
    ).toBe('依据不全')
  })
  it('达到金额下限不代表完成，截止日过后失效，收到终期披露才确认', () => {
    const before = decide(repurchase, '2025-02-04 23:59:59')
    expect(before.lead?.id).toBe('guo2')
    expect(before.summary).toContain('未看到终期结果')
    expect(decide(repurchase, '2025-02-05 00:00:00').status).toBe('已到期，待核实')
    expect(decide(repurchase, '2025-02-06 08:30').status).toBe('已到期，待核实')
    expect(decide(repurchase, '2025-02-06').status).toBe('回购已完成')
    expect(
      stepsFor(repurchase, after)
        .filter((p) => p.type === 'expiry')
        .map((p) => p.at),
    ).toEqual(['2025-02-05 00:00:00'])
  })
  it('提前完成或延期，不生成过时的到期节点', () => {
    const early = { ...evidence('guo3'), published: '2025-01-31' }
    expect(stepsFor([...repurchase, early], after).find((p) => p.type === 'expiry')).toBeUndefined()
    const extended = { ...evidence('guo2'), validThrough: '2025-03-31' }
    const rows = [evidence('first'), extended]
    expect(
      stepsFor(rows, after)
        .filter((p) => p.type === 'expiry')
        .map((p) => p.at),
    ).toEqual(['2025-04-01 00:00:00'])
  })
})
describe('按问题中的时点核对', () => {
  it('只把明确的截至时间当作时点', () => {
    expect(askedTime('截至2025年10月15日17:30，是否有消息')).toBe('2025-10-15 17:30')
    expect(askedTime('截至 2025-3-4')).toBe('2025-03-04')
    expect(askedTime('2025年3月4日披露的报告')).toBeUndefined()
    expect(() => askedTime('截至2025-02-29')).toThrow()
  })
  it('优先取被问到的过户阶段和金额字段，允许再选终期节点', () => {
    const text = '赛力斯在股权过户那天就已经付清了吗？'
    const old = reviewEvidence(text, deal)
    expect(old.lead?.id).toBe('se5')
    expect(old.excerpt).toContain('尚需')
    expect(reviewEvidence(text, deal, '2025-09-30').lead?.id).toBe('finaldoc')
  })
  it('沿用当前回放点，明确日期优先，档案范围外显示边界', () => {
    expect(reviewEvidence('三花机器人订单', order, '', '2025-10-15 15:06:28').decision.status).toBe(
      '传闻待核',
    )
    expect(
      reviewEvidence('截至2025-10-15 18:00', order, '', '2025-10-15 15:06:28').decision.status,
    ).toBe('尚未证实')
    expect(reviewEvidence('截至2026-12-01', order).beyond).toBe(true)
    expect(reviewEvidence('截至2025-10-14', order).use).toHaveLength(0)
  })
})
