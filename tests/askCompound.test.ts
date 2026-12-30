import { describe, expect, it } from 'vitest'
import { ask } from '../src/core/ask'
import { compoundFinding } from '../src/core/askCompound'
import { reviewEvidence } from '../src/core/review'
import { normalize } from '../src/core/routing'
import { pageFor } from '../src/core/data'
import { atTime } from '../src/core/engine'
import { stories } from '../src/data/stories'
import type { Evidence } from '../src/core/types'
import { archive, evidence } from './fixtures'

// Read the source paragraph, not a document-level hit. A second run with all
// future items removed must return the same reply, including follow-up choices.
function check(index: number, at: string, text: string, records = archive) {
  const prompt = { story: stories[index], stories, at, text }
  const answer = ask({ ...prompt, records })
  const visible = atTime(records, at).filter((row) => !row.local && !row.quarantined)
  expect(ask({ ...prompt, records: visible }), text).toEqual(answer)
  expect(answer.storyId).toBe(prompt.story.id)
  if (answer.kind === 'answer') expect(answer.citations.length, text).toBeGreaterThan(0)
  expect(answer.citations.length).toBeLessThanOrEqual(3)
  for (const ref of answer.citations) {
    const doc = visible.find((x) => x.id === ref.id)!
    expect(doc.story).toBe(answer.storyId)
    expect([doc.quote, ...(doc.also ?? [])]).toContain(ref.quote)
    expect(ref.page).toBe(pageFor(doc, ref.quote))
  }
  return answer
}
const withChanges = (changes: Record<string, Partial<Evidence>>) =>
  archive.map((row) => ({ ...row, ...changes[row.id] }))

