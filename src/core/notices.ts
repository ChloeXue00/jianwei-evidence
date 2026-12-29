import { parseWall } from './time.ts'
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
