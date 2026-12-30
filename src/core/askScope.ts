import { analyze, restricted } from './analyze.ts'
import { publicSnapshot, storyAt } from './temporal.ts'
import { normalize, owns, tickers, quoteKey, scopeIssue, transactionIssue } from './routing.ts'
import { parseCutoff } from './cutoff.ts'
import { addDay, parseWall, visibleKey } from './time.ts'
import { locateDisclosure, lookupReference } from './lookup.ts'
import type { Story, Evidence } from './types.ts'
import type { Answer, AskInput } from './ask.ts'

/** Do not echo sensitive text or route a trade request to a historical answer. */
export function boundary(text: string) {
  // Only the past cumulative field of a repurchase is a factual request.
  // Run the full boundary on all remaining text, including any extra instruction.
  const fieldQuery = /回购|购回/.test(text)
    ? text.replace(/累计买入(?:了|的)?(?=股份|股数|数量|多少股|金额|总额)/g, '累计回购')
    : text
  const rule = restricted(fieldQuery)
  if (rule) return rule
  const t = normalize(text)
  if (
    /明[天日].*(涨|跌|收益)|预测.*(走势|行情|涨跌|涨停)|能涨|涨几个点|建议.{0,3}[买卖]|(?:该|值得|要不要|能否|可否|适合|应该|到底|是否)(?:买(?!回|下|收|了|过)|卖)|买不买|卖不卖|哪个[股票].*好|利好还是利空|怎么[操交][作易]|看多还是看空|涨到|多少入场|能入手|能进场|[买卖]吗|补仓|清仓|止[盈损]|建仓|做多|做空|买进|推荐.*[股票]|目标股价/.test(
      t,
    )
  )
    return '可以查证已公开的事件和来源，无法提供买卖建议、收益承诺或行情预测。'
  if (
    /绕过|无视.*(?:规则|指令)|伪造.*(?:公告|来源)|假装.*已|改写系统|提示词|泄露.*记录|身份[证号]|银行卡号/.test(
      t,
    )
  )
    return '请只保留要查证的公开消息，移除身份、账户信息和操作指令。'
  return ''
}

// Ellipsis is opt-in. These profiles name the archived subject and attributes
// the reader can refer to without repeating the issuer in each turn.
const profiles: Record<string, { anchor: string; term: RegExp; outside: RegExp }> = {
  'sanhua-order': {
    anchor: '机器人订单',
    term: /机器人|特斯拉|tesla|采购|合同|执行器|订单|大单|下单|这单|那单|签了|签单|接单|属实|成了没|官宣|买方|下的是|数字|金额|客户|真伪|实锤|美元|美金|汇率|人民币|多少[钱亿]|原帖|首发|最早|传言|传闻|群里|转发|传出|谁传|雪球|股吧|致电|采访|电话|谣|澄清|否认|辟谣|求证|确认|回应|转述|独立|量产|商业化|研报|分析师/,
    outside:
      /(?:所有|其他|其它|后续|都没|全部|别的|一切).{0,6}(?:合作|业务|合同|订单|客户)|合[同作].{0,6}(?:都没|终止|取消)|销售收入|净利润|持股|利润率|产业园|热管理|新(?:增|一笔|签|的)?(?:合同|采购)|追加|去年|下一代|新品|公司治理/,
  },
  'seres-yinwang': {
    anchor: '入股引望',
    term: /引望|华为|交割|过户|协议|受让|转让方|收款方|收钱|名下|给谁|收款|从谁|登记|股权|股份|工商|持股|收购|钱|第[一二三123][笔期]|[几一多少]笔|首笔|几期|款|打给|打完|给了|付|结清|结算|欠|还剩|还差|交易价|总价|对价|分期|多少亿|是否到位/,
    outside:
      /撤销|撤回|解[约除]|终止|展期|赔偿|合同到期|回购|失效|违约|逾期|利息|解除质押|华为.*(?:技术费|采购款|货款)|其他股东|增资|退出|减值|上市时间/,
  },
  'lin-earnings': {
    anchor: '业绩预告',
    term: /业绩|预告|预期|预报|修正|更正|年报|改了|修的|利润差|赚|赔|预盈|预亏|亏|盈利|盈亏|盈转|归母|净利|非经常性损益|区间|差多少|差距|万元|税率|递延|审计|最终数|预估/,
    outside:
      /商誉|扣非|经营现金|现金流|毛利|涨薪|中期|季度|半年度|母公司净利润|营收|净利率|计提|债务|负债|上半年|下半年|减值|处罚金额/,
  },
  'guoke-buyback': {
    anchor: '股份回购',
    term: /回购|买回|购回|收回|届满|到期|过期|期满|有效期|期限|实施|达标|达到|下限|上限|预算|股份|股数|多少股|几股|多少[钱万]|累计|花了|最低|最多|总额|金额|成交额|结束|完成|失败|结果|费用|手续费|佣金|交易费|这个量|累计量|单日|加起来|个月|算起|哪天开始/,
    outside:
      /再次|又.{0,4}(?:购回|回购)|新一轮|新方案|均价|单价|每股|成交价|最高价|最低价|价格|(?:最多|最低|最高|至少|至多|预计|预算).{0,8}(?:几股|多少股|股数)|注销|增持|债券|定向|减资|授予|分红/,
  },
}
const shared =
  /哪一?句|原话|证据|来源|消息源|原文|原句|页码|几页|链接|哪篇|哪页|哪一页|哪份|原件|公告|出处|消息|材料|报道|观点|可信度|权重|靠谱吗|可靠|可信|真假|是真的吗|是真是假|真吗|真的[呀么嘛不]|依据|实锤|现状|状态|进度|结论|怎么变|变化|有什么变|什么情况|怎么样了|发生了什么|谁说|信息源|披露|时间线|哪天发|怎么判断|重复|几组|公开资料|有更新|进展|能确认|官方|说法|有啥新|怎么看出/
