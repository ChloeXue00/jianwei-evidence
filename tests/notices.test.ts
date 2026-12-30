import { describe, expect, it } from 'vitest'
import { noticeDateLabel, noticeIndex } from '../src/core/notices'
import type { Evidence } from '../src/core/types'
import { visibleKey } from '../src/core/time'
import { stories } from '../src/data/stories'
import { archive, evidence } from './fixtures'

const issuer = 'seres-yinwang'
const ids = (rows: Evidence[]) => rows.map((row) => row.id)
const find = (query: string) => ids(noticeIndex(stories, archive, {}, query).results)
const originals = archive.filter((row) => row.grade === 'A')

describe('公告库 · 公开原件检索', () => {
  it('仅列出 16 份编号原件，按披露时间倒序，保留原档顺序', () => {
    const before = ids(archive)
    const { results } = noticeIndex(stories, archive)
    expect(results).toHaveLength(16)
    expect(ids(results).sort()).toEqual(ids(originals).sort())
    const dates = results.map((e) => visibleKey(e.published))
    expect(dates).toEqual([...dates].sort().reverse())
    expect(ids(archive)).toEqual(before)
  })

  it.each(originals)('$id · 证券代码与公告编号能唯一定位原件', (row) => {
    const story = stories.find((it) => it.id === row.story)!
    expect(find('证券代码：' + story.code + ' 公告编号：' + row.number)).toEqual([row.id])
    expect(find(story.name + ' ' + row.title + ' ' + row.number)).toEqual([row.id])
  })

  it('支持全角字符、简称和同公司股票代码，保留交易所后缀和前导零', () => {
    expect(find('００２０５０．ｓｚ 公告编号：２０２５—０９３')).toEqual(['sanhua'])
    expect(find('02050.HK 澄清')).toEqual(['sanhua'])
    expect(find('002050.SH')).toEqual([])
    expect(find('林州重机2026-0002')).toEqual(['lin1'])
    expect(find('2026-002')).toEqual([])
    expect(find('300672 关于回购公司股份的进展公告')).toEqual(['guo2', 'gko'])
    expect(find('《股东质询建议函》')).toEqual(['lin'])
    expect(find('公告编号：')).toEqual([])
  })

  it('不从人物关系、隔离数据、私有记录、未核实条目、未知发行人生成公告', () => {
    expect(find('TSLA')).toEqual([])
    const defects: Partial<Evidence>[] = [
      { quarantined: true },
      { local: true },
      { recordedOnly: true },
      { grade: 'B' },
      { published: '2025-02-29' },
      { story: 'not-present' },
      { number: '' },
      { kind: '传闻' },
    ]
    const rows = defects.map((patch, n) => ({ ...evidence('se4'), id: 'fake' + n, ...patch }))
    const result = noticeIndex(stories, rows, { selected: 'fake1' })
    expect(result.results).toEqual([])
    expect(result.chosen).toBeUndefined()
    expect(result.issue).toBeTruthy()
  })
})

describe('公告库 · 同名、签署和披露的边界', () => {
  it('三份同名公告不默认合并，按编号查找后仍能切换到同范围内的版本', () => {
    expect(find('601127.SH 关于重大资产购买的进展公告')).toEqual(['finaldoc', 'se4', 'se3'])
    const { results, chosen, versions } = noticeIndex(
      stories,
      archive,
      { issuer, until: '2025-04-01 10:00', selected: 'se4' },
      '2025-023',
    )
    expect(ids(results)).toEqual(['se4'])
    expect(chosen?.page).toBe(2)
    expect(ids(versions(chosen!))).toEqual(['se4', 'se3'])
  })

  it('不把落款日当作披露日，报告期间和统计日期另列', () => {
    expect(noticeDateLabel(evidence('sanhua'))).toBe('公告落款')
    expect(noticeDateLabel(evidence('lin1'))).toBe('报告期间')
    expect(noticeDateLabel(evidence('se4'))).toBe('交割日')
    expect(noticeDateLabel(evidence('guo2'))).toBe('统计截至')
    const { results } = noticeIndex(stories, archive, { issuer: 'sanhua-order', until: '2025-10-15' })
    expect(results).toHaveLength(0)
  })

  it.each([
    ['2025-02-28', false],
    ['2025-03-01 23:59:58', false],
    ['2025-03-01 23:59:59', true],
    ['2025-03-01 23:59', true],
    ['2025-03-01', true],
  ] as const)('日期粒度公告按日末纳入 · %s', (until, included) => {
    const { chosen, results, issue } = noticeIndex(stories, archive, { issuer, until, selected: 'se4' })
    expect(!!chosen).toBe(included)
    expect(ids(results).includes('se4')).toBe(included)
    expect(!!issue).toBe(!included)
  })

  it('精确到秒的披露不能提前一秒出现', () => {
    const published = '2025-03-01 10:02:03'
    const rows = [{ ...evidence('se4'), published }]
    expect(noticeIndex(stories, rows, { until: '2025-03-01 10:02:02' }).results).toEqual([])
    expect(noticeIndex(stories, rows, { until: published }).results).toEqual(rows)
  })

  it.each([
    { until: '' },
    { until: '2025-02-30' },
    { until: '2025-03-01 24:01' },
    { issuer: '' },
    { issuer: 'wrong' },
  ])('异常范围不回退为最新档案 · %o', (filter) => {
    const { results, chosen, issue, versions } = noticeIndex(stories, archive, {
      ...filter,
      selected: 'se4',
    })
    expect(results).toHaveLength(0)
    expect(chosen).toBeUndefined()
    expect(issue).toBeTruthy()
    expect(versions(evidence('se4'))).toEqual([])
  })

  it('过期、跨公司、无效的直达参数均不打开其他公告或透露被过滤的标题', () => {
    const filtered = ['finaldoc', 'sanhua', 'unknown'].map((selected) =>
      noticeIndex(stories, archive, { issuer, until: '2025-04-01 10:00:00', selected }),
    )
    for (const item of filtered) {
      expect(item.issue).toBe('当前范围内没有指定的公告，请重新选择。')
      expect(item.chosen).toBeUndefined()
      expect(ids(item.results)).toEqual(['se4', 'se3', 'se2', 'start'])
    }
  })
})
