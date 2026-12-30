import { parseWall, wall } from './time.ts'

/** The user's query boundary is not the report period, deal date or filing date. */
export type Cutoff = { at: string; subject: string; exclusive: boolean }
const fullDate = /(?<!\d)(20\d{2})[-./年]\s*(\d{1,2})[-./月]\s*(\d{1,2})(?!\d)[日号]?/gu
const marker =
  /(?:截至到?|截止到?|回到|按|站在|回放到|回放至|回溯至|(?<![接收得买签等])到)\s*(?:北京时间\s*)?$/
const period = /^(凌晨|清晨|早晨|早上|上午|中午|下午|傍晚|晚上|晚间|夜里|夜间|午后|早|晚)/
// Seconds require a colon or 秒. “17:30 三花…” must not eat the
// issuer's first character and silently move the cutoff to 17:30:03.
const clock =
  /^([0-9]{1,3}|[零〇一二两三四五六七八九十]{1,3})\s*([:点时])(?:钟)?\s*(?:(半|一刻|三刻)|(\d{1,3}|[零〇一二两三四五六七八九十]{1,3}(?!花))\s*分?(?:(?::\s*(\d{1,3})\s*秒?)|(?:\s*([0-9零〇一二两三四五六七八九十]{1,3})\s*秒))?)?/
const unknown =
  '核对时间没有读完整。请补全年、月、日和明确时刻，例如“截至2025年10月15日 17:30”（北京时间）。'