describe('复合提问的每个事实都有可见原句', () => {
  it('问币种并追问两家媒体能否互证，金额和核实进度各自引用', () => {
    const a = check(
      0,
      '2025-10-15 15:35',
      '同花顺和财联社两家都写了三花智控的大单，金额和币种是什么？两家算独立证实吗？',
    )
    expect(a.title).toContain('6.85 亿美元')
    expect(a.detail).toMatch(/核实.*21财经.*一组/)
    expect(a.citations.map((c) => c.id)).toEqual(['cls', 'ths'])
    expect(a.citations[1].quote).toContain('若消息不实')
  })
  it('缺少指定媒体时不拿另一则同源报道代替', () => {
    const a = check(
      0,
      '2025-10-15 15:05',
      '三花智控机器人订单金额是几亿？财联社和同花顺这两家算独立确认吗？',
    )
    expect(a.kind).toBe('insufficient')
    expect(a.citations.map((c) => c.id)).toEqual(['cls'])
    expect(a.detail).not.toContain('若不实')
  })
  it('预测须同时说出前提及局限', () => {
    const a = check(0, '2025-10-15 17:00', '三花智控机器人收入增长的券商预测，前提是什么？')
    expect(a.title).toContain('量产')
    expect(a.detail).toContain('不能证明订单')
    expect(a.citations.map((c) => c.id)).toEqual(['daily'])
  })
  it('换发帖时间后，精确到分钟的原句也随之变动', () => {
    const records = withChanges({ yi2: { also: ['9月29日10:17发帖称'], occurred: '2025-09-29 10:17' } })
    const a = check(0, '2025-10-23', '原帖已删，最早几点发的，能判断股吧和雪球哪个早吗？', records)
    expect(a.detail).toContain('10:17')
    expect(a.detail).not.toContain('16:50')
    expect(a.citations.map((c) => c.id)).toEqual(['yi2', 'yi2', 'stcn'])
  })
  it('只有媒体转述时，不能把报道时间当作原件的披露时间', () => {
    const a = check(0, '2025-10-15 22:38', '澎湃新闻说三花智控订单澄清了，有正式公告原件吗？')
    expect(a.citations.map((c) => c.id)).toEqual(['tp2'])
    expect(a.detail).toContain('未收录交易所公告')
    expect(a.title).toContain('不属实')
  })
  it('签约主体、股权比例、合同对价与生效条件要一起核对', () => {
    const a = check(1, '2024-09-01', '赛力斯买引望的总价和比例？都谁签了，签约就生效吗？')
    expect(a.title).toMatch(/10%.*115亿元/)
    expect(a.detail).toMatch(/赛力斯汽车.*华为.*引望.*附条件.*不能证明/)
    expect(a.citations.map((c) => c.quote)).toEqual([evidence('se2').quote, evidence('se2').also![0]])
    const changed = check(
      1,
      '2024-09-01',
      '交易双方签约就生效吗？总价多少？',
      withChanges({ se2: { also: ['引望10%股权，交易金额为人民币92亿元'] } }),
    )
    expect(changed.title).toContain('92亿元')
    expect(changed.title).not.toContain('115')
  })
  it('筹划公告保留尚未确定的条件，不能补入后来的金额', () => {
    const a = check(1, '2024-08-05', '引望提示性公告里交易方式和投资额当时就确定了吗？')
    expect(a.title).toContain('尚未敲定')
    expect(a.detail).toContain('最终交易文件')
    expect(a.citations.map((c) => c.id)).toEqual(['start'])
  })
  it('同一进展中的交割日期和登记状态分别定位', () => {
    const a = check(1, '2025-03-04', '引望工商登记办好了吗？交割日又是哪天？')
    expect(a.title).toContain('2025-02-28')
    expect(a.detail).toContain('不能认定')
    expect(a.citations.map((c) => c.quote)).toEqual([evidence('se4').quote, evidence('se4').also![1]])
  })
  it('申请登记凭据但只有第一期转让款，不能推断登记状态', () => {
    const a = check(1, '2024-11-30', '引望股权完成工商过户的证据有吗？')
    expect(a.kind).toBe('insufficient')
    expect(a.detail).toContain('不能代替登记凭证')
    expect(a.citations).toEqual([])
  })
  it('登记完成时问还差哪一期，金额来自对应原句，不沿用概述', () => {
    const records = withChanges({
      se5: { also: ['尚需根据《股权转让协议》的约定支付剩余第三期交易价款11.80亿元'] },
    })
    const a = check(1, '2025-04-02', '股权登记办好当时还差多少钱，是哪一期？', records)
    expect(a.detail).toContain('第三期')
    expect(a.detail).toContain('11.80')
    expect(a.detail).not.toContain('34.50')
  })
  it('结清文件的三笔总和与独立的工商日期可交叉核对', () => {
    const a = check(1, '2025-09-30', '三笔分别付了多少，过户日期是付清日吗？')
    expect(a.title).toContain('115')
    expect(a.detail).toMatch(/23.*57\.5.*34\.5.*3月31日.*不能/)
    expect(a.citations.map((c) => c.page)).toEqual([62, 63, 62])
    expect(new Set(a.citations.map((c) => c.id))).toEqual(new Set(['finaldoc']))
  })
  it('表格值与正文值可换算一致，明示每一处的计量单位', () => {
    const q = '年报摘要的表格与正文两处数据单位是不是不同，数字一致吗？'
    const a = check(2, '2026-05-01', q)
    expect(a.detail).toMatch(/-47,440,679\.57 元.*-4,744\.07 万元/)
    expect(a.citations.map((c) => c.quote)).toEqual([evidence('lin3').quote, evidence('lin3').also![0]])
    const mismatch = check(
      2,
      '2026-05-01',
      q,
      withChanges({ lin3: { also: ['净利润为-3,999.99万元'] } }),
    )
    expect(mismatch.kind).toBe('insufficient')
    expect(mismatch.detail).toContain('差异')
  })
  it('年报与修正区间比较采用元原值，而非四舍五入后的近似万元数', () => {
    const q = '年报净利润精确到分，跟修正区间比超出了吗？'
    const a = check(2, '2026-05-01', q)
    expect(a.title).toContain('-47,440,679.57 元')
    expect(a.detail).toMatch(/-4,744\.07 万元.*-4,900.*-4,500.*未超出/)
    const less = check(
      2,
      '2026-05-01',
      q,
      withChanges({
        lin3: { mark: '-49,000,000.01', quote: '归属于上市公司股东的净利润 -49,000,000.01' },
      }),
    )
    expect(less.detail).toContain('低于区间下限')
  })
  it('回复要求对照摘要正文的万元原数时，引用正文原句', () => {
    const a = check(2, '2026-06-22', '年报摘要正文与股东质询回复中，净利润万元数对得上吗？')
    expect(a.detail).toContain('-4,744.07 万元')
    expect(a.citations.map((c) => c.quote)).toEqual([evidence('lin').quote, evidence('lin3').also![0]])
    const b = check(2, '2026-06-22', '请对照质询回复、年报摘要正文和表格三处净利润数字')
    expect(b.citations).toHaveLength(3)
  })
  it('预告区间与年报审计值分开，禁止以预测填补尚未可见的原表', () => {
    const a = check(2, '2026-02-12', '最初的归母净利区间，按万元报是赚还是亏？')
    expect(a.title).toContain('盈利')
    expect(a.detail).toMatch(/850.*1,200 万元/)
    const b = check(2, '2026-04-28', '林州重机，经审计的年报归母净利润最终值是多少元？')
    expect(b).toMatchObject({ kind: 'insufficient', citations: [] })
    expect(b.detail).toContain('预计值')
  })
  it('同一文件的多个日期按事项核对，不能把第二天披露当作董事会日', () => {
    const a = check(
      3,
      '2024-02-10',
      '董事会哪天通过回购方案，已经实际买了吗？',
      withChanges({ plan: { also: ['2024年2月5日', '2024年2月4日'] } }),
    )
    expect(a.title).toContain('2024年2月4日')
    expect(a.citations[0].quote).toBe('2024年2月4日')
    expect(a.detail).toContain('不能证明已买入')
  })
  it('预算包括上下端点，起算日不采用首次成交日', () => {
    const a = check(3, '2024-06-30', '国科微，股票回购上下限含本数吗？期限从首次回购开始算多久？')
    expect(a.title).toMatch(/5,000.*10,000/)
    expect(a.detail).toMatch(/均含本数.*董事会.*12个月/)
    expect(a.citations.map((c) => c.quote)).toEqual([
      evidence('first').also![1],
      evidence('first').also![0],
    ])
  })
  it('过往进展的累计股数已包含首笔，取数限定到所问统计期', () => {
    const a = check(3, '2025-02-06', '9月末累计回购股数与首次的数量要加起来吗？')
    expect(a.citations.map((c) => c.id)).toEqual(['first', 'gko'])
    expect(a.detail).toMatch(/32,700.*1,134,182.*无需再加/)
  })
  it('费用口径、下限与最终实施状态不能相互代替', () => {
    const a = check(3, '2025-01-06', '最低金额到了就算完成吗？这笔成交额含佣金吗？')
    expect(a.detail).toMatch(/56,719,528\.06.*不含交易费用.*5,000.*不能确认/)
    expect(a.citations.map((c) => c.quote)).toEqual([evidence('guo2').quote, evidence('guo2').also![1]])
  })
  it('到期与结果披露之间不以进展额填充末次报告，终期可用后同时引用状态、数量与金额', () => {
    const prompt = '国科微，正式实施结果里累计买了多少股、成交额含费用吗？'
    const before = check(3, '2025-02-06 09:00', prompt)
    expect(before.kind).toBe('insufficient')
    expect(before.detail).toContain('已届满')
    expect(before.citations.map((c) => c.id)).toEqual(['first', 'plan'])
    expect(JSON.stringify(before)).not.toMatch(/56,719,528|guo3/)
    const after = check(3, '2025-02-06', prompt)
    expect(after.title).toContain('实施完毕')
    expect(after.detail).toMatch(/1,134,182.*56,719,528\.06.*不含/)
    expect(after.citations.map((c) => c.quote)).toEqual([
      evidence('guo3').quote,
      ...evidence('guo3').also!,
    ])
  })
})

