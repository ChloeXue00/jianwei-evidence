import { publicSnapshot } from './temporal.ts'
import { normalize } from './routing.ts'
import { parseWall, visibleKey, wall } from './time.ts'
import type { AskInput, Answer } from './ask.ts'
import type { Story, Role } from './types.ts'

export interface AskSeries extends Pick<AskInput, 'story' | 'at' | 'stories' | 'records'> {
  turns: { text: string; answer: Answer }[]
}

// A question can imply that something happened. Do not even offer it until the
// necessary source roles are visible; the answer still has to pass retrieval.
type Prompt = [intent: string, text: string, roles?: Role[]]
const order: Prompt[] = [
  ['amount', '公司确认过订单金额吗？', ['rumor']],
  ['amountSource', '数字最早出自哪里？', ['rumor']],
  ['groups', '多家报道算几组来源？', ['rumor']],
  ['state', '公司到底否认了什么？', ['deny']],
  ['buyer', '特斯拉如何回应？', ['pending']],
  ['origin', '最早是谁发的？', ['trace']],
  ['interview', '电话答复和接受采访有矛盾吗？', ['deny', 'rumor']],
  ['opinion', '行业观点能证实订单吗？', ['context']],
  ['history', '从传闻到公司公告，媒体的说法怎么变的？', ['rumor', 'reported-deny', 'deny']],
  ['reportedOriginal', '媒体转述和公司原件各证明什么？', ['reported-deny', 'deny']],
  ['quality', '媒体和公告哪个更可信？', ['reported-deny', 'deny']],
]
const deal: Prompt[] = [
  ['payment', '股权过户时，钱付清了吗？', ['transfer']],
  ['transfer', '交割和过户是同一天吗？', ['transfer']],
  ['agreement', '协议约定的总对价是多少？', ['update']],
  ['subtotal', '前两笔分别付了多少？', ['update']],
  ['parties', '股权受让方是谁？', ['update']],
  ['settlement', '一共分几笔付？', ['complete']],
  ['settlementPath', '从股权过户到最后付清，尾款怎么变的？', ['transfer', 'complete']],
  ['installment', '第一笔付了多少？', ['update']],
]
const earnings: Prompt[] = [
  ['revision', '预告后来怎么变了？', ['correct']],
  ['reason', '公司怎么解释修正原因？', ['correct']],
  ['range', '年报和修正区间差多少？', ['final']],
  ['response', '后续回复改了年报数值吗？', ['trace', 'final']],
  ['unit', '年报原表的元怎么换成万元？', ['final']],
  ['forecastPath', '从最初预告到修正再到年报，数字怎么变的？', ['forecast', 'correct', 'final']],
  ['forecast', '最初预告是多少？', ['forecast']],
]
const buyback: Prompt[] = [
  ['deadline', '回购到期就算完成吗？', ['update']],
  ['budget', '预算上限和下限是多少？', ['update']],
  ['quantity', '累计买了多少股？', ['update']],
  ['cumulative', '进展和终期金额能相加吗？', ['complete']],
  ['threshold', '达到下限时就能算完成吗？', ['update']],
  ['expiryPath', '从董事会通过、回购期限到结果公告，分别是哪天？', ['plan', 'update', 'complete']],
  ['first', '首次回购了多少股？', ['update']],
]
const paths: Record<string, { start: Prompt[]; path: Prompt[] }> = {
  'sanhua-order': { start: [order[0], order[2], order[5]], path: order },
  'seres-yinwang': { start: [deal[0], deal[1], deal[6]], path: deal },
  'lin-earnings': { start: [earnings[0], earnings[6], earnings[5]], path: earnings },
  'guoke-buyback': { start: [buyback[0], buyback[2], buyback[1]], path: buyback },
}
export function askExamples(story: Story) {
  return paths[story.id]?.start.map(([, text]) => text) ?? []
}
const proof = (a: Answer) =>
  a.citations
    .map((c) => c.id + ' ' + normalize(c.quote))
    .sort()
    .join('|')
const key = (a: Answer) => (a.intent === 'change' ? 'state' : a.intent)
export function covered(a: Answer) {
  const intent = key(a)
  const extra: Record<string, string[]> = {
    subtotal: ['installment'],
    settlement: ['subtotal', 'installment'],
    revision: ['forecast'],
  }
  return [intent, ...(extra[intent] ?? [])]
}

export function recommendations(series: AskSeries, run: (i: AskInput) => Answer) {
  const { story, stories, records, at, turns } = series
  const set = paths[story.id]
  if (!set || story.own || (at && !parseWall(at))) return []
  const history = turns.filter((x) => x.answer.storyId === story.id)
  const latest = turns.at(-1)?.answer
  if (latest && (latest.storyId !== story.id || !['answer', 'insufficient'].includes(latest.kind)))
    return []
  const previous = history.findLast((x) => ['answer', 'insufficient'].includes(x.answer.kind))?.answer
  const upper = at || wall()
  const max =
    previous && parseWall(previous.at) && visibleKey(previous.at) <= visibleKey(upper)
      ? previous.at
      : upper
  const publicRows = publicSnapshot(records, max).filter((e) => e.story === story.id)
  if (!publicRows.length) return []
  const roles = new Set(publicRows.map((e) => e.role))
  const seenTexts = new Set(history.map((x) => normalize(x.text)))
  const seenIntents = new Set(history.flatMap((x) => [...covered(x.answer), ...(x.answer.asked ?? [])]))
  const seenProof = new Set(history.map((x) => proof(x.answer)))
  const seenReplies = new Set(history.map((x) => normalize(x.answer.title + x.answer.detail)))
  const selected: string[] = []
  const index = previous ? set.path.findIndex((p) => p[0] === key(previous)) : -1
  const queue = history.length
    ? [...set.path.slice(index + 1), ...set.path.slice(0, index + 1)]
    : [...set.start, ...set.path]
  for (const [intent, text, requires] of queue) {
    if (
      seenIntents.has(intent) ||
      seenTexts.has(normalize(text)) ||
      requires?.some((role) => !roles.has(role))
    )
      continue
    // “数字” needs an antecedent. Other prompts can stand on their own.
    if (intent === 'amountSource' && previous?.intent !== 'amount') continue
    if (intent === 'groups' && publicRows.filter((e) => e.role === 'rumor').length < 2) continue
    const candidate = run({ story, at: max, stories, records: publicRows, text, previous })
    if (
      candidate.kind !== 'answer' ||
      candidate.storyId !== story.id ||
      !candidate.citations.length ||
      visibleKey(candidate.at) > visibleKey(max)
    )
      continue
    if (previous?.queryAt && candidate.at !== max) continue
    if (
      key(candidate) !== intent ||
      seenProof.has(proof(candidate)) ||
      seenReplies.has(normalize(candidate.title + candidate.detail))
    )
      continue
    seenIntents.add(intent)
    seenProof.add(proof(candidate))
    seenReplies.add(normalize(candidate.title + candidate.detail))
    selected.push(text)
    if (selected.length === 3) break
  }
  if (!selected.length && !history.length && publicRows.some((r) => r.role === 'plan')) {
    const text = '当时披露了什么？'
    if (run({ story, at: max, stories, records: publicRows, text }).kind === 'answer') return [text]
  }
  return selected
}
