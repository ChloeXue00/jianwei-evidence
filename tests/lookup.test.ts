import { describe, expect, it } from 'vitest'
import { archive } from './fixtures'
import { stories } from '../src/data/stories'
import { locateDisclosure } from '../src/core/lookup'
import { atTime } from '../src/core/engine'
const original = archive.filter((r) => r.grade === 'A')
describe('公告目录识别', () => {
  it.each(original.map((e) => [e.id, e] as const))('用真实标题、编号和披露日反查 %s', (_, e) => {
    const s = stories.find((s) => s.id === e.story)!
    const text = s.code + ' ' + e.title
    const same = original.filter((r) => r.story === e.story && r.title === e.title)
    expect(locateDisclosure(text, archive)?.matches).toEqual(same)
    expect(locateDisclosure(text, archive, e.published)?.matches).toEqual([e])
    expect(locateDisclosure(e.published + ' ' + text, archive)?.matches).toEqual([e])
    expect(locateDisclosure(e.source + ' 公告编号：' + e.number, archive)?.matches).toEqual([e])
  })
  it('同名不以末版替代早版', () => {
    const q = '赛力斯《关于重大资产购买的进展公告》'
    expect(locateDisclosure(q, archive)?.matches.map((e) => e.number)).toEqual([
      '2024-123',
      '2025-023',
      '2025-079',
    ])
    const visible = atTime(archive, '2025-04-01')
    expect(locateDisclosure(q, visible)?.matches.map((e) => e.number)).toEqual(['2024-123', '2025-023'])
    expect(locateDisclosure('赛力斯 2025-079', visible)?.matches).toHaveLength(0)
  })
  it('主体、日期和编号不能混用，单独编号也不够', () => {
    expect(locateDisclosure('2025-093', archive)).toBeUndefined()
    expect(locateDisclosure('赛力斯 2025-093', archive)?.matches).toHaveLength(0)
    expect(locateDisclosure('三花智控 2025-093 这笔订单已经签了', archive)).toBeUndefined()
    expect(locateDisclosure('三花智控 2025-093', archive, '2025-10-15')?.matches).toHaveLength(0)
    expect(
      locateDisclosure('2025-10-16 002050.SZ 2025-093', archive, '2025-10-15')?.matches,
    ).toHaveLength(0)
    expect(locateDisclosure('002050.SH 关于市场不实传言的澄清公告', archive)).toBeUndefined()
  })
  it('本机自建材料不能通过编号取得公告权限', () => {
    const fake = { ...original[0], id: 'note-1', number: '2025-102', local: true }
    expect(locateDisclosure('三花智控 2025-102', [...archive, fake])?.matches).toHaveLength(0)
  })
})
