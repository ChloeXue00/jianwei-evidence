import type { Story, Ledger } from './types.ts'

export const maxSecurities = 500
// These formats describe the supported import subset, not a live instrument directory.
// The A-share event archive also references a Hong Kong listing and TSLA.
export function marketCode(raw: string): string {
  const token = raw
    .normalize('NFKC')
    .trim()
    .toUpperCase()
    .replace(/^'([^']*)'?$|^"([^"]*)"$/, '$1$2')
  if (token === 'TSLA' || token === 'TSLA.US') return 'TSLA'
  const m = token.match(/^(?:(SH|SZ|BJ|HK)\.?)?(\d{5,6})(?:\.?(SH|SZ|BJ|HK))?$/)
  if (!m || (m[1] && m[3]) || /^0+$/.test(m[2])) return ''
  const digits = m[2],
    explicit = m[1] || m[3]
  if (digits.length === 5)
    return explicit === 'HK' || (!explicit && digits === '02050') ? digits + '.HK' : ''
  // 000001 with an explicit Shanghai suffix is an index. Never link it to Shenzhen's 000001.
  if (digits === '000001' && explicit === 'SH') return '000001.SH'
  const market = /^(?:60[0135]|68[89])/.test(digits)
    ? 'SH'
    : /^(?:00[0-3]|30[01])/.test(digits)
      ? 'SZ'
      : /^(?:430|83\d|87\d|920)/.test(digits)
        ? 'BJ'
        : ''
  return market && (!explicit || explicit === market) ? digits + '.' + market : ''
}
export const validList = (x: unknown): x is string[] =>
  Array.isArray(x) &&
  x.length <= maxSecurities &&
  new Set(x).size === x.length &&
  x.every((s) => typeof s === 'string' && !!s && marketCode(s) === s)
export function stockHref(code: string, kind: 'market' | 'news' | 'filings', mobile = false) {
  const full = marketCode(code)
  if (!/^(?:[03]\d{5}\.SZ|6\d{5}\.SH|[489]\d{5}\.BJ)$/.test(full)) return ''
  const digits = full.split('.')[0]
  if (kind === 'filings') return 'https://basic.10jqka.com.cn/' + digits + '/news.html'
  if (mobile)
    return (
      'https://m.10jqka.com.cn/stockpage/hs_' + digits + '/' + (kind === 'news' ? '#&atab=geguNews' : '')
    )
  return 'https://stockpage.10jqka.com.cn/' + digits + (kind === 'news' ? '/news/' : '/')
}
export const stockAliases: Record<string, string> = {
  '002050.SZ': 'SHZK',
  '601127.SH': 'SLS',
  '002535.SZ': 'LZZJ',
  '300672.SZ': 'GKW',
}
export function watches(story: Story, code: string) {
  return (
    !!code &&
    (marketCode(story.code) === code || story.links.some((link) => marketCode(link.code) === code))
  )
}
export function byStocks(stories: Story[], stocks: string[]) {
  const matched = new Set<Story>(),
    miss: string[] = [],
    hit: string[] = []
  for (const code of new Set(stocks)) {
    const entries = stories.filter((s) => watches(s, code))
    if (!entries.length) miss.push(code)
    else {
      hit.push(code)
      entries.forEach((s) => matched.add(s))
    }
  }
  return { events: [...matched], hit, miss }
}
export function pickStocks(ledger: Ledger, add: string[], remove: string[] = []): Ledger {
  if (!validList(add) || !validList(remove)) throw Error('自选股格式有误，请检查代码和交易所。')
  const stocks = [...new Set([...(ledger.stocks ?? []).filter((c) => !remove.includes(c)), ...add])]
  if (stocks.length > maxSecurities)
    throw Error('最多保存 500 个自选代码，本次没有改动。请缩小导入范围。')
  return { ...ledger, stocks }
}

export const codeHeader =
  /^(?:(?:证券|股票|自选股|标的|基金)?代码|STOCK[ _]?CODE|CODE|SYMBOL|THSCODE|TICKER)$/i
export const marketHeader = /^(?:证券市场|交易市场|市场|交易所|上市地点|MARKET|EXCHANGE)(?:代码|名称)?$/i
const exchanges = {
  SH: /^(?:SH|SSE|XSHG|沪|沪A|沪市|上海|上交所|上海证券交易所)$/,
  SZ: /^(?:SZ|SZSE|XSHE|深|深A|深市|深圳|深交所|深圳证券交易所)$/,
  BJ: /^(?:BJ|BSE|北京|京A|北交所|北京证券交易所)$/,
  HK: /^(?:HK|港股|香港|港交所)$/,
  US: /^(?:US|美国|美股|NASDAQ)$/,
}
function cellCode(raw: string, market = '') {
  // Some CSV exports write ="002050" to preserve leading zeros. Only accept that literal.
  const token = raw.replace(/^="(\d{5,6})"$/, '$1')
  if (!market) return marketCode(token)
  const exchange = Object.entries(exchanges).find(([, re]) => re.test(market))?.[0]
  if (!exchange) return ''
  if (/^\d{5,6}$/.test(token)) return marketCode(token + '.' + exchange)
  const code = marketCode(token)
  return code.endsWith('.' + exchange) || (code === 'TSLA' && exchange === 'US') ? code : ''
}

