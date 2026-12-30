import { parseWall, wall } from './time.ts'

/** The user's query boundary is not the report period, deal date or filing date. */
export type Cutoff = { at: string; subject: string; exclusive: boolean }
const fullDate =
  /(?<!\d)(20\d{2})[-./年]\s*(\d{1,2})[-./月]\s*(\d{1,2})(?!\d|(?:\.\d+)?\s*(?:元|[万亿股%]))[日号]?/gu
const marker =
  /(?:截[至止](?:时间为?|时点为?|[到至])?|[回退]到|按|站在|回[放溯][至到]?|不晚于|(?<!不)(?:严格)?早于|(?<![接收得买签等拿报转])到)\s*(?:北京时间\s*)?$/
const period =
  /^(凌晨|清晨|清早|早晨|早上|上午|中午|下午|傍晚|晚上|晚间|夜里|夜间|午后|早(?!于)|晚(?!于))/
// Seconds require a colon or 秒. “17:30 三花…” must not eat the
// issuer's first character and silently move the cutoff to 17:30:03.
const clock =
  /^([0-9]{1,3}|[零〇一二两三四五六七八九十]{1,3})\s*([:点时])(?:钟)?\s*(?:(半|一刻|三刻)|(\d{1,3}|[零〇一二两三四五六七八九十]{1,3}(?!花))\s*分?(?:(?::\s*(\d{1,3})\s*秒?)|(?:\s*([0-9零〇一二两三四五六七八九十]{1,3})\s*秒))?)?/
// Keep a ticker, filing id, fiscal year or monetary value immediately after
// a clock out of the optional “minutes” slot, including “17时 6.85 亿美元”.
const fieldStart =
  /(?<![\d.])(?:20\d\d(?:-\d{3,5}(?!\d)|\s*年)|[036489]\d{5}(?:\.(?:SZ|SH|BJ))?(?!\d)|0?2050\.HK|[+-]?\d[\d,]*(?:\.\d+)?\s*(?:万|亿|美?元|股|%))/i
const unknown =
  '核对时间没有读完整。请补全年、月、日和明确时刻，例如“截至2025年10月15日 17:30”（北京时间）。'
const invalid = '核对日期或时分无效，请检查后再试。'
const multiple = '问题中有多个日期或时刻，请用“截至”指明一个核对时点。'
const session =
  '交易时段或节假日的边界不明确。请直接填写日期和北京时间，例如“截至2025年10月15日 15:00”。'
const market =
  /开盘|收盘|[开休闭收早午夜尾]市|休盘|复盘前|[早尾午]盘|盘[前后中]|竞价[时前后]|集合竞价(?:开始|结束)|交易日[前后]|[节假]前|假期|长假|节假日|国庆|元旦|春节|中秋|清明|五一假|劳动节|端午|除夕|节日|年关/
const vagueTime =
  /午间|午前|拂晓|破晓|早晨|清晨|清早|一大早|早间|上午|早上|中午|正午|下午|午后|傍晚|黄昏|夜间|晚上|晚间|夜里|夜晚|深夜|凌晨|天亮|半夜|午夜|白天|天黑|午休|晌午|[上下]半晌|[早午晚][饭餐]|日[出落](?:前|后|时|[，,。])|天刚亮/
const stateQuestion =
  /当时|那时|那天|是否|已经|有没有|有无|了吗|了没|了么|属实吗|什么状态|进展如何|确认了吗|多少|是真的吗|[吗呢没?？]\s*$/
const unsupportedZone =
  /(?:纽约|美东|美西|伦敦|东京|巴黎|华盛顿|美国东部|美国西部|当地|交易所当地)(?:时间|时区)|(?:^|[^a-z])(?:UTC|GMT|CST|[EPMC][SD]T|JST|BST|CET|CEST)(?![a-z])/i
// Catch an unparsed second clock even when an issuer or constraint separates
// it from the date. A date-only fallback here can read hours of later news.
const detachedClock =
  /(?<!\d)\d{1,2}\s*(?:[:h]\s*\d{1,2}(?!\d)|[ap]\.?m\.?(?![a-z]))|(?:\d{1,2}|[零〇一二三四五六七八九十两]{1,3})\s*[点时](?!间|刻表|[\d一二三四五六七八九十]{1,5}\s*[亿万元%])/i
