import { byStocks, marketCode, maxSecurities, watches } from './watchlist.ts'
import type { Evidence, Story } from './types.ts'
import { decide, stepsFor } from './engine.ts'
import { parseWall, visibleKey, wall } from './time.ts'
import { stories } from '../data/stories.ts'
import { publicSnapshot, storyAt } from './temporal.ts'
import { excerpts, fieldLabel } from './passages.ts'

export type Context = {
  surface: 'wencai' | 'news'
  code: string
  question?: string
  preview?: boolean
  articleId?: string
  at?: string
  watchlist?: string[]
}

// A host supplies identifiers, never a conclusion, a source URL or a score.
export function parseContext(raw: unknown): Context | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const { surface, code, question, articleId, at, watchlist } = raw as Context
  if (
    !['wencai', 'news'].includes(surface) ||
    typeof code !== 'string' ||
    code.length > 24 ||
    !marketCode(code)
  )
    return null
  if (at !== undefined && (!parseWall(at) || visibleKey(at) > visibleKey(wall()))) return null
  if (
    surface === 'wencai' &&
    (typeof question !== 'string' || !question.trim() || question.length > 1000)
  )
    return null
  if (surface === 'news' && (typeof articleId !== 'string' || !/^[a-z0-9-]{1,48}$/i.test(articleId)))
    return null
  if (
    watchlist !== undefined &&
    (!Array.isArray(watchlist) ||
      watchlist.length > maxSecurities ||
      Array.from(watchlist).some((v) => typeof v !== 'string' || v.length > 24 || !marketCode(v)))
  )
    return null
  return {
    surface,
    code: marketCode(code),
    at,
    watchlist: [...new Set((watchlist ?? []).map(marketCode))],
    ...(surface === 'wencai'
      ? { question: question!.trim(), ...((raw as Context).preview === true ? { preview: true } : {}) }
      : { articleId }),
  }
}

function availableStories(selected: Evidence[]) {
  return stories.filter((s) => selected.some((x) => x.story === s.id)).map((s) => storyAt(s, selected))
}
function contextLimit(c: Context, archive: Evidence[]) {
  // Discover the timestamp without inspecting the text of a future document.
  const upper = c.at || wall()
  if (c.surface === 'news') {
    const published = archive.find((r) => !r.local && !r.quarantined && r.id === c.articleId)?.published
    if (published && parseWall(published) && visibleKey(published) <= visibleKey(upper)) return published
  }
  return upper
}
export function pocketMatch(c: Context, archive: Evidence[]) {
  const visible = publicSnapshot(archive, contextLimit(c, archive))
  const matched = byStocks(availableStories(visible), c.watchlist ?? [])
  return {
    matched: matched.hit.length,
    events: matched.events.map((s) => ({ name: s.name, code: s.code, id: s.id, topic: s.short })),
  }
}

export function pocketCase(c: Context, archive: Evidence[]) {
  const clean = publicSnapshot(archive, contextLimit(c, archive))
  const candidates = availableStories(clean).filter((s) => watches(s, c.code))
  const row = c.surface === 'news' ? clean.find((x) => x.id === c.articleId) : undefined
  const company = row ? candidates.find((s) => s.id === row.story) : candidates[0]
  if (c.surface === 'news' && (!row || !company))
    return { error: '该时点未找到与当前股票相符的原始材料。请核对资讯编号、股票与披露日期。' }
  if (!company) return { error: '这只股票暂无收录事件。未收录不代表没有消息。请核对股票和时点。' }
  // A news item is read at publication, even if opened much later.
  const limit = row?.published || c.at || ''
  const visible = clean.filter((x) => x.story === company.id)
  const time = limit || visible.at(-1)?.published
  if (!time || !visible.length) return { error: '这个时点尚无可核对的披露。' }
  return { company, limit, time, visible, row: row && visible.find((r) => r.id === row.id) }
}

export function newsChange(rows: Evidence[], row: Evidence) {
  const visible = publicSnapshot(rows, row.published).filter((x) => x.story === row.story)
  if (row.quarantined || row.local || !visible.some((x) => x.id === row.id)) return
  const prior = visible.filter((r) => visibleKey(r.published) < visibleKey(row.published))
  const old = prior.length ? decide(prior, row.published) : undefined
  const now = decide(visible, row.published)
  const title =
    now.status +
    (now.status === '过户已完成' &&
    now.lead?.role === 'transfer' &&
    now.lead.also?.some((q) => /尚需.*支付/.test(q))
      ? '，尾款待付'
      : '')
  const change = old
    ? old.status === now.status
      ? '补充材料 · 判断未变'
      : '此前为“' + old.status + '”'
    : '首次收录'
  const company = stories.find((s) => s.id === row.story)
  if (!company) return
  const pool = excerpts(visible, company, row.published)
  const previous = old?.lead ?? prior.at(-1)
  const main = now.lead ?? row
  // Copy the raw fields behind the numbers. In particular the share transfer,
  // payment status and completion date can be on different lines of one page.
  const order = [main, row, previous].filter((x): x is Evidence => !!x)
  const preferred = order.filter((r, i) => order.findIndex((x) => x.id === r.id) === i)
  const refs = preferred.flatMap((item) => {
    let direct = pool.filter((p) => p.row.id === item.id)
    if (item.id !== main.id) direct = direct.filter((p) => p.index === 0)
    else if (item.role === 'correct' || item.role === 'deny')
      direct = direct.filter((p) => p.index === 0)
    else if (item.role === 'update' && direct.some((p) => /第二笔/.test(p.quote)))
      direct = direct.filter((p) => /第二笔|尽快办理/.test(p.quote))
    else if (item.role === 'complete' && item.story === 'seres-yinwang')
      direct = direct.filter((p) => /第.笔/.test(p.quote))
    else if (item.role === 'complete') direct.sort((a, b) => Number(!a.index) - Number(!b.index))
    else if (item.role === 'final') direct = direct.filter((p) => p.index === 0)
    return direct.map((p) => ({
      item,
      quote: p.quote,
      label: item.id !== main.id && item.id === previous?.id ? '此前材料' : fieldLabel(p),
    }))
  })
  return { title, summary: now.summary, change, refs: refs.slice(0, 3) }
}
// Addresses carry only published milestones. A private query time stays in
// memory. For a host switching stocks, keep the latest *global* public step
// before the ceiling even if the chosen company has no visible filings yet.
export function publicAnchor(archive: Evidence[], at: string, id?: string) {
  if (!parseWall(at)) return ''
  const visible = publicSnapshot(archive, at)
  const subjects = id ? [id] : [...new Set(visible.map((row) => row.story))]
  let anchor = ''
  for (const subject of subjects) {
    const step = stepsFor(
      visible.filter((row) => row.story === subject),
      at,
    ).at(-1)?.at
    if (step && (!anchor || visibleKey(step) > visibleKey(anchor))) anchor = step
  }
  return anchor
}
export function detailURL(subject: Story['id'], time: string, record?: string, ix?: number) {
  const s = stories.find((s) => s.id === subject)
  if (!s || !parseWall(time)) return ''
  const params = new URLSearchParams({ s: s.id, t: time })
  if (record) params.set('r', record)
  if (record && Number.isSafeInteger(ix) && ix! >= 0) params.set('f', String(ix))
  return './#' + params.toString()
}
