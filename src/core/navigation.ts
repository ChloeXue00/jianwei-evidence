import { stories } from '../data/stories.ts'
import { parseWall } from './time.ts'
import type { Evidence, Ledger, Story } from './types.ts'

export type Filters = { until?: string; issuer?: string; selected?: string }
export type Subpage =
  | { view: 'watch' | 'records' }
  | ({ view: 'notices'; local?: boolean } & Filters)
  | { view: 'compare'; storyId: string; until?: string; from?: string; to?: string; local?: boolean }
  | { view: 'invalid' }

export const titles = {
  watch: '关注变化',
  records: '本机记录',
  notices: '公告库',
  compare: '时点对比',
  invalid: '无法打开这个页面',
}

export function pageAddress(page: Subpage) {
  const q = new URLSearchParams({ view: page.view })
  const add = (name: string, value?: string) => {
    if (value !== undefined) q.set(name, value)
  }
  if (page.view === 'notices') {
    if (page.local) return '#view=notices&range=local'
    add('issuer', page.issuer)
    add('doc', page.selected)
    add('t', page.until)
  }
  if (page.view === 'compare' && !page.local && stories.some((s) => s.id === page.storyId)) {
    add('s', page.storyId)
    add('t', page.until)
    add('from', page.from)
    add('to', page.to)
  }
  return '#' + q.toString()
}

// Public links can choose an archived event, never a personal record. A private
// comparison can only be restored from the current browser history entry.
export function pageFrom(hash: string, privatePage?: Subpage): Subpage | null {
  const q = new URLSearchParams(hash.replace(/^#/, ''))
  const view = q.get('view')
  if (view === null) return null
  for (const name of ['view', 's', 't', 'from', 'to', 'issuer', 'doc', 'range']) {
    if (q.getAll(name).length > 1 || q.get(name) === '') return { view: 'invalid' }
  }
  if (q.has('range')) {
    if (
      view === 'notices' &&
      q.get('range') === 'local' &&
      q.size === 2 &&
      privatePage?.view === 'notices' &&
      privatePage.local &&
      parseWall(privatePage.until)
    )
      return privatePage
    return { view: 'invalid' }
  }
  if (view === 'records' || view === 'watch') return { view }
  const until = q.get('t') ?? undefined
  if (until && !parseWall(until)) return { view: 'invalid' }
  if (view === 'notices')
    return { view, until, issuer: q.get('issuer') ?? undefined, selected: q.get('doc') ?? undefined }
  if (view === 'compare') {
    const storyId = q.get('s')
    if (!storyId && privatePage?.view === 'compare' && privatePage.local) return privatePage
    const from = q.get('from') ?? undefined,
      to = q.get('to') ?? undefined
    if (
      !storyId ||
      !stories.some((s) => s.id === storyId) ||
      !!from !== !!to ||
      (from && !parseWall(from)) ||
      (to && !parseWall(to))
    )
      return { view: 'invalid' }
    return { view, storyId, until, from, to }
  }
  return { view: 'invalid' }
}

export function trackedRows(story: Story, all: Evidence[]) {
  return all.filter(
    (e) =>
      e.story === story.id &&
      !e.quarantined &&
      e.kind !== '提问' &&
      Boolean(story.own) === Boolean(e.local),
  )
}
export function findRecord(l: Ledger, recordId?: string) {
  return recordId ? l.extras.find((e) => e.id === recordId) : undefined
}
