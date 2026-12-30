import type { Evidence, Story } from './types.ts'

export const filterNames = { all: '全部', question: '提问', note: '线索', missing: '待补来源' }
export type RecordFilter = keyof typeof filterNames

export function missingFields(r: Evidence) {
  if (r.kind === '提问' || r.checked) return []
  return [
    ...(!r.source || r.source === '来源待补' ? ['发布主体'] : []),
    ...(r.recordedOnly ? ['披露时间'] : []),
    ...(!r.url ? ['原文链接'] : []),
  ]
}
const key = (s: string) => s.normalize('NFKC').toLowerCase().replace(/\s/g, '')
export function personalRows(
  records: Evidence[],
  stories: Story[],
  query: string,
  filter: RecordFilter,
) {
  const byStory = new Map(stories.map((s) => [s.id, s]))
  const words = query.trim().split(/\s+/).map(key)
  const found = records
    .flatMap((r) => {
      const story = byStory.get(r.story)
      if (!story || !r.local) return []
      const all = key(
        [
          story.name,
          story.short,
          story.code,
          r.quote,
          r.source,
          r.askedAt,
          r.recordedOnly ? '' : r.published,
        ].join(' '),
      )
      return words.every((w) => all.includes(w))
        ? [{ r, story, missing: missingFields(r), question: r.kind === '提问' }]
        : []
    })
    .reverse()
  const counts = {
    all: found.length,
    question: found.filter((x) => x.question).length,
    note: found.filter((x) => !x.question).length,
    missing: found.filter((x) => x.missing.length).length,
  }
  return {
    counts,
    rows: found.filter(
      (x) =>
        filter === 'all' ||
        (filter === 'question' ? x.question : filter === 'note' ? !x.question : x.missing.length > 0),
    ),
  }
}
