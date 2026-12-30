import { packedCatalog } from './edition.ts'
import { validList } from './watchlist.ts'
import { stories } from '../data/stories.ts'
import { grades, kinds, roles, type SourceResult, type Evidence, type Ledger } from './types.ts'
import { parseWall, wall, visibleKey } from './time.ts'
export const STORAGE = 'jianwei:ledger:1'
export const empty: Ledger = { follows: [], extras: [], own: [] }
export function httpsLink(raw: string) {
  try {
    const url = new URL(raw)
    if (url.protocol !== 'https:' || url.username || url.password || /[\r\n]/.test(raw)) return ''
    if (
      [...url.searchParams.keys()].some((k) =>
        /^(api[-_]?key|access[-_]?token|token|auth|secret|password|key|session|sign|signature|credential|code_verifier)$/i.test(
          k,
        ),
      )
    )
      return ''
    return url.href
  } catch {
    return ''
  }
}
// A newspaper issue can contain a single filing spanning several pages.
export function pageFor(r: Evidence, quote?: string) {
  const index = quote ? r.also?.indexOf(quote) : undefined
  return index !== undefined && index >= 0 ? (r.alsoPages?.[index] ?? r.page) : r.page
}
export function citationLink(r: Evidence, quote?: string) {
  const link = httpsLink(r.url)
  const page = pageFor(r, quote)
  return link && page ? link.split('#')[0] + '#page=' + page : link
}
export async function digest(value: BufferSource) {
  if (!globalThis.crypto?.subtle)
    throw new Error('当前浏览器不支持文件校验，请使用 HTTPS 或 localhost。')
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', value)), (n) =>
    n.toString(16).padStart(2, '0'),
  ).join('')
}
const text = (value: unknown, n = 8000) =>
  typeof value === 'string' && value.trim().length > 0 && value.length <= n
