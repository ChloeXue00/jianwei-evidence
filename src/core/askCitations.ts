import { pageFor } from './data.ts'
import type { Evidence, Role } from './types.ts'
import type { reviewEvidence } from './review.ts'
import type { Answer, AskCitation } from './ask.ts'

export type Review = ReturnType<typeof reviewEvidence>
export type Finding = Pick<Answer, 'title' | 'detail' | 'intent' | 'citations' | 'kind'>
type Ref = AskCitation | undefined
export function cite(row: Evidence | undefined, label: string, quote = row?.quote): Ref {
  if (
    !row ||
    row.local ||
    row.quarantined ||
    !quote ||
    !(quote === row.quote || row.also?.includes(quote))
  )
    return
  return {
    id: row.id,
    quote,
    page: pageFor(row, quote),
    source: row.source,
    published: row.published,
    label,
  }
}
export function finding(intent: string, title: string, detail: string, ...refs: Ref[]): Finding {
  const citations = refs.filter(
    (x, i): x is AskCitation =>
      !!x && refs.findIndex((y) => y?.id === x.id && y.quote === x.quote) === i,
  )
  return { intent, title, detail, citations, kind: citations.length ? 'answer' : 'insufficient' }
}
export function gap(intent: string, detail: string, ...refs: Ref[]): Finding {
  return { ...finding(intent, '现有材料还不能确认', detail, ...refs), kind: 'insufficient' }
}
export const role = (r: Review, k: Role) => r.use.findLast((x) => x.role === k)
export const field = (row: Evidence | undefined, re: RegExp) =>
  row && [row.quote, ...(row.also ?? [])].find((x) => re.test(x))
export function line(row: Evidence | undefined, re: RegExp, label: string) {
  const q = field(row, re)
  return q && row ? cite(row, label, q) : undefined
}