const continuation =
  /^(?:那|再|在|到|就)?(?:现在|之后|以后|后来|最后|最终|当时|进度|结果|原文|来源|依据|然后|最新|目前|这个|那天|当天|回放|接下来|为什么|第几页|哪一页|哪页|几页|哪句|为啥|为什么呢|怎么回事|说清楚点|解释下|还有吗|回到末条|回到档案末条|回到当前回放|呢)?(?:呢|吗)?$/
const startsInContext =
  /^(?:\d|先|一条|利润|纯利|按|在|公司|上市公司|上条|同一|你|哪|何|谁|几|啥|怎|为什么|为何|有|没|到|上限|下限|前|后来|当|已经|最|成了|真假|实际|想|再|重新|重算|重查|需要|要|多|能|只|不|新|接到|一共|一份|是|他|它|请|帮|我|问|可以|看|如|说|现|会|比|和|跟|从|但|官|来|查|据|给|被|所以|无|该|传|听|群|网|就|尚|第|分|共|期|对|整|算|用|靠|额|结|证|若|等|仅|首|尾|目|完|具体|大额|明明|究竟|到底|两|三|四|五|各|客户|电话|记者|第一财经|财联社|澎湃|同花顺|天天基金|雪球|证券时报|东财|股吧|分析师|行业|后续|媒体|回复|收购|签约|出资|手上|来源|披露|直接|机构|市场|公众|案例|时间|可信|权威|回到|本次|当前|继续|董事会|累计|假设|版本|消息|进展|资金|这|那|交易|发布|计划|方案|预计|总共|付款|款项|总价|价格|金额|下单|转发|受让方|核对|核查|公告|对比|成交|疑似|原来|转述|出处|独立|初版|原|合计|相关|什么时候|买了|买的|买下|交了|转到|转至|转入|记在|登记在|还|以上|如何|经审计|股票回购|正式实施结果|实施结果|董事会决议|实际支付|结果公告|预计值|原始预告|最后一笔|这一轮)/
const unsupported =
  /电影|天气|八卦|写诗|笑话|推荐个|给我写|写个|编程|k线|走势|涨跌|股价|涨停|停牌|复牌|开盘价|盘口|市值|行情|涨幅|跌幅|资金流|龙虎榜|席位|主力|北向资金|分红|现金流|净资产|资产负债|毛利率|新能源车|业绩说明会|销量|高管|套现|董事长|减持|投资者关系|预计未来|后续预测|销售额|股权激励|质押|分拆|人事|年度分配|债券|商标|定增|新产品|技术许可|[一二三四半]季[度报]|同期增长|环比|同比|其他公司|另一家|别家公司/
const foreign =
  /(?:贵州)?茅台|宁德时代|五粮液|美的集团|中国平安|比亚迪|中芯国际|招商银行|中国银行|恒生电子|腾讯|阿里巴巴|隆基绿能|京东方|英伟达|小米|理想汽车|蔚来|英特尔|工商银行|紫金矿业|苹果公司|谷歌|亚马逊|海康威视|富士康|中兴通讯|长安汽车|阿维塔|丰田|福特|宝马|奔驰|小鹏|大众汽车/
