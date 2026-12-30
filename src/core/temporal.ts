import { attributed } from './provenance.ts'
import { evidenceText, supportedLimit, integrityIssue } from './integrity.ts'
import { isRecord } from './data.ts'
import { chronicle, pairsFor } from './engine.ts'
import { parseWall, visibleKey } from './time.ts'
import type { Evidence, Story } from './types.ts'

// Current catalog entries contain editorial wording and retrospective references.
// Only source-time fields belong in the public replay. Capture and maintenance
// times are retained as audit metadata; neither can serve as a disclosure date.
const edition = /(?<!\d)20\d{2}-\d{3,5}(?!\d)/g

function projectRow(e: Evidence, visible: Evidence[]): Evidence {
  const same = visible.filter((r) => r.story === e.story)
  const prior = same.filter((r) => visibleKey(r.published) < visibleKey(e.published))
  const issued = new Set(same.filter((r) => r.grade === 'A').map((r) => r.number))
  const mentionsHidden = (s = '') => Array.from(s.matchAll(edition)).some((m) => !issued.has(m[0]))
  const row: Evidence = { ...e, ...evidenceText(e, prior) }
  if (e.validThrough && !supportedLimit(e, prior)) delete row.validThrough
  // Keep a missing dependency missing for the decision gate. Do not reveal
  // the opaque id of a version that has not yet been published.
  const reference = (id: string) => (prior.some((r) => r.id === id) ? id : '前序材料')
  if (e.requires) row.requires = [...new Set(e.requires.map(reference))]
  if (e.replaces) {
    const conflict = integrityIssue([...prior, e], e.published)
    if (conflict?.refs.some((ref) => ref.row.id === e.id)) {
      // Keep the disputed dependency addressable, but never present it as
      // an accepted replacement in a report, comparison or graph.
      row.requires = [...new Set([...(row.requires ?? []), reference(e.replaces)])]
      delete row.replaces
    } else row.replaces = reference(e.replaces)
  }
  if (e.grade !== 'A' && mentionsHidden(e.number)) delete row.number
  // Free-form maintenance notes may have been written years later.
  // Rebuild replay notes from the underlying fields, including date precision.
  delete row.timeNote
  if (e.role === 'reported-deny') row.timeNote = '此处为报道时间，不能倒推公司原件的上线时刻。'
  else if (e.occurred?.includes('年度')) row.timeNote = '发生栏记录报告期，按披露日期纳入。'
  else if (e.role === 'trace' && e.occurred)
    row.timeNote = '取证线索由后来的报道追溯，按报道披露时点纳入。'
  else if (e.published.length === 10) row.timeNote = '仅知公开披露日期，按当日日末纳入。'
  if (mentionsHidden(e.origin)) delete row.origin
  if (mentionsHidden(e.title)) row.title = e.source + '报道'
  if (mentionsHidden(e.location)) row.location = e.page ? '第 ' + e.page + ' 页' : '报道正文'
  // A reporter may describe a filing before the exchange directory lists
  // the original. Neither its number nor even the later family id belongs
  // to the earlier attribution. The link appears once both endpoints exist.
  if (e.role === 'reported-deny') {
    const original = same.find(
      (r) =>
        r.grade === 'A' &&
        r.role === 'deny' &&
        r.family === e.family &&
        !!r.origin &&
        r.origin === e.origin,
    )
    if (!original) {
      row.family = 'media:' + e.id
      delete row.origin
      delete row.number
      row.detail = '目前能核对的是' + e.source + '的转述，缺少可见公告原件。不能倒推上线时间。'
      row.label = '媒体转述否认，原件待核'
    }
  }
  if (
    (e.requires || e.replaces) &&
    (row.requires?.includes('前序材料') || row.replaces === '前序材料')
  ) {
    row.detail = e.quote + '。缺少可比较的前序材料。'
    row.label = e.title
  }
  if (mentionsHidden(row.label)) row.label = row.title
  if (mentionsHidden(row.detail)) row.detail = row.quote
  return row
}

export function publicSnapshot(records: Evidence[], at: string): Evidence[] {
  if (!parseWall(at)) return []
  const through = visibleKey(at)
  // Select *before* inspecting editorial data, generating vectors or grouping.
  const usable = records.filter(
    (e) =>
      e &&
      !e.local &&
      !e.quarantined &&
      parseWall(e.published) &&
      visibleKey(e.published) <= through &&
      isRecord(e),
  )
  const ordered = chronicle(usable)
  return attributed(ordered.map((e) => projectRow(e, ordered)))
}

// Event headings and matching attributes describe the known subject, not the
// eventual outcome. Do not copy the retrospective catalog description, hints,
// search aliases or cross-document comparisons into an earlier projection.
export function storyAt(story: Story, visible: Evidence[]): Story {
  const { name, code, id } = story
  if (story.own) return story
  const rows = visible.filter((r) => !r.local && !r.quarantined && r.story === id)
  const byId = new Map(rows.map((r) => [r.id, r]))
  const links = story.links
    .filter(
      (l) =>
        byId.has(l.basis) &&
        (!/采购方/.test(l.role) || rows.some((r) => r.role === 'rumor' && r.quote.includes(l.name))),
    )
    .map((l) => {
      const year = byId.get(l.basis)?.occurred?.match(/^(\d{4})\s*年度$/)?.[1]
      return year ? { ...l, detail: l.detail.replace(/20\d\d(?=\s*年度)/g, year) } : l
    })
  const comparisons = pairsFor(story, rows).map(({ first, second, ...pair }) => pair)
  const profile: Record<string, [string, string]> = {
    'sanhua-order': ['机器人订单传闻', '获机器人巨额订单？'],
    'seres-yinwang': ['投资引望', '投资引望，进展如何？'],
    'lin-earnings': ['业绩预告', '业绩预告披露了什么？'],
    'guoke-buyback': ['股份回购', '股份回购进展如何？'],
  }
  const [short, question] = rows.length && profile[id] ? profile[id] : ['公开材料', '有可核对的披露吗？']
  const original = rows.flatMap((r) => [r.quote, ...(r.also ?? [])]).join(' ')
  const terms = new Set([
    name,
    code,
    code.split('.')[0],
    ...links.flatMap((l) => [l.name, l.code]).filter(Boolean),
  ])
  for (const word of original.match(
    /线性执行器|特斯拉|Optimus|机器人|订单|采访|引望|华为|股权|过户|转让|股东|净利润|回购|实施期限|补充|交割日/g,
  ) ?? [])
    terms.add(word)
  return {
    id,
    name,
    code,
    short,
    question: name + question,
    description: name + ' ' + short,
    terms: [...terms],
    links,
    comparisons,
  }
}
