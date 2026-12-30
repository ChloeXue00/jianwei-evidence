import { attributed } from './provenance.ts'
import { isRecord } from './data.ts'
import { chronicle } from './engine.ts'
import { parseWall, visibleKey } from './time.ts'
import type { Evidence, Story } from './types.ts'

// Current catalog entries contain editorial wording and retrospective references.
// Only source-time fields belong in the public replay. Capture and maintenance
// times are retained as audit metadata; neither can serve as a disclosure date.
const edition = /(?<!\d)20\d{2}-\d{3,5}(?!\d)/g

function projectRow(e: Evidence, visible: Evidence[]): Evidence {
  const same = visible.filter((r) => r.story === e.story)
  const prior = same.filter((r) => visibleKey(r.published) < visibleKey(e.published))
  const issued = new Set(same.filter((r) => r.grade === 'A').map((r) => r.number))
  const mentionsHidden = (s = '') => Array.from(s.matchAll(edition)).some((m) => !issued.has(m[0]))
  const row: Evidence = { ...e }
  // Keep a missing dependency missing for the decision gate. Do not reveal
  // the opaque id of a version that has not yet been published.
  const reference = (id: string) => (prior.some((r) => r.id === id) ? id : '前序材料')
  if (e.requires) row.requires = [...new Set(e.requires.map(reference))]
  if (e.replaces) row.replaces = reference(e.replaces)
  if (e.grade !== 'A' && mentionsHidden(e.number)) delete row.number
  if (mentionsHidden(e.timeNote)) delete row.timeNote
  if (mentionsHidden(e.origin)) delete row.origin
  if (mentionsHidden(e.title)) row.title = e.source + '报道'
  if (mentionsHidden(e.location)) row.location = e.page ? '第 ' + e.page + ' 页' : '报道正文'
  // A reporter may describe a filing before the exchange directory lists
  // the original. Neither its number nor even the later family id belongs
  // to the earlier attribution. The link appears once both endpoints exist.
  if (e.role === 'reported-deny') {
    const original = same.find(
      (r) =>
        r.grade === 'A' &&
        r.role === 'deny' &&
        r.family === e.family &&
        !!r.origin &&
        r.origin === e.origin,
    )
    if (!original) {
      row.family = 'media:' + e.id
      delete row.origin
      delete row.number
      row.detail = '目前能核对的是' + e.source + '的转述，缺少可见公告原件。不能倒推上线时间。'
      row.label = '媒体转述否认，原件待核'
    }
  }
  if (e.role === 'rumor' && e.grade === 'D') {
    const money = e.quote.match(/[\d,.]+(?:亿|万)?美元/)?.[0]
    if (money) {
      row.label = '网传' + (/特斯拉/.test(e.quote) ? '特斯拉' : '客户') + '下单'
      row.detail = '报道中的 ' + money + ' 仅为传闻。未取得可核验的交易原件。'
    } else if (/核实|核查/.test(e.quote)) {
      row.label = e.source + '转述核实进度'
      row.detail = '报道转述正在核实，不能据此确认订单。'
    }
  }
  if (e.role === 'forecast') {
    row.label = '业绩预告'
    const range = /([-−]?[\d,]+(?:\.\d+)?)\s*[～~至]\s*([-−]?[\d,]+(?:\.\d+)?)/.exec(e.quote)
    row.detail =
      range && /归属于上市公司股东|归母/.test(e.quote) && /万元/.test(e.location)
        ? '预计归母净利润 ' + range[1] + ' 万至 ' + range[2] + ' 万元。预告未经审计。'
        : e.quote
  }
  if (e.role === 'transfer') {
    const pending = e.also?.find((q) => /尚需.*支付/.test(q))
    row.label = pending && /已登记/.test(e.quote) ? '股权已登记，仍有余款待付' : '股权登记进展'
    const balance = pending?.match(
      /尚需.*?支付剩余(第[一二三四五六七八九十\d]+期).*?([\d.,]+)([万亿]?元)/,
    )
    row.detail =
      balance && /已登记/.test(e.quote)
        ? '股权登记已完成，' + balance[1] + '仍有 ' + balance[2] + ' ' + balance[3] + '待付。'
        : e.quote + '。' + (pending ? pending + '。' : '没有可供核实的余款原句。')
  }
  if (e.role === 'plan' && /最终交易文件/.test(e.quote)) {
    row.label = '对外投资尚在筹划'
    row.detail = e.quote + '。'
  }
  if (e.role === 'update' && /附条件生效/.test(e.quote)) {
    const price = e.also?.find((q) => /交易金额/.test(q))
    row.label = '签署附条件生效的协议'
    row.detail = (price ? '协议约定' + price + '。' : '未见协议金额原句。') + '签约不能证明履行完毕。'
  }
  if (e.role === 'update' && /第一笔转让价款/.test(e.quote)) {
    row.label = '首笔转让价款进展'
    row.detail = e.quote + '。只能确认这笔付款。'
  }
  if (e.role === 'update' && /交割日/.test(e.quote)) {
    // The first installment must be the same transaction's explicit
    // dependency, not an earlier document containing a similar amount.
    const p1 = prior.find(
      (r) =>
        e.requires?.includes(r.id) &&
        r.grade === 'A' &&
        r.role === 'update' &&
        /已.*支付完毕.*第一笔转让价款/.test(r.quote) &&
        !prior.some((p) => p.replaces === r.id),
    )
    const p2 = e.also?.find((q) => /第二笔转让价款/.test(q))
    const amount = (q?: string) => Number(q?.match(/转让价款人民币([\d.]+)亿元/)?.[1])
    const paid = amount(p1?.quote) + amount(p2)
    row.label = '确定交割日' + (p2 ? '，披露第二笔付款' : '')
    const on = e.quote.match(/(\d{4}年\d{1,2}月\d{1,2}日)为本次交易的交割日/)?.[1]
    row.detail =
      (Number.isFinite(paid) ? '前两笔合计 ' + Number(paid.toFixed(6)) + ' 亿元人民币。' : '') +
      (on ? '交割日为 ' + on + '。' : e.quote + '。')
    if (e.also?.some((q) => /尽快办理.*登记/.test(q))) row.detail += '工商变更尚待办理。'
  }
  if (e.role === 'update' && e.validThrough) {
    const duration = e.also?.find((q) => /实施期限.*董事会/.test(q))
    const base = prior.find(
      (r) =>
        r.role === 'plan' &&
        r.occurred &&
        parseWall(r.occurred) &&
        [r.quote, ...(r.also ?? [])].some((q) => {
          const [year, m, d] = r.occurred!.split('-')
          return q.includes(year + '年' + Number(m) + '月' + Number(d) + '日')
        }),
    )
    const months = Number(duration?.match(/之日起(\d+)个月内/)?.[1])
    const start = base?.occurred
    if (start && months) {
      const d = new Date(start.slice(0, 10) + 'T00:00:00Z')
      d.setUTCMonth(d.getUTCMonth() + months)
      if (d.toISOString().slice(0, 10) !== e.validThrough) delete row.validThrough
    } else delete row.validThrough
    const first = e.quote.match(/实施了首次回购，回购股份数量为([\d,]+股)/)?.[1]
    row.detail =
      (first ? '回购已开始，首次回购 ' + first + '。' : e.quote + '。') +
      (duration ? duration + '。' : '')
  }
  if (
    (e.requires || e.replaces) &&
    (row.requires?.includes('前序材料') || row.replaces === '前序材料')
  ) {
    row.detail = e.quote + '。缺少可比较的前序材料。'
    row.label = e.title
  }
  if (mentionsHidden(row.label)) row.label = row.title
  if (mentionsHidden(row.detail)) row.detail = row.quote
  return row
}

