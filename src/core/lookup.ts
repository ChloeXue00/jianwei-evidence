import type { Evidence } from './types.ts'
import { stories } from '../data/stories.ts'
import { parseWall } from './time.ts'
import { quoteKey } from './routing.ts'

/** A directory lookup, separate from the semantic matcher. Exact fields locate
 * potential documents, not facts. Never expand a title to the latest conclusion. */
const key = (s: string) =>
  quoteKey(s)
    .replace(/[《》【】·，,、:：()]/g, '')
    .replace(/[—–－]/g, '-')
const numbered = /^(?:公告编号)?(20\d{2}-\d{3,5})(?!\d)/
export type Lookup = {
  issuer: string
  matches: Evidence[]
  byNumber: boolean
  date?: string
  cutoff?: string
}
export function locateDisclosure(
  text: string,
  available: Evidence[],
  suppliedDate?: string,
): Lookup | undefined {
  const raw = text.normalize('NFKC').trim()
  const datePrefix = /^(\d{4}-\d\d-\d\d)(?:\s+|[，,·])/.exec(raw)
  const day = datePrefix?.[1] || suppliedDate?.slice(0, 10)
  const body = key(raw.slice(datePrefix?.[0].length || 0))
  for (const story of stories) {
    const aliases = [
      story.name,
      story.code,
      story.code.split('.')[0],
      ...story.links.filter((a) => a.name === story.name && a.code).map((l) => l.code),
    ].map(key)
    const prefix = aliases.sort((a, b) => b.length - a.length).find((a) => body.startsWith(a))
    if (!prefix) continue
    let rest = body.slice(prefix.length)
    if (prefix !== story.name && rest.startsWith(story.name)) rest = rest.slice(story.name.length)
    const id = numbered.exec(rest)
    if (id) rest = rest.slice(id[0].length)
    const known = available.filter(
      (e) => e.story === story.id && e.number && !e.local && !e.quarantined && e.grade === 'A',
    )
    if (rest && !known.some((e) => key(e.title) === rest)) continue
    if (!rest && !id) continue
    const badDate = day && (!parseWall(day) || (suppliedDate && day !== suppliedDate.slice(0, 10)))
    const matches = badDate
      ? []
      : known.filter(
          (e) =>
            (!id || id[1] === e.number) &&
            (!rest || key(e.title) === rest) &&
            (!day || day === e.published.slice(0, 10)),
        )
    return {
      issuer: story.name,
      matches: matches.sort((a, b) => a.published.localeCompare(b.published)),
      byNumber: !!id,
      date: day,
    }
  }
}

/** Keep explicit filing references in the directory even inside a question.
 * Only pre-filtered material is searched. A missing filing stays missing. */
export function lookupReference(
  text: string,
  available: Evidence[],
  cutoff?: string,
): Lookup | undefined {
  const raw = text.normalize('NFKC').replace(/[—–－]/g, '-')
  const numbers = Array.from(raw.matchAll(/(?<!\d)(20\d{2}-\d{3,5})(?!\d)/g), (m) => m[1])
  if (numbers.length !== 1 || !/公告|编号|原文|原句|披露|报告|20\d{2}-\d{3,5}\s*号/.test(raw)) return
  const issuers = stories.filter((s) =>
    [s.name, s.code, s.code.split('.')[0]].some((x) => raw.toUpperCase().includes(x)),
  )
  if (issuers.length !== 1) return
  const result = locateDisclosure(issuers[0].code + ' ' + numbers[0], available)
  return result && { ...result, cutoff }
}
