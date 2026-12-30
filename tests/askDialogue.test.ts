import { describe, expect, it } from 'vitest'
import { ask, followupQuestions, type Answer } from '../src/core/ask'
import { pageFor } from '../src/core/data'
import { atTime } from '../src/core/engine'
import { visibleKey } from '../src/core/time'
import { stories } from '../src/data/stories'
import { archive, evidence } from './fixtures'

// Exercise the public dialogue API like the event view. After an unsupported
// question do not silently reuse a more recent reply's citation or time.
function conversation(index: number, at = '') {
  const turns: { text: string; answer: Answer }[] = []
  const askText = (text: string) => {
    const last = turns.at(-1)?.answer
    const valid = turns.findLast(
      (t) => t.answer.kind === 'answer' || t.answer.kind === 'insufficient',
    )?.answer
    const story = stories.find((s) => s.id === valid?.storyId) ?? stories[index]
    const previous = last && ['clarify', 'later'].includes(last.kind) ? last : valid
    const input = { text, story, stories, at, records: archive, previous }
    const answer = ask(input)
    if (answer.kind === 'answer') expect(answer.citations.length, text).toBeGreaterThan(0)
    if (at && answer.at) expect(visibleKey(answer.at) <= visibleKey(at)).toBe(true)
    for (const ref of answer.citations) {
      const row = evidence(ref.id)
      expect(row.story, text).toBe(answer.storyId)
      expect(visibleKey(row.published) <= visibleKey(answer.at)).toBe(true)
      expect([row.quote, ...(row.also ?? [])]).toContain(ref.quote)
      expect(ref.page).toBe(pageFor(row, ref.quote))
    }
    if (answer.queryAt && !['clarify', 'later'].includes(answer.kind)) {
      const trimmed = ask({ ...input, records: atTime(archive, answer.at) })
      expect(trimmed, text).toEqual(answer)
    }
    turns.push({ text, answer })
    return answer
  }
  const next = () => followupQuestions({ story: stories[index], at, turns, stories, records: archive })
  return { askText, next }
}

