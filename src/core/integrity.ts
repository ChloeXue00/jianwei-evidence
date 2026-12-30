import { unboundClaim } from '../data/assertions.ts'
import { isRecord } from './data.ts'
import { ranges, numberValue, ownership } from './graphFields.ts'
import { parseWall, visibleKey } from './time.ts'
import type { Evidence } from './types.ts'

type Reference = { row: Evidence; quote: string; label: string }
export type IntegrityIssue = {
  summary: string
  reason: string
  /** Direct citations shown under a short answer. */
  refs: Reference[]
  /** Every premise, including all operands used to check a balance. */
  fullRefs: Reference[]
}
const source = (row: Evidence, label: string, quote = row.quote): Reference => ({ row, quote, label })
const disagree = (summary: string, reason: string, ...refs: Reference[]): IntegrityIssue => {
  // Drop internal numeric values. A proof is serializable, source text only.
  const fullRefs = refs.map(({ row, label, quote }) => source(row, label, quote))
  return { summary, reason, refs: fullRefs.slice(0, 3), fullRefs }
}
const quotes = (row: Evidence) => [row.quote, ...(row.also ?? [])]
const before = (a: Evidence, b: Evidence) => visibleKey(a.published) < visibleKey(b.published)
const financial = (e: Evidence) => e.grade === 'A' && e.kind === '事实' && !e.quarantined && !e.local
const annual = (r: Evidence) =>
  /年度|年报|业绩预告|净利润/.test([r.occurred, r.title, r.location, r.quote].join(''))

/** Accept only visible, structurally valid public records. Ask passes the
 * already scoped rows. Pass an explicit time when starting with a catalog. */
export function integrityIssue(visible: Evidence[], at?: string): IntegrityIssue | undefined {
  if (at !== undefined && !parseWall(at)) return
  const limit = at && visibleKey(at)
  for (const row of visible) {
    if (
      !row ||
      row.local ||
      row.quarantined ||
      !parseWall(row.published) ||
      (limit && visibleKey(row.published) > limit) ||
      !isRecord(row)
    )
      continue
    const issue = unboundClaim(row)
    if (
      issue &&
      !visible.some(
        (n) =>
          n.story === row.story &&
          n.role === row.role &&
          !n.local &&
          !n.quarantined &&
          n.replaces === row.id &&
          isRecord(n) &&
          before(row, n) &&
          (!limit || visibleKey(n.published) <= limit),
      )
    )
      return disagree(
        issue + '请先核对原文中的交易双方与事项。',
        '该原句不能与其他材料合并判断。',
        source(row, '归属待核'),
      )
  }
  const rows = visible
    .filter(
      (e) =>
        e &&
        !e.local &&
        !e.quarantined &&
        parseWall(e.published) &&
        (!limit || visibleKey(e.published) <= limit) &&
        e.kind === '事实' &&
        ['A', 'B'].includes(e.grade) &&
        isRecord(e),
    )
    .sort((a, b) => visibleKey(b.published).localeCompare(visibleKey(a.published)))
  for (const r of rows) {
    if (r.grade === 'B' && rows.some((n) => n.story === r.story && financial(n) && n.role !== 'trace'))
      continue
    if (
      rows.some(
        (n) =>
          n.story === r.story &&
          n.grade === r.grade &&
          before(r, n) &&
          n.replaces === r.id &&
          n.role === r.role,
      )
    )
      continue
    const history = rows.filter((a) => a.story === r.story && before(a, r) && financial(a))
    const problem =
      literalConflict(r) ??
      (!financial(r) ? undefined : (versionConflict(r, history) ?? paymentConflict(r, history)))
    if (problem) return problem
  }
}

const settlement = (r: Evidence) =>
  r.role === 'complete' &&
  /转让价款|全部对价|交易价款|重大资产购买|支付完毕|付清/.test([r.title, ...quotes(r)].join(' '))
const settled = (q: string) =>
  /已(?:经)?支付完毕(?:本次交易的)?全部(?:对价|价款)|已(?:经)?付清(?:本次交易的)?全部(?:对价|价款)/.test(
    q,
  )
const blocked =
  /尚未|未能|没有|并未|暂未|未支付|未付清|未完成|未实施|未登记|拟支付|预计|计划支付|尚需|将于|待支付|未全部|并非/