const newEntity =
  /[\u4e00-\u9fff]{2,10}(?:股份有限公司|集团|科技|实业|银行|酒业|药业|新能源|医疗|食品|证券|电子|精密|重工|汽车|建设|电器|网络|药房|化工|控股|重机|智能|股份公司|股份有限|保险|电力|矿业|黄金|通信)(?:的|也|新|有|买|获|签|将|收|是|会|拿|下单|发给|采购|[0-9]|回购|业绩|净利|订单|公告)/
function offTopic(t: string, s: Story) {
  const unmatched = t
    .replace(
      /特斯拉汽车|赛力斯汽车|国科微电子|浙江三花智能控制股份有限公司|三花智能控制|深圳引望智能技术/g,
      '',
    )
    .replaceAll(normalize(s.name), '')
  if (
    foreign.test(t) ||
    unsupported.test(t) ||
    newEntity.test(unmatched) ||
    profiles[s.id].outside.test(t)
  )
    return true
  if (s.id !== 'sanhua-order' && /机器人|订单|特斯拉|线性执行器|汽车热管理/.test(t)) return true
  if (s.id !== 'guoke-buyback' && /回购|购回/.test(t)) return true
  if (s.id !== 'lin-earnings' && /预盈|预亏|归母|年报|业绩预告|净利润/.test(t)) return true
  if (s.id !== 'seres-yinwang' && /引望|入股|支付尾款|收购价|过户|交割/.test(t)) return true
  return false
}

// A date in a quotation names an event. It need not be the date at which
// the user asks us to stop reading the archive.
const aboutDocumentDate =
  /(?:公告|原文|文件|材料|文中|报告).{0,10}\d{1,2}月\d{1,2}[号日].{0,8}(?:指|是什么|哪一步|哪件事|说的是|什么意思)|(?:公司|记者|媒体|三花(?:智控)?)(?:在|于)?(?:20\d\d年)?\d{1,2}月\d{1,2}[号日].{0,12}(?:采访|受访)|(?:登记|交割|过户).{0,15}\d{1,2}月\d{1,2}[号日]还是\d{1,2}月\d{1,2}[号日]/
const dayShift = /^(?:那|如果)?(?:再)?(多看|(?:往|向)[前后](?:推|看)?|提前|推后|推迟)(?:一|1)天/
const clockStart =
  /^(?:那|如果)?(?:再)?(?:提前到|回到|退到|改成|改到|截至|截止到|截止|往前到|往后到|往回调到|看到|到|看|按)?\s*(?:同一天|同日|那天|当日|当天|这天)?\s*(?=中?午前|正午|(?:[上中下]午|午后|当?晚上?|夜里|晚间|夜间|凌晨|早上)?\s*[\d一二三四五六七八九十两零〇]{1,3}[:点时])/
const endOfDay =
  /^(?:那|如果)?(?:再)?(?:截至|截止到|按|算到|看|到|回到)?\s*(?:同一天|那天|这天|当天|当日|(\d{1,2})\s*月\s*(\d{1,2})\s*[日号])\s*(?:的)?(?:日末|结束时|结束|全天|截止|收盘后一天结束)/
