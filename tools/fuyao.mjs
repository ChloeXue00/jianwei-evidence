/**
 * Local-only official Fuyao REST client. No credentials or licensed JSON reach the site.
 * See https://fuyao.aicubes.cn/docs/api-reference/news-notice/
 */
import { mkdir, writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
const origin = 'https://fuyao.aicubes.cn'
const validSeq = (s) =>
  typeof s === 'string' && /^[a-zA-Z0-9._~+=-]{1,80}$/.test(s) && !['.', '..'].includes(s)
const endpoint = '/api/news/notice/'
export async function getNotices({
  thscode,
  key,
  pages = 1,
  limit = 10,
  fetcher = fetch,
  checkFirst = false,
}) {
  if (!key || !key.trim()) throw Error('没有配置 FUYAO_API_KEY。未向服务器发出请求，也没有生成公告。')
  if (!/^\d{6}\.(SH|SZ|BJ)$/.test(thscode)) throw Error('请使用完整股票代码，如 002050.SZ。')
  if (
    !Number.isInteger(pages) ||
    pages < 1 ||
    pages > 5 ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 100 ||
    pages * limit > 100
  )
    throw Error('单次导入限制为 1 至 5 页，总数不超过 100 条。')
  async function request(op, params) {
    const url = new URL(endpoint + op, origin)
    url.search = new URLSearchParams(params)
    let response
    try {
      response = await fetcher(url.href, {
        headers: { 'X-api-key': key.trim() },
        redirect: 'error',
        signal: AbortSignal.timeout(12000),
      })
    } catch {
      throw Error('扶摇请求未完成。请检查网络和超时设置。')
    }
    if (!response.ok)
      throw Error(
        response.status === 429
          ? '扶摇限流 HTTP 429，稍后重试。'
          : '扶摇 HTTP ' + response.status + '，未取得公告。',
      )
    let envelope
    try {
      envelope = await response.json()
    } catch {
      throw Error('扶摇返回格式异常，无法核对业务状态。')
    }
    if (envelope?.code !== 0) {
      const c = Number(envelope?.code)
      const explanation =
        { 2001: '密钥缺失或无效', 2003: '鉴权或权限不足', 3001: '未找到该公告', 1002: '请求参数无效' }[
          c
        ] || '接口业务异常'
      throw Error(
        '扶摇业务码 ' + (Number.isInteger(c) ? c : '未知') + '，' + explanation + '。没有生成可用结果。',
      )
    }
    if (!envelope.data || typeof envelope.data !== 'object') throw Error('扶摇缺少数据字段。')
    return envelope.data
  }
  const seen = new Set(),
    cursors = new Set(),
    items = []
  let ctime = '0'
  for (let p = 0; p < pages; p++) {
    if (cursors.has(ctime)) throw Error('公告游标重复，已停止。')
    cursors.add(ctime)
    const data = await request('list', { thscode, ctime, limit: String(limit), classify: 'all' })
    if (!Array.isArray(data.items) || data.items.length > limit)
      throw Error('公告列表缺失或超出本次请求的条数。')
    if (!data.items.length) break
    for (const item of data.items) {
      if (
        !validSeq(item?.seq) ||
        typeof item?.title !== 'string' ||
        !item.title.trim() ||
        item.title.length > 260 ||
        typeof item.date !== 'string' ||
        !/^\d{4}-\d\d-\d\d$/.test(item.date) ||
        !item.pc_url
      )
        throw Error('公告标题、日期、序号或链接缺失。')
      if (
        !Number.isFinite(Date.parse(item.date)) ||
        new Date(item.date).toISOString().slice(0, 10) !== item.date
      )
        throw Error('公告日期无效。')
      let url
      try {
        url = new URL(item.pc_url)
      } catch {
        throw Error('公告链接格式异常。')
      }
      if (
        !['http:', 'https:'].includes(url.protocol) ||
        !url.hostname.endsWith('.10jqka.com.cn') ||
        url.username ||
        url.password
      )
        throw Error('公告链接不属于同花顺公告域名。')
      url.protocol = 'https:'
      url.search = ''
      url.hash = ''
      const found = items.find((x) => x.seq === item.seq)
      if (found && (found.title !== item.title || found.date !== item.date))
        throw Error('同一公告序号出现不同版本，需要人工核查。')
      if (!seen.has(item.seq)) {
        seen.add(item.seq)
        items.push({ seq: item.seq, title: item.title, date: item.date, url: url.href })
      }
    }
    if (p < pages - 1) {
      if (data.next_ctime == null || data.next_ctime === '') break
      if (typeof data.next_ctime !== 'string') throw Error('分页游标必须保留原始字符串。')
      ctime = data.next_ctime
    }
  }
  if (!items.length) throw Error('本次查询未返回公告。不能据此判断公司没有新事件。')
  if (checkFirst) {
    const first = items[0]
    const detail = await request('detail', { seq: first.seq })
    if (detail.seq !== first.seq || detail.title !== first.title)
      throw Error('详情与列表不一致，未导出公告。')
  }
  return { provider: 'fuyao', schema: 1, thscode, requestedAt: new Date().toISOString(), items }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const thscode = (process.argv[2] || '').toUpperCase()
    const data = await getNotices({
      thscode,
      key: process.env.FUYAO_API_KEY,
      checkFirst: process.argv.includes('--check-first'),
    })
    await mkdir('.private', { recursive: true, mode: 0o700 })
    const file = '.private/' + thscode + '-' + Date.now() + '.json'
    await writeFile(file, JSON.stringify(data, null, 2) + '\n', { flag: 'wx', mode: 0o600 })
    console.log(
      '已保存 ' + data.items.length + ' 个公告标题和原文入口。仅供获授权者本机使用。文件 ' + file,
    )
  } catch (e) {
    console.error(e.message)
    process.exitCode = 1
  }
}
