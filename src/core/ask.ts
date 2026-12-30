import { integrityIssue } from './integrity.ts'
import { verifyAnswer, type Proof } from './verifyAnswer.ts'
import { factualOnly } from './finance.ts'
import type { Evidence, Story } from './types.ts'
import { normalize } from './routing.ts'
import { publicSnapshot } from './temporal.ts'
import { decide, stepsFor } from './engine.ts'
import { parseWall, visibleKey, wall } from './time.ts'
import { documentFinding } from './askDocument.ts'
import { reviewEvidence } from './review.ts'
import { askCutoff, boundary, resolveStory } from './askScope.ts'
import { recommendations, covered, type AskSeries } from './askNext.ts'
export { askExamples, type AskSeries } from './askNext.ts'
import {
  cite,
  finding,
  gap,
  countSources,
  compoundFinding,
  orderFinding,
  dealFinding,
  earningsFinding,
  buybackFinding,
  type Finding,
} from './askFindings.ts'

export interface AskCitation {
  id: string
  quote: string
  page?: number
  source: string
  published: string
  label: string
}
export interface Answer {
  kind: 'answer' | 'insufficient' | 'clarify' | 'blocked' | 'later'
  title: string
  detail: string
  storyId: string
  at: string
  citations: AskCitation[]
  followups: string[]
  method: '轻量模型' | 'BGE' | '关键词'
  proof?: Proof
  factsOnly?: boolean
  requestedAt?: string
  intent: string
  /** Explicit date set in chat, separate from a version's inferred display date. */
  queryAt?: string
  /** Intent names only. No chat text, private records or identifiers. */
  asked?: string[]
}
export interface AskInput {
  text: string
  story: Story
  /** The page's hard upper bound. Empty means use the matched story's latest public state. */
  at: string
  stories: Story[]
  records: Evidence[]
  previous?: Answer
  vector?: number[]
}

export function followupQuestions(input: AskSeries): string[] {
  return recommendations(input, (candidate) => {
    const quick = runAsk(candidate)
    return /从.*到|各证明|分别是哪天/.test(candidate.text) ? qualify(candidate, quick) : quick
  })
}

export const objectiveQuery = (text: string) => factualOnly(text, boundary)
function qualify(input: AskInput, a: Answer, graph = true) {
  const subject = input.stories.find((s) => s.id === a.storyId)
  return subject
    ? verifyAnswer({
        subject,
        answer: a,
        text: input.text,
        records: input.records,
        vector: input.vector,
        graph,
      })
    : a
}
/** Pass graph=false only for an otherwise identical evaluation ablation. */
export function ask(raw: AskInput, graph = true): Answer {
  const clean = objectiveQuery(raw.text)
  const input = clean ? { ...raw, text: clean, vector: undefined } : raw
  const out = qualify(input, runAsk(input), graph)
  if (clean) out.factsOnly = true
  if (out.kind === 'answer' && out.storyId === input.story.id) {
    const prev = input.previous?.storyId === out.storyId ? input.previous : undefined
    out.asked = [...new Set([...(prev?.asked ?? []), ...covered(out)])]
    const turns = prev ? [{ text: '', answer: prev }] : []
    turns.push({ text: input.text, answer: out })
    out.followups = followupQuestions({ ...input, turns })
  }
  return out
}