const invalid = '核对日期或时分无效，请检查后再试。'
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
function readClock(input: string): { time: string; suffix: string } {
  // A bracketed clock is still part of the cutoff, a filing number is not.
  const wrapped = /^\s*[,、]?\s*[(【\[]([^)\]】]{1,32})[)\]】]/.exec(input)
  if (wrapped && /[点时:]|[上中下]午|[早晚]|凌晨|[ap]\.?m\.?|收盘/i.test(wrapped[1])) {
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
  // Treat punctuation and “当晚” as clock connectors only when an actual
  // time follows. Never accept a partial clock as a date-only query.
  tail = tail.replace(
    /^[,、]?\s*(?:当天|当日|当|在|的)?\s*(?=(?:[aApP]\.?[mM]\.?\s*\d|早|晚|上[午]|下[午]|中午|清晨|凌晨|夜里|午后|傍晚|[0-9零〇一二两三四五六七八九十]{1,3}\s*[:点时]))/,
    '',
  )
  const ampm = /^(am|pm|a\.m\.|p\.m\.)\s*/i
  const prefix = ampm.exec(tail)
  if (prefix) tail = tail.slice(prefix[0].length)
  const part = period.exec(tail)?.[0]
  if (part) tail = tail.slice(part.length).trimStart()
  const m = clock.exec(tail)
  if (!m) {
    const nearTime =
      /^(?:[,、]\s*)?(?:大约|大概|约|当日|当天|临近|北京时间|至|到|在|的)?\s*(?:[ap]\.?m\.?\s*\d|早盘|收盘|开盘|盘后|盘中|午间|尾盘|午盘|[上中下]午|早上|傍晚|当晚|晚上|早[晨上]|深夜|正午|夜晚|拂晓|天亮|午夜|北京时|美东|[Tt]\d|[0-9零〇一二两三四五六七八九十]{1,4}\s*(?:[:点时]|[ap]m|[,。]|$))/i
    const leftover =
      /^(?:[\s,、:：·(（【\[]|大约|大概|约|当天|当日|于|的|在|北京时间|早上|晚上|白天|夜间){0,14}(?:[ap]\.?m\.?\s*)?[0-9零〇一二两三四五六七八九十]{1,3}\s*[:点时]/i
    if (prefix || part || nearTime.test(input.trimStart()) || leftover.test(input)) throw Error(unknown)
    return { suffix: input, time: '' }
  }
  let suffix = tail.slice(m[0].length)
  // Only Beijing's explicit UTC offset is supported. Never strip other zones.
  suffix = suffix.replace(/^\s*\+08:00(?=\s|[,。)？?]|$)/, '')
  const postfix = ampm.exec(suffix.trimStart())
  if (postfix) suffix = suffix.trimStart().slice(postfix[0].length)
  if ((prefix && postfix) || (part && (prefix || postfix))) throw Error(unknown)
  if (
    (m[2] === ':' && !m[4]) ||
    /^\s*(?:[:分秒点半刻许]|[0-9]|[ap]\.?m\.?|左右|前后|多钟|之后|后(?!续)|至\s*\d|到\s*\d|[+-]\d\d|z\b|UTC|GMT|CST|EST|PST|美东|美西)/i.test(
      suffix,
    )
  )
    throw Error(unknown)
  let h = numeral(m[1])
  const meridiem = prefix ?? postfix
  if (meridiem) {
    if (h === 0 || h > 12) throw Error(invalid)
    h = (h % 12) + (/^p/i.test(meridiem[1]) ? 12 : 0)
  } else if (part) {
    if (h > 12) throw Error(invalid)
    if (/^(下午|午后|傍晚|晚上|晚间|夜里|夜间|晚)$/.test(part)) {
      if (h === 0 || (h === 12 && /晚|夜/.test(part))) throw Error(unknown)
      if (h < 12) h += 12
    } else if (part === '中午') {
      if (h === 1 || h === 2) h += 12
      else if (h !== 11 && h !== 12) throw Error(unknown)
    } else if (h === 12 && part === '凌晨') h = 0
  }
  const min = m[3] ? (m[3] === '半' ? 30 : m[3] === '一刻' ? 15 : 45) : numeral(m[4] || '0')
  const second = m[5] ?? m[6]
  const sec = second ? ':' + two(numeral(second)) : ''
  return { suffix, time: ' ' + two(h) + ':' + two(min) + sec }
}
function before(value: string) {
  const full = value + ' 00:00:00'.slice(value.length - 10)
  return wall(new Date(Date.parse(full.replace(' ', 'T') + '+08:00') - 1000))
}
export function parseCutoff(text: string): Cutoff | undefined {
  // OCR and Chinese keyboards often add spaces around date separators.
  // Preserve ordinary spaces (e.g. between a ticker, a number and a unit).
  const query = text
    .normalize('NFKC')
    .replace(/(20\d{2})\s+([年./-])(?=\s*\d{1,2}\s*[月./-])/g, '$1$2')
    .replace(/(20\d{2}[-./年])\s*(\d{1,2})\s*([-./月])\s*(\d{1,2})(?!\d)(?:\s*([日号]))?/g, '$1$2$3$4$5')
    .replace(/(20\d{2})\s*年\s*(\d{1,2})\s*月(?=\s*(?:末|底|披露|公告|发布|公布))/g, '$1年$2月')
    .replace(/(\d)\s+分(?=\s*(?:\d|[，。？,?]|$))/g, '$1分')
  const dates = Array.from(query.matchAll(fullDate))
  // A user explicitly asking about a particular monthly disclosure should not
  // see a later final filing. A fiscal year on its own stays in the subject.
  const periodEnd = /(?:截至到?|截止到?|回到|到)\s*(20\d{2})年(?:(\d{1,2})月(?:末|底)|年?[底末])/.exec(
    query,
  )
  if (!dates.length && periodEnd) {
    const month = Number(periodEnd[2] ?? 12)
    if (month < 1 || month > 12) throw Error(invalid)
    if (
      /^\s*(?:之?前|以后|之后|[上中下]午|当天|早|晚|\d+[:时点])/.test(
        query.slice(periodEnd.index + periodEnd[0].length),
      )
    )
      throw Error(unknown)
    const at = new Date(Date.UTC(Number(periodEnd[1]), month, 0)).toISOString().slice(0, 10)
    return { at, subject: query.replace(periodEnd[0], ' '), exclusive: false }
  }
  const namedMonth = /(20\d\d)年(\d{1,2})月(?=(?:份)?(?:对外)?(?:披露|公告|发布|公布)(?:的|中))/.exec(
    query,
  )
  if (!dates.length && namedMonth) {
    const year = Number(namedMonth[1]),
      month = Number(namedMonth[2])
    if (month < 1 || month > 12) throw Error(invalid)
    const at = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10)
    return { at, subject: query.replace(namedMonth[0], ' '), exclusive: false }
  }
  if (
    !dates.length &&
    /(?:截至到?|截止到?|回到|回放[至到]|站在)\s*(?:(?:20\d\d\s*年\s*)?[一二三四五六七八九十\d]{1,2}\s*月|(?:20\d\d|[〇零一二三四五六七八九]{4})\s*年|20\d\d[./-]\s*\d)/.test(
      query,
    )
  )
    throw Error(unknown)
  const explicit = dates.filter((m) => marker.test(query.slice(0, m.index)))
  if (explicit.length > 1) throw Error('问题中有多个截止日期，请一次只核对一个时点。')
  const match = explicit[0] ?? dates[0]
  if (!match) {
    if (
      /(?:截至到?|截止到?|回放至|回到|回放到)\s*(?:北京时间)?\s*(?:20\d\d[-./年]|[一二三四五六七八九十\d]{1,2}月|[今昨前]天|当日|现在|目前|[上中下]午)/.test(
        query,
      )
    )
      throw Error(unknown)
    return
  }
  const left = query.slice(0, match.index)
  const right = query.slice(match.index + match[0].length)
  const prefix = marker.exec(left)
  const { time, suffix } = readClock(right)
  const bound = /^\s*(之前|以前|为止|前(?!后)|止)/.exec(suffix)
  // A date alone might refer to a document. A question about the state at a date is different.
  const stateQuestion =
    /(?:当时|当天|当日|那时|那天|是否|已经|有没有|有无|了吗|了没|了么|属实吗|付款了吗|什么状态|进展如何|确认了吗|多少|是真的吗|[?？]\s*$)/.test(
      suffix,
    )
  if (!prefix && !bound) {
    if (
      (!stateQuestion && !time) ||
      /^\s*(?:发布|签署|披露|刊登|出具|公告|发出|签订|发布|签约|落款|编制)(?:的|了|日)/.test(suffix)
    )
      return
    if (dates.length > 1) throw Error('问题中有多个日期，请用“截至”指明要回看的时间。')
  }
  const raw = [match[1], two(match[2]), two(match[3])].join('-') + time
  if (!parseWall(raw)) throw Error(invalid)
  const exclusive = !!bound && /前/.test(bound[1])
  const subject =
    left.slice(0, prefix?.index ?? left.length) + ' ' + suffix.slice(bound?.[0].length ?? 0)
  return { at: exclusive ? before(raw) : raw, exclusive, subject }
}
export function askedTime(text: string) {
  return parseCutoff(text)?.at
}