const denies = (q: string) =>
  /(?:传言|传闻|消息|说法)(?:并)?不属实|否认|并无此事/.test(q) &&
  !/没有否认|未否认|并未否认|并非不属实|并非.*传[闻言]不属实/.test(q)

function literalConflict(row: Evidence) {
  const q = row.quote
  const fail = (message: string) =>
    disagree(message, '原句与材料标注不一致。请核对披露版本及限定词。', source(row, '原句待核'))
  if ((row.role === 'deny' || row.role === 'reported-deny') && !denies(q))
    return fail('原句不支持“否认”的标注，无法据此判定传闻真伪。')
  if (row.role === 'confirm' && /尚未确认|未签订|未收到订单|没有签约|合同未生效/.test(q))
    return fail('原句未确认这项交易，不能依据确认标注判断。')
  if (row.role === 'update') {
    const neg = quotes(row).find(
      (s) =>
        /第[一二三]笔转让价款/.test(s) && /未支付|未能支付|拟支付|计划支付|尚待支付|无需支付/.test(s),
    )
    if (neg)
      return disagree(
        '分期价款原句含有未付或计划支付的限制，不能将该笔计作已付。',
        '请核对付款条件和实际支付进度。',
        source(row, '付款原句', neg),
      )
  }
  if (settlement(row) && (!settled(q) || blocked.test(q))) {
    const term = q.match(/(?:尚未|未能|并未|没有|暂未|未)(?:全部)?(?:支付完毕|付清|支付)/)?.[0]
    return fail(
      (term ? '原句写明“' + term + '”。' : '原句未明确全部款项已结清。') +
        '付款状态与完成标注不一致，不能确认结清。',
    )
  }
  if (
    row.role === 'complete' &&
    /回购/.test([row.title, ...quotes(row)].join(' ')) &&
    (blocked.test(q) || !/回购方案(?:已|已经)?实施完毕/.test(q))
  )
    return fail('回购原句与完成标注不一致，不能仅凭期限或累计金额判定实施完毕。')
  if (
    row.role === 'transfer' &&
    /股权|过户|登记/.test(q) &&
    (blocked.test(q) || !/(?:股权已登记至|已(?:完成|办理完毕).*过户)/.test(q))
  )
    return fail('股权登记原句与过户标注不一致，不能确认登记完成。')
  if (row.role === 'pending' && /(?:明确否认|确认属实|确认签订)/.test(q))
    return fail('原句与待核标注不一致，请核对受访者和完整表述。')
  return undefined
}

/** Keep the literal unit for the reader. Arithmetic uses integer fen; terms
 * from a different currency are never summed, scaled or converted to RMB. */
