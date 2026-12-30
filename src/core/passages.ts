import { publicSnapshot } from './temporal.ts'
import { rank } from './engine.ts'
import { pageFor } from './data.ts'
import { parseWall, visibleKey } from './time.ts'
import { overlap, normalize } from './routing.ts'
import type { Evidence, Story } from './types.ts'

export interface Passage {
  id: string
  row: Evidence
  quote: string
  indexText: string
  page?: number
  index: number
}

export function excerpts(records: Evidence[], subject: Story, cutoff: string): Passage[] {
  if (subject.own || !parseWall(cutoff)) return []
  return publicSnapshot(records, cutoff)
    .filter((r) => r.story === subject.id)
    .flatMap((row) =>
      [row.quote, ...(row.also ?? [])].map((quote, index) => ({
        id: row.id + ':' + index,
        index,
        quote,
        row,
        page: pageFor(row, quote),
        indexText: [subject.name, quote].join(' '),
      })),
    )
}
// The original passages are never shortened by slicing characters. A folded
// excerpt is a selection of complete source fields. The omitted fields remain
// available from the source reader.
export function fieldLabel(p: Passage) {
  const { row, quote, index } = p
  if (!index)
    return row.role === 'transfer'
      ? '过户登记'
      : row.role === 'correct'
        ? '预告修正'
        : row.role === 'deny'
          ? '澄清原句'
          : row.role === 'forecast'
            ? '初次预告'
            : row.role === 'complete'
              ? '完成情况'
              : row.kind === '传闻'
                ? '传闻原话'
                : row.role === 'final'
                  ? '年报原表'
                  : row.role === 'reported-deny'
                    ? '媒体转述'
                    : '原文摘句'
  if (/交易金额为人民币/.test(quote)) return '协议对价'
  if (row.role === 'plan' && /^\d{4}年\d{1,2}月\d{1,2}日$/.test(quote))
    return index === 1 ? '董事会通过日' : '方案披露日'
  if (row.role === 'trace' && /发帖/.test(quote)) return '报道追溯的发帖时间'
  if (row.role === 'trace' && /引用/.test(quote)) return '转引时间'
  if (row.role === 'trace') return '报道追溯的时间'
  if (/办理完毕.*过户/.test(quote)) return '过户日期'
  if (/尚需.{0,30}(支付|价款)/.test(quote)) return '待付尾款'
  if (/第二笔/.test(quote)) return /第一笔/.test(quote) ? '前两笔付款' : '第二笔付款'
  if (/累计回购/.test(quote)) return '累计数量'
  if (/不含交易费用/.test(quote)) return '成交金额'
  if (/工商变更登记|过户手续/.test(quote)) return '登记安排'
  if (/净利润为/.test(quote)) return '净利润'
  if (/递延所得税/.test(quote)) return '修正原因'
  if (/采访/.test(quote)) return '采访说明'
  if (/实施期限/.test(quote)) return '回购期限'
  if (/不低于/.test(quote)) return '资金范围'
  return '补充字段 ' + index
}
export function excerptLocation(p: Passage) {
  if (p.index === 0 || !p.page) return p.row.location
  return '第 ' + p.page + ' 页 · ' + fieldLabel(p)
}
export const sizeOf = (s: string) => Array.from(s).length

function words(text: string) {
  const chunks =
    text
      .normalize('NFKC')
      .toLowerCase()
      .replace(/(?<=\d),(?=\d)/g, '')
      .match(/[\p{Script=Han}]+|\d+(?:\.\d+)?%?|[a-z]+/gu) ?? []
  return chunks.flatMap((seg) => {
    const c = Array.from(seg)
    return !/[\p{Script=Han}]/u.test(seg) || c.length === 1 ? [seg] : c.slice(1).map((v, i) => c[i] + v)
  })
}
export function lexicon(chunks: Passage[]) {
  const df = new Map<string, number>()
  const docs = chunks.map((chunk) => {
    const tf = new Map<string, number>()
    const tokens = words(chunk.indexText)
    for (const token of tokens) tf.set(token, (tf.get(token) ?? 0) + 1)
    for (const token of tf.keys()) df.set(token, (df.get(token) ?? 0) + 1)
    return { chunk, tf, len: tokens.length }
  })
  const n = docs.length
  const mean = docs.reduce((s, d) => s + d.len, 0) / Math.max(n, 1) || 1
  return (text: string) => {
    const query = new Set(words(text))
    return docs
      .map(({ chunk, tf, len }) => {
        let score = 0
        for (const term of query) {
          const f = tf.get(term) ?? 0
          if (!f) continue
          const num = df.get(term)!
          score +=
            (Math.log1p((n - num + 0.5) / (num + 0.5)) * 2.2 * f) /
            (f + 1.2 * (0.25 + (0.75 * len) / mean))
        }
        return { chunk, score }
      })
      .sort(order)
  }
}
export type Hit = { chunk: Passage; score: number }
export function order(a: Hit, b: Hit) {
  return (
    b.score - a.score ||
    visibleKey(b.chunk.row.published).localeCompare(visibleKey(a.chunk.row.published)) ||
    a.chunk.id.localeCompare(b.chunk.id)
  )
}
export const lexicalScore = (q: string, c: Passage) =>
  Math.max(overlap(q, c.indexText), overlap(q, c.quote))
