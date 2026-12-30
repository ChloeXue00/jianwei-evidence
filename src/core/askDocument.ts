import { normalize } from './routing.ts'
import { cite, finding, gap, type Finding } from './askCitations.ts'
import { relevantQuotes, fieldLabel, type Passage } from './passages.ts'
import type { Evidence, Story } from './types.ts'

// A filing number restricts the search to a single visible version. Never
// complete a missing field using a different filing or a user-provided amount.
export function documentFinding(text: string, doc: Evidence, story: Story, at: string): Finding {
  const t = normalize(text)
  const title = '公告 ' + doc.number
  const candidates = relevantQuotes(text, [doc], story, at, 1 + (doc.also?.length ?? 0))
  const pick = (re: RegExp) => candidates.find((p) => re.test(p.quote))
  const missing = (field: string) =>
    gap(
      'document',
      title + ' 已定位。已收录的摘录里缺少' + field + '，请打开原件核对。',
      cite(doc, '所选文件'),
    )
  const answer = (detail: string, ...parts: Passage[]) =>
    finding('document', title, detail, ...parts.map((p) => cite(doc, fieldLabel(p), p.quote)))
  if (!candidates.length) return gap('document', '未找到符合公司、公告编号和时点的原件。')
  if (doc.role === 'deny') {
    if (/采访|受访|记者|致电/.test(t)) {
      const quote = pick(/采访|受访/)
      if (!quote) return missing('采访记录')
      return answer(quote.quote + '。这句话只涉及受访情况。', quote)
    }
    if (/金额|美元|客户|采购方|特斯拉|机器人|澄清|否认|传言/.test(t)) {
      const denial = pick(/传言不属实|传闻不属实/)
      if (!denial) return missing('澄清原句')
      const anonymous = !/特斯拉|tesla|[\d,]+(?:\.\d+)?(?:亿|万)?(?:美|人民)?元/i.test(denial.quote)
      return answer(
        '“' + denial.quote + '”。' + (anonymous ? '这句没有点名客户，也没有披露金额。' : ''),
        denial,
      )
    }
  }
  if (doc.story === 'seres-yinwang') {
    const ordinal = /第([一二三四1234])(?:笔|期)|首笔|首期|尾款/.exec(t)
    if (ordinal) {
      const value = ordinal[1] ?? (ordinal[0] === '尾款' ? '三' : '一')
      const n = /\d/.test(value) ? '〇一二三四'[+value] : value
      const part = pick(new RegExp('第' + n + '(?:笔|期).{0,20}亿元'))
      if (!part) return missing('第' + n + '笔价款')
      return answer(part.quote + '。', part)
    }
    if (/交割|过户|登记|结清|付清|全额|全部对价|总价|总对价|交易金额/.test(t)) {
      const fields = [
        [/交割/, /交割日/],
        [/过户|登记/, /过户|登记/],
        [/付清|结清|全额|全部对价/, /尚需.*支付|已支付完毕本次交易的全部对价/],
        [/总价|总对价|交易金额/, /交易金额为/],
      ] as const
      const selections = fields.filter(([q]) => q.test(t)).map(([, f]) => pick(f))
      const found = selections.filter((p): p is Passage => !!p)
      if (!found.length) return missing('所问事项的原句')
      const result = answer(found.map((p) => p.quote + '。').join(''), ...found)
      if (found.length < selections.length) {
        result.kind = 'insufficient'
        result.detail += '这份摘录只覆盖部分问题，不能确认其余事项。'
      }
      return result
    }
  }
  if (doc.story === 'lin-earnings') {
    if (/原因|税率|所得税|解释|为什么/.test(t)) {
      const part = pick(/导致|由于|所得税/)
      return part ? answer(part.quote, part) : missing('原因的说明')
    }
    if (/归母|净利润|预估|预计|区间|盈亏|多少|范围/.test(t)) {
      const interval = pick(/[\d,]+\s*[~～]\s*[-−]?[\d,]+/)
      if (interval && /万元/.test(doc.location)) {
        const values = Array.from(interval.quote.matchAll(/([-−]?[\d,]+)\s*[~～]\s*([-−]?[\d,]+)/g))
        const pair = values.at(-1)!
        const revised = doc.role === 'correct'
        if (revised && values.length < 2) return missing('修正后的区间')
        const label = revised ? '修正预告' : '最初预告'
        return answer(
          label + '的归母净利润为 ' + pair[1] + ' 万至 ' + pair[2] + ' 万元。该数值是预计区间。',
          interval,
        )
      }
      const net = pick(/净利润.{0,6}[-−]?[\d,]+\.\d+/)
      if (!net) return missing('归母净利润及单位')
      const unit = /万元/.test(net.quote) ? '' : /单位.{0,3}元/.test(doc.location) ? ' 元' : ''
      if (!unit && !/万元/.test(net.quote)) return missing('表格单位')
      return answer(net.quote + unit + '。', net)
    }
  }
  if (doc.story === 'guoke-buyback') {
    const fields = [
      [/股数|买入的股|数量|多少股|几股|累计回购股/, /(?:回购.*?)[\d,]+股/],
      [/成交额|交易费|花了|成交金额|总金额|金额多少/, /不含交易费用/],
      [/期限|几个月|到期/, /实施期限/],
      [/预算|下限|上限|最低|最高/, /不低于|不超过/],
      [/完毕|完成|结束/, /实施完毕/],
    ] as const
    const wanted = fields.filter(([q]) => q.test(t)).map(([, f]) => pick(f))
    if (wanted.length) {
      const parts = wanted.filter((p): p is Passage => !!p)
      if (!parts.length) return missing('所问的回购字段')
      const partial = parts.length < wanted.length
      const result = answer(
        parts.map((p) => p.quote + '。').join('') + (partial ? '这份摘录未覆盖其余问题。' : ''),
        ...parts.slice(0, 3),
      )
      if (partial) result.kind = 'insufficient'
      return result
    }
  }
  // A plain document lookup should preserve the document title and opening
  // field. For an unsupported question, explicitly separate lookup from proof.
  if (/多少|何时|说过|是否|几时|多久|怎么|为何|谁|有没有|吗|哪天/.test(t))
    return missing('直接回答这项问题的原句')
  return finding('document', title, doc.title, cite(doc, '公告原句'))
}