type Amount = { raw: string; unit: string; fen?: bigint }
interface Item extends Reference {
  amount: Amount
}
const printed = (a: Amount) => a.raw + ' ' + a.unit
const scales: Record<string, number> = { 元: 2, 万元: 6, 亿元: 10 }
function amount(raw: string, unit: string): Amount {
  const s = raw.replace('−', '-')
  const parts = /^([+-]?)((?:\d{1,3}(?:,\d{3})+|\d+))(?:\.(\d+))?$/.exec(s)
  const scale = scales[unit]
  if (!parts || scale === undefined) return { raw, unit }
  const fraction = parts[3] || ''
  if (/[1-9]/.test(fraction.slice(scale))) return { raw, unit }
  const digits = parts[2].replace(/,/g, '') + fraction.slice(0, scale).padEnd(scale, '0')
  return { raw, unit, fen: BigInt(digits) * (parts[1] === '-' ? -1n : 1n) }
}
function findMoney(row: Evidence | undefined, marker: RegExp, label: string): Item | undefined {
  if (!row) return
  for (const quote of quotes(row)) {
    const prefix = quote.match(marker)
    if (!prefix) continue
    const m = quote
      .slice(prefix.index! + prefix[0].length)
      .match(/^\s*(人民币|美元|港元|欧元)?\s*([-−+]?[\d,]+(?:\.\d+)?)\s*([亿万]?(?:美元|港元|欧元|元))/)
    if (m)
      return {
        ...source(row, label, quote),
        amount: amount(m[2], m[1] && m[1] !== '人民币' ? m[1] + m[3] : m[3]),
      }
  }
}
// An exact rounded display comparison. Never round the table value before
// checking whether it falls inside a forecast interval.
function samePrecision(raw: bigint, a: Amount) {
  if (a.fen === undefined) return false
  const dp = a.raw.split('.')[1]?.length ?? 0
  const step = 10n ** BigInt(Math.max(0, scales[a.unit] - dp))
  const abs = raw < 0n ? -raw : raw
  return ((abs + step / 2n) / step) * step * (raw < 0n ? -1n : 1n) === a.fen
}
function unitOf(r: Evidence) {
  return r.location.match(/单位(?:为|[：:])\s*(?:人民币)?\s*([万亿]?元)/)?.[1]
}
function tableAmount(r: Evidence) {
  const raw = r.quote.match(/净利润\s*([-−+]?[\d,.]+)/)?.[1]
  const unit = unitOf(r)
  return raw && unit ? amount(raw, unit) : undefined
}
const period = (r: Evidence) => r.occurred?.match(/^(\d{4})\s*年度$/)?.[1]
function rangePosition(a: Amount, earlier: Evidence | undefined) {
  const q = earlier && ranges(earlier.quote).at(-1)
  const unit = earlier && unitOf(earlier)
  if (!q || !unit || a.fen === undefined) return ''
  const [lo, hi] = q.map((v) => amount(v, unit).fen)
  if (lo === undefined || hi === undefined || lo > hi) return ''
  return a.fen < lo ? '低于区间下限' : a.fen > hi ? '高于区间上限' : '落在修正区间内'
}
const linked = (r: Evidence, p: Evidence) => r.replaces === p.id || !!r.requires?.includes(p.id)
function versionConflict(row: Evidence, history: Evidence[]): IntegrityIssue | undefined {
  if (!['forecast', 'correct', 'final'].includes(row.role) || !annual(row)) return
  const year = period(row)
  const versions = history.filter((p) => linked(row, p))
  const self = source(row, '本版原表')
  const written = [row.title, ...quotes(row)].flatMap((q) =>
    [...q.matchAll(/(20\d{2})\s*年(?:度|年报|业绩)/g)].map((x) => x[1]),
  )
  if (year && written.some((v) => v !== year))
    return disagree(
      '本版的报告期与标题或原句不一致，暂停比较。',
      '请核对所指年度，不按披露年份代替业绩报告期。',
      self,
    )
  for (const prev of versions) {
    const other = source(prev, '所引前版')
    if (prev.source !== row.source)
      return disagree(
        '当前披露与所引前版的发布主体不一致，不能合并比较。',
        '请核对发行人和公告编号。',
        self,
        other,
      )
    const prior = period(prev)
    if (year && prior && prior !== year)
      return disagree(
        '本版对应 ' + year + ' 年度，所引前版对应 ' + prior + ' 年度。报告期不一致，不能比较或替代。',
        '请核对同一报告期的公告和原表。',
        self,
        other,
      )
    if (!year || !prior)
      return disagree(
        '前后版本的报告期无法对应，暂停比较。',
        '请核对原始表头的年度和期间。',
        self,
        other,
      )
    if (
      /扣非|扣除非经常性/.test(row.quote + row.location) !==
      /扣非|扣除非经常性/.test(prev.quote + prev.location)
    )
      return disagree(
        '本版与前版使用不同利润指标，不能把扣非与归母净利润直接对照。',
        '请核对原表的行名及期间。',
        self,
        other,
      )
    if (row.role === 'correct' && prev.role === 'forecast') {
      const initial = ranges(prev.quote)[0],
        old = ranges(row.quote)[0]
      const a = unitOf(prev),
        b = unitOf(row)
      if (initial && old && a && b && initial.some((x, i) => amount(x, a).fen !== amount(old[i], b).fen))
        return disagree(
          '修正表列示的原预计与前版预告存在差异，暂不判断变化幅度。',
          '请核对原预计列、单位与正负号。',
          self,
          other,
        )
    }
  }
  if (row.role === 'forecast' || row.role === 'correct') {
    const intervals = ranges(row.quote)
    if (intervals.some(([lo, hi]) => numberValue(lo) > numberValue(hi)))
      return disagree('原表的区间上下限顺序异常，暂不比较。', '请核对原表列名和负号。', self)
    return
  }
  const table = tableAmount(row)
  const body = findMoney(row, /净利润为/, '正文金额')
  if (!table || table.fen === undefined || !body) return
  if (!samePrecision(table.fen, body.amount)) {
    const prev = versions.find((p) => p.role === 'correct')
    const pos = prev && table.unit === '元' && period(prev) === year ? rangePosition(table, prev) : ''
    const extra = pos && prev ? [source(prev, '修正区间')] : []
    return disagree(
      '年报原表为 ' +
        printed(table) +
        (pos ? '，单看原表' + pos : '') +
        '。正文写为 ' +
        printed(body.amount) +
        '，按标注单位核算后存在差异，暂不采用合并结果。',
      '核对合并口径、表头单位和正文的舍入精度。',
      self,
      body,
      ...extra,
    )
  }
}