// Keep empty cells and quoted delimiters. A broken quote must not shift a quantity into the code column.
function fields(line: string, separator: string) {
  if (separator === ' ') return line.trim().split(/\s+/)
  const result: string[] = []
  let cell = '',
    quoted = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (ch === separator && !quoted) {
      result.push(cell.trim())
      cell = ''
      continue
    }
    if (ch === '"' && (quoted || !cell.trim())) {
      if (quoted && line[i + 1] === '"') {
        cell += '"'
        i++
      } else quoted = !quoted
    } else cell += ch
  }
  if (quoted) throw Error('有单元格的引号未闭合，请只粘贴代码列。')
  return [...result, cell.trim()]
}

export function parseStocks(raw: string, stories: Story[]) {
  if (raw.length > 160000) throw Error('一次只读取 16 万字以内的清单，请仅保留自选股代码列。')
  const codes = new Set<string>(),
    unknown: string[] = []
  let repeated = 0
  const add = (code: string, i: number) => {
    if (!code) unknown.push('第 ' + (i + 1) + ' 行')
    else if (codes.has(code)) repeated++
    else codes.add(code)
    if (codes.size > maxSecurities) throw Error('每次最多导入 500 个代码。请拆分清单。')
  }
  const lines = raw
    .normalize('NFKC')
    .toUpperCase()
    .split(/\r\n?|\n/)
  // Locate the actual header *before* reading identifiers, so a title row, date or account number is ignored.
  let tabular = false
  for (const [i, line] of lines.entries()) {
    if (!/代码|CODE|SYMBOL|TICKER|持仓|数量|余额|最新价|成交量/.test(line)) continue
    const separator = ['\t', ',', ';', '|'].find((s) => line.includes(s)) ?? ' '
    const headers = fields(line, separator)
    const column = headers.findIndex((s) => codeHeader.test(s))
    if (column < 0) {
      if (headers.some((s) => /^(?:持仓|数量|余额|最新价|成交量|持仓量|持仓数量)$/.test(s)))
        tabular = true
      continue
    }
    if (headers.filter((s) => codeHeader.test(s)).length > 1)
      throw Error('发现多个代码列，请只粘贴需要的一列。')
    const market = headers.findIndex((s) => marketHeader.test(s))
    for (let j = i + 1; j < lines.length; j++) {
      if (!lines[j].trim()) continue
      const cells = fields(lines[j], separator)
      if (cells.some((s) => codeHeader.test(s))) {
        if (cells.join('\t') === headers.join('\t')) continue
        throw Error('清单包含不同格式的表头，请分别粘贴代码列。')
      }
      const aligned = cells.length === headers.length
      add(aligned ? cellCode(cells[column], cells[market]) : '', j)
    }
    return { codes: [...codes], repeated, unknown }
  }
  if (tabular) throw Error('找不到证券代码列，请单独粘贴代码。')

  const aliases = new Map<string, string>()
  const linkedNames = new Set<string>()
  for (const story of stories) {
    const code = marketCode(story.code)
    if (!code || story.own) continue
    aliases.set(story.name, code)
    if (stockAliases[code]) aliases.set(stockAliases[code], code)
    for (const a of story.links) {
      const linked = marketCode(a.code)
      if (!linked) continue
      linkedNames.add(linked + ' ' + a.name)
      if (a.name !== story.name) aliases.set(a.name, linked)
    }
  }
  for (const [i, line] of lines.entries()) {
    for (const group of line.split(/[、;|]/)) {
      const words = group
        .trim()
        .split(/[,\s]+/)
        .filter(Boolean)
      if (!words.length) continue
      // A stock/name pair can be followed by quantity columns. A later
      // six-digit number is ambiguous unless accompanied by its own name.
      const pair = (k: number) => {
        const left = words[k],
          right = words[k + 1] ?? ''
        const first = cellCode(left)
        const code = first || cellCode(right)
        const name = first ? right : left
        return code && (aliases.get(name) === code || linkedNames.has(code + ' ' + name)) ? code : ''
      }
      if (words.length > 1 && pair(0)) {
        for (let j = 0; j < words.length; j += 2) {
          const code = pair(j)
          if (!code) {
            add('', i)
            break
          }
          add(code, i)
        }
        continue
      }
      const unknownName =
        !group.includes(',') &&
        words.length > 2 &&
        words.some((w) => /[\u4e00-\u9fff]/.test(w) && !aliases.has(w))
      if (unknownName || words.some((w) => /^[+-]?\d+\.\d+%?$/.test(w))) {
        const code = cellCode(words[0])
        if (code) add(code, i)
        add('', i)
        continue
      }
      if (
        words.some((w) => /^(?:[A-Z]{2}\.?\d+|\d+\.?[A-Z]{2})$/.test(w) && !cellCode(w)) &&
        words.some((w) => aliases.has(w)) &&
        !group.includes(',')
      ) {
        add('', i)
        continue
      }
      for (const word of words) add(cellCode(word) || aliases.get(word) || '', i)
    }
  }
  return { codes: [...codes], repeated, unknown }
}