describe('主体确认后的字段提取与缺项保护', () => {
  it.each([
    [
      0,
      '2025-10-15 15:05',
      '财联社和同花顺的机器人订单金额是几亿？这两家算独立确认吗？',
      'insufficient',
      'amount',
    ],
    [2, '2026-04-28', '经审计的年报归母净利润最终值是多少元？', 'insufficient', 'range'],
    [3, '2024-06-30', '股票回购上下限含本数吗？期限从首次回购开始算多久？', 'answer', 'budget'],
    [3, '2025-02-06 09:00', '正式实施结果里累计买了多少股、成交额含费用吗？', 'insufficient', 'outcome'],
  ] as const)('在已知事件内回答 %s，%s，%s', (index, at, text, kind, intent) => {
    const rows = atTime(
      archive.filter((row) => row.story === stories[index].id && !row.quarantined),
      at,
    )
    const review = reviewEvidence(text, rows, at, '', at)
    expect(compoundFinding(normalize(text), review)).toMatchObject({ kind, intent })
  })
  it('删除补充原句后直接标记缺项，不能从摘要填回缺失的终期成交额', () => {
    const records = withChanges({ guo3: { also: [evidence('guo3').also![0]] } })
    const a = check(3, '2025-02-06', '国科微结果公告里累计多少股，成交金额多少？', records)
    expect(a.kind).toBe('insufficient')
    expect(a.detail).toContain('缺少')
    expect(JSON.stringify(a)).not.toContain('56,719,528')
  })
})