const firstPayment = (r?: Evidence) => findMoney(r, /第一笔转让价款/, '第一笔价款')
const secondPayment = (r?: Evidence) => findMoney(r, /第二笔转让价款/, '第二笔价款')
const lastPayment = (r?: Evidence) => findMoney(r, /第三笔转让价款/, '第三笔价款')
const remaining = (r?: Evidence) =>
  findMoney(r, /剩余第[一二三四五六七八九十\d]+期(?:交易|转让)价款/, '过户时的余款')
const price = (r?: Evidence) => findMoney(r, /交易金额为/, '协议总价')
const signing = (r: Evidence) => r.role === 'update' && /签署.*股权转让协议/.test(r.quote)
const isTransfer = (r: Evidence) => r.role === 'transfer' && /股权|过户|登记/.test(r.quote)
function installments(history: Evidence[], delivery?: Evidence) {
  const second = secondPayment(delivery)
  const prior =
    delivery &&
    history.find(
      (v) =>
        v.role === 'update' &&
        delivery.requires?.includes(v.id) &&
        before(v, delivery) &&
        v.source === delivery.source &&
        /已向.*支付完毕.*第一笔转让价款/.test(v.quote) &&
        !history.some((u) => u.replaces === v.id),
    )
  return { first: firstPayment(prior), second }
}
function paymentConflict(row: Evidence, history: Evidence[]): IntegrityIssue | undefined {
  const reg = isTransfer(row)
  const end = settlement(row)
  const delivery = row.role === 'update' && /交割日/.test(row.quote)
  if (!reg && !end && !delivery) return

  const same = history.filter((p) => p.source === row.source)
  const contracts = same.filter(signing)
  const contract = contracts.length === 1 ? contracts[0] : undefined
  const total = price(contract)
  const title = reg ? row : same.find(isTransfer)
  const balance = remaining(title)
  const third = end ? lastPayment(row) : undefined
  const due = reg ? balance : third
  if (total && contract && title) {
    const a = ownership(total.quote),
      b = ownership(title.quote)
    const buyer = title.quote.match(/登记至(.+?)名下/)?.[1]
    if (
      (Number.isFinite(a) && Number.isFinite(b) && a !== b) ||
      (buyer && !contract.quote.includes(buyer))
    )
      return disagree(
        '过户对象或股权比例与转让协议无法对应，不能合并付款进度。',
        '请先核对受让方及股权比例。',
        source(title, '登记对象'),
        total,
        source(contract, '签约主体'),
      )
  }
  if (
    end &&
    third &&
    balance &&
    (third.amount.fen === undefined || third.amount.fen !== balance.amount.fen)
  )
    return disagree(
      '终期原句列示第三笔 ' +
        printed(third.amount) +
        '，过户原句的余款为 ' +
        printed(balance.amount) +
        '。金额或单位不一致，不能确认结清。',
      '请查找付款条件变更或更正公告。',
      third,
      balance,
    )
  const secondRow = delivery
    ? row
    : same.find((v) => v.role === 'update' && /交割日/.test(v.quote) && !!secondPayment(v))
  const earlier = installments(same, secondRow)
  const one = end ? firstPayment(row) : undefined,
    two = end ? secondPayment(row) : undefined
  for (const [late, prior] of [
    [one, earlier.first],
    [two, earlier.second],
  ]) {
    if (late && prior && (late.amount.fen === undefined || late.amount.fen !== prior.amount.fen))
      return disagree(
        '终期与较早披露的' + prior.label + '不同，暂不汇总。',
        '请核对每笔金额、币种及付款变更。',
        late,
        prior,
      )
  }
  const first = one ?? earlier.first,
    second = two ?? earlier.second
  if (!first || !second || !total || !contract || (!end && !before(contract, first.row))) return
  const p = first.amount.fen,
    q = second.amount.fen,
    t = total.amount.fen
  if (p === undefined || q === undefined || t === undefined)
    return disagree(
      '协议和分期价款的币种或精度无法对应，不能直接相加。',
      '请核对原文金额、币种和单位。',
      total,
      first,
      second,
    )
  if (p < 0n || q < 0n || p + q > t)
    return disagree(
      '前两笔价款与协议总额不符，暂不推算剩余款项。',
      '请核对付款条件是否发生变更。',
      total,
      first,
      second,
    )
  if (due && (due.amount.fen === undefined || due.amount.fen < 0n || p + q + due.amount.fen !== t)) {
    // Keep the filed amounts in view. A difference is not a quoted balance.
    const term = reg ? (due.quote.match(/第[一二三四五六七八九十\d]+期/)?.[0] ?? '该期') : '第三笔'
    return disagree(
      (reg ? '过户公告列示' : '终期公告列示') +
        term +
        '价款 ' +
        printed(due.amount) +
        '，与协议总额及前两笔付款核算不一致。请核对金额和单位，暂不确认余款或结清状态。',
      '核对各期约定及实际付款，不用反推差额替代原句。',
      due,
      total,
      second,
      first,
    )
  }
  return
}

