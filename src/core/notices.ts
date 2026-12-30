import type { Evidence, Story } from './types.ts'
import { parseWall, visibleKey } from './time.ts'
import { httpsLink } from './data.ts'
export interface ImportedNotice {
  title: string
  published: string
  source: string
  url: string
  text: string
}
export function notices(raw: string): ImportedNotice[] {
  const file = JSON.parse(raw)
  if (
    file.provider !== 'fuyao' ||
    file.schema !== 1 ||
    !Array.isArray(file.items) ||
    file.items.length > 100 ||
    !/^\d{6}\.(?:SZ|SH|BJ)$/.test(file.thscode)
  )
    throw Error('不支持的公告索引。请从本地扶摇工具生成。')
  const items: ImportedNotice[] = file.items.map((it: Record<string, string>) => {
    const url = httpsLink(it.url)
    if (
      !url ||
      typeof it.seq !== 'string' ||
      ['.', '..'].includes(it.seq) ||
      !new URL(url).hostname.endsWith('.10jqka.com.cn') ||
      !parseWall(it.date) ||
      !it.title?.trim() ||
      it.title.length > 260 ||
      !/^[0-9a-zA-Z_~.+=-]{1,80}$/.test(it.seq)
    )
      throw Error('公告索引缺少标题、日期或有效出处，未导入。')
    return {
      title: it.title,
      published: it.date,
      url,
      source: '扶摇 · 公告索引 ' + it.seq,
      text: file.thscode + ' ' + it.title,
    }
  })
  if (!items.length) throw Error('此次没有返回公告，不能据此断定没有事件。')
  return items
}

export type NoticeFilter = { issuer?: string; until?: string; selected?: string }

function normalize(text: string) {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[—–－‐]/g, '-')
    .replace(/[《》「」【】()“”"'、，,·]/g, '')
    .replace(/\s+/g, '')
}

function matches(row: Evidence, company: Story, tokens: string[]) {
  const code = normalize(company.code)
  const name = normalize(company.name)
  const title = normalize(row.title)
  const number = normalize(row.number ?? '')
  const index = [
    name,
    title,
    number,
    code,
    row.published,
    normalize(company.short),
    normalize(row.label),
    name + title,
    name + number,
    code + title,
    code + number,
    code.split('.')[0] + title,
    code.split('.')[0] + number,
    ...company.links.filter((link) => link.name === company.name).map((link) => normalize(link.code)),
  ]
  return tokens.every((token) => index.some((field) => field.includes(token)))
}

// The domain for version counts and previews must obey the same disclosure
// boundary as the result list. A word search can narrow this domain, never widen it.
export function noticeIndex(
  stories: Story[],
  rows: Evidence[],
  { issuer, until, selected }: NoticeFilter = {},
  query = '',
) {
  const issuers = stories.filter((s) => !s.own)
  const companies = new Map(issuers.map((s) => [s.id, s]))
  const badDate = until !== undefined && !parseWall(until)
  const badIssuer = issuer !== undefined && !companies.has(issuer)
  const limit = until !== undefined && !badDate ? visibleKey(until) : undefined
  const allowed =
    badDate || badIssuer
      ? []
      : rows
          .filter(
            (e) =>
              e.grade === 'A' &&
              !!e.number &&
              !e.local &&
              !e.quarantined &&
              !e.recordedOnly &&
              e.kind === '事实' &&
              companies.has(e.story) &&
              (!issuer || issuer === e.story) &&
              parseWall(e.published) &&
              (!limit || visibleKey(e.published) <= limit),
          )
          .sort(
            (a, b) =>
              visibleKey(b.published).localeCompare(visibleKey(a.published)) || a.id.localeCompare(b.id),
          )
  const tokens = query
    .normalize('NFKC')
    .replace(/(?:公告编号|证券代码|股票代码)\s*:?\s*/g, ' ')
    .split(/[\s,，;；:]+/)
    .map(normalize)
    .filter(Boolean)
  const results = !query.trim()
    ? allowed
    : !tokens.length
      ? []
      : allowed.filter((e) => matches(e, companies.get(e.story)!, tokens))
  const chosen = results.find((e) => e.id === selected)
  const issue = badDate
    ? '截止时间无效，请重新选择。'
    : badIssuer
      ? '未收录这家公司，请重新选择。'
      : selected !== undefined && !chosen
        ? '当前范围内没有指定的公告，请重新选择。'
        : ''
  function versions(row: Evidence) {
    return allowed.filter((e) => e.story === row.story && normalize(e.title) === normalize(row.title))
  }
  return { issuers, companies, results, chosen, versions, issue }
}

export function noticeDateLabel(e: Evidence) {
  if (e.role === 'deny') return '公告落款'
  if (e.occurred?.includes('年度')) return '报告期间'
  if (e.id === 'se4') return '交割日'
  if (e.id === 'guo2' || e.id === 'gko') return '统计截至'
  return '事项日期'
}