// An isolated request for proof is a new lookup in the current archive. Bare
// time changes such as “22:32 呢” must always trigger a fresh decision.
function wantsCitation(t: string) {
  if (
    !/原文|原句|原件|原话|引文|出处|依据|来源|证据|页码|几页|哪一?页|哪一?[篇份条]|编号|支持|证明|凭什么|链接/.test(
      t,
    )
  )
    return false
  return !t
    .replace(
      /(?:这|那|刚才的|前面|上面|以上|上次|上条|上一轮|上个回答的?)?(?:[一二两三四五1-5几]句|[一二两三四五1-5几]段|[两三四五2-5几]条|第[一二三四五1-5][个句条段份步]|些|所引的|对应的|引文|引用的|全部|所有|一起|分别|都)/g,
      '',
    )
    .replace(
      /上一?条回答|上个回答|上一轮|回答里|他引用的|引文|原话|这件事|这句话|这条|把|先别看后面的|只查|就查|那就|里面|里|先|这句|这点|这个|原文|原句|原件|出处|依据|来源|证据|页码|第?几页|哪一?[页篇份条]|怎么写|写的|写着|给个|在哪儿|哪行|提到|说的|[个吧]|公告|编号|支持|证明|凭什么|链接|可靠|对应的?|上面的?|上一?条|刚才|那里|那|哪里|哪儿|有没有|在哪看?|直接|能否|核对|提供|查看|打开|具体|一下|帮我|给出|给我|发我|出自|来自|什么|文档|说法|想看|找到|到底|只看|只想|[有是找来能请下吗呢我求的看呀可与和在]/g,
      '',
    )
}
function priorEvidence(previous: Answer | undefined, rows: Evidence[], filingOnly: boolean, text = '') {
  if (!previous) return
  if (previous.intent === 'annualReason')
    return gap(
      'annualReason',
      '没有找到年报对这一原因的原句，因此无法提供年报页码。修正公告的页码不能替代年报。',
    )
  if (!previous.citations.length) return gap('citation', '上一条回答缺少可供引用的公开材料。')
  const item = text.match(/第([一二三四五1-5])([个句条段份步])/)
  const position = item
    ? '一二三四五'.indexOf(item[1]) >= 0
      ? '一二三四五'.indexOf(item[1])
      : Number(item[1]) - 1
    : -1
  const step = item?.[2] === '步' ? previous.proof?.steps[position] : undefined
  const subset =
    position === -1
      ? previous.citations
      : previous.citations.filter((c, i) =>
          item?.[2] === '步'
            ? step &&
              rows.some(
                (r) =>
                  r.id === c.id &&
                  step.key === r.id + ':' + [r.quote, ...(r.also ?? [])].indexOf(c.quote),
              )
            : i === position,
        )
  if (!subset.length)
    return gap('citation', '上一条回答没有该序号的直接引文。请展开“如何得出”，按步骤查看原句。')
  const refs = subset.map((c) => {
    const row = rows.find((r) => r.id === c.id)
    const confirmed = row && cite(row, row.number ? '公告 ' + row.number : row.kind, c.quote)
    return confirmed &&
      confirmed.page === c.page &&
      confirmed.published === c.published &&
      confirmed.source === c.source
      ? confirmed
      : undefined
  })
  if (refs.some((x) => !x)) return gap('citation', '上次使用的材料在当前时点不可用。请核对回放范围。')
  const selected = filingOnly
    ? refs.filter((x) => rows.some((row) => row.id === x?.id && row.grade === 'A'))
    : refs
  if (!selected.length) return gap('citation', '上一条回答没有公司原件支持，不能用媒体转述替代原件。')
  const pages = Array.from(new Set(selected.flatMap((ref) => (ref?.page ? [ref.page] : []))))
  const detail = pages.length
    ? '原件见第 ' + pages.join('、') + ' 页。可逐条打开对应原句。'
    : '点开出处可核对原文、披露时间和对应位置。'
  return finding('citation', '上条回答所依据的原句', detail, ...selected)
}
function answerVisible(
  t: string,
  review: ReturnType<typeof reviewEvidence>,
  previous?: Answer,
): Finding {
  const { use, at } = review
  const d = decide(use, at)
  const lead = d.lead
  if (!lead) return gap('empty', '截至这个时点，档案中没有可核对的公开材料。')
  if (d.status === '证据冲突') {
    const issue = integrityIssue(use, at)
    if (issue)
      return {
        ...finding(
          'conflict',
          d.status,
          issue.summary,
          ...issue.refs.map((r) => cite(r.row, r.label, r.quote)),
        ),
        kind: 'insufficient',
      }
  }
  if (d.missing || d.status === '证据冲突')
    return {
      ...finding('conflict', d.status, d.summary, cite(lead, '本次原句'), cite(d.affected, '相反陈述')),
      kind: 'insufficient',
    }
  if (/新闻原文|新闻报道原文|媒体报道原句/.test(t) && !use.some((row) => row.grade !== 'A'))
    return gap('news', '该时点只有公司披露，未收录对应的新闻原文。')
  const compound = compoundFinding(t, review)
  if (compound) return compound
  if (
    /(?:哪一?句|原话|原句|哪一?段|原文).*(?:公司|发行人).*(?:说|写|披露|自己|表态)|(?:公司|发行人).*(?:自己|亲自|原文).*(?:哪一?句|哪段|原话|原文)/.test(
      t,
    )
  ) {
    if (previous) return priorEvidence(previous, use, true)!
    const original = use.findLast((r) => r.grade === 'A' && !r.local)
    return original
      ? finding(
          'citation',
          '公司直接披露的原句',
          '见 ' + original.number + '，以下仅核对公告原话。',
          cite(original, '公司原句'),
        )
      : gap('citation', '当前时点没有收录公司原件。媒体报道不能代替公司原话。')
  }
  if (wantsCitation(t)) {
    const prior = priorEvidence(previous, use, /公告|原件/.test(t), t)
    if (prior) return prior
  }
  if (/(?:多少|几)(?:条|份|个|篇)?公告|公告(?:有|共有)?(?:几|多少)(?:条|份|个|篇)/.test(t)) {
    const filings = use.filter((e) => e.grade === 'A')
    if (!filings.length) return gap('filings', '目前没有收录符合所选时点的公司披露。')
    const detail =
      filings.length > 3
        ? '列出最近三份。档案只包括本次事件的收录范围。'
        : '仅统计该事件已收录的公司披露。'
    return finding(
      'filings',
      '收录 ' + filings.length + ' 份公司披露',
      detail,
      ...filings
        .slice(-3)
        .reverse()
        .map((e) => cite(e, '公告 ' + e.number)),
    )
  }
  if (
    /公告原文|公告原件|只看公告|最新公告|原始公告|正式公告|哪一?份公告/.test(t) &&
    !use.some((x) => x.grade === 'A')
  )
    return gap('citation', '这个时点尚未收录对应的公司原件。', cite(lead, '当时的材料'))
  if (
    /同源|多家媒体证实|(?:几次|多少次|几篇).{0,6}(?:确认|证实|报道)|几(个|份|条|家|组).{0,4}(证据|来源|材料|报道|媒体|出处)|(?:材料|报道|证据|来源).{0,4}(?:几[组个份家]|多少)|多少[条份家组个]?(?:材料|报道|证据|来源)|独立(?:的)?(?:证据|依据|信源|来源|确认|报道)|重复(?:报道|转发|转述|转载|计算)|算(?:两|三|四|[2-9])(?:份|条|组|个)(?:证据|来源|消息|材料)|多[家篇].*转|转载.*算|(?:一|同一)(?:个)?(?:来源|出处|消息源)|几组|算[一几多少].*条/.test(
      t,
    )
  )
    return countSources(t, use)
  const interpret: Record<
    string,
    (t: string, r: ReturnType<typeof reviewEvidence>) => Finding | undefined
  > = {
    'sanhua-order': orderFinding,
    'seres-yinwang': dealFinding,
    'lin-earnings': earningsFinding,
    'guoke-buyback': buybackFinding,
  }
  const selected = interpret[lead.story]?.(t, review)
  if (selected) return selected
  const result = finding(
    'state',
    d.status,
    review.explanation ?? d.summary,
    cite(lead, '判断依据', review.excerpt),
    cite(lead, '补充原句', review.supplement ?? review.excerpt),
    cite(review.second, '对照原句', review.secondQuote),
  )
  if (lead.kind !== '事实') result.kind = 'insufficient'
  return result
}