function formatFen(fen: bigint, unit: '元' | '万元' | '亿元') {
  const places = scales[unit]
  const s = (fen < 0n ? -fen : fen).toString().padStart(places + 1, '0')
  const decimals = s.slice(-places).replace(/0+$/, '')
  return (fen < 0n ? '-' : '') + s.slice(0, -places) + (decimals ? '.' + decimals : '')
}
const asText = (label: string, detail: string) => ({ label, detail })
const literal = (r: Evidence) => asText(r.title, r.quote)
function buybackText(r: Evidence, prior: Evidence[]) {
  const spending =
    findMoney(r, /成交总金额为/, '累计金额') ??
    (r.role === 'complete' ? findMoney(r, /^(?=[\d人民币])/, '终期金额') : undefined)
  const shares = quotes(r)
    .join(' ')
    .match(/累计回购(?:公司)?股份([\d,]+)股/)?.[1]
  const fee = spending?.quote.match(/(?:不含|未含|包含|不包括|含|包括)(?:交易费用|手续费)/)?.[0]
  const unit = spending && printed(spending.amount)
  const details = [
    shares ? '累计回购 ' + shares + ' 股' : '',
    unit ? '成交额 ' + unit : '',
    unit ? fee || '摘句未说明是否包含交易费用' : '',
  ]
    .filter(Boolean)
    .join('，')
  if (r.role === 'complete') {
    const earlier = prior.findLast(
      (p) => p.role === 'update' && quotes(p).some((q) => /交易费用/.test(q)),
    )
    const changed = earlier && fee && !quotes(earlier).some((q) => q.includes('（' + fee + '）'))
    return asText(
      '公司披露回购实施结果',
      (details ? details + '。' : '') +
        r.quote +
        '。' +
        (changed ? '前后披露的费用口径不同，请分开核对。' : ''),
    )
  }
  if (spending) {
    const minimum = findMoney(r, /不低于/, '回购下限')
    const eligible = minimum?.amount.fen !== undefined && spending.amount.fen !== undefined
    const reached = eligible && spending.amount.fen! >= minimum!.amount.fen!
    const wording = eligible ? (reached ? '达到' : '未达到') + '金额下限，' : ''
    return asText(
      eligible ? '累计金额' + (reached ? '达到' : '未达到') + '方案下限' : '回购金额进展',
      details + '。' + wording + '尚未看到终期结果。',
    )
  }
  if (shares) return asText('累计回购 ' + shares + ' 股', details + '。累计口径不能再加首次回购数量。')
  const first = r.quote.match(/实施了首次回购，回购股份数量为([\d,]+股)/)?.[1]
  const duration = r.also?.find((q) => /实施期限.*董事会/.test(q))
  if (first)
    return asText(
      '首次回购 ' + first,
      '回购已开始，首次回购 ' + first + '。' + (duration ? duration + '。' : ''),
    )
  return literal(r)
}