const stamp = (v: string) => {
  if (
    typeof v !== 'string' ||
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?(Z|[+-]\d\d:\d\d)$/.test(v)
  )
    return false
  return parseWall(v.slice(0, 19).replace('T', ' ')) && Number.isFinite(Date.parse(v))
}
export function isRecord(e: Evidence, local = false): boolean {
  return (
    !!e &&
    [e.id, e.story, e.family, e.label, e.detail, e.quote, e.source, e.location, e.title, e.mark].every(
      (v) => text(v),
    ) &&
    typeof e.url === 'string' &&
    e.quote.includes(e.mark) &&
    parseWall(e.published) &&
    stamp(e.capturedAt) &&
    stamp(e.updatedAt) &&
    Date.parse(e.updatedAt) >= Date.parse(e.capturedAt) &&
    (e.occurred === null ||
      parseWall(e.occurred) ||
      (!local && /^(?:\d{4} 年度|\d{4}-\d\d (?:上|中|下)旬)$/.test(e.occurred))) &&
    (e.validThrough === undefined ||
      (typeof e.validThrough === 'string' &&
        e.validThrough.length === 10 &&
        parseWall(e.validThrough) &&
        e.validThrough >= e.published.slice(0, 10))) &&
    (e.checked === undefined || typeof e.checked === 'boolean') &&
    (e.quarantined === undefined || typeof e.quarantined === 'boolean') &&
    (e.local === undefined || typeof e.local === 'boolean') &&
    (e.askedAt === undefined || (local && e.kind === '提问' && parseWall(e.askedAt))) &&
    (e.recordedOnly === undefined ||
      (local &&
        e.recordedOnly === true &&
        !e.checked &&
        wall(new Date(e.capturedAt)) === e.published)) &&
    ['PDF', '网页', '摘录', '扶摇'].includes(e.format) &&
    [e.number, e.channel, e.origin, e.timeNote, e.replaces].every((v) => v === undefined || text(v)) &&
    (e.page === undefined || (Number.isInteger(e.page) && e.page > 0)) &&
    (e.also === undefined || (Array.isArray(e.also) && e.also.every((q) => text(q)))) &&
    (e.alsoPages === undefined ||
      (!local &&
        e.format === 'PDF' &&
        Array.isArray(e.alsoPages) &&
        e.alsoPages.length === e.also?.length &&
        e.alsoPages.every((p) => Number.isSafeInteger(p) && p > 0))) &&
    (e.requires === undefined || (Array.isArray(e.requires) && e.requires.every((q) => text(q)))) &&
    (kinds.some((k) => k === e.kind) ||
      (local && e.kind === '提问' && e.role === 'context' && !e.checked)) &&
    roles.includes(e.role) &&
    grades.includes(e.grade) &&
    (local
      ? e.local === true && e.grade === 'U' && e.id.startsWith('note-') && (!e.url || !!httpsLink(e.url))
      : !e.local && e.grade !== 'U' && !!httpsLink(e.url) && /^[0-9a-f]{64}$/.test(e.sha256 ?? ''))
  )
}
export function validateSet(content: unknown): SourceResult {
  if (!Array.isArray(content) || content.length === 0)
    throw new Error('没有返回任何证据，不能生成结论。')
  const seen = new Set<string>(),
    issues: string[] = []
  const records: Evidence[] = []
  for (const e of content) {
    if (!isRecord(e) || seen.has(e.id) || !stories.find((s) => s.id === e.story)) {
      issues.push('存在缺失、重复或格式异常的材料，已隔离。')
      continue
    }
    seen.add(e.id)
    records.push(e)
  }
  for (const s of stories) {
    const list = records.filter((r) => r.story === s.id && !r.quarantined),
      get = (id: string) => list.find((r) => r.id === id)
    if (s.links.some((l) => !get(l.basis))) issues.push(s.name + '缺少关联主体的材料。')
    if (
      s.comparisons.some((p) =>
        [
          [p.a, p.left],
          [p.b, p.right],
        ].some(([id, q]) => {
          const row = get(id!)
          return !row || !!(q && ![row.quote, ...(row.also ?? [])].includes(q))
        }),
      )
    )
      issues.push(s.name + '对照所需的原文不完整。')
  }
  for (const s of stories)
    if (!records.some((e) => e.story === s.id && !e.quarantined))
      issues.push(s.name + '没有可核查的记录。')
  const byId = new Map(records.filter((e) => !e.quarantined).map((e) => [e.id, e]))
  for (const e of byId.values()) {
    const links = new Set([...(e.requires ?? []), ...(e.replaces ? [e.replaces] : [])])
    for (const key of links) {
      const earlier = byId.get(key)
      if (!earlier) issues.push(e.source + '缺少对照版本。')
      else if (
        earlier.story !== e.story ||
        visibleKey(earlier.published) >= visibleKey(e.published) ||
        (e.grade === 'A' && (earlier.grade !== 'A' || e.source !== earlier.source))
      )
        issues.push(e.source + '的版本关系与主体、事项或披露先后不符。')
    }
  }
  return { records, issues: [...new Set(issues)] }
}
export async function fetchSet(url: string, expected: string, signal?: AbortSignal) {
  let buf: ArrayBuffer
  if (packedCatalog) {
    buf = Uint8Array.from(atob(packedCatalog.textContent || ''), (s) => s.charCodeAt(0)).buffer
  } else {
    const res = await fetch(url, { cache: 'no-cache', signal })
    if (!res.ok) throw new Error('材料加载失败（HTTP ' + res.status + '）。')
    buf = await res.arrayBuffer()
  }
  if ((await digest(buf)) !== expected)
    throw new Error('材料版本与应用不一致，已停止计算。请刷新后重试。')
  const values = validateSet(JSON.parse(new TextDecoder().decode(buf)))
  if (values.issues.length) throw new Error(values.issues.join(' '))
  return values.records
}
export function readLedger(store: Pick<Storage, 'getItem'>): Ledger {
  const raw = store.getItem(STORAGE)
  if (!raw) return { ...empty }
  const l = JSON.parse(raw) as Ledger
  if (
    !l ||
    (l.revision !== undefined && (!Number.isSafeInteger(l.revision) || l.revision < 0)) ||
    (l.stocks !== undefined && !validList(l.stocks)) ||
    !Array.isArray(l.follows) ||
    (l.marks !== undefined &&
      (!l.marks ||
        typeof l.marks !== 'object' ||
        Array.isArray(l.marks) ||
        Object.entries(l.marks).some(([id, at]) => !l.follows.includes(id) || !parseWall(at)))) ||
    !Array.isArray(l.own) ||
    !Array.isArray(l.extras) ||
    l.extras.length > 150 ||
    l.own.length > 150 ||
    l.follows.some((k) => !text(k)) ||
    new Set(l.extras.map((e) => e?.id)).size !== l.extras.length ||
    new Set(l.own.map((e) => e?.id)).size !== l.own.length ||
    l.own.some(
      (s) =>
        !s?.own ||
        !s.id?.startsWith('local-') ||
        ![s.name, s.short, s.question, s.description].every((x) => text(x, 800)) ||
        typeof s.code !== 'string' ||
        !Array.isArray(s.terms) ||
        !s.terms.every((v) => text(v, 80)) ||
        s.links?.length !== 0 ||
        s.comparisons?.length !== 0,
    ) ||
    l.extras.some(
      (e) =>
        !isRecord(e, true) ||
        e.quarantined ||
        ![...stories, ...l.own].find((s) => s.id === e.story) ||
        e.published > wall() ||
        !e.family.startsWith('note-') ||
        e.requires ||
        e.also ||
        e.number ||
        e.sha256 ||
        e.origin ||
        e.channel ||
        (e.replaces && !e.replaces.startsWith('note-')),
    )
  )
    throw new Error('本机数据格式不完整，已暂停读写，公开材料仍可用。')
  return l
}