const lowerBound = /(?:不早于|晚于|从|自从)\s*(?:北京时间\s*)?$/
const two = (n: string | number) => String(n).padStart(2, '0')
function numeral(s: string) {
  const digits = s.replace(/[零〇一二两三四五六七八九]/g, (c) =>
    String('零一二三四五六七八九'.indexOf(c === '两' ? '二' : c === '〇' ? '零' : c)),
  )
  if (/^\d{1,2}$/.test(digits)) return Number(digits)
  const m = /^([1-9]?)十(\d?)$/.exec(digits)
  if (!m) throw Error(invalid)
  return Number(m[1] || 1) * 10 + Number(m[2] || 0)
}
// A non-empty phrase between the calendar date and a question may itself
// constrain the time. A day-only fallback is safe only after accounting for it.
function rejectTimeResidue(rest: string, hasTime: boolean) {
  const first = rest.trimStart().replace(/^[,、(【\[]?\s*(?:的|在|于)?\s*/, '')
  if (
    /^(?:才到|刚过|差(?:不多|一点|几)|快到|快要|大约|大概|临近|临到|将近|接近|逼近|不到|还差|约莫|约在|约为|刚到)(?=.{0,8}(?:时|点|分|前|后|午|晚|早|[0-9]|[,。?!]|$))/.test(
      first,
    )
  )
    throw Error(unknown)
  if (
    /^(?:\d{1,2}\s+\d{1,2}(?=\s|[,。?]|$)|\d{1,2}\s*h(?:\s*\d+)?(?![a-z])|[零〇一二三四五六七八九十两\d]{1,4}(?:分|秒)(?:前|后|钟|左右))/i.test(
      first,
    )
  )
    throw Error(unknown)
  if (hasTime) {
    if (
      /^(?:前|往前|向前|提前|往后|向后|推后|往回)(?=.{0,8}(?:小时|分钟|秒|刻钟))/.test(first) ||
      /^(?:差|又|再|多|加|减|还差|左右|前后|刚过|不到|上下|大约|将近|临近|快到|差不多|约)\s*(?:半|[零〇一二三四五六七八九十两\d]+)\s*(?:个?小时|分钟|秒|刻)/.test(
        first,
      )
    )
      throw Error(unknown)
    if (
      /^(?:多(?:钟|点|分|一点|半|几|约|[，,。?]|$)|来(?:钟|分)|上下|不到|出头|过一点|才到|刚过|差|[.]\d)/.test(
        first,
      )
    )
      throw Error(unknown)
    return
  }
  // An activity or approximate time of day cannot be placed on a reliable
  // timeline. Keep day-level questions such as “三花订单有依据吗？” intact.
  if (
    /(?:吃饭|开会|散会|会议|开工|下班|上班|打卡|通勤|出门|到家|开店|关店|睡觉|睡醒|起床|放学|午睡|早餐|饭点|铃响)(?:的?(?:之|以)?[前后]|时|刚|结束|开始)/.test(
      rest,
    ) ||
    /^(?!(?:当日|当天|那天|当时|此时|截至|日末|截止|为止|之前|以前|前|止|回放时|当日结束|当天结束)(?=[,。?]|$))[^,。?!；;]{1,12}(?:之前|以前|前|后|那会儿?|时分|时段|时候|之时|刚开始|刚结束|快结束|时)(?=\s*[,。?!；;]|$)/.test(
      first,
    )
  )
    throw Error(unknown)
}

function readClock(input: string): { time: string; suffix: string } {
  // A bracketed clock is still part of the cutoff, a filing number is not.
  const wrapped = /^\s*[,、]?\s*[(【\[]([^)\]】]{1,32})[)\]】]/.exec(input)
  if (
    wrapped &&
    (market.test(wrapped[1]) ||
      vagueTime.test(wrapped[1]) ||
      /[点时:]|[早晚]|[ap]\.?m\.?/i.test(wrapped[1]))
  ) {
    const inside = readClock(wrapped[1])
    if (!inside.time || inside.suffix.trim()) throw Error(unknown)
    return { time: inside.time, suffix: input.slice(wrapped[0].length) }
  }
  // Unclosed punctuation cannot turn “(下午五点半” into the end of the day.
  if (
    !wrapped &&
    /^\s*[,、]?\s*[(【\[][^)\]】]{0,26}(?:[:点时]|[上中下]午|早晚|凌晨|[ap]\.?m\.?|收盘)/i.test(input)
  )
    throw Error(unknown)
  let tail = input.trimStart().replace(/^(?:T(?=\d)|北京时间)\s*/i, '')
  tail = tail.replace(
    /^(?:当时|当天|当日)?\s*[,、]?\s*(?:也就是|即|具体到|具体是|时钟指向)\s*(?=(?:早上|清早|晚上|上午|下午|夜里|凌晨|中午|午后|正午|\d))/,
    '',
  )
  // Only an explicit civil-time boundary is resolved. Deriving an exchange
  // session or a market holiday from a calendar date needs an external calendar.
  const possibleTime = tail.replace(/^[,、:\s(【\[]*(?:当日|当天|当|在|于|的)?\s*(?:北京时间)?\s*/, '')
  if (market.test(possibleTime.slice(0, 4))) throw Error(session)
  const morning = /^(?:中)?午前(?!后|\s*[一二两三四五六七八九十\d]+[分钟小时:点])/.exec(possibleTime)
  if (morning) return { time: ' 12:00:00', suffix: '前' + possibleTime.slice(morning[0].length) }
  if (/^正午(?!\s*\d|\s*[零〇一二两三四五六七八九十])/.test(possibleTime))
    return { time: ' 12:00:00', suffix: possibleTime.slice(2) }
  if (/^午前\s*[一二两三四五六七八九十\d]+[点时:]/.test(possibleTime))
    tail = '上午' + possibleTime.slice(2)
  if (/^正午\s*(?:十二|12)[点时:]/.test(possibleTime)) tail = '中午' + possibleTime.slice(2)
  // Treat punctuation and “当晚” as clock connectors only when an actual
  // time follows. Never accept a partial clock as a date-only query.
  tail = tail.replace(
    /^[,、]?\s*(?:当天|当日|当|在|的)?\s*(?=(?:[aApP]\.?[mM]\.?\s*\d|早|晚|上[午]|下[午]|中午|清晨|清早|凌晨|夜里|午后|傍晚|[0-9零〇一二两三四五六七八九十]{1,3}\s*(?:[:点时h]|[ap]\.?m\.?)))/i,
    '',
  )
  // Unambiguous clocks have a separator or a meridiem. A pair of
  // numbers with only whitespace between them is not a clock.
  tail = tail
    .replace(/^(\d{1,2})[hH](\d{2})(?!\d)/, '$1:$2')
    .replace(/^(\d{1,2})\s*(?=[ap]\.?m\.?(?![a-z]))/i, '$1:00')
  const ampm = /^(am|pm|a\.m\.|p\.m\.)\s*/i
  const prefix = ampm.exec(tail)
  if (prefix) tail = tail.slice(prefix[0].length)
  const part = period.exec(tail)?.[0]
  if (part) tail = tail.slice(part.length).trimStart()
  const shortOf =
    /^差(一刻(?:钟)?|半(?:个)?小时|([零〇一二三四五六七八九十两\d]{1,3})分(?:钟)?)\s*/.exec(tail)
  if (shortOf) tail = tail.slice(shortOf[0].length)
  const numeric = fieldStart.exec(tail)
  const m = clock.exec(numeric ? tail.slice(0, numeric.index) : tail)
  if (!m) {
    const nearTime =
      /^(?:[,、]\s*)?(?:大约|大概|约|当日|当天|临近|北京时间|至|到|在|的)?\s*(?:[ap]\.?m\.?\s*\d|早盘|收盘|开盘|盘后|盘中|午间|尾盘|午盘|[上中下]午|早上|傍晚|当晚|晚上|早[晨上]|深夜|正午|夜晚|拂晓|天亮|午夜|北京时|美东|[Tt]\d|[0-9零〇一二两三四五六七八九十]{1,4}\s*(?:[:点时]|[ap]m|[,。]|$))/i
    const leftover =
      /^(?:[\s,、:：·(（【\[]|大约|大概|约|当天|当日|于|的|在|北京时间|早上|晚上|白天|夜间){0,14}(?:[ap]\.?m\.?\s*)?[0-9零〇一二两三四五六七八九十]{1,3}\s*[:点时]/i
    if (
      prefix ||
      part ||
      shortOf ||
      nearTime.test(input.trimStart()) ||
      leftover.test(input) ||
      vagueTime.test(possibleTime.slice(0, 4)) ||
      /^(?:左右|前后|附近|大约|差不多|大概|约莫|约在|临近|前夕|稍早|稍晚)/.test(possibleTime)
    )
      throw Error(unknown)
    return { suffix: input, time: '' }
  }
  let suffix = tail.slice(m[0].length)
  // The replay has second precision. Trailing zeroes are equivalent to
  // the same second. Non-zero fractions require a new explicit boundary.
  if (m[5] && /^\.\d/.test(suffix)) {
    if (!/^\.0{1,9}(?!\d)/.test(suffix)) throw Error(unknown)
    suffix = suffix.replace(/^\.0+/, '')
  }
  // Only Beijing's explicit UTC offset is supported. Never strip other zones.
  suffix = suffix.replace(/^\s*\+08:00(?=\s|[,。)？?]|$)/, '')
  const postfix = ampm.exec(suffix.trimStart())
  if (postfix) suffix = suffix.trimStart().slice(postfix[0].length)
  if ((prefix && postfix) || (part && (prefix || postfix))) throw Error(unknown)
  const exact = /^\s*整/.test(suffix)
  if (exact) suffix = suffix.replace(/^\s*整/, '')
  if (
    (m[2] === ':' && !m[4]) ||
    (/^\s*\d/.test(suffix) && fieldStart.exec(suffix.trimStart())?.index !== 0) ||
    /^\s*(?:[:分秒点半刻许]|[ap]\.?m\.?|左右|前后|多钟|附近|之后|以后|后(?!续)|(?:至|到|~|[-—]|或|和|与)\s*(?:[上中下]午|晚上?)?\s*[\d一二三四五六七八九十]+[:点时]|[+-]\d\d|z\b|UTC|GMT|CST|EST|PST|美东|美西)/i.test(
      suffix,
    )
  )
    throw Error(unknown)
  let h = numeral(m[1])
  const meridiem = prefix ?? postfix
  if (!part && !meridiem && m[2] === '点' && h > 0 && h < 12 && !/^0\d$/.test(m[1]))
    throw Error('没有说明上午还是下午。请使用北京时间的 24 小时制，例如 15:00。')
  if (meridiem) {
    if (h === 0 || h > 12) throw Error(invalid)
    h = (h % 12) + (/^p/i.test(meridiem[1]) ? 12 : 0)
  } else if (part) {
    if (/^(下午|午后|傍晚|晚上|晚间|夜里|夜间|晚)$/.test(part)) {
      if (
        h === 0 ||
        (h === 12 && /晚|夜/.test(part)) ||
        (/夜|晚/.test(part) && (h < 5 || (h > 12 && h < 17)))
      )
        throw Error(unknown)
      if (h < 12) h += 12
    } else if (part === '中午') {
      if (h === 1 || h === 2) h += 12
      else if (h !== 11 && h !== 12) throw Error(unknown)
    } else if (h === 12 && part === '凌晨') h = 0
    else if (h > 12 || (h === 12 && /早|上午|清晨/.test(part))) throw Error(invalid)
  }
  const min = m[3] ? (m[3] === '半' ? 30 : m[3] === '一刻' ? 15 : 45) : numeral(m[4] || '0')
  const second = m[5] ?? m[6]
  const sec = second ? ':' + two(numeral(second)) : exact ? ':00' : ''
  if (shortOf) {
    const less = shortOf[2] ? numeral(shortOf[2]) : shortOf[1].startsWith('半') ? 30 : 15
    if (!h || h > 23 || min || second || !less || less >= 60) throw Error(unknown)
    return { suffix, time: ' ' + two(h - 1) + ':' + two(60 - less) }
  }
  return { suffix, time: ' ' + two(h) + ':' + two(min) + sec }
}
function subtract(value: string, seconds: number) {
  const full = value + ' 00:00:00'.slice(value.length - 10)
  return wall(new Date(Date.parse(full.replace(' ', 'T') + '+08:00') - seconds * 1000))
}

// “18:00前半小时” names 17:30. It is not a strict upper bound at 17:59:59.
function earlierOffset(suffix: string) {
  const m =
    /^\s*前\s*(半个?小时|一刻钟?|([零〇一二三四五六七八九十两\d]{1,3})\s*(分钟|个?小时|秒(?:钟)?))/.exec(
      suffix,
    )
  if (!m) return
  const seconds = m[2]
    ? numeral(m[2]) * (m[3].endsWith('小时') ? 3600 : m[3] === '分钟' ? 60 : 1)
    : m[1].startsWith('半')
      ? 1800
      : 900
  if (!seconds || seconds > 86400) throw Error(unknown)
  return { seconds, suffix: suffix.slice(m[0].length) }
}

const ends =
  /(?<!\d)(20\d{2})\s*(?:年\s*(?:(\d{1,2}|[一二三四五六七八九十]{1,3})\s*月\s*(?:末|底)|第?\s*([一二三四1-4])\s*季(?:度)?\s*(?:末|底|结束时)|([上下])半年(?:末|结束时)|年?[底末])|年?\s*[qQ]([1-4])(?:季(?:度)?)?(?:末|底|结束时))/g
const documentDate =
  /^(?:所|对外)?(?:发布|签署|披露|刊登|出具|公告|发出|签订|签约|落款|编制)(?:的|了|日|时)|^(?:是|指|为)(?:本次|这笔|该项|本笔|交易|股权|的|什么|哪一?个)?(?:交割|过户|登记|签约|付款|披露|公告|董事会|日期|步骤)/
const beforeSuffix =
  /^\s*(之前|以前|为止|前(?!后|[一二三四五六七八九十\d]+[笔天日份名条期个])|止|[（(]不含(?:当日|当天|此时|该日)?[）)])/
// A period named in a financial report is a field, not a replay request.
// Convert only a calendar endpoint that is explicitly a time of observation.
function calendarEnds(raw: string) {
  return raw.replace(ends, (token, year, month, quarter, half, q, offset: number) => {
    const left = raw.slice(0, offset)
    const right = raw.slice(offset + token.length)
    const markerHere = marker.test(left)
    if (
      !markerHere &&
      (!stateQuestion.test(right) ||
        /^\s*(?:的)?(?:归母|净利润|净资产|累计|股东|余额|营业|营收|业绩|财务|期末)/.test(right))
    )
      return token
    const m = month ? numeral(month) : quarter || q ? numeral(quarter || q) * 3 : half === '上' ? 6 : 12
    if (m < 1 || m > 12) throw Error(invalid)
    // “月底以前” can mean the previous day or before the end of the month.
    if (/^\s*(?:之?前|以前|之后|以后|前后|左右)/.test(right)) throw Error(unknown)
    return new Date(Date.UTC(Number(year), m, 0)).toISOString().slice(0, 10)
  })
}
function noFullDate(query: string) {
  if (
    /\d{1,2}月\d{1,2}[日号]/.test(query) &&
    detachedClock.test(query) &&
    !/原文|文中|标题|指什么|什么意思/.test(query)
  )
    throw Error(unknown)
  if (
    market.test(query) &&
    (stateQuestion.test(query) ||
      /[前后]|截至|截止|站在|回放|回到|当时|假期|时[，,]|那(?:天|时)|节日/.test(query))
  )
    throw Error(session)
  if (
    /(?:截[至止](?:[至到])?|回[放溯][至到]|回到|退到|站在|早于|不晚于|只看)\s*(?:北京时间)?\s*(?:20\d\d\s*(?:[年./]|-(?!\d{3,}))|\d{2}\s*年|[〇零一二三四五六七八九]{4}\s*年|[一二三四五六七八九十\d]{1,2}\s*月|[今昨前]天|当日|现在|目前|本周|本月|[上中下]午|[上下]半年|季[末底]|年[底末]|月底|[一二三四]季度|\d+\s*[点时:]|[早晚夜])/i.test(
      query,
    )
  )
    throw Error(unknown)
  // Missing boundaries cannot select the last record. A quoted report period
  // (“2025年三季报”, “2025年度归母净利润”) remains available to the router.
  if (
    /(?:20\d\d\s*年\s*(?:[一二三四五六七八九十\d]{1,3}月(?:份)?(?:初|中旬|上旬|下旬|上半月|下半月)|年?(?:初|中(?!国|报))|[一二三四1-4]季度前|十一[假长前])|(?:\d{1,2}\s*月\s*(?:初|上旬|中旬|下旬|底|末)|第?[一二三四1-4]季(?:度)?(?:末|初|底)|年(?:初|末|底)|[一二三四1-4]季度前)\s*(?:以前|之前|前|时|当时|左右|截至|[,，]))/.test(
      query,
    )
  )
    throw Error(unknown)
  if (
    vagueTime.test(query) &&
    (stateQuestion.test(query) || /前|那[天时]|当时|核对到|回到|截至|截止|[今昨明]天/.test(query))
  )
    throw Error(unknown)
}

export function parseCutoff(text: string): Cutoff | undefined {
  // OCR and Chinese keyboards often add spaces around date separators.
  // Preserve ordinary spaces (e.g. between a ticker, a number and a unit).
  const normalized = text
    .normalize('NFKC')
    .replace(
      /二[零〇]([零〇一二三四五六七八九])([零〇一二三四五六七八九])\s*年/g,
      (_, a, b) => '20' + numeral(a) + numeral(b) + '年',
    )
    .replace(
      /(20\d\d)\s*年\s*([零〇一二三四五六七八九十两\d]{1,3})\s*月\s*([零〇一二三四五六七八九十两\d]{1,3})\s*[日号]/g,
      (_, y, m, d) => y + '年' + numeral(m) + '月' + numeral(d) + '日',
    )
    .replace(
      /(截[至止](?:到|至)?|回到|回放到|早于|不晚于)\s*(20\d\d)(\d\d)(\d\d)(?!\d|[万元股亿])/g,
      '$1$2-$3-$4',
    )
    .replace(/(20\d{2})\s+([年./-])(?=\s*\d{1,2}\s*[月./-])/g, '$1$2')
    .replace(/(20\d{2}[-./年])\s*(\d{1,2})\s*([-./月])\s*(\d{1,2})(?!\d)(?:\s*([日号]))?/g, '$1$2$3$4$5')
    .replace(/(20\d{2})\s*年\s*(\d{1,2})\s*月(?=\s*(?:末|底|披露|公告|发布|公布))/g, '$1年$2月')
    .replace(/(\d)\s+分(?=\s*(?:\d|[，。？,?]|$))/g, '$1分')
  const query = calendarEnds(normalized)
  const dates = Array.from(query.matchAll(fullDate))
  if (!dates.length) {
    const namedMonth = /(20\d\d)年(\d{1,2})月(?=(?:份)?(?:对外)?(?:披露|公告|发布|公布)(?:的|中))/.exec(
      query,
    )
    if (namedMonth) {
      const year = Number(namedMonth[1]),
        month = Number(namedMonth[2])
      if (month < 1 || month > 12) throw Error(invalid)
      return {
        at: new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10),
        subject: query.replace(namedMonth[0], ' '),
        exclusive: false,
      }
    }
    noFullDate(query)
    return
  }
  const explicit = dates.filter((m) => marker.test(query.slice(0, m.index)))
  if (explicit.length > 1) throw Error(multiple)
  // “在 X 日发布的公告，截至 Y 日…” has one upper bound. In contrast,
  // a pair or range of observation times cannot be silently shortened.
  for (let i = 1; i < dates.length; i++) {
    const between = query.slice(dates[i - 1].index! + dates[i - 1][0].length, dates[i].index).trim()
    if (/^(?:\d\d?:\d\d(?::\d\d)?\s*)?(?:、|至|到|~|或(?:者)?|与|和|及|跟|[-—])$/.test(between))
      throw Error(multiple)
  }
  const bySuffix = dates.filter((m) => beforeSuffix.test(query.slice(m.index! + m[0].length)))
  if (!explicit.length && bySuffix.length > 1) throw Error(multiple)
  const match = explicit[0] ?? bySuffix[0] ?? dates[0]
  const left = query.slice(0, match.index)
  const right = query.slice(match.index! + match[0].length)
  const prefix = marker.exec(left)
  if (unsupportedZone.test(query))
    throw Error('时区没有读清，只支持北京时间。请将时点明确写为北京时间后再核对。')
  if (!prefix && lowerBound.test(left)) throw Error(unknown)
  if (
    !prefix &&
    !beforeSuffix.test(right) &&
    /(?:原文|公告|材料|文中|报告|文件|媒体|记者|公司|三花(?:智控)?).{0,9}$/.test(left) &&
    /^\s*(?:当日|当天|号|日)?[^,，。]{0,10}(?:指的是|是什么日|哪一步|哪件事|接受.{0,5}采访|未受访|说的是|什么意思)/.test(
      right,
    )
  )
    return
  if (!prefix && documentDate.test(right.trimStart()) && !beforeSuffix.test(right)) return
  const { time, suffix: remaining } = readClock(right)
  const offset = time ? earlierOffset(remaining) : undefined
  if (offset && !prefix) throw Error(unknown)
  const suffix = offset?.suffix ?? remaining
  const bound = beforeSuffix.exec(suffix)
  const other = left + ' ' + suffix
  const reference =
    !prefix &&
    !bound &&
    /(?:原文|文中|公告|报道|文件).{0,12}(?:里|中|提到|写的).{0,12}(?:指什么|指的是|什么意思|是什么)/.test(
      other,
    )
  if (reference) return
  rejectTimeResidue(suffix, !!time)
  if (detachedClock.test(other)) throw Error(multiple)
  if ((!time && market.test(other)) || /(?:盘前|盘中|开盘前|收盘前|节前|国庆假期前)/.test(other))
    throw Error(session)
  if (!time && vagueTime.test(other)) throw Error(unknown)
  if (bound && /前/.test(bound[1]) && /^\s*[(（]含/.test(suffix.slice(bound[0].length)))
    throw Error(unknown)
  if (/^\s*(?:和|与|至|到|或|还是)?\s*\d{1,2}月\d{1,2}[日号]/.test(suffix)) throw Error(multiple)
  if (/^\s*(?:之?后(?!续)|以后|前后|左右|(?:更)?早[些点]|至\s*\d|[到至]底)/.test(suffix))
    throw Error(unknown)
  if (
    /^\s*(?:时|当天|当日|的|日末)?\s*[,，]?\s*(?:大概|约|大约|[上中下]午|晚上?|当晚)?\s*(?:\d{1,2}[:点时]|[一二三四五六七八九十两]{1,3}点)/.test(
      suffix,
    )
  )
    throw Error(unknown)
  if (!prefix && !bound) {
    if (
      documentDate.test(suffix.trimStart()) ||
      /^\s*(早于|晚于).{0,8}(?:过户|交割|签订|支付)/.test(suffix)
    )
      return
    if (!time && !stateQuestion.test(suffix) && !/^\s*(?:当天|当日|日末|那天|[，,]?当时)/.test(suffix))
      return
    if (dates.length > 1) throw Error(multiple)
  }
  const raw = [match[1], two(match[2]), two(match[3])].join('-') + time
  if (!parseWall(raw)) throw Error(invalid)
  const exclusive = (!!prefix && /早于/.test(prefix[0])) || (!!bound && /前|不含/.test(bound[1]))
  const subject =
    left.slice(0, prefix?.index ?? left.length) + ' ' + suffix.slice(bound?.[0].length ?? 0)
  const exact = offset ? subtract(raw, offset.seconds) : raw
  const at = offset && raw.length === 16 && offset.seconds % 60 === 0 ? exact.slice(0, 16) : exact
  return { at: exclusive ? subtract(at, 1) : at, exclusive, subject }
}
export function askedTime(text: string) {
  return parseCutoff(text)?.at
}