/** All displayed facts come from primary excerpts and same-event prior
 * filings. The input row's version-independent label/detail are never used. */
export function evidenceText(row: Evidence, earlier: Evidence[]) {
  const q = row.quote
  const prior = earlier
    .filter((r) => r.story === row.story && financial(r) && before(r, row))
    .sort((a, b) => visibleKey(a.published).localeCompare(visibleKey(b.published)))
  if (row.kind === '事实') {
    const conflict =
      literalConflict(row) ??
      (financial(row)
        ? (versionConflict(row, prior) ?? paymentConflict(row, prior.slice().reverse()))
        : undefined)
    if (conflict) return asText('披露口径待核对', conflict.summary)
  }
  if (row.role === 'pending') {
    if (/没有.*(?:可供对外|官方信息)|未回应/.test(q)) {
      const actor = row.location.match(/向([^，。· ]+)求证/)?.[1]
      return asText(
        (actor || '受访方') + '方面未给出可公开的订单信息',
        row.source +
          '报道了' +
          (actor ? '向' + actor : '') +
          '求证的结果。没有可公开信息，既不确认订单，也不构成否认。',
      )
    }
    return literal(row)
  }
  if (row.role === 'reported-deny')
    return asText('媒体转述否认', row.source + '报道的原句为“' + q + '”。请与公司披露分开核对。')
  if (row.role === 'deny') {
    if (/大额订单.*传[闻言]不属实/.test(q) && !/客户|美元|金额|特斯拉|\d+(亿|万)?元/.test(q))
      return asText(
        '公司公告否认' + (/机器人/.test(q) ? '机器人' : '') + '大额订单传言',
        '公告否认了这笔大额订单，未提及具体客户或金额。',
      )
    return asText('公司澄清原句', q)
  }
  if (row.role === 'rumor') {
    const money = q.match(/[\d,.]+(?:亿|万)?(?:美元|港元|欧元|元)/)?.[0]
    if (money && /传言|传闻|网传/.test(q))
      return asText(
        '网传' + (/特斯拉/.test(q) ? '特斯拉' : '客户') + '下单',
        '报道中的 ' +
          money.replace(/(\d)(?=[亿万美港欧元])/, '$1 ') +
          ' 仅为传闻。未取得可核验的交易原件。',
      )
    if (/核实|核查/.test(q))
      return asText(row.source + '转述核实进度', '报道转述正在核实，不能据此确认订单。')
    return literal(row)
  }
  if (row.role === 'context') {
    if (/有望/.test(q)) return asText('条件推测', q + '。这项推测不能确认订单。')
    if (/不确定性/.test(q)) return asText('受访者谈商业化的不确定性', q + '。行业观点不能证明具体交易。')
  }
  if (row.role === 'trace') {
    if (/经审计.*净利润/.test(q))
      return asText('后续回复引述审计结果', q + '。此处为引述，仍需核对当期原表。')
    if (/删除/.test(q)) return asText('调查追溯到已删帖', q + '。无法由转引认定最早来源。')
    if (/发帖/.test(q)) return asText('报道追溯早期帖子', q + '。不足以认定首发。')
  }
  if (row.role === 'plan' && /最终交易文件/.test(q)) return asText('对外投资尚在筹划', q + '。')
  if (row.role === 'plan' && /审议通过.*回购/.test(q))
    return asText('董事会通过回购方案', q + '。这只能证明方案获批。')
  if (signing(row)) {
    const terms = price(row)
    return asText(
      '签署附条件生效的协议',
      (terms ? '协议约定' + terms.quote + '。' : '未见协议金额原句。') + '签约不能证明履行完毕。',
    )
  }
  if (row.role === 'update' && /第一笔转让价款/.test(q))
    return asText('首笔转让价款进展', q + '。只能核对这笔价款。')
  if (row.role === 'update' && /交割日/.test(q)) {
    const { first, second } = installments(prior, row)
    const a = first?.amount.fen,
      b = second?.amount.fen
    const paid =
      a !== undefined && b !== undefined
        ? '前两笔合计 ' + formatFen(a + b, '亿元') + ' 亿元人民币。'
        : ''
    const date = q.match(/(\d{4}年\d{1,2}月\d{1,2}日)为本次交易的交割日/)?.[1]
    return asText(
      '确定交割日' + (second ? '，披露第二笔付款' : ''),
      paid +
        (date ? '交割日为 ' + date + '。' : q + '。') +
        (row.also?.some((c) => /尽快办理.*登记/.test(c)) ? '工商变更尚待办理。' : ''),
    )
  }
  if (isTransfer(row)) {
    const due = remaining(row)
    const installment = due?.quote.match(/第[一二三四五六七八九十\d]+期/)?.[0]
    if (due && installment && /尚需.*支付/.test(due.quote) && /已登记/.test(q))
      return asText(
        '股权已登记，仍有余款待付',
        '股权登记已完成，' + installment + '仍有 ' + printed(due.amount) + '待付。',
      )
    return asText('股权登记进展', q + '。没有可供核实的余款原句。')
  }
  if (settlement(row)) {
    const p = firstPayment(row)?.amount.fen,
      s = secondPayment(row)?.amount.fen
    const third = lastPayment(row),
      v = third?.amount.fen
    const total =
      p !== undefined && s !== undefined && v !== undefined
        ? '三笔合计 ' + formatFen(p + s + v, '亿元') + ' 亿元人民币。'
        : ''
    const pending = prior.some((r) => isTransfer(r) && remaining(r) && r.source === row.source)
    return asText(
      '终期披露全部对价支付完毕',
      (third ? '第三笔 ' + printed(third.amount) + '。' : '') +
        '公告确认全部对价支付完毕。' +
        total +
        (pending ? '' : '未见过户时的余款原句，不能倒推登记当日的付款状态。'),
    )
  }
  if (annual(row)) {
    const range = ranges(q).at(-1)
    if (row.role === 'forecast' && range && unitOf(row) === '万元' && /归属于上市公司股东|归母/.test(q))
      return asText(
        '业绩预告',
        '预计归母净利润 ' + range[0] + ' 万至 ' + range[1] + ' 万元。预告未经审计。',
      )
    if (row.role === 'correct' && ranges(q).length === 2 && range && unitOf(row) === '万元') {
      return asText(
        '修正业绩预告',
        '修正后的预计区间为 ' + range[0] + ' 万至 ' + range[1] + ' 万元。仍属于预告。',
      )
    }
    if (row.role === 'final') {
      const raw = tableAmount(row)
      const rounded = findMoney(row, /净利润为/, '正文金额')
      const p = prior.find((r) => linked(row, r) && r.role === 'correct' && period(r) === period(row))
      const position = raw && rangePosition(raw, p)
      if (raw)
        return asText(
          '年报披露净利润',
          (period(row) ? period(row) + ' 年度' : '') +
            (/归属于上市公司股东|归母/.test(q) ? '原表归母净利润 ' : '原表净利润 ') +
            printed(raw) +
            '。' +
            (rounded ? '正文为 ' + printed(rounded.amount).replace(/^-/, '−') + '。' : '') +
            (position ? '原表数值' + position + '。' : ''),
        )
    }
  }
  if (quotes(row).some((s) => /回购/.test(s))) return buybackText(row, prior)
  return literal(row)
}