describe('跨版本、来源和表述的连续追问', () => {
  it.each([
    '转到赛力斯名下那一刻，三笔钱都到位了吗？',
    '股份记在受让方名下的时候，钱都付齐了没？',
    '登记至赛力斯汽车名下当日，尾款是不是还欠着？',
  ])('登记时与之后结清分开 %s', (text) => {
    const { askText, next } = conversation(1)
    const money = askText(text)
    expect(money).toMatchObject({ intent: 'payment', at: '2025-04-01' })
    expect(money.citations[0].quote).toContain('34.50')
    expect(next()).not.toContain('股权过户时，钱付清了吗？')
    const later = askText('后来有没有付完？')
    expect(later.citations[0].id).toBe('finaldoc')
  })
  it.each(['转到第三方名下那天，钱给齐了吗？', '买的20%已经登记到自己名下了吗？'])(
    '对象或比例不符时不套用本次过户 %s',
    (text) => {
      const a = conversation(1).askText(text)
      expect(a.kind).toBe('clarify')
      expect(a.citations).toEqual([])
    },
  )
  it('把公司文件、被采访客户和更早时点分开查', () => {
    const { askText } = conversation(0)
    const company = askText('截至2025年10月15日22:32:12，上市公司自己发过否认文件吗？')
    expect(company.kind).toBe('insufficient')
    expect(company.detail).toContain('原件')
    const buyer = askText('记者向客户求证，客户原话怎么说？')
    expect(buyer.citations.map((c) => c.id)).toEqual(['yicai'])
    for (const prompt of ['再提前到同一天16:58呢？', '原句在哪？']) {
      const reply = askText(prompt)
      expect(reply).toMatchObject({ at: '2025-10-15 16:58', kind: 'insufficient', citations: [] })
      expect(JSON.stringify(reply)).not.toContain('对外传播')
    }
  })
  it('无效时点之后请求原句不回捞更早一轮的采访', () => {
    const { askText } = conversation(0)
    expect(askText('截至2025年10月15日17:11，特斯拉怎么说？').citations[0].id).toBe('yicai')
    expect(askText('往前到同一天16:99呢？').kind).toBe('clarify')
    expect(askText('给个原文页码')).toMatchObject({ kind: 'clarify', citations: [] })
    expect(askText('截至2025年10月15日17:50，特斯拉怎么说？').citations[0].id).toBe('yicai')
  })
  it('同日日末可补全年份。指定其他月日应要求补全', () => {
    const { askText } = conversation(1)
    expect(askText('截止2025年9月30日上午十一点，第三笔打过去了吗？').citations[0].id).toBe('se5')
    const news = askText('先别看后面的，新闻原文怎么写？')
    expect(news).toMatchObject({ kind: 'insufficient', citations: [] })
    const total = askText('按9月30日日末重新算，尾款哪一页能看到？')
    expect(total.at).toBe('2025-09-30')
    expect(total.citations.map((c) => [c.id, c.page])).toEqual([['finaldoc', 63]])
    expect(askText('按9月29日日末看，尾款呢？').kind).toBe('clarify')
  })
  it('页面上限限制同一天的推进。失败后的省略问句仍受原提问上限约束', () => {
    const { askText } = conversation(0, '2025-10-15 22:33')
    askText('截至2025年10月15日 16:30 有否认吗？')
    expect(askText('同一天23:10呢？').kind).toBe('later')
    expect(askText('原句在哪？').citations).toHaveLength(0)
    const result = askText('客户怎么说？')
    expect(result.at).toBe('2025-10-15 16:30')
    expect(result.citations).toEqual([])
  })
  it.each(['2026-04-28', '2026-04-29', '2026-06-22'])(
    '税率说明限定在修正公告，不能替年报表态 %s',
    (at) => {
      const { askText } = conversation(2, at)
      const why = askText('公司为何更正盈利预告？')
      expect(why.citations[0]).toMatchObject({ id: 'lin2', page: 2 })
      const annual = askText('年报里也提到了递延所得税吗？')
      expect(annual).toMatchObject({ kind: 'insufficient', citations: [] })
      expect(annual.detail).toContain(at === '2026-04-28' ? '没有可核对的年报' : '收录的年报摘句')
      const page = askText('第几页写的？')
      expect(page).toMatchObject({ kind: 'insufficient', citations: [] })
      expect(page.detail).toContain('年报页码')
    },
  )
  it('从已有页面时点向后看一天须明确切换，回到原时点只有进展公告', () => {
    const { askText } = conversation(3, '2025-02-05 00:00:00')
    expect(askText('到期算失败吗？').title).toContain('待核实')
    expect(askText('如果再多看一天，最终结果如何？')).toMatchObject({ kind: 'later', citations: [] })
    expect(askText('还是按原时间，成交额包含交易费用吗？').citations[0].id).toBe('guo2')
  })
  it('公告里的日期指向交割步骤，不能拉动查询截止时间', () => {
    const { askText } = conversation(1)
    const start = askText('截至2025年3月1日，买的10%已经登记到自己名下了吗？')
    expect(start.kind).toBe('insufficient')
    const step = askText('公告里的2月28号是什么日期？')
    expect(step.title).toContain('交割日')
    expect(step.at).toBe('2025-03-01')
    const progress = askText('现在合同款已经给到第几期了？')
    expect(progress.title).toContain('80.5')
    expect(JSON.stringify(progress)).not.toMatch(/se5|finaldoc/)
  })
  it('客户是否特斯拉要区分传闻和公告依据，其他客户不采信', () => {
    const { askText } = conversation(0)
    expect(askText('机器人订单的客户是不是特斯拉？').title).toContain('未获确认')
    expect(askText('客户是不是丰田？').citations).toHaveLength(0)
    expect(askText('那原文呢？').citations).toHaveLength(0)
  })
  it('转述不算多次确认', () => {
    const { askText } = conversation(0)
    expect(askText('公告说接受过采访吗？').citations[0].quote).toContain('采访')
    expect(askText('那几篇报道算几次公司确认？').detail).toContain('没有一次')
  })
  it('归母与扣非分开，年报原表保留负号与精确元数', () => {
    const { askText } = conversation(2)
    expect(askText('亏损数字是扣除非经常性损益后的净利润吗？').detail).toContain(
      '没有给出扣除非经常性损益后的净利润',
    )
    const yuan = askText('只看年报，归母净利润换成元是多少？')
    expect(yuan.title).toContain('-47,440,679.57 元')
    const source = askText('给个原文页码')
    expect(source.detail).toContain('第 3 页')
    expect(source.citations.map((c) => c.id)).toEqual(['lin3'])
  })
  it('“最后一天”指交易日，不能误作相对截止日期。区分成交额与费用额', () => {
    const { askText } = conversation(3)
    const shares = askText('1134182 这个量是最后一天买的，还是前面加起来的？')
    expect(shares.title).toContain('累计回购股数')
    expect(shares.citations[0].quote).toContain('累计回购')
    const fees = askText('手续费也在56719528.06里头吗？')
    expect(fees.citations[0].quote).toContain('不含交易费用')
    expect(askText('那佣金有多少？').kind).toBe('insufficient')
    expect(askText('手续费也在56719528.07里头吗？').citations).toHaveLength(0)
  })
  it('收款方与资金对应页码分别查，不能拿前一公告当最后一期公告', () => {
    const { askText } = conversation(1)
    const first = askText('收款对象是谁，直接打给引望吗？')
    expect(first.title).toContain('付给转让方')
    expect(first.citations[0].quote).toContain('受让方已向转让方')
    expect(askText('尾款也是打给华为吗？').kind).toBe('insufficient')
    const pages = askText('最后那份公告里前两期和尾款分别在哪页？')
    expect(pages.citations.map((c) => [c.id, c.page])).toEqual([
      ['finaldoc', 62],
      ['finaldoc', 63],
    ])
    const early = conversation(1, '2025-04-01').askText('最终公告里的尾款第几页？')
    expect(early).toMatchObject({ kind: 'insufficient', citations: [] })
  })
  it('换公司之后省略主语时，按照新的事件取值', () => {
    const { askText } = conversation(1)
    askText('引望一共分几笔付？')
    expect(askText('我要找的是国科微回购一共花了多少钱。').storyId).toBe('guoke-buyback')
    const answer = askText('这数字含佣金吗？')
    expect(answer.citations.map((c) => c.id)).toEqual(['guo3'])
    expect(answer.detail).toContain('没有单列佣金')
  })
})
