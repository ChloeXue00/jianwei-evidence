import { atTime, chronicle, decide, stepsFor } from './engine.ts'
import { parseWall, visibleKey, wall } from './time.ts'
import { normalize, overlap } from './routing.ts'
import type { Evidence, Role } from './types.ts'

/** Only an explicit cut-off is a query time. A report year or the transaction date is not automatically a cut-off. */
export function askedTime(text: string) {
  const m = text
    .normalize('NFKC')
    .match(
      /(?:截至|截止到?|回到|按|站在|回放到)\s*(20\d\d)[-./年]\s*(\d{1,2})[-./月]\s*(\d{1,2})日?(?:\s*(\d{1,2})[:时点](\d{1,2})?分?(?::(\d\d))?)?/,
    )
  if (!m) return
  const p = (n: string) => n.padStart(2, '0')
  const value =
    [m[1], p(m[2]), p(m[3])].join('-') +
    (m[4] ? ' ' + p(m[4]) + ':' + p(m[5] || '0') + (m[6] ? ':' + m[6] : '') : '')
  if (!parseWall(value)) throw Error('问题中的核对时间无效，请核实日期和时分。')
  return value
}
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
  const stage = milestones.find(([re]) => re.test(t))?.[1]
  const milestone = stage && material.find((e) => e.role === stage)
  const last = steps.at(-1)?.at
  const asked = askedTime(text)
  const suggested = asked || current || milestone?.published || last || now
  const at = chosen || suggested
  const use = atTime(material, at)
  const decision = decide(use, at)
  const lead = decision.lead
  const note = chosen
    ? '已手动选择回放时点'
    : asked
      ? '按问题中的截止时间'
      : current
        ? '沿用当前回放时点'
        : milestone
          ? '按该阶段的披露时间'
          : '按档案末条材料'
  const excerpt =
    lead &&
    [lead.quote, ...(lead.also ?? [])]
      .map((q, i) => {
        let score = overlap(text, q) + (i === 0 ? 0.12 : 0)
        const questions = [
          [/付清|尾款|支付|付完|结清|价款|全部款/, /尚需.*支付|已支付完毕|全部对价|剩余.*交易价款/],
          [/采访|致电/, /采访|致电/],
          [/多少股|股数/, /股(?:$|，)/],
          [/费用|金额/, /不含交易费用/],
          [/下限|最低/, /不低于/],
        ]
        if (questions.some(([query, match]) => query.test(t) && match.test(q))) score += 1
        return { q, score }
      })
      .sort((a, b) => b.score - a.score)[0].q
  return {
    lead,
    excerpt,
    decision,
    note,
    at,
    last,
    use,
    steps,
    beyond: !!last && visibleKey(at) > visibleKey(last),
    point: steps.filter((p) => visibleKey(p.at) <= visibleKey(at)).at(-1)?.at,
  }
}
