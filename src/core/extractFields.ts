/** Character offsets always refer to the visible local text. No conversions,
 * totals, event matches or evidence decisions are performed here. */
export type PageRange = { page: number; start: number; end: number }
export interface ExtractedText {
  text: string
  pageRanges: PageRange[]
  unreadablePages: number[]
  truncated: boolean
}
export type FieldType =
  | '主体'
  | '代码'
  | '编号'
  | '报告期'
  | '日期'
  | '金额'
  | '数量'
  | '比例'
  | '表头单位'
  | '区间'
  | '待核单位'
  | '限定'
export interface TextField {
  type: FieldType
  start: number
  end: number
  raw: string
  page?: number
  // Use these offsets to show the entire sentence, not a generated summary.
  contextStart: number
  contextEnd: number
}

/** Only take complete passages when the text limit falls mid-page. Cutting at
 * a numeric comma or line wrap could drop a currency, a digit or a negation. */
export function joinPDFPages(pages: string[], total: number, limit = 3000): ExtractedText {
  let text = ''
  let truncated = pages.length < total
  const pageRanges: PageRange[] = []
  const unreadablePages: number[] = []
  for (const [i, raw] of pages.entries()) {
    const content = raw.replace(/\r\n?/g, '\n').trim()
    if (!/[\p{L}\p{N}]{1}/u.test(content) || /^\s*[-─]?\s*\d{1,4}\s*[-─]?\s*$/.test(content)) {
      unreadablePages.push(i + 1)
      continue
    }
    const start = text.length + (text ? 1 : 0)
    const available = Math.max(0, limit - start)
    let piece = content
    if (content.length > available) {
      truncated = true
      const prefix = content.slice(0, available)
      const ends = [...prefix.matchAll(/[。！？!?]/g)]
      const last = ends.at(-1)
      if (!last) {
        if (!text) throw Error('文字过长，无法在 3,000 字内取到完整原句。请直接粘贴需要核对的一段。')
        break
      }
      piece = prefix.slice(0, last.index! + 1)
    }
    text += (text ? '\n' : '') + piece
    pageRanges.push({ page: i + 1, start, end: text.length })
    if (piece !== content || text.length >= limit) {
      if (i + 1 < total || piece !== content) truncated = true
      break
    }
  }
  if ((text.match(/[\p{L}\p{N}]/gu)?.length ?? 0) < 10) {
    throw Error('未读到足够的可复制文字。扫描件请先提取文字，再粘贴关键原句。')
  }
  return { text, pageRanges, unreadablePages, truncated }
}

const digit = String.raw`[\d０-９]`
const signed = String.raw`(?:[+\-−－＋]\s*)?(?:D{1,3}(?:[,，]\s*D{3})+|D+)(?:[.．]D+)?`.replaceAll(
  'D',
  digit,
)
const number = `(?:（\\s*${signed}\\s*）|\\(\\s*${signed}\\s*\\)|${signed})(?![\\d０-９]|[.．,，]\\s*[\\d０-９])`
const moneyUnit = String.raw`(?:(?:万亿|千万|百万|十万|[千百亿万])\s*)?(?:(?:人民\s*币|美|欧|港|日)\s*)?元(?:\s*人民\s*币|\s*[/／]\s*股)?`
const currency = String.raw`(?:人民币|美元|港元|欧元|日元|[¥￥$]|USD|HKD|CNY|RMB)`
const numericStart = String.raw`(?<![\d０-９.．])(?<![\d０-９][,，]\s{0,6})`
const date = String.raw`(?:20\d{2}\s*年\s*\d{1,2}\s*月\s*\d{1,2}\s*[日号]|20\d\d[-./]\d{1,2}[-./]\d{1,2})(?:\s*(?:[上中下]午|晚上|凌晨)?\s*\d{1,2}[:：]\d\d(?:[:：]\d\d)?)?`
const regex = (s: string) => new RegExp(s, 'giu')
const specs: [FieldType, RegExp, number?][] = [
  [
    '主体',
    /(?:证券简称|股票简称|公司简称)\s*[:：]\s*([\p{Script=Han}A-Za-z*]{2,12}?)(?=\s|[，,。;；]|公告|编号|$)/gu,
    1,
  ],
  ['代码', /(?:证券代码|股票代码)\s*[:：]\s*(\d{6}(?:\.(?:SH|SZ|BJ))?)(?!\d)/gi, 1],
  ['编号', /(?<!\d)20\d{2}\s*[-－—–]\s*\d{3,5}(?!\d)/gu],
  ['报告期', regex(date + String.raw`\s*(?:至|到|—|～|~)\s*` + date)],
  [
    '报告期',
    /20\d{2}\s*年\s*(?:度|半年度?|[上下]半年|第?[一二三四1234]\s*季度?|前[一二三123]\s*季度?)/gu,
  ],
  ['日期', regex(date)],
  [
    '表头单位',
    regex(
      String.raw`单位\s*(?:为|[:：])\s*(?:` +
        currency +
        String.raw`\s*)?(?:` +
        moneyUnit +
        String.raw`|万?股|[%％])`,
    ),
  ],
  [
    '区间',
    regex(
      numericStart +
        '(?:' +
        currency +
        String.raw`\s*)?` +
        number +
        String.raw`\s*(?:` +
        moneyUnit +
        String.raw`|[万亿]?股|[%％])?\s*(?:至|到|~|～|—)\s*` +
        '(?:' +
        currency +
        String.raw`\s*)?` +
        number +
        String.raw`\s*(?:` +
        moneyUnit +
        String.raw`|[万亿]?股|[%％])?`,
    ),
  ],
  [
    '金额',
    regex(numericStart + '(?:' + currency + String.raw`\s*)?` + number + String.raw`\s*` + moneyUnit),
  ],
  [
    '金额',
    regex(currency + String.raw`\s*` + number + String.raw`(?:\s*(?:万亿|千万|百万|十万|[千百亿万]))?`),
  ],
  [
    '金额',
    regex(numericStart + number + String.raw`\s*(?:万|亿)?\s*(?:人民币|[美港欧日]元|USD|HKD|CNY|RMB)`),
  ],
  ['数量', regex(numericStart + number + String.raw`\s*(?:(?:万|亿)\s*)?股(?!东|权|份公司)`)],
  ['比例', regex(numericStart + number + String.raw`\s*[%％]`)],
  [
    '待核单位',
    regex(
      String.raw`(?:净利润|总金额|成交额|尾款|价款|对价|营收|收入|预算|预计值|订单金额|交易金额)\s*(?:为|约|是|[:：])?\s*(` +
        number +
        ')',
    ),
    1,
  ],
  [
    '限定',
    /并不属实|不属实|未接受|不代表|未经审计|经审计|未获确认|没有确认|尚未确认|未确认|未披露|尚未披露|尚未支付|尚未完成|尚未|仍须|尚需|尚须|剩余|已付清|已支付完毕|已登记|实施完毕|不含(?:交易费用|手续费|税费|费用)?|不低于|不高于|不超过|未超过|不得超过|不包括|含本数|[（(]含[）)]|附条件生效|以.{0,24}?为准|若.{0,16}?不实|传闻|传言|预计|预亏|预盈|有望|约(?=\s*[\d０-９])|可能|上限|下限|不确定性|累计/gu,
  ],
]

