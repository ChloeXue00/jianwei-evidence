import { atTime, chronicle, decide, stepsFor } from './engine.ts'
import { visibleKey, wall } from './time.ts'
import { normalize, overlap } from './routing.ts'
import type { Evidence, Role, Decision } from './types.ts'

import { integrityIssue } from './integrity.ts'
import { focusFields } from './fields.ts'
import { parseCutoff } from './cutoff.ts'
export { askedTime } from './cutoff.ts'
const milestones: Array<[RegExp, Role]> = [
  [/(?:过户|登记|股权变更)(?:完成|办完|完成的|时|当天|当日|那天|的时候|后就)/, 'transfer'],
  [/(?:第一次|最初|首份|最早|初次)(?:披露的|的|发布的)?(?:预告|业绩预告|预期)/, 'forecast'],
  [/(?:修正|更正)(?:预告|公告|时|后|版本|当天|那天)/, 'correct'],
  [/(?:年报|年度报告)(?:披露|发布|公布)(?:时|当天|那天)/, 'final'],
  [/(?:计划|方案)(?:刚发布|公告时|披露时|通过时)/, 'plan'],
]
export function reviewEvidence(text: string, rows: Evidence[], chosen = '', current = '', now = wall()) {
  const material = chronicle(rows.filter((e) => !e.local || e.story.startsWith('local-')))
  const steps = stepsFor(material, now)
  const t = normalize(text)
  // An earlier version mentioned for comparison is not a request to hide
  // the annual report or the final payment being compared against it.
  const compareVersions =
    /(?:从|起初|原先|最初|最早|初版|第一版).*?(?:预告|预计|预盈).*?(?:修正|更正|预亏).*?(?:年报|最终|审计)/.test(
      t,
    ) ||
    /(?:协议|总价|总对价|签约|约定|过户|登记).{0,24}(?:最终|终期|最后|后来|再到).{0,15}(?:付|款|结清)/.test(
      t,
    ) ||
    /(?:过户|登记).*(?:何时|哪天|什么时候)才?(?:付清|结清)/.test(t) ||
    (/年报|年度报告|实绩|最终结果|最终数/.test(t) &&
      /比较|相比|对比|和|跟|与|差多少|区间|有没有超/.test(t) &&
      !/截至|当时|当天|那天|那时/.test(t)) ||
    (/过户|登记/.test(t) && /及至|后来|末笔|最终公告|结清公告|全部对价|最后一份/.test(t))
  const stage = !compareVersions && milestones.find(([re]) => re.test(t))?.[1]
  // A query can name a version rather than asking for today's outcome.
  const target = material.find(
    (e) =>
      !e.local &&
      e.grade === 'A' &&
      ((e.role === 'transfer' && /过户公告|过户.*哪一份|哪份公告.*过户/.test(t)) ||
        (e.role === 'forecast' &&
          /预盈区间|最初预计|当初预盈/.test(t) &&
          !/修正|最终|年报|相比|对比/.test(t)) ||
        (e.story === 'guoke-buyback' &&
          /首次回购|第一次回购|头一笔回购/.test(t) &&
          /首次回购/.test(e.quote))),
  )
  const milestone = compareVersions
    ? undefined
    : (target ?? (stage ? material.find((e) => e.role === stage) : undefined))
  const last = steps.at(-1)?.at
  const parsed = parseCutoff(text)
  const asked = parsed?.at
  const month = asked && /20\d\d年\d{1,2}月(?:份)?(?:对外)?(?:披露|公告|发布|公布)(?:的|中)/.test(text)
  const byMonth = month ? material.filter((e) => e.published.slice(0, 7) === asked?.slice(0, 7)) : []
  const monthHit = byMonth.length === 1 ? byMonth[0] : undefined
  const suggested = monthHit?.published || asked || current || milestone?.published || last || now
  const at = chosen || suggested
  const use = atTime(material, at)
  const eventDecision = decide(use, at)
  const find = (id: string) => use.find((x) => !x.local && x.id === id)
  const origin =
    eventDecision.status !== '证据冲突' &&
    !eventDecision.missing &&
    !!find('cls') &&
    /首发|最早|最先|发源|谁传|谁发|哪儿传|哪里传|从哪|原帖|已删帖|溯源|出处|消息源|发帖|股吧|雪球|传闻的来源|传言的来源/.test(
      t,
    )
  const trace = find('yi2')
  const forum = find('stcn')
  const decision: Decision = origin
    ? {
        status: '首发仍待核实',
        tone: 'amber',
        summary: trace
          ? '第一财经回溯到 9 月 29 日的一篇雪球帖，原帖已删。' +
            (forum
              ? '证券时报另提到 9 月下旬的东财股吧帖子，无法排定先后。'
              : '目前无法认定它是最早来源。')
          : '最早收录的材料也在转述消息，尚未取得原帖。不能把最早收录时间当作首发时间。',
        reason: '仅比较这一时点可见的来源，订单澄清不证明谁最先发帖。',
        lead: trace ?? find('cls'),
      }
    : eventDecision
  const response =
    decision.lead?.role === 'rumor' && /回应|答复|怎么说|核查|公司说|表态|求证|有消息吗/.test(t)
      ? (find('ths') ?? find('south'))
      : undefined
  const conflict = decision.status === '证据冲突' ? integrityIssue(use, at) : undefined
  const lead = conflict?.refs[0]?.row ?? response ?? decision.lead
  const deadline = /期限|有效期|到期|过期|届满|失效/.test(t) ? find('first') : undefined
  const fields = conflict
    ? {
        excerpt: conflict.refs[0]?.quote,
        second: conflict.refs[1]?.row,
        secondQuote: conflict.refs[1]?.quote,
        secondLabel: conflict.refs[1]?.label,
        explanation: conflict.summary,
      }
    : focusFields(t, use, decision)
  const second = fields.second ?? (origin ? forum : deadline?.id !== lead?.id ? deadline : undefined)
  const secondQuote =
    fields.secondQuote ??
    (second?.id === 'first' ? second.also?.find((q) => q.includes('实施期限')) : second?.quote)
  const note = chosen
    ? '已手动选择回放时点'
    : monthHit
      ? '按指定月份的披露时间'
      : asked
        ? parsed?.exclusive
          ? '按问题指定时点的前一秒'
          : '按问题中的截止时间'
        : current
          ? '沿用当前回放时点'
          : milestone
            ? target
              ? '按所问版本回放'
              : '按该阶段的披露时间'
            : '按档案末条材料'
  const relevant =
    lead &&
    [lead.quote, ...(lead.also ?? [])]
      .map((q, i) => {
        let score = overlap(text, q) + (i === 0 ? 0.12 : 0)
        const questions = [
          [/第一[笔期]|首笔/, /第一笔转让价款/],
          [/第二[笔期]|第2[笔期]/, /第二笔转让价款/],
          [/期限|有效期|到期|过期|届满|失效/, /实施期限|个月内|有效期/],
          [
            /付清|尾款|支付|付完|结清|价款|全部款|还有多少|还剩|还差|没付|没给|尚欠|转让款|还要给|打过去|打款|付了没|欠|最后一笔|第[三3][期笔]/,
            /尚需.*支付|已支付完毕|全部对价|剩余.*交易价款/,
          ],
          [/采访|致电/, /采访|致电/],
          [/多少股|股数/, /股(?:$|，)/],
          [/费用|金额|成交额|多少钱|成交了多少/, /不含交易费用/],
          [/下限|最低/, /不低于/],
          [/上限|最多/, /不超过/],
        ]
        if (questions.some(([query, match]) => query.test(t) && match.test(q))) score += 1
        return { q, score }
      })
      .sort((a, b) => b.score - a.score)[0].q
  // Preserve the direct statement. Give related fields their own place, never use
  // keyword similarity to substitute an interview detail for a denial of the order.
  const applied = decision.expiry && lead?.also?.find((q) => /实施期限|有效期/.test(q))
  const installment = /第一[笔期]|第二[笔期]|首笔|第[12][笔期]/.test(t)
    ? lead?.also?.find((q) => /第一笔|第二笔/.test(q))
    : undefined
  const excerpt =
    conflict?.refs[0]?.quote ??
    (lead?.role === 'deny' || origin
      ? lead?.quote
      : fields.excerpt || applied || installment || relevant)
  const supplement =
    lead &&
    (excerpt !== lead.quote
      ? lead.quote
      : /采访|致电/.test(t) && relevant !== excerpt
        ? relevant
        : undefined)
  return {
    lead,
    origin,
    response,
    second,
    secondQuote,
    secondLabel: fields.secondLabel,
    explanation: fields.explanation,
    excerpt,
    supplement,
    decision,
    note,
    at,
    last,
    use,
    steps,
    intraday: at.length > 10 && !chosen && !!asked && !month,
    beyond: !!last && visibleKey(at) > visibleKey(last),
    point: steps.filter((p) => visibleKey(p.at) <= visibleKey(at)).at(-1)?.at,
  }
}
