import { publicSnapshot } from './temporal.ts'
import { atTime, chronicle, dateOrder, decide, rootGroups, stepsFor } from './engine.ts'
import { parseWall, visibleKey, wall } from './time.ts'
import type { Decision, Evidence, Step, Story } from './types.ts'

export interface Reading {
  step: Step
  decision: Decision
  count: number
  groups: number
}
export interface Change {
  at: string
  label: string
  source: Evidence
  type: 'expiry' | 'filing'
  reason: string
}
interface Comparison {
  earlier: Reading
  later: Reading
  changes: Change[]
  added: number
  newGroups: number
  explanation: string
}
interface ComparisonResult {
  points: Step[]
  range?: Comparison
  message?: string
  invalid?: boolean
  recovery?: [string, string]
  defaultEnd?: string
}

// Use an excerpt that actually supports the state. Keep the original source
// and pass the selected line to citationLink so a multi-page PDF opens there.
export function comparisonQuote(item: Evidence, expired = false): Evidence {
  if (item.local) return item
  const mark = expired
    ? '12个月内'
    : item.id === 'se5'
      ? '34.50亿元'
      : item.id === 'se4'
        ? '57.5亿元'
        : ''
  const quote = mark && item.also?.find((line) => line.includes(mark))
  return quote ? { ...item, quote, mark } : item
}

function describe(first: Decision, last: Decision, records: Evidence[], groups: number) {
  if (last.status === '证据冲突') return '两份依据的说法相反，尚不能确定哪一方成立。'
  if (last.missing) return '缺少前序材料，暂不能判断版本之间的变化。'
  if (last.expiry) return '期限已到，尚未确认终期结果。到期节点不增加材料。'
  if (first.expiry && last.lead?.role === 'complete') return '期限届满后，终期披露确认了执行结果。'
  if (last.lead?.replaces && last.lead.id !== first.lead?.id)
    return last.lead.role === 'correct'
      ? '更正材料取代了原有说法，旧版保留供对照。'
      : '后续披露已取代前一版，旧版保留供对照。'
  if (
    last.lead?.grade === 'A' &&
    last.lead.id !== first.lead?.id &&
    records.some((item) => item.family === last.lead?.family && item.role === 'reported-deny')
  )
    return '先有媒体转述，后有公司原件。两者指向同一份澄清。'
  if (first.status === last.status) {
    if (first.lead?.id !== last.lead?.id) return '状态相同，采用的依据已更新。'
    if (groups === 0) return '新增材料均与先前材料同源，判断未变。'
    return '新增材料未改变原有依据，判断未变。'
  }
  if (last.lead?.local) return '依据本机核对记录重算，仅供个人复核。'
  if (
    first.lead?.role === 'transfer' &&
    last.lead?.role === 'complete' &&
    last.lead.story === 'seres-yinwang'
  )
    return '股权过户时仍有尾款，第三笔款项支付后才确认全部付清。'
  if (last.lead?.grade === 'B') return '媒体核查更新了判断，仍需核对原件。'
  return last.lead?.label ?? last.summary
}

// The decision for the earlier column must never reuse later annotations.
function readingAt(rows: Evidence[], at: string) {
  return rows[0]?.local ? atTime(rows, at) : publicSnapshot(rows, at)
}

function compareRange(rows: Evidence[], steps: Step[], start: number, end: number): Comparison {
  const first = steps[start],
    last = steps[end]
  const before = readingAt(rows, first.at)
  const after = readingAt(rows, last.at)
  const reading = (step: Step, list: Evidence[]): Reading => ({
    step,
    decision: decide(list, step.at),
    count: list.length,
    groups: rootGroups(list).length,
  })
  const earlier = reading(first, before),
    later = reading(last, after)
  const newGroups = later.groups - earlier.groups
  // One step may contain several simultaneous disclosures, or just expiry.
  // Count the rows in (start, end], never the dots on the replay bar.
  const added = after.slice(before.length)
  // An attributed report and a new original can be linked only now.
  const seen = new Set(after.slice(0, before.length).map((r) => r.family))
  const known = new Map(after.map((r) => [r.id, r]))
  const changes: Change[] = added.map((r) => {
    const replaced = r.replaces ? known.get(r.replaces) : undefined
    // A direct predecessor can still have a broken history of its own.
    const previous =
      replaced &&
      dateOrder(replaced, r) < 0 &&
      !decide(readingAt(rows, r.published), r.published).missing
    const reason = r.replaces
      ? previous
        ? r.role === 'correct'
          ? '更正旧版'
          : '替代旧版'
        : '前序待核'
      : seen.has(r.family)
        ? r.grade === 'A'
          ? '同源原件'
          : '同源材料'
        : '新来源'
    seen.add(r.family)
    return { at: r.published, label: r.label, source: r, type: 'filing', reason }
  })
  for (const p of steps.slice(start + 1, end + 1)) {
    if (p.type !== 'expiry') continue
    const bound = known.get(p.key)
    if (bound)
      changes.push({
        at: p.at,
        label: '有效期届满，等待结果披露',
        source: bound,
        type: 'expiry',
        reason: '期限推算',
      })
  }
  changes.sort((a, b) => visibleKey(a.at).localeCompare(visibleKey(b.at)))
  return {
    earlier,
    later,
    changes,
    added: added.length,
    newGroups,
    explanation: describe(earlier.decision, later.decision, after, newGroups),
  }
}

export function compareAt(
  story: Pick<Story, 'id' | 'own'>,
  input: Evidence[],
  until: string,
  from?: string,
  to?: string,
  now = wall().slice(0, 10),
): ComparisonResult {
  const rows = chronicle(
    input.filter((e) => e.story === story.id && !!e.local === !!story.own && e.kind !== '提问'),
  )
  const points = stepsFor(rows, now)
  if (!parseWall(until))
    return { points, invalid: true, message: '无法识别原回放时点，请返回事件重新选择。' }
  if (points.length < 2)
    return {
      points,
      message: points.length
        ? '目前只有一个可用时点，需等下一条材料或期限节点。'
        : '当前事件没有可供对比的材料。',
    }
  const cutoff = visibleKey(until)
  const anchor = points.findLastIndex((s) => visibleKey(s.at) <= cutoff)
  const explicit = from !== undefined || to !== undefined
  const end = explicit ? points.findIndex((s) => s.at === to) : anchor
  let start = from === undefined ? -1 : points.findIndex((s) => s.at === from)
  if (explicit && (start < 0 || end < 0 || start >= end)) {
    return {
      points,
      invalid: true,
      message: '这组时点无法对比。请选择同一事件的两个有效节点，起点应早于终点。',
      recovery: anchor >= 1 ? [points[anchor - 1].at, points[anchor].at] : [points[0].at, points[1].at],
    }
  }
  if (!explicit) {
    if (end < 1)
      return {
        points,
        message:
          end < 0 ? '原回放时点还没有可用披露。' : '截至原回放时点只有一条记录，尚无更早的节点可对比。',
        recovery: [points[0].at, points[1].at],
      }
    const status = decide(readingAt(rows, points[end].at), points[end].at).status
    start = points
      .slice(0, end)
      .findLastIndex((p) => decide(readingAt(rows, p.at), p.at).status !== status)
    if (start < 0) start = end - 1
  }
  return { points, range: compareRange(rows, points, start, end), defaultEnd: points[anchor]?.at }
}