/** A header can locate a separate archived filing, never authenticate bytes.
 * Ignore body references (including the prior version cited by a correction). */
export function pdfHeader(text: string, ranges: PageRange[] | undefined) {
  const first = ranges?.[0]
  if (!first || first.page !== 1 || first.start !== 0 || first.end > text.length) return
  const page = text.slice(0, first.end).normalize('NFKC').replace(/\s+/g, '')
  const match =
    /^(?:[-─]?\d{1,3}[-─]?)?(?:证券|股票)代码:(\d{6})(?:证券|股票)简称:([\p{Script=Han}A-Za-z*]{2,12}?)公告编号:(20\d{2})[-—–](\d{3,5})(?!\d)/u.exec(
      page,
    )
  if (!match) return
  if ((text.match(/(?:证券|股票)\s*代码\s*[:：]/g)?.length ?? 0) !== 1) return
  return { code: match[1], name: match[2], number: match[3] + '-' + match[4] }
}

type FieldSource = { names?: string[]; pageRanges?: PageRange[] }
export function extractFields(text: string, { names = [], pageRanges }: FieldSource = {}): TextField[] {
  const result: TextField[] = []
  const segments = pageRanges ?? [{ page: 0, start: 0, end: text.length }]
  for (const { start: base, end: last, page } of segments) {
    if (base < 0 || last <= base || last > text.length) continue
    const part = text.slice(base, last)
    const add = (type: FieldType, start: number, length: number) => {
      const end = start + length
      if (!length || start < base || end > last) return
      if (result.some((f) => f.start < end && f.end > start)) return
      let contextStart = start,
        contextEnd = end
      while (contextStart > base && !/[。！？!?；;]/.test(text[contextStart - 1])) contextStart--
      while (contextEnd < last && !/[。！？!?；;]/.test(text[contextEnd])) contextEnd++
      if (contextEnd < last) contextEnd++
      result.push({
        type,
        start,
        end,
        raw: text.slice(start, end),
        contextStart,
        contextEnd,
        ...(page ? { page } : {}),
      })
    }
    for (const [type, re, group] of specs) {
      for (const match of part.matchAll(re)) {
        const raw = match[group ?? 0]
        const offset = group ? match[0].lastIndexOf(raw) : 0
        add(type, base + match.index! + offset, raw.trimEnd().length)
      }
    }
    for (const name of names) {
      if (!name || name.length < 2) continue
      const offset = part.indexOf(name)
      if (offset >= 0) add('主体', base + offset, name.length)
    }
  }
  return result.sort((a, b) => a.start - b.start)
}
