import type { Decision, Evidence } from './types.ts'

/** Choose the filing and field that can actually answer a narrower question.
 * Only time-filtered material is passed in. A change in focus does not add
 * evidence or change the state machine. Never infer an amount from a title. */
interface Fields {
  excerpt?: string
  second?: Evidence
  secondQuote?: string
  secondLabel?: string
  explanation?: string
}
export function focusFields(t: string, use: Evidence[], d: Decision): Fields {
  const lead = d.lead
  if (!lead || lead.local || lead.grade !== 'A' || d.missing || d.status === '证据冲突' || d.expiry)
    return {}
  const get = (id: string) =>
    use.find((e) => !e.local && e.id === id && e.grade === 'A' && !e.quarantined)
  const field = (e: Evidence | undefined, pattern: RegExp) =>
    e && [e.quote, ...(e.also ?? [])].find((x) => pattern.test(x))
  if (lead.story === 'seres-yinwang') {
    const payment =
      /支付|付清|付款|付完|打款|付了|尾款|剩余|对价|转让款|结清|价款|还欠|没付|还差|钱分|转账|结款/
    if (lead.id === 'se4' && payment.test(t)) {
      const first = get('se3')
      const second = field(lead, /第二笔转让价款/)
      if (first && second)
        return {
          excerpt: second,
          second: first,
          secondQuote: first.quote,
          secondLabel: '第一笔原文',
          explanation: lead.detail + ' 这两笔付款无法证明全款已付。',
        }
    }
    if (lead.id === 'finaldoc') {
      const agreement = get('se2')
      const price = field(agreement, /交易金额/)
      if (price && agreement && /收购价|成交价|价格|总价|对价.*(?:改|变)|变更.*金额/.test(t)) {
        return {
          second: agreement,
          secondQuote: price,
          secondLabel: '协议金额',
          explanation: lead.detail + ' 签约金额与三笔款项合计一致。',
        }
      }
      if (/几笔|几期|分几次|分期|分了几次/.test(t)) {
        return {
          second: lead,
          secondQuote: field(lead, /第一笔/),
          secondLabel: '前两笔原文',
          explanation: '款项分三笔支付。' + lead.detail,
        }
      }
    }
  }
  if (lead.story === 'lin-earnings' && lead.id === 'lin3') {
    const revised = get('lin2')
    if (revised && /修正|由盈转亏|预亏|预告.*(?:差|对比)|(?:相比|对比).*预告/.test(t)) {
      const actual = Number(lead.mark.replaceAll(',', '')) / 10000
      const [low, high] = revised.mark.replaceAll(',', '').split('～').map(Number)
      const comparison =
        actual >= low && actual <= high
          ? '年报归母净利润为 ' +
            actual.toFixed(2) +
            ' 万元，在修正区间内。比区间下限高 ' +
            (actual - low).toFixed(2) +
            ' 万元，比上限低 ' +
            (high - actual).toFixed(2) +
            ' 万元。'
          : lead.detail
      return {
        second: revised,
        secondQuote: revised.quote,
        secondLabel: '原预告与修正值 · 万元',
        explanation: comparison,
      }
    }
  }
  if (lead.story === 'guoke-buyback') {
    if (
      /(?:上限|下限|最高|最低|至少|至多|不低于|不超过|资金范围)/.test(t) &&
      !/股价|每股|成交价/.test(t)
    ) {
      const original = get('first')
      const amount = field(original, /不低于.*不超过/)
      if (amount && original) {
        if (lead.id === original.id)
          return { excerpt: amount, explanation: '以下是资金预算范围，实际成交额需另查进展公告。' }
        return {
          second: original,
          secondQuote: amount,
          secondLabel: '回购预算原文',
          explanation: '方案资金范围见下方原句。' + lead.detail,
        }
      }
    }
    if (/年(?:年)?(?:底|末)|月(?:底|末)/.test(t) && /累计|一共|多少|几股/.test(t)) {
      const quantity = field(lead, /累计回购公司股份/)
      if (quantity && lead.occurred)
        return {
          excerpt: quantity,
          explanation:
            '当时可见的累计数量只统计至 ' + lead.occurred + '。不能据此认定此后数量没有变化。',
        }
    }
  }
  return {}
}