export function numberMatches(text: string, chunks: Passage[]) {
  const ids = new Set(
    Array.from(
      text.normalize('NFKC').matchAll(/(?<!\d)(20\d\d)[-—–](\d{3,5})(?!\d)/g),
      (m) => m[1] + '-' + m[2],
    ),
  )
  if (!ids.size) return
  return chunks.filter((c) => !!c.row.number && ids.has(c.row.number) && c.row.grade === 'A')
}

// Labels here control search relevance only, never whether a claim is true.
// Match raw clauses first, paying special attention to negation and conditions.
const attributes: Array<[RegExp, RegExp]> = [
  [/过户|登记|名下|工商变更/, /过户|已登记|变更登记/],
  [/交割/, /交割日/],
  [/转让价款|尾款|支付|付清|付完|欠|结清|付钱|打款|到位|还差|剩余|第[一二三]笔/, /支付|价款|对价/],
  [/尾款|待付|还有|尚欠|剩余|第三(笔|期)/, /第三(笔|期)|尚需|全部对价/],
  [/第一笔|首笔|头一笔|首期/, /第一笔/],
  [/第二笔|第二期|前两笔|第2笔/, /第二笔/],
  [/协议|收购价|总价|总对价|签约|签署/, /附条件|交易金额|签署/],
  [/受让|转让方|签下|跟谁签/, /华为|引望签署|受让方|转让方/],
  [/公告|否认|澄清|辟谣|不属实|承认|确认/, /不属实|核实/],
  [
    /客户回应|客户说|特斯拉.{0,6}(回应|回复|说|表态)|公开信息|可供|买家|对外|回应了什么/,
    /对外传播|官方信息/,
  ],
  [/记者|采访|受访|致电|电话/, /采访|紧急核实/],
  [/金额|几亿|美元|价值|多大|多少钱|订单.{0,6}数/, /美元|价款|交易金额|金额|交易费用/],
  [/首发|最早|发帖|网帖|删帖|帖子|溯源|股吧/, /发帖|该帖|推文|股吧/],
  [/首发|何时发|几点发|发帖时间|谁先发|发在|发了帖/, /发帖称|首发于/],
  [/转引|转发时间|何时引用|转述时间/, /引用上述|转发自/],
  [/结果公告|完成了没|最终结果|做完|买完|宣告完成/, /实施完毕|已支付完毕本次交易的全部对价/],
  [/量产|乐观|商业化|假设|前提|观点|能证实|收入增长|预测收入/, /有望|不确定性/],
  [/最初|起初|首次|第一版|原先|原预计|第一天/, /首次|预告|净利润850/],
  [/业绩|净利润|盈亏|净利|归母|预亏|预盈/, /利润|～/],
  [/修正|改口|下调|由盈转亏|更正/, /～.*～|转为亏损/],
  [/原因|为什么|为何|解释|税率|所得税|怎么会/, /导致|由于|所得税/],
  [/年报|审计|最终|实际|原表/, /经审计|净利润.{0,8}-[\d,]+\.\d+/],
  [/花了|成交额|手续费|含税|交易费用|成交金额|不含费/, /交易费用|成交总金额/],
  [/股数|多少股|几股|累计数量|买了多少|回购量|累计.{0,5}数量/, /股.*数量|累计回购/],
  [/上限|下限|资金范围|最低|最高|预算|资金总额/, /不低于|不超过/],
  [/回购期限|届满|到期|起算|有效期|截止|几个月|时限|多久/, /实施期限|个月内|审议通过/],
  [/回购.{0,8}(完成|实施完|结束|买完|到期|完毕)|终期|届满/, /实施完毕/],
]
// Source names refer to a speaker, not another vote for that speaker's claim.
function sourceRequested(query: string, p: Passage) {
  if (p.row.grade === 'A') return false
  const name = normalize(p.row.source)
  const short = name.replace(/新闻|财经$/, '')
  return (
    query.includes(name) || (short.length >= 2 && !/第[一二三]$/.test(short) && query.includes(short))
  )
}
function mentionedDate(query: string, p: Passage) {
  const dates = Array.from(query.matchAll(/(?:(20\d\d)年)?(\d{1,2})月(\d{1,2})[日号]/g))
  return dates.some(([, y, m, d]) => {
    const key = Number(m) + '月' + Number(d) + '日'
    return p.quote.includes((y ? y + '年' : '') + key)
  })
}
function relevance(text: string, p: Passage) {
  const t = normalize(text)
  let count = Number(sourceRequested(t, p)) + Number(mentionedDate(t, p))
  // A provenance query targets explicit attribution, including the different
  // wordings of the same report. The size of the group never increases score.
  if (/同源|来源|转发|转载|转述|多家|几组|几次确认|独立信源/.test(t) && p.row.origin) {
    const requestedNotice = /公告|澄清|否认|澎湃|公司原件/.test(t)
    if (p.row.role === 'rumor' && !requestedNotice) count += 1.5
    if (requestedNotice && (p.row.role === 'reported-deny' || p.row.role === 'deny') && !p.index)
      count += 1.45
  }
  if (/订单.*(?:金额|几亿)|传闻.*(?:数|金额)|(?:金额|美元).*订单/.test(t) && /美元/.test(p.quote))
    count += 2
  if (/金额|传言|传闻|订单/.test(t) && /确认|公司|否认|澄清/.test(t) && /传言不属实/.test(p.quote))
    count += 0.74
  for (const [question, excerpt] of attributes) if (question.test(t) && excerpt.test(p.quote)) count++
  // A shared label may name the subject, but the requested number or predicate
  // should be present in the actual excerpt.
  const values =
    text
      .normalize('NFKC')
      .replaceAll(',', '')
      .match(/\d+(?:\.\d+)?/g) ?? []
  const raw = p.quote.normalize('NFKC').replaceAll(',', '')
  if (values.some((v) => v.length >= 3 && raw.includes(v))) count += 1
  const excerpt = overlap(text, p.quote)
  return count + excerpt
}
export function rerank(text: string, hits: Hit[]) {
  const mostRecent = hits.reduce(
    (m, { chunk: c }) => (visibleKey(c.row.published) > m ? visibleKey(c.row.published) : m),
    '',
  )
  const historical = /最初|当时|首次|此前|上一|最早|那时|第一版/.test(text)
  const replaced = new Set(hits.map(({ chunk: c }) => c.row.replaces).filter(Boolean))
  const numbered = numberMatches(
    text,
    hits.map((h) => h.chunk),
  )
  return hits
    .filter((h) => !numbered || numbered.includes(h.chunk))
    .map(({ chunk: p }, i) => {
      const { row } = p
      const formal = /公司|公告|官方|原件|披露/.test(text)
      const older = !!replaced.has(row.id)
      let weight = rank(row) * 0.05
      if (formal && row.grade === 'A') weight += 0.3
      if (!historical && older) weight -= 0.42
      if (!historical && visibleKey(row.published) === mostRecent) weight += 0.1
      if (historical && older) weight += 0.2
      if (/最初|首次|起初|第一版/.test(text) && ['forecast', 'plan'].includes(row.role)) weight += 0.38
      if (/年报|年度报告/.test(text) && row.role === 'final') weight += 0.52
      if (/最终|终期|合计|最后|一共|实际完成/.test(text) && row.role === 'complete') weight += 0.85
      if (/最初|首次|第一版/.test(text) && /首次/.test(p.quote)) weight += 0.85
      if (
        /哪天|何日|什么时候|日期|同一天|几月|时间|哪日|哪一年|何时/.test(text) &&
        /\d+月\d+日/.test(p.quote)
      )
        weight += 0.65
      if (/首发|最早|转发|删帖|首帖/.test(text) && /删除|无法/.test(p.quote)) weight += 0.5
      if (/期限|到期|起算|哪天通过/.test(text) && row.role === 'plan' && row.occurred) {
        const [year, month, day] = row.occurred.split('-')
        if (p.quote.includes(year + '年' + Number(month) + '月' + Number(day) + '日')) weight += 1.45
      }
      if (/过户时|登记时|当时.*尾款|名下那/.test(text) && row.role === 'transfer') weight += 0.75
      if (/传闻|网传|谣言|传言|首发/.test(text) && row.kind === '传闻') weight += 0.22
      return { chunk: p, score: relevance(text, p) + weight + 1.5 / (i + 2) }
    })
    .sort(order)
}

export function distinctDocuments(list: Hit[]) {
  const seen = new Set<string>()
  return list.filter(({ chunk }) => !seen.has(chunk.row.id) && !!seen.add(chunk.row.id))
}
export function relevantQuotes(
  text: string,
  records: Evidence[],
  company: Story,
  at: string,
  limit = 3,
) {
  const pool = excerpts(records, company, at)
  const ranking = rerank(text, lexicon(pool)(text))
  const direct = ranking.filter(
    ({ chunk, score }) =>
      relevance(text, chunk) > 0 || score >= 1.6 || numberMatches(text, [chunk])?.length,
  )
  const picked: Passage[] = []
  for (const { chunk } of direct) {
    // If the question compares named outlets, keep each named wording under
    // its shared origin. Never count their claims as independent sources.
    if (
      picked.some(
        (p) =>
          p.row.family === chunk.row.family &&
          p.row.id !== chunk.row.id &&
          !(
            sourceRequested(normalize(text), p) &&
            sourceRequested(normalize(text), chunk) &&
            p.row.source !== chunk.row.source &&
            p.quote !== chunk.quote
          ),
      )
    )
      continue
    picked.push(chunk)
    if (picked.length === limit) break
  }
  return picked
}
