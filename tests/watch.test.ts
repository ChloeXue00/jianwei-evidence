import { describe, expect, it } from 'vitest'
import { stories } from '../src/data/stories'
import { watchSummary } from '../src/core/watch'
import type { Evidence } from '../src/core/types'
import { archive, after, evidence, order, repurchase } from './fixtures'

const [sanhua, seres, lin, guoke] = stories
const own = { ...seres, id: 'local-exhibit', own: true }
const personal: Evidence = {
  ...evidence('se4'),
  id: 'note-a',
  story: sanhua.id,
  grade: 'U',
  local: true,
  checked: false,
  kind: '传闻',
  role: 'rumor',
  published: '2025-10-29',
  family: 'note-a',
}
const question: Evidence = { ...personal, id: 'note-b', kind: '提问', role: 'context', family: 'note-b' }

describe('关注变化以主动保存的回放节点为准', () => {
  it('首次关注不给历史材料标未读，档案末条仍可看', () => {
    const r = watchSummary(sanhua, archive, undefined, after)
    expect(r).toMatchObject({ state: '未记录', stale: false, last: { at: '2025-10-27 08:37' } })
    expect(r.changes).toBeUndefined()
    expect(r.next).toBeUndefined()
    expect(r.steps).toHaveLength(10)
    expect(r.material.some((x) => x.quarantined)).toBe(false)
  })
  it.each(['bad', '2025-10-15 17:01', '2025-10-15 17:30', '2026-07-01'])(
    '无效的旧位置 %s 提示重选，不能被推算为相邻时刻',
    (mark) => {
      const r = watchSummary(sanhua, archive, mark, after)
      expect(r).toMatchObject({ state: '未记录', stale: true })
      expect(r.changes).toBeUndefined()
      expect(r.saved).toBeUndefined()
    },
  )
  it('已读只是读至末条，没有变化数', () => {
    const r = watchSummary(lin, archive, '2026-06-22', after)
    expect(r).toMatchObject({ state: '已读', latest: { status: '年报已披露' } })
    expect(r.next).toBeUndefined()
    expect(r.changes).toBeUndefined()
  })
  it('同一采访多次转载，增加两份材料，没有第二组来源', () => {
    const r = watchSummary(sanhua, archive, '2025-10-15 15:03:52', '2025-10-15 15:06:28')
    expect(r.changes).toMatchObject({
      added: 2,
      sources: 0,
      sameSource: 2,
      expiry: 0,
      statusChanged: false,
      basisChanged: false,
    })
    expect(r.next?.key).toBe('south')
  })
  it('媒体转述之后的公司原件，来源组相同仍可改变依据和状态', () => {
    const r = watchSummary(sanhua, archive, '2025-10-15 22:32', '2025-10-16')
    expect(r.changes).toMatchObject({
      added: 1,
      sources: 0,
      sameSource: 1,
      statusChanged: true,
      basisChanged: true,
      before: { status: '媒体转述否认' },
    })
    expect(r.latest?.status).toBe('公司已否认')
    expect(r.next?.key).toBe('sanhua')
  })
  it('按可见精度，尚未过日末不能纳入日期精度的文件', () => {
    const r = watchSummary(seres, archive, '2025-03-01', '2025-04-01 10:00')
    expect(r.last?.at).toBe('2025-03-01')
    expect(r.state).toBe('已读')
  })
  it('同为进展，主依据有变仍须提示', () => {
    const r = watchSummary(seres, archive, '2024-08-26', '2025-03-01')
    expect(r.changes).toMatchObject({ added: 2, sources: 2, statusChanged: false, basisChanged: true })
  })
  it('期限届满会推进阅读位置，不增加披露和来源', () => {
    const r = watchSummary(guoke, repurchase, '2025-01-02', '2025-02-05 00:00:00')
    expect(r.state).toBe('有变化')
    expect(r.changes).toMatchObject({ added: 0, sources: 0, expiry: 1, statusChanged: true })
    expect(r.latest?.status).toBe('已到期，待核实')
    expect(r.next?.type).toBe('expiry')
  })
  it('到期后再披露结果，只在日期可见时计入', () => {
    const r = watchSummary(guoke, archive, '2025-01-02', after)
    expect(r.changes).toMatchObject({ added: 1, sources: 1, expiry: 1 })
    expect(r.next?.at).toBe('2025-02-05 00:00:00')
    const afterExpiry = watchSummary(guoke, archive, '2025-02-05 00:00:00', after)
    expect(afterExpiry.changes).toMatchObject({ added: 1, sources: 1, expiry: 0 })
    expect(afterExpiry.next?.key).toBe('guo3')
  })
  it('本机断言和提问都不会改变公开事件，个人材料单列', () => {
    const r = watchSummary(
      sanhua,
      [...archive, personal, question].reverse(),
      '2025-10-15 17:01:43',
      after,
    )
    expect(r).toMatchObject({
      personalCount: 1,
      last: { at: '2025-10-27 08:37' },
      changes: { added: 5, sources: 4, sameSource: 1 },
    })
    expect(r.material).toHaveLength(order.length - 1)
    expect(r.material.some((x) => x.local || x.quarantined || x.story !== sanhua.id)).toBe(false)
  })
  it('仅有提问的个人事件不显示档案状态或伪造依据', () => {
    const r = watchSummary(own, [...archive, { ...question, story: own.id }], undefined, after)
    expect(r.steps).toHaveLength(0)
    expect(r.latest).toBeUndefined()
    expect(r.state).toBe('未记录')
  })
  it('自建事件仅对比本机非提问材料', () => {
    const notes = [
      { ...personal, story: own.id },
      { ...personal, story: own.id, id: 'note-c', family: 'note-c', published: '2025-12-01' },
      { ...question, story: own.id },
    ]
    const r = watchSummary(own, [...archive, ...notes], '2025-10-29', after)
    expect(r.steps).toHaveLength(2)
    expect(r.changes).toMatchObject({ added: 1, sources: 1 })
    expect(r.material.every((x) => x.local)).toBe(true)
  })
})