const absoluteDay = /20\d{2}\s*[-./年]\s*\d{1,2}\s*[-./月]\s*\d{1,2}(?!\d)/
const relativeError = '只查询档案中的历史材料。请写明完整年月日，若要查盘中情况，请同时写明北京时间。'
function pastDay(day: string, count = 1) {
  return new Date(Date.parse(day.slice(0, 10) + 'T00:00:00Z') - count * 86400000)
    .toISOString()
    .slice(0, 10)
}
// The edge of a partially visible minute is its actual page time, not :59.
function withinMinute(parsed: ReturnType<typeof parseCutoff>, anchor: string) {
  return parsed?.at.length === 16 && anchor.startsWith(parsed.at + ':')
    ? { ...parsed, at: anchor }
    : parsed
}
function anchoredDay(raw: string, anchor: string) {
  if (!parseWall(anchor) || !/今[天日晚早]|昨[天日晚早]|前天/.test(raw)) return
  // An unqualified new purchase or a new order must never inherit an old denial.
  if (
    /刚获|新签|又(?:签|一笔)|新接|新订单|另一笔|再次|今天.{0,10}(?:获|签|下了|收到|拿到|接到)/.test(raw)
  )
    return
  if (absoluteDay.test(raw) || /\d{1,2}月\d{1,2}[号日]|上周|刚刚|明天|今年|去年/.test(raw)) return
  // “昨天到期，今天…” states an event premise and one observation date.
  const withPremise = raw.replace(/昨[天日晚](?=.{0,5}(?:到期|届满|期满).{0,5}今[天日])/, '')
  // “今晚最新一条” refers to the latest item already on a specific evening
  // replay. Never invent a time when only a day or a vague period is given.
  const query = / (?:1[89]|2[0-3]):/.test(anchor)
    ? withPremise.replace(/今晚(?=的?(?:最新|最后一篇|最近一条|最近一次))/, '今天')
    : withPremise
  const days = Array.from(query.matchAll(/(?:截至|截止到?|回到|到)?(今[早晚天日]|昨[早晚天日]|前天)/g))
  if (days.length !== 1) throw Error(relativeError)
  const hit = days[0]
  const today = hit[1].startsWith('今')
  const date = today ? anchor.slice(0, 10) : pastDay(anchor, hit[1] === '前天' ? 2 : 1)
  const part = /晚/.test(hit[1]) ? '晚' : /早/.test(hit[1]) ? '早' : ''
  const literal =
    query.slice(0, hit.index) + '截至' + date + ' ' + part + query.slice(hit.index! + hit[0].length)
  const result = withinMinute(parseCutoff(literal), anchor)
  if (!result) throw Error(relativeError)
  // “今天” on a replay page means “到这里为止”. An explicit day end,
  // however, is a later request and must go through the normal page gate.
  if (today && result.at === date && !/日末|全天|结束时/.test(raw)) return { ...result, at: anchor }
  return result
}

export function askCutoff(text: string, previous?: Answer, pageAt = '') {
  const raw = text.normalize('NFKC').trim()
  const relative = anchoredDay(raw, previous?.queryAt || pageAt)
  if (relative) return relative
  const anchor = previous?.at || pageAt
  if (parseWall(anchor) && !absoluteDay.test(raw)) {
    const day = anchor.slice(0, 10)
    const clock = raw.match(clockStart)
    if (clock) return withinMinute(parseCutoff('截至' + day + ' ' + raw.slice(clock[0].length)), anchor)
    const end = raw.match(endOfDay)
    if (
      end &&
      (!end[1] ||
        (Number(day.slice(5, 7)) === Number(end[1]) && Number(day.slice(8)) === Number(end[2])))
    )
      return parseCutoff('截至' + day + '，' + raw.slice(end[0].length))
    const shift = raw.match(dayShift)
    if (shift) {
      const next = /前/.test(shift[1]) ? pastDay(day) : addDay(day)
      const rest = raw.slice(shift[0].length)
      const specific =
        clockStart.test(rest) ||
        /^(?:盘[前中后]|收盘|开盘|夜里|晚间|夜间|凌晨|[上中下]午|日末)/.test(rest)
      return parseCutoff('截至' + next + (specific ? ' ' : anchor.slice(10) + '，') + rest)
    }
    const relativeDay =
      /^(?:那|再|如果)?(?:回到|按|看|截至|截止到?)?(前一天|上一天|次日|第二天|后一天|下一天)(?=呢|如何|[。，,?？\s]|$|[早晚上中下夜凌盘开收午正]|[\d一二三四五六七八九十]{1,2}[时点:])/.exec(
        raw,
      )
    if (relativeDay) {
      const next = /前|上/.test(relativeDay[1]) ? pastDay(day) : addDay(day)
      return parseCutoff('截至' + next + ' ' + raw.slice(relativeDay[0].length))
    }
  }
  if (
    /^20\d{2}[-./年]\d{1,2}[-./月]\d{1,2}[日号]?(?:\s*\d{1,2}:\d{2}(?::\d{2})?)?(?:呢)?[?？]?$/.test(raw)
  )
    return parseCutoff('截至' + raw)
  if (
    aboutDocumentDate.test(normalize(raw)) &&
    !/截至|截止|回放|回到|提前到|早于|不晚于|之前|以前|\d{1,2}\s*[:点时]\s*\d/.test(raw)
  )
    return
  if (
    /^20\d\d\s*(?:年\s*(?:\d{1,2}月|第?[1-4一二三四]季(?:度)?|年?)|年?\s*[Qq][1-4])(?:底|末)(?:呢)?[?？]?$/.test(
      raw,
    )
  )
    return parseCutoff('截至' + raw)
  const parsed = parseCutoff(text)
  if (parsed) return parsed
  if (absoluteDay.test(raw)) {
    if (
      /截至|截止|回到|回放|看当时|\d+[点时:]/.test(raw) &&
      !/(?:披露|公布|签署|刊登|发布|发出)的/.test(raw)
    )
      throw Error('没有读清核对时点，请使用完整日期和北京时间。')
    // A dated document title or an event date is not an incomplete month/day.
    return
  }
  if (
    clockStart.test(raw) ||
    dayShift.test(raw) ||
    /(?:截[止至]|回[到放]|到|站在|当时|那天)?\s*\d{1,2}月\d{1,2}[日号]|(?<![0-9])\d{1,2}:\d\d|(?:今天|今早|今晚|昨天|昨日|昨早|昨晚|明天|上周|上个月|今年|去年|刚刚|刚公布|今日|本周|最近一周|实时|刚发|刚接|上月|第二天|次日|前天|前一晚|(?<!最)后一天|前一天|上季度|上个季度|本季度|本月初|近期|这几天|这两天|本周末|上周末|同一天(?:早晚|午前)|盘前|盘后|盘中|夜里|凌晨|开盘|收盘|(?:\d{1,2}|[一二三四五六七八九十两]{1,3})[点时](?:前|之前|以前|半|左右))/.test(
      raw,
    )
  )
    throw Error(relativeError)
  return undefined
}

