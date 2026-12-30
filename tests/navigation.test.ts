import { describe, expect, it } from 'vitest'
import { pageAddress, pageFrom, trackedRows, findRecord, type Subpage } from '../src/core/navigation'
import { isQuestion, classify } from '../src/core/analyze'
import { empty, readLedger } from '../src/core/data'
import { setCheckpoint, follow } from '../src/core/ledger'
import { missingFields, personalRows } from '../src/core/records'
import { stories } from '../src/data/stories'
import type { Evidence } from '../src/core/types'
import { archive, evidence, after } from './fixtures'

const article = 'sanhua-order'
const pending = '2025-10-15 17:01:43'
const denied = '2025-10-16'
const note: Evidence = {
  ...evidence('yicai'),
  id: 'note-1',
  local: true,
  checked: false,
  quote: '群友提到 Tesla 6.85 亿美元交易，待核对',
  source: '来源待补',
  recordedOnly: true,
  url: '',
  kind: '传闻',
  grade: 'U',
  role: 'rumor',
  family: 'note-1',
}
const question: Evidence = {
  ...note,
  id: 'note-2',
  family: 'note-2',
  quote: '提问：这单有依据吗？',
  kind: '提问',
  role: 'context',
  askedAt: pending,
}
const finalNote: Evidence = {
  ...note,
  id: 'note-3',
  family: 'note-3',
  quote: '后来保存的材料',
  source: '示例主体',
  url: 'https://example.org/',
  recordedOnly: false,
}
const mine = [note, question, finalNote]
const compare: Subpage = { view: 'compare', storyId: article, until: denied, from: pending, to: denied }
describe('页面链接和本机范围', () => {
  it.each<Subpage>([
    { view: 'records' },
    { view: 'watch' },
    compare,
    { view: 'notices', issuer: article, selected: 'sanhua', until: pending },
  ])('公开页 $view 可完整还原', (spec) => {
    expect(pageFrom(pageAddress(spec))).toEqual(spec)
  })
  it.each([
    '#view=watch&view=records',
    '#view=unknown',
    '#view=compare&s=local-abc',
    '#view=notices&t=2025-02-30',
    '#view=compare&s=sanhua-order&from=2025-10-15',
    '#view=notices&issuer=&doc=sanhua',
    '#view=compare&s=sanhua-order&from=a&to=b',
    '#view=compare&s=sanhua-order&s=seres-yinwang',
  ])('不静默改写非法链接 %s', (hash) => {
    expect(pageFrom(hash)).toEqual({ view: 'invalid' })
  })
  it('原有分享链接仍走事件页', () => expect(pageFrom('#s=sanhua-order&t=2025-10-16')).toBeNull())
  it('本机对比仅靠当前浏览器历史项恢复，复制 URL 不能读出日期或标识', () => {
    for (const storyId of ['local-priv', article]) {
      const local = { ...compare, storyId, local: true } as const
      const url = pageAddress(local)
      expect(url).toBe('#view=compare')
      expect(pageFrom(url, local)).toEqual(local)
      expect(pageFrom(url)).toEqual({ view: 'invalid' })
      expect(pageFrom(pageAddress(compare), local)).toEqual(compare)
    }
  })
  it('本机记录和关注链接不携带搜索词、正文或选中记录', () => {
    const page = pageFrom('#view=records&q=private&r=note-2')!
    expect(pageAddress(page)).toBe('#view=records')
    expect(findRecord({ ...empty, extras: mine }, question.id)).toBe(question)
  })
  it('跟踪公开档案不把本机记录和版本存疑材料混进来', () => {
    const publicOnly = trackedRows(stories[0], [...archive, ...mine])
    expect(publicOnly.length).toBeGreaterThan(1)
    expect(publicOnly.every((e) => e.story === article && !e.local && !e.quarantined)).toBe(true)
    expect(trackedRows({ ...stories[0], own: true }, [...archive, ...mine])).toEqual([note, finalNote])
  })
})
describe('我的记录', () => {
  it('按公司、证券代码、事件、原话和来源查找，兼容全角、多词、大小写', () => {
    for (const text of ['三花 ６．８５', '００２０５０ tEsLA', '机器人订单传闻 群友']) {
      const { counts, rows } = personalRows(mine, stories, text, 'all')
      expect(rows.map((x) => x.r.id)).toEqual([note.id])
      expect(counts).toEqual({ all: 1, note: 1, question: 0, missing: 1 })
    }
    expect(personalRows(mine, stories, '示例主体', 'all').rows[0].r).toEqual(finalNote)
    expect(personalRows(mine, stories, '2025-10-15 17:01:43', 'question').rows[0].r).toEqual(question)
  })
  it('提问不要求补来源，待补记录是个人线索的子集', () => {
    const all = personalRows([...archive, ...mine, { ...note, story: 'gone' }], stories, '', 'all')
    expect(all.rows.map((x) => x.r.id)).toEqual(mine.map((x) => x.id).reverse())
    expect(all.counts).toEqual({ all: 3, question: 1, note: 2, missing: 1 })
    expect(personalRows(mine, stories, '', 'missing').rows[0].r).toBe(note)
    expect(missingFields(question)).toEqual([])
    expect(missingFields(note)).toEqual(['发布主体', '披露时间', '原文链接'])
    expect(missingFields(finalNote)).toEqual([])
  })
  it('筛选结果为空、搜索不到、旧记录被删均可恢复', () => {
    expect(personalRows(mine, stories, '找不到', 'all').counts.all).toBe(0)
    expect(personalRows([question], stories, '', 'note').rows).toEqual([])
    expect(findRecord(empty, question.id)).toBeUndefined()
  })
})
describe('关注和阅读位置', () => {
  const starred = follow(empty, article, true)
  const checkpoint = setCheckpoint(starred, article, pending, archive, after)
  it('关注不自动标已读，主动保存后旧数据可无损读回', () => {
    expect(starred.marks).toBeUndefined()
    for (const value of [starred, checkpoint])
      expect(readLedger({ getItem: () => JSON.stringify(value) })).toEqual(value)
    expect(checkpoint.marks).toEqual({ [article]: pending })
  })
  it('清除位置不取消关注，取消关注同时清除位置', () => {
    const cleared = setCheckpoint(checkpoint, article, null, archive, after)
    expect(cleared).toMatchObject({ follows: [article], marks: {} })
    const afterUnfollow = follow(checkpoint, article, false)
    expect(afterUnfollow.marks).toEqual({})
    expect(() => setCheckpoint(afterUnfollow, article, pending, archive, after)).toThrow(/取消关注/)
    expect(follow(afterUnfollow, article, true).marks).toEqual({})
  })
  it('不存在、已被删除的节点及自填的中间时间不允许作为已读', () => {
    expect(() => setCheckpoint(starred, article, '2025-10-15 17:30', archive, after)).toThrow(/节点/)
    expect(() => setCheckpoint(starred, article, pending, [], after)).toThrow(/节点/)
    expect(() => setCheckpoint(starred, 'missing', pending, archive, after)).toThrow(/删除/)
  })
  it.each([null, [], { [article]: '2025-02-29' }, { unknown: pending }, { [article]: 5 }])(
    '异常阅读位置 %j 拒绝写回原记录',
    (marks) => {
      expect(() => readLedger({ getItem: () => JSON.stringify({ ...starred, marks }) })).toThrow(
        /本机数据/,
      )
    },
  )
})
describe('提问回访和私有截止', () => {
  it.each([
    '截至2025年10月15日22:31:46，三花智控特斯拉机器人订单有否认消息吗？代号松风蓝。',
    '三花的特斯拉订单是真的么？请仅用当时资料。',
    '这条传闻有依据吗？（同事委托）',
    '赛力斯入股引望，付清了吗？\n备注：第二次核对',
    '赛力斯拿到股权了吗? #备忘',
  ])('附注仍然是提问 %s', (value) => {
    expect(isQuestion(value)).toBe(true)
  })
  it.each([
    '群内转述赛力斯与华为的引望股权款或有调整，待核代号橙桥。',
    '微信群说赛力斯的引望尾款可能提前付，没核实。',
    '群友说公司否认接到了新订单。',
    '群里转发说，三花智控接到了特斯拉的人形机器人订单。这单属实吗？',
  ])('外部消息口吻仍列为传闻 %s', (value) => {
    expect(isQuestion(value)).toBe(false)
    expect(classify(value).kind).toBe('传闻')
  })
  it('网址中间的问号和另有陈述的引文不当作直接提问', () => {
    expect(isQuestion('消息见 https://example.org/notice?id=1')).toBe(false)
    expect(isQuestion('“三花有新订单吗？”他回复尚无实锤。')).toBe(false)
  })
  it('个人截止、公司和选中原件只在当前会话还原，不可从外部拼接', () => {
    const p = {
      view: 'notices',
      local: true,
      issuer: 'seres-yinwang',
      until: '2025-04-01 10:00',
      selected: 'se4',
    } as const
    const url = pageAddress(p)
    expect(url).toBe('#view=notices&range=local')
    expect(pageFrom(url, p)).toEqual(p)
    expect(pageFrom(url)).toEqual({ view: 'invalid' })
    expect(pageFrom(url + '&t=2025-10-16', p)).toEqual({ view: 'invalid' })
    expect(pageFrom(url + '&doc=se5', p)).toEqual({ view: 'invalid' })
  })
})
