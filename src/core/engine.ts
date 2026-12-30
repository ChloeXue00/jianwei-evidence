import { lineage } from './provenance.ts'
import { isRecord } from './data.ts'
import { evidenceText, integrityIssue, supportedLimit } from './integrity.ts'
import type { Evidence, Step, Story, Decision, Role, Grade } from './types.ts'
import { addDay, parseWall, visibleKey } from './time.ts'
export const roleLabels: Record<Role, string> = {
  rumor: '传闻待核',
  context: '背景材料',
  pending: '尚未证实',
  'reported-deny': '媒体转述否认',
  deny: '公司已否认',
  plan: '方案已披露',
  update: '进展已披露',
  transfer: '过户已完成',
  complete: '已完成',
  forecast: '初次预告',
  correct: '预告已修正',
  final: '年报已披露',
  trace: '补充来源',
  confirm: '已确认',
}
export const sources: Record<Grade, { label: string; explain: string }> = {
  A: { label: '公司披露', explain: '原始公告或正式报告。仅对文件所陈述的事项有效。' },
  B: { label: '新闻核查', explain: '具名采访、调查或媒体对公告的转述。原件可用时回到原件。' },
  C: { label: '分析判断', explain: '受访观点或有前提的推演，可解释背景，不能单独确认事实。' },
  D: { label: '未证传言', explain: '说法尚未取得原件。多次转载仍按一条来源线索处理。' },
  U: {
    label: '本机线索',
    explain: '未进入公开核验集。标记为已核对只影响个人记录，不会覆盖核验过的原件。',
  },
}
export function rank(e: Evidence) {
  return e.local ? 0 : { A: 4, B: 3, C: 2, D: 1, U: 0 }[e.grade] || 0
}
export function dateOrder(a: Evidence, b: Evidence) {
  return (
    visibleKey(a.published).localeCompare(visibleKey(b.published)) ||
    rank(a) - rank(b) ||
    a.id.localeCompare(b.id)
  )
}
export function chronicle(all: Evidence[]) {
  return all
    .filter((e) => !e.quarantined && parseWall(e.published))
    .slice()
    .sort(dateOrder)
}
export function atTime(all: Evidence[], time: string) {
  const cutoff = visibleKey(time)
  return chronicle(all).filter((e) => visibleKey(e.published) <= cutoff)
}
function authorizes(e: Evidence) {
  if (e.kind !== '事实' || ['context', 'trace', 'rumor'].includes(e.role)) return false
  if (e.local) return e.story.startsWith('local-') && !!e.checked
  if (e.grade === 'B') return ['reported-deny', 'pending'].includes(e.role)
  return e.grade === 'A'
}
export function stepsFor(input: Evidence[], now: string): Step[] {
  const ordered = chronicle(input)
  const map = new Map<string, Step>()
  for (const e of ordered) {
    const k = visibleKey(e.published)
    if (k > visibleKey(now)) continue
    map.set(k, { at: e.published, type: 'source', key: e.id })
    if (
      e.validThrough &&
      parseWall(e.validThrough) &&
      authorizes(e) &&
      !closing.has(e.role) &&
      supportedLimit(e, ordered)
    ) {
      const expiry = addDay(e.validThrough) + ' 00:00:00'
      if (expiry > visibleKey(now) || expiry <= k) continue
      const newer = ordered.some(
        (r) =>
          dateOrder(e, r) < 0 &&
          visibleKey(r.published) < expiry &&
          rank(r) >= rank(e) &&
          authorizes(r) &&
          (r.validThrough || closing.has(r.role)),
      )
      if (!newer) map.set(expiry, { at: expiry, type: 'expiry', key: e.id })
    }
  }
  return [...map.entries()].sort(([a], [b]) => a.localeCompare(b)).map((x) => x[1])
}
// A version change does not settle an outstanding plan or cancel its deadline.
const closing = new Set<Role>(['deny', 'complete', 'final', 'confirm'])
export const opposes = (a: Role, b: Role) => {
  const positive = (r: Role) => ['confirm', 'complete', 'transfer'].includes(r)
  return (a === 'deny' && positive(b)) || (b === 'deny' && positive(a))
}
// The caller has already selected one event and the highest authorized tier.
// An update about a contact cannot resolve an earlier disagreement.
function currentConflict(top: Evidence[]) {
  const replaced = new Set(top.map((e) => e.replaces))
  const active = top.filter((e) => !replaced.has(e.id)).reverse()
  const lead = active.find((e) => e.role === 'deny' || opposes(e.role, 'deny'))
  const affected = lead && active.find((e) => opposes(e.role, lead.role))
  return lead && affected ? { lead, affected } : undefined
}
/** Resolve claims, not popularity. Only new verified versions may supersede previous versions. */
export function decide(input: Evidence[], time: string): Decision {
  const visible = atTime(input, time).filter((e) => e.kind !== '提问' && (e.local || isRecord(e)))
  const available = visible.filter((x) => !x.local)
  const facts = visible.filter(authorizes)
  const candidates = facts.filter((x) => !x.local)
  const level = candidates.reduce((m, e) => Math.max(m, rank(e)), 0)
  const top = level ? candidates.filter((e) => rank(e) === level) : facts
  const known = new Map(visible.map((e) => [e.id, e]))
  const lead = top.at(-1)
  if (!lead) {
    const clue = available.find((e) => e.role === 'rumor') ?? visible.at(-1)
    if (!clue)
      return {
        status: '暂无依据',
        tone: 'muted',
        summary: '这一时点没有可用材料，暂时不能下结论。',
        reason: '回放到下一条披露，或补充可核实的来源。',
      }
    const rumor = clue.kind === '传闻'
    return {
      lead: clue,
      status: rumor ? '传闻待核' : '证据不足',
      tone: 'amber',
      summary: clue.local
        ? '线索只保存在本机。请核对发布主体和原文，暂不确认所述事实。'
        : rumor
          ? '目前只有转述，尚无公司原件证实这条消息。'
          : '只有背景材料，无法确认事件进展。',
      reason: rumor ? '转载不增加独立依据。' : '观点和推测不能单独改变结论。',
    }
  }
  const missing: string[] = [],
    visited = new Set<string>()
  function requireHistory(e: Evidence) {
    if (visited.has(e.id)) return
    visited.add(e.id)
    for (const key of new Set([...(e.requires ?? []), ...(e.replaces ? [e.replaces] : [])])) {
      const dependency = known.get(key)
      if (
        !dependency ||
        dependency.story !== e.story ||
        !!dependency.local !== !!e.local ||
        (e.grade === 'A' && dependency.grade !== 'A') ||
        visibleKey(dependency.published) >= visibleKey(e.published)
      )
        missing.push(key)
      else requireHistory(dependency)
    }
  }
  const conflict = currentConflict(top)
  requireHistory(lead)
  if (conflict) {
    requireHistory(conflict.lead)
    requireHistory(conflict.affected)
  }
  const issue = integrityIssue(available, time)
  if (issue) {
    const first = issue.refs[0]?.row
    const other = issue.refs.find((ref) => ref.row.id !== first?.id)?.row
    return {
      status: '证据冲突',
      tone: 'warning',
      summary: issue.summary,
      reason: issue.reason,
      lead: first && { ...first, label: '原句待核', detail: issue.summary },
      affected: other && { ...other, ...evidenceText(other, available) },
    }
  }
  if (missing.length)
    return {
      lead,
      missing,
      status: '依据不全',
      tone: 'warning',
      summary: '缺少用于比较的前序材料，暂不采纳跨版本结论。请直接核对本次原句。',
      reason: '缺少 ' + missing.join('、'),
    }
  if (conflict)
    return {
      status: '证据冲突',
      tone: 'warning',
      summary: '同等级材料出现相反陈述，尚无明确的更正关系。暂不选边。',
      reason: '需要补充能确认修订关系的原件。',
      ...conflict,
    }
  const bound = top.filter((e) => !!e.validThrough && supportedLimit(e, available)).at(-1)
  if (
    bound?.validThrough &&
    time.slice(0, 10) > bound.validThrough &&
    !top.some((e) => dateOrder(e, bound) >= 0 && closing.has(e.role))
  ) {
    return {
      lead: bound,
      expiry: bound.validThrough,
      status: '已到期，待核实',
      tone: 'amber',
      summary: '有效期已于 ' + bound.validThrough + ' 结束。尚无终期结果，不能根据到期推断完成或失败。',
      reason: '按有效期次日零点计算，不是新增披露。',
    }
  }
  const correction = lead.replaces && visible.find((e) => e.id === lead?.replaces)
  if (lead.local)
    return {
      lead,
      status:
        '本机核对 · ' +
        (lead.role === 'correct'
          ? '更正记录'
          : lead.role === 'deny'
            ? '否认说法'
            : roleLabels[lead.role]),
      tone: 'muted',
      summary: '个人核对记录。请以原始文件为准，本机无法核验发布方身份。',
      reason: '仅采用已标记为本人核对的记录。',
      affected: correction || undefined,
    }
  const warn = level === 3 || lead.role === 'forecast' || lead.role === 'plan'
  const status =
    lead.role === 'plan' && /最终交易文件/.test(lead.quote)
      ? '仍在筹划'
      : lead.role === 'complete' && /转让价款|全部对价|交易价款/.test(lead.quote)
        ? '对价已付清'
        : lead.role === 'complete' && /回购/.test(lead.quote)
          ? '回购已完成'
          : roleLabels[lead.role]
  const projected = evidenceText(lead, available)
  return {
    lead: { ...lead, ...projected },
    status,
    tone: warn ? 'amber' : lead.role === 'complete' ? 'green' : 'blue',
    summary:
      lead.role === 'reported-deny'
        ? '媒体转述了否认说法。此时尚未收录可核对的公告原件。'
        : projected.detail,
    reason: lead.replaces
      ? '采用同口径的后续披露，保留旧版本。'
      : warn && level < 4
        ? '当前只有新闻核查，需等待原件。'
        : '依据已经核对的直接披露，后续转载或意见不覆盖原件。',
    affected: correction || undefined,
  }
}
export function pairsFor(story: Story, available: Evidence[]) {
  const rows = available.filter((r) => r.story === story.id && !r.local && !r.quarantined)
  if (integrityIssue(rows)) return []
  const byId = new Map(rows.map((e) => [e.id, e]))
  const supports = (row: Evidence, quote?: string) =>
    !quote || row.quote === quote || !!row.also?.includes(quote)
  return story.comparisons.flatMap((pair) => {
    const a = byId.get(pair.a),
      b = byId.get(pair.b)
    if (!a || !b || !supports(a, pair.left) || !supports(b, pair.right)) return []
    // A fixed comparison is only a question. Rebuild numeric answers from
    // the same visible filing passages that produce the decision.
    const compareAmounts = a.grade === 'A' || (a.role === 'rumor' && !pair.right)
    const analysis = compareAmounts
      ? a.published +
        ' · ' +
        evidenceText(a, rows).detail +
        ' ' +
        b.published +
        ' · ' +
        evidenceText(b, rows).detail
      : pair.analysis
    const title =
      a.role === 'forecast' && b.role === 'correct' ? '同一报告期的预计区间如何变化？' : pair.title
    return [{ ...pair, title, analysis, first: a, second: b }]
  })
}
export function kindLabel(e: Evidence) {
  return e.local && !e.checked && e.kind === '事实' ? '待核说法' : e.kind
}
export function rootGroups(rows: Evidence[]) {
  const { groups } = lineage(rows.filter((r) => r.kind !== '提问' && !r.quarantined))
  return groups.map((group) => group.sort((a, b) => rank(b) - rank(a) || dateOrder(a, b)))
}
export function trackChanges(ordered: Evidence[], points: Step[]) {
  let before: Decision | undefined
  return points.flatMap((step) => {
    const next = decide(ordered, step.at)
    if (before && before.status === next.status && before.lead?.id === next.lead?.id) return []
    const item = { before, after: next, step }
    before = next
    return [item]
  })
}