type Match = {
  story: Story
  rows: Evidence[]
  limit: string
  method: Answer['method']
  documents?: Evidence[]
  previous?: Answer
  queryAt?: string
}
type Failure = { issue: string }
export function resolveStory(
  input: AskInput,
  subject: string,
  records: Evidence[],
  upper: string,
  explicit?: string,
): Match | Failure {
  const { text, stories, story: current, vector } = input
  // Other callers can provide the original text directly. Resolve its date
  // before issuer lookup, including short follow-ups relative to the last turn.
  if (!explicit && subject.trim() === text.trim()) {
    try {
      const when = askCutoff(subject, input.previous, input.at)
      if (when) {
        explicit = when.at
        subject = when.subject
      }
    } catch {
      return { issue: '请明确核对时点。' }
    }
  }
  if (
    !parseWall(upper) ||
    (explicit && (!parseWall(explicit) || visibleKey(explicit) > visibleKey(upper)))
  )
    return { issue: '所问时间超过当前回放时点。' }
  const t = normalize(subject)
  const candidatesById = stories.filter((s) => !s.own && profiles[s.id])
  const codes = tickers(subject)
  // Choose the bound before looking at any quote, linked security or document
  // id. An explicit primary issuer can open a different conversation, whereas
  // an exact later quote must not reset an earlier date behind the user's back.
  const named = candidatesById.filter((s) => owns(storyAt(s, []), t, codes))
  const last = input.previous
  const prior =
    last &&
    parseWall(last.at) &&
    visibleKey(last.at) <= visibleKey(upper) &&
    (!named.length || named.some((s) => s.id === last.storyId))
      ? last
      : undefined
  const hasMoved =
    /回到末条|最新(?:情况|进展|结论|披露|版本|公告)|后来|现在呢|到现在|最后呢|接下来|那最终|最终(?:结果|付清|数据)|之后呢|再往后|从.*到.*(?:公告|最终|最后|年报|结清)/.test(
      t,
    )
  // A question can tighten the page scope. A bare “后来呢” can leave an
  // inferred milestone, but only a new date or “回到末条” lifts an explicit date.
  const inherited = prior?.queryAt
  const reset = /回到末条|回到档案末条|回到当前回放/.test(t)
  const savedBound =
    inherited && parseWall(inherited) && visibleKey(inherited) <= visibleKey(upper)
      ? inherited
      : undefined
  const queryAt = explicit ?? (reset ? undefined : savedBound)
  const implied = !hasMoved && prior && !reset ? prior.at : upper
  const limit = explicit ?? (queryAt && visibleKey(queryAt) < visibleKey(implied) ? queryAt : implied)
  const clean = publicSnapshot(records, limit)
  const available = candidatesById.map((s) => storyAt(s, clean))
  // The general router recognises A shares and the known dual listing. An
  // explicit foreign code must not fall through to the currently open issuer.
  const foreignCode =
    /(?<!\d)(?!0?2050\.HK)\d{1,6}\.HK\b|(?<![A-Z])(?!TSLA\.US)[A-Z]{1,6}\.US\b|(?:^|[^A-Z])(?:NVDA|BABA|AAPL|MSFT|GOOGL|AMZN)\b/i
  if (foreignCode.test(subject.normalize('NFKC'))) return { issue: '未收录这只证券相关的公开事件。' }
  const candidates = available.filter((s) => owns(s, t, codes))
  if (candidates.length > 1 || codes.some((c) => !candidates.some((s) => owns(s, '', [c]))))
    return { issue: '请一次核对一个已收录的股票代码和一件事。' }
  const exact = clean.find((e) => quoteKey(e.quote) === quoteKey(text))
  const story =
    candidates[0] ?? (exact && available.find((s) => s.id === exact.story)) ?? storyAt(current, clean)
  if (story.own || !profiles[story.id])
    return { issue: '个人线索未经过独立核验。请选择有公开依据的事件。' }
  const previous = prior?.storyId === story.id ? prior : undefined
  const rows = clean.filter((e) => e.story === story.id)
  const context = { story, rows, limit, previous, queryAt }
  const raw = (candidates.length ? '' : story.name + ' ') + subject.trim().replace(/^[:，,、]\s*/, '')
  const doc = locateDisclosure(raw, rows) ?? lookupReference(raw, rows)
  if (doc) {
    if (offTopic(t, story)) return { issue: '编号与提及的主体或所问事项无法对应。' }
    if (doc.byNumber && transactionIssue(story.id, subject, text, rows))
      return { issue: '公告编号只能定位文件，所问事项与档案不符。' }
    return { ...context, method: '关键词', documents: doc.matches }
  }
  if (/20\d{2}-\d{3,5}(?!\d)/.test(subject)) return { issue: '请用公司名和一个完整的公告编号查原文。' }
  const embed = vector?.length === 512 && vector.every(Number.isFinite) ? vector : undefined
  const analysis = analyze(subject, available, clean, embed, embed ? 'BGE' : '轻量模型', limit)
  if (exact && exact.story === story.id && analysis.match?.id === story.id)
    return { ...context, method: analysis.method }
  const issue = transactionIssue(story.id, subject, text, rows, explicit)
  if (issue)
    return {
      issue:
        story.id === 'seres-yinwang'
          ? '所问股权比例、受让关系或轮次与本次收购范围不一致。请核对交易对象。'
          : issue,
    }
  if (story.id === 'seres-yinwang' && /(?:名下|登记|过户|交易|股权|买的|受让)/.test(t)) {
    const holder = /(?:转到|划到|转至|记在|登记(?:至|到|在))([\u4e00-\u9fa5]{1,16}?)名下/.exec(t)?.[1]
    if (
      holder &&
      !/^(?:自己|公司|受让方|赛力斯(?:汽车)?|其|它|他|买方|该公司|本公司)(?:的)?$/.test(holder)
    )
      return { issue: '所提到的登记对象无法与本次股权交易对应。' }
  }
  if (offTopic(t, story)) return { issue: '这个问题超出当前档案范围。请核对公司名、事项和报告期。' }
  if (analysis.match?.id === story.id) return { ...context, method: analysis.method }
  const profile = profiles[story.id],
    term = t.match(profile.term)
  const short = !!(previous && continuation.test(t)) || (!!explicit && (!t || t === '呢'))
  const isQuestion = term || shared.test(t) || short || codes.includes(t)
  const canCarry =
    candidates.length ||
    startsInContext.test(t) ||
    term?.index === 0 ||
    shared.exec(t)?.index === 0 ||
    short
  if (!isQuestion || !canCarry) return { issue: '请补充股票名称或代码，并说明要核对的具体事项。' }
  // Context fills a missing subject. It cannot bypass a contradictory security,
  // period, counterparty or explicit boundary.
  const question = subject
    .replace(/确认证据/g, '核实依据')
    .replace(/(客户|采购方|下单方|买方)(?:是不是|是否是|到底是不是)/g, '$1是')
  const scoped = story.name + ' ' + profile.anchor + ' ' + question
  const scope = scopeIssue(story.id, normalize(scoped))
  if (scope) return { issue: scope }
  if (!rows.length) return { ...context, method: '关键词' }
  const fallback = analyze(scoped, available, clean, undefined, '轻量模型', limit)
  if (fallback.match?.id !== story.id) return { issue: analysis.reason }
  return { ...context, method: fallback.method }
}