export function publicSnapshot(records: Evidence[], at: string): Evidence[] {
  if (!parseWall(at)) return []
  const through = visibleKey(at)
  // Select *before* inspecting editorial data, generating vectors or grouping.
  const usable = records.filter(
    (e) =>
      e &&
      !e.local &&
      !e.quarantined &&
      parseWall(e.published) &&
      visibleKey(e.published) <= through &&
      isRecord(e),
  )
  const ordered = chronicle(usable)
  return attributed(ordered.map((e) => projectRow(e, ordered)))
}

// Event headings and matching attributes describe the known subject, not the
// eventual outcome. Do not copy the retrospective catalog description, hints,
// search aliases or cross-document comparisons into an earlier projection.
export function storyAt(story: Story, visible: Evidence[]): Story {
  const { name, code, id } = story
  if (story.own) return story
  const rows = visible.filter((r) => !r.local && !r.quarantined && r.story === id)
  const byId = new Map(rows.map((r) => [r.id, r]))
  const links = story.links.filter((l) => byId.has(l.basis))
  const has = (key: string, q?: string) => {
    const r = byId.get(key)
    return !!r && (!q || r.quote === q || !!r.also?.includes(q))
  }
  const comparisons = story.comparisons.filter((p) => has(p.a, p.left) && has(p.b, p.right))
  const profile: Record<string, [string, string]> = {
    'sanhua-order': ['机器人订单传闻', '获机器人巨额订单？'],
    'seres-yinwang': ['投资引望', '投资引望，进展如何？'],
    'lin-earnings': ['业绩预告', '业绩预告披露了什么？'],
    'guoke-buyback': ['股份回购', '股份回购进展如何？'],
  }
  const [short, question] = rows.length && profile[id] ? profile[id] : ['公开材料', '有可核对的披露吗？']
  const original = rows.flatMap((r) => [r.quote, ...(r.also ?? [])]).join(' ')
  const terms = new Set([
    name,
    code,
    code.split('.')[0],
    ...links.flatMap((l) => [l.name, l.code]).filter(Boolean),
  ])
  for (const word of original.match(
    /线性执行器|特斯拉|Optimus|机器人|订单|采访|引望|华为|股权|过户|转让|股东|净利润|回购|实施期限|补充|交割日/g,
  ) ?? [])
    terms.add(word)
  return {
    id,
    name,
    code,
    short,
    question: name + question,
    description: name + ' ' + short,
    terms: [...terms],
    links,
    comparisons,
  }
}
