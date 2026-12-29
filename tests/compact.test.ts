import { describe, it, expect } from 'vitest'
import { stories } from '../src/data/stories'
import { compact } from '../src/core/compact'
import { analyze } from '../src/core/analyze'
import { archive } from './fixtures'
import { topics } from '../src/data/topics'
import { examples } from '../src/data/exemplars'
import { readFileSync } from 'node:fs'
const query = (s: string) => analyze(s, stories, archive, compact(s, stories), '轻量模型')
describe('首屏离线模型', () => {
  it('离线推理可重复且输出归一化', () => {
    const text = '出资购买引望的那笔钱，赛力斯付完了吗？'
    const v = compact(text, stories)!
    expect(v).toHaveLength(512)
    expect(Math.hypot(...v)).toBeCloseTo(1, 8)
    expect(v).toEqual(compact(text, stories))
  })
  it('无足够已知字符时放弃估算，不生成随机相似度', () => {
    const a = query('KKKXXVZZZQWEEE')
    expect(a.method).toBe('关键词')
    expect(a.semantic).toBeUndefined()
    expect(a.match).toBeUndefined()
  })
  it('不直接把测试集作为教学样例', () => {
    const anchors = [
      ...stories.map((s) => s.description),
      ...Object.values(topics).flatMap((g) => [...g.adjacent, ...g.inScope]),
      ...Object.values(examples).flat(),
    ]
    expect(anchors.length).toEqual(69)
    for (const name of ['eval-cases', 'challenge', 'holdout']) {
      const tests = JSON.parse(readFileSync('tools/' + name + '.json', 'utf8')) as string[][]
      expect(tests.filter(([t]) => anchors.includes(t))).toEqual([])
    }
  })
  it.each([
    ['网帖称三花刚接下美国车厂的双足仿生人关节采购合同。', 'sanhua-order'],
    ['赛力斯用来收购华为子公司的最后一笔收购款已经支付完毕。', 'seres-yinwang'],
    ['林州重机全年到底赔了多少钱？', 'lin-earnings'],
    ['国科微这次收回流通股份的额度有望超过五千万元。', 'guoke-buyback'],
  ])('规则单独漏掉的近义问题 %s', (q, s) => {
    expect(analyze(q, stories, archive).match).toBeUndefined()
    expect(query(q).match?.id).toEqual(s)
  })
  it.each([
    '三花和国内客户的机器人订单',
    '赛力斯与华为续签了软件授权协议',
    '林州重机2025年第三季度的业绩预告',
    '国科微控股股东增持后又要回购吗',
  ])('高相似不可绕过边界 %s', (q) => expect(query(q).match).toBeUndefined())
  it('自主检索不会直接生成公告权限', () => {
    expect(
      query('群里转发说，三花智控接到了特斯拉 6.85 亿美元的人形机器人订单。这单属实吗？'),
    ).toMatchObject({ kind: '传闻', role: 'rumor', method: '轻量模型' })
  })
})
