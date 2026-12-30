import { unboundClaim } from '../data/assertions.ts'
import type { Evidence } from './types.ts'

/** Only manually sourced attributions and identical verified versions may be
 * unioned. A similar headline, actor, phrase or publication time is not a link. */
export function lineage(rows: Evidence[]) {
  const parent = new Map<string, string>()
  const roots = new Map<string, string>()
  const joins: { a: string; b: string; via: '原始出处' | '同一版本' }[] = []
  const key = (x: Evidence) => x.story + '/' + x.id
  function find(k: string): string {
    const p = parent.get(k)
    if (!p || p === k) return k
    const root = find(p)
    parent.set(k, root)
    return root
  }
  const join = (row: Evidence, name: string, via: '原始出处' | '同一版本') => {
    const right = key(row)
    const id = JSON.stringify([row.story, via, name])
    const left = roots.get(id)
    if (!left) roots.set(id, right)
    else if (find(left) !== find(right)) {
      parent.set(find(right), find(left))
      joins.push({ a: left.slice(left.indexOf('/') + 1), b: row.id, via })
    }
  }
  for (const row of rows) {
    parent.set(key(row), key(row))
    if (row.local || row.quarantined || row.kind === '提问' || unboundClaim(row)) continue
    // A named source may publish many different stories, so origin alone
    // is insufficient. family is the curator's attribution for this event.
    if (row.origin?.trim() && row.family)
      join(row, JSON.stringify([row.family, row.origin.trim()]), '原始出处')
    if (row.sha256 && row.url)
      join(
        row,
        JSON.stringify([row.sha256, row.url, row.number, row.role, row.quote, row.also]),
        '同一版本',
      )
  }
  const groups = new Map<string, Evidence[]>()
  for (const r of rows) {
    const k = find(key(r))
    const g = groups.get(k) ?? []
    g.push(r)
    groups.set(k, g)
  }
  return { groups: [...groups.values()], joins }
}

export function sameOrigin(a: Evidence, b: Evidence) {
  return (
    !a.local &&
    !b.local &&
    !a.quarantined &&
    !b.quarantined &&
    a.story === b.story &&
    (a.id === b.id || lineage([a, b]).groups.length === 1)
  )
}

// Existing screens group by family. Keep that API while splitting an
// accidental collision when a shared origin is absent or has changed.
export function attributed(rows: Evidence[]) {
  const { groups } = lineage(rows)
  const names = new Map<string, string>()
  const used = new Set<string>()
  for (const group of groups) {
    let value = group[0].family
    const k = (s: string) => group[0].story + '/' + s
    if (used.has(k(value))) value += '/' + group[0].id
    used.add(k(value))
    for (const row of group) names.set(row.id, value)
  }
  return rows.map((r) => (names.get(r.id) === r.family ? r : { ...r, family: names.get(r.id)! }))
}