/** A pre-filled deadline is usable only if independently supported by
 * a visible board date and a duration. Other manually dated plans retain
 * their own source-supplied validity bounds. */
export function supportedLimit(row: Evidence, prior: Evidence[]) {
  if (!row.validThrough || row.local || row.role !== 'update' || !/回购/.test(row.quote))
    return row.validThrough
  const clause = row.also?.find((q) => /实施期限.*董事会/.test(q))
  const months = Number(clause?.match(/之日起(\d+)个月内/)?.[1])
  const boards = prior.filter(
    (r) =>
      r.story === row.story &&
      r.source === row.source &&
      financial(r) &&
      r.role === 'plan' &&
      before(r, row) &&
      /审议通过.*回购.*方案/.test(r.quote) &&
      r.occurred &&
      parseWall(r.occurred) &&
      quotes(r).some((q) => {
        const [y, m, d] = r.occurred!.split('-')
        return q === y + '年' + Number(m) + '月' + Number(d) + '日'
      }),
  )
  if (!months || !Number.isSafeInteger(months) || months > 1200 || boards.length !== 1) return
  const date = new Date(boards[0].occurred!.slice(0, 10) + 'T00:00:00Z')
  date.setUTCMonth(date.getUTCMonth() + months)
  if (date.toISOString().slice(0, 10) === row.validThrough) return row.validThrough
}