/**
 * Retrieval and classification use the local semantic index. Answer fields come
 * only from a fresh, publication-bounded reading of the original records.
 * A question or a previous reply is never added to that evidence set.
 */
function runAsk(input: AskInput): Answer {
  const text = input.text.trim()
  const now = wall()
  const base = input.at || now
  const last = input.previous?.storyId === input.story.id ? input.previous : undefined
  const inRange =
    last && parseWall(base) && parseWall(last.at) && visibleKey(last.at) <= visibleKey(base)
      ? last
      : undefined
  // A failed clarification is an interruption, not permission to cite an older
  // answer. Preserve the time bound even if the question itself cannot be used.
  let heldAt = inRange?.at || (parseWall(base) && input.at ? base : '')
  let heldQuery = inRange?.queryAt
  const stop = (kind: Answer['kind'], title: string, detail: string, requestedAt?: string): Answer => ({
    kind,
    title,
    detail,
    storyId: input.story.id,
    at: kind === 'later' ? base : heldAt,
    queryAt: heldQuery,
    citations: [],
    followups: [],
    method: '关键词',
    requestedAt,
    intent: 'none',
  })
  if (!text || text.length > 1000)
    return stop('clarify', '请核对输入', '一次输入一条消息或一个问题，长度不超过 1,000 字。')
  const prohibited = boundary(text)
  if (prohibited) return stop('blocked', '仅核对公开事件', prohibited)
  if (!parseWall(base) || visibleKey(base) > visibleKey(now))
    return stop('clarify', '请检查回放时点', '请使用有效的历史日期或时刻。')
  const interrupted = last?.kind === 'clarify' || last?.kind === 'later'
  const prior = inRange && inRange.kind !== 'blocked' ? inRange : undefined
  const previous =
    prior?.queryAt && parseWall(prior.queryAt) && visibleKey(prior.queryAt) < visibleKey(prior.at)
      ? { ...prior, at: prior.queryAt }
      : prior
  if (
    interrupted &&
    (wantsCitation(normalize(text)) ||
      /^(?:那|所以|然后)?(?:原来|当时|这个|这条|那个|它|他|这样|后来|再后来|之前)(?:呢|吗)?$/.test(
        normalize(text),
      ))
  )
    return stop(
      'clarify',
      '请先明确要核对的材料和时点',
      '上一问还没核对成功。请说明要查看的公司、事项或原文，不会自动沿用更早的引文。',
    )
  let when
  try {
    when = askCutoff(text, previous, input.at)
  } catch (error) {
    return stop('clarify', '请明确核对时点', error instanceof Error ? error.message : '请补充具体日期。')
  }
  if (when && visibleKey(when.at) > visibleKey(now))
    return stop('clarify', '无法核对未来时点', '请改为已经发生的日期和时刻。')
  if (when && visibleKey(when.at) > visibleKey(base))
    return stop('later', '超出当前回放范围', '要使用更晚的材料，请先切换回放时点。', when.at)
  if (when) {
    heldAt = when.at
    heldQuery = when.at
  }
  const subject = when?.subject ?? text
  let t = normalize(subject)
  const routingText = previous && wantsCitation(t) ? '上条原文' : subject
  const result = resolveStory({ ...input, previous }, routingText, input.records, base, when?.at)
  if ('issue' in result)
    return stop(
      'clarify',
      '未匹配到可核验的事件',
      result.issue + '当前仅覆盖三花订单传闻、赛力斯入股引望、林州业绩预告和国科微回购。',
    )
  const { story, method, documents, limit } = result
  const latest = !input.at && !when && limit === base
  const rows = result.rows
  const at = latest ? (stepsFor(rows, limit).at(-1)?.at ?? limit) : limit
  const finish = (data: Finding, point = at): Answer => ({
    ...data,
    storyId: story.id,
    method,
    at: point,
    queryAt: result.queryAt,
    followups: [],
  })
  if (documents) {
    if (!documents.length)
      return finish(gap('document', '该时点未收录这份公告。请核对编号、公司与披露时间。'))
    if (documents.length > 1)
      return finish({
        ...finding(
          'document',
          '有 ' + documents.length + ' 份同名公告',
          '请按公告编号或披露日期选择版本。',
          ...documents.slice(-3).map((x) => cite(x, '公告 ' + x.number)),
        ),
        kind: 'clarify',
      })
    const doc = documents[0]
    return finish(documentFinding(subject, doc, story, at))
  }
  if (!rows.length) return finish(gap('empty', '该事件在所选时点没有收录可用的公开材料。'))
  // The event date, filing date and cash settlement date can differ.
  // “办到名下那一刻” asks for the same milestone as “过户时”.
  const transferMoment =
    story.id === 'seres-yinwang' &&
    (/(?:过户|股权登记|工商变更|(?:拿到|获得|取得|收下|办妥|登记到).{0,9}(?:股份|股权|名下))(?:的|了|完成|完毕|成功|办妥|一)?(?:就|之前|以前|当日|当天|同时|同步|那天|之时|的时候|随即|立刻|即).{0,18}(?:付|打款|结清|给齐|到账|尾款|全款|交钱)/.test(
      t,
    ) ||
      /(?:过户|登记).{0,9}(?:尾款|付款|钱|价款).{0,7}(?:同步|同时|当[天日]|就|给|汇|打)/.test(t) ||
      /(?:股权登记|工商变更|股份过户|完成登记|登记|过户|记入名下).{0,10}(?:代表|意味着|等[于同]|说明|就[算能已是]|能否证明|能证明|算不算|同步|同时|当天|同一天).{0,10}(?:付|款|钱|结清|到账|买断)/.test(
        t,
      ) ||
      /(?:付清|结清|尾款|价款|付款).{0,10}(?:等同|等于|同步|同时|同一天|就是|算不算).{0,9}(?:过户|登记)/.test(
        t,
      ) ||
      /(?:股权登记|过户|登记|工商变更)(?:完|后还|那时|当时|那一刻|那天|当日|的?时候)/.test(t) ||
      /(?:到|至|在|记入|转入|转成|转为|登记|转)[^，。]{0,14}名下(?:的?那|当|时|之时|后|完|就|的?时候|这一刻)/.test(
        t,
      ) ||
      /(?:当|在|等到).{0,12}名下.{0,8}(?:款|付|欠|结清|到位|给齐|钱)/.test(t))
  if (transferMoment) t = '过户时' + t
  if (
    result.previous?.intent === 'reason' &&
    /年报|年度报告/.test(t) &&
    /也(?:是|有|这样|这么|如此)|提到|写了/.test(t)
  )
    t += '解释'
  const atRegistration =
    transferMoment &&
    !/后来|此后|至今|现在|最终公告|后来|几时才|何时才|什么时候才|之后呢|最后一份/.test(t)
  const target = atRegistration ? '过户时付款情况' : transferMoment ? '过户时 ' + subject : subject
  // A standalone time changes a bound, it does not change the speaker or
  // document named in the previous question. Re-resolve that intent, never its quote.
  if (when && /^(?:那|再|重新算)?(?:呢|吗)?$/.test(t) && result.previous) {
    const topic: Record<string, string> = {
      buyer: '特斯拉回应',
      customer: '客户是谁',
      notice: '公告编号',
      interview: '公司接受采访',
      annualReason: '年报说明的原因',
      reason: '修正原因',
      payment: '钱付完了吗',
      settlement: '是否结清',
      fees: '交易费用',
      quantity: '累计数量',
    }
    t = topic[result.previous.intent] ?? t
  }
  let review
  try {
    review = reviewEvidence(target, rows, '', '', at)
  } catch {
    return stop('clarify', '请明确核对时点', '请一次只指定一个有效截止日期及其查询事项。')
  }
  // A version question may narrow to an earlier publication. An explicit date
  // is always stronger than the inferred milestone or the last available row.
  const point =
    !when &&
    !result.queryAt &&
    review.at &&
    review.at !== review.last &&
    visibleKey(review.at) < visibleKey(at)
      ? review.at
      : at
  const scoped = reviewEvidence(target, publicSnapshot(rows, point), point, '', at)
  const reply = answerVisible(t, scoped, result.previous)
  if (story.id === 'guoke-buyback' && ['quantity', 'fees'].includes(reply.intent)) {
    // A pasted count or amount must match a visible quote, not just the topic.
    const values = [
      ...subject
        .normalize('NFKC')
        .matchAll(/(?<![\d.])(?:\d{1,3}(?:,\d{3})+|\d{7,})(?:\.\d+)?(?![\d])/g),
    ].map((m) => m[0].replaceAll(',', ''))
    const available = reply.citations
      .map((c) => c.quote.replaceAll(',', ''))
      .flatMap((q) => q.match(/\d+(?:\.\d+)?/g) ?? [])
    if (values.some((value) => !available.some((n) => Number(n) === Number(value))))
      return finish(
        gap('quantityCheck', '输入的数字与此时点已核对的回购原句不能对应。请核对单位和统计日期。'),
        point,
      )
  }
  return finish(reply, point)
}
