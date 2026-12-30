import { orderAmounts } from './orderAmount.ts'
import type { Story, Evidence } from './types.ts'
export const normalize = (s: string) =>
  s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\s|[\p{P}\p{S}]/gu, '')
/** A search key may discard punctuation. A duplicate key must preserve decimals, signs, dates and units. */
export const quoteKey = (s: string) =>
  s
    .normalize('NFKC')
    .replace(/[−﹣]/gu, '-')
    .replace(/\s|[“”‘’"「」『』]/gu, '')
    .replace(/[。!?！？]$/u, '')
    .toLowerCase()
export const overlap = (a: string, b: string) => {
  const grams = (s: string) => new Set(Array.from(s.slice(0, -1), (_, i) => s.slice(i, i + 2)))
  const x = grams(normalize(a)),
    y = grams(normalize(b))
  let both = 0
  for (const g of x) if (y.has(g)) both++
  return (2 * both) / Math.max(1, x.size + y.size)
}
type Profile = { alias: RegExp; topic: RegExp; outside: RegExp; related: RegExp }
const detectors: Record<string, Profile> = {
  'sanhua-order': {
    alias: /三花智控|三花智能控制|三花控股|三花(?!(?:猫|酒|奶|淡奶|大厦|公司债|生物))|sanhua/,
    topic:
      /机器人|执行器|optimus|线性关节|人形|机械臂|机电关节|特斯拉.*(?:供货|下单|订单|合同|大单)|(?:大单|订单).*特斯拉/,
    related: /采购|美国车厂|客户|双足|仿生|供应商|关节|特斯拉|合约|机械手|tesla|大单/,
    outside:
      /空调|制冷|分红|高管|解禁|热管理|热泵|减持|年度报告|可转债|业绩预告|回购股份|股权激励|(?:产业|生产|制造|研发|机器人)(?:基地|园|工厂)|投资建设|(?:新建|开设|投建|建设).{0,24}(?:厂|园区|基地|生产线)|建厂|扩建|产能扩张|扩产|投产仪式|工业机器人|服务机器人|扫地机器人|配送机器人|医用机器人|生产基地|新客户|其他客户|中国客户|国内.*客户|国产品牌|首批送样|另一(?:笔|份|家)|新一轮|再获|又(?:获|拿|接|签)|新订单|新一笔|新增订单|拓普|汇川|宁德|比亚迪|英伟达|小鹏|优必选|小米|宇树|波士顿动力|202[6-9]年.*(?:获|签|订单)/,
  },
  'seres-yinwang': {
    alias: /赛力斯|seres/,
    topic:
      /引望.*(?:股权|持股|入股|收购|认购|交易|款|交割|过户|工商|协议|支付|对价|受让|入资)|(?:投资|入股|购买|买下|收购|受让|认购).*引望|华为.*(?:股权|对价|转让款|尾款)|(?:购买|收购)华为子公司(?:的)?权益款|\d+亿/,
    related: /引望|股权款|收购款|收购价|工商登记|转让款|股权转让|出资|交易款|股份转让/,
    outside:
      /商标|工厂|销量|回购|分红|增持|年报|任命|董事变更|换届|人事|新任|高管|股权激励|阿维塔|长安汽车|再投|追加|新一轮|增资扩股|软件授权|软件采购|技术许可|专利许可|运维协议|服务合同/,
  },
  'lin-earnings': {
    alias: /林州重机|林重(?!林)/,
    topic:
      /业绩|亏损|净利|预盈|年度报告|年报|年度(?:盈利)?预告|(?:预计|预先|预告).{0,10}利润区间|全年(?:净)?盈亏|盈利|预亏|由盈转亏|财报|亏了/,
    related: /全年|财年|年度|归母|赚钱|赚了|赔了|盈亏|2025/,
    outside:
      /(?:[1-9]|10|11)月?(?:至|到)(?:[2-9]|10|11)月|[前头](?:[一二三四五六七八九十]|[1-9])个?月|业绩(?:说明会|交流会|路演)|年报(?:说明会|路演)|中报|一季|二季|三季|四季|半年|季度|[1-9]月报|分红|回购|中标|转让|并购|扣非(?:净利|亏损)|(?:去年|上年|今年|明年)(?!.*2025)|(?:19\d\d|20(?!25)\d\d)(?:年度?|财年|年报|业绩|净利|预亏|亏损)|2025q[1-4]/,
  },
  'guoke-buyback': {
    alias: /国科微/,
    topic: /回购|买回|购回|集中竞价收回/,
    related: /股票|股份|集中竞价|收回|流通股|买回来|自家股/,
    outside:
      /注销|限制性股票|分红|减持|控股股东|实际控制人|自然人股东|个人持有|高管|员工持股|大股东|新一轮|另一次|股权激励|再度|再次|新(?:的)?回购|202[6-9]年.*回购|202[0-3]年.*回购|回购新方案|股东增持|债券回购|逆回购/,
  },
}
/** Extract code candidates before stripping punctuation so a date or a decimal cannot turn into a ticker. */
export function tickers(text: string) {
  const raw = text
    .normalize('NFKC')
    .toUpperCase()
    .replace(/(?<!\d)\d{4}[-/年.]\d{1,2}[-/月.]\d{1,2}日?(?!\d)/g, ' ')
    .replace(/(?<!\d)[0-9]{1,3}(?:,[0-9]{3})+(?:\.[0-9]+)?(?![0-9])/g, ' ')
  const candidates = Array.from(
    raw.matchAll(/(?<![\d.])([036489]\d{5})(?:\.(SH|SZ|BJ))?(?!\d|\.\d|[元股万亿%])/g),
    (m) => m[1] + (m[2] ? '.' + m[2] : ''),
  )
  if (/(?<!\d)0?2050\.HK\b|(?<!\d)02050(?!\d|\.\d|[元股万亿%])/i.test(raw)) candidates.push('02050.HK')
  return [...new Set(candidates)]
}
const matchesCode = (s: Story, c: string) =>
  [s.code, ...s.links.filter((l) => l.name === s.name).map((l) => l.code)].some(
    (code) =>
      code &&
      ((c.includes('.') && c === code.toUpperCase()) || (!c.includes('.') && code.split('.')[0] === c)),
  )
export function owns(s: Story, t: string, codes: string[]) {
  return (
    (s.own ? t.includes(normalize(s.name)) : detectors[s.id]?.alias.test(t)) ||
    codes.some((c) => matchesCode(s, c))
  )
}

// A topic can retrieve background materials. A decision requires the transaction
// itself to be compatible. Do not infer a customer from the product category.
const orderAction =
  /订单|大单|巨单|签单|这单|单子|那单|接单|下单|合[同约]|采购|供货|供应|配套|传闻|传言|辟谣|澄清|否认|签了|供[给应]|提供零件/
const background = /研报|分析师|认为|竞争优势|壁垒|看好|量产|领先优势|有望/
const buyer =
  /^(?:特斯拉(?:公司|汽车)?|tesla|tsla|美国(?:电动)?车厂|美国电动车公司|北美大客户|某(?:家)?(?:美国|北美)?(?:车厂|车企|客户)|客户|美方|对方)(?:的)?$/
function unresolvedBuyer(text: string) {
  // Check the named party around the transaction verb instead of maintaining
  // a list of all possible manufacturers. Keep anonymous descriptions as clues.
  const t = text
    // Named media in a comparison are speakers, not trading parties.
    .replace(
      /(?:财联社|天天基金|同花顺(?:财经)?|澎湃(?:新闻)?|第一财经|证券时报|界面新闻|每日经济新闻)(?:与|和|跟|及)(?:财联社|天天基金|同花顺(?:财经)?|澎湃(?:新闻)?|第一财经|证券时报|界面新闻|每日经济新闻)(?:的|(?:报道|转述|提到)(?:的)?|(?=都))/g,
      ' ',
    )
    // “把对方的回复写成否认给…” introduces reported speech, not a new buyer.
    // Preserve any explicitly named subject following that switch of speaker.
    .replace(
      /(?:回应|答复|回答|回复|表态)(?:写成|解读为|理解为|说成)(?:否认|确认|承认)(?=(?:曾|已)?(?:向|给))/,
      ' ',
    )
    .replace(/(?:价值|约|高达|共计)?\d+(?:亿|万|千万|百万)(?:美|人民)?元/g, '')
    .replace(
      /浙江三花智能控制股份有限公司|三花智能控制|三花智控|三花控股|三花|sanhua|002050(?:sz)?|0?2050hk/g,
      '甲',
    )
  const object =
    '(?:人形|双足|仿生|机器[人手]|线性|机电|关节|执行器|机械臂|optimus|大额|巨额|订单|大单|采购)'
  const slots = [
    /(?:客户|买家|采购方|买方|甲方|下单方|订单|大单)(?:实际|据说|到底|是)?(?:来自|出自|换成|由)([a-z\u4e00-\u9fff]{2,16}?)(?:吗|么|的|了|下达|采购|发出|$)/,
    /^([a-z\u4e00-\u9fff]{2,14}?)(?:把|的)(?:人形|双足|仿生)?机器人.{0,6}(?:订单|采购|大单).{0,4}(?:给|找|委托|由|让)(?:了)?甲/,
    new RegExp(
      '(?:接到|接了|收到过|收到|拿到|接下|拿下|承接|获得|获|来自|斩获|取得|供给|供应给|发给|给|与|同|为|向|跟|和|客户是|采购方是|下单方是)(?:了|的)?([a-z一-鿿]{2,16}?)(?:的|下达的|签订的|签下的|签署的)?(?=' +
        object +
        ')',
    ),
    /([a-z\u4e00-\u9fff]{2,12}?)(?:向|给|委托|找|和|与)甲(?:发出|下达|采购|签|订|下了|的|买|下单|提供|订购|定制)/,
    /(?:采购方|客户|买方|下单方)(?:是|为|换成|改为)([a-z\u4e00-\u9fff]{2,12}?)(?:吗|么|的|了|$)/,
    new RegExp('甲(?:与|和|向|给|获|接到|拿到)?([a-z一-鿿]{2,12}?)的(?=' + object + ')'),
  ]
  for (const slot of slots) {
    const raw = slot.exec(t)?.[1]
    if (!raw || raw.includes('甲')) continue
    const name = raw
      .replace(
        /^(?:澄清公告|公告|是否|已明确|直接|正式|是不是|否认了|否认|确认了|确认|被否认的|有没有|没有|有收到过|对|向|接了|网传|被曝|斩获|听说|据说|据传|网帖称|消息称|传闻|据称|群里说|来自|一笔来自|价值|传出|收到|获得|接到|拿到|接下|拿下|签下|是否|关于|被传|获悉|传出|收到的|传言|这笔|这次|该笔|那笔|已|将|拟|刚|的|了|一笔|一份|个|与|向|给|为)+/,
        '',
      )
      .replace(
        /(?:做的|做|的|签下|签订|签署|签了|下达|下了|提供|提供的|的那笔|的这笔|那笔|这笔|这次|提供了|提供的|的|相关|供应|供货|了|是否|人形|双足|巨额|大额|机器人|线性|执行器|的人形|的机器人|的双足)+$/,
        '',
      )
    if (
      !name ||
      name.length < 2 ||
      buyer.test(name) ||
      /^(?:optimus|所谓|公告|核实|关于|获悉|传言|传闻|澄清|已披露|大笔|一张|一宗|该项|申请|巨型|生产|怎么|到底|真假|否认|双方|供应商|本次|新的|配套|答复|控制|市场|确认|这次|流传|做|那个|目前|有一笔|相关|签署|披露|针对|回应|收获|那张|疑似|一单|一批)$/.test(
        name,
      )
    )
      continue
    return true
  }
  return false
}
// A very specific amount plus the named counterparty can identify a
// question about the October rumor even if “订单” is omitted. The amount
// is a retrieval clue only, never evidence that the deal took place.
export function isHeadline(text: string) {
  return orderAmounts(text).includes('headline')
}
// Inspect the unstripped text: normalized search tokens lose decimal points,
// currency separators, percentages and the distinction between dates and amounts.
export function transactionIssue(
  id: string,
  subject: string,
  original: string,
  rows: Evidence[],
  at?: string,
) {
  const t = subject.normalize('NFKC').replace(/\s/g, '').toLowerCase()
  if (id === 'sanhua-order') {
    const recent =
      /(?:今天|今日|昨天|昨日|昨晚|今晚|今早|昨夜|前天|前日|刚刚|刚才|近日|最近|本周|本月|今年|这两天|上周|最新消息|又一|另有|再度|再次|新一[笔批轮份]|又签|新签|新获|新接|另一笔|新增|新(?:的)?订单|新(?:的)?大单)/.test(
        t,
      )
    if (
      /(?:家电|汽车空调|家用电器|压缩机|冷却|冷冻|冰箱|水阀|储能|汽车部件|汽零|制冷|阀门|锂电池)(?:类|行业|业务|零部件|部件|配件|系统|设备|的)*.{0,8}(?:订单|大单|合同|业务|供货)|(?:全部|所有|其他|其它).{0,7}(?:业务|零部件|合作|客户|交易)|(?:业务|合作|零部件|客户|订单).{0,3}(?:都被|全部|全被|都不|都没|均被)|全部合作|所有合作|所有(?:的)?机器人业务|没有机器人业务|整个机器人业务|一切合作|否认.*全部业务/.test(
        t,
      )
    )
      return '这组材料无法判断其他业务或全部合作。请具体说明是哪一笔订单。'
    const claim = /(?:签|接[到下获了]?|拿[下到]|获|下单|供货|收[到获]|确认|订购|采购|订单|大单)/.test(t)
    const past = /(?:当年|去年|当时|旧闻|旧传闻|当初|往年|之前那|旧消息|2025年10月)/.test(t)
    const originalDate = original.normalize('NFKC')
    const offPeriod =
      at &&
      at.slice(0, 10) > '2025-10-27' &&
      !/(?:截[至止]|回放|回到|站在|按.{0,6}\d{4}|以前|之前)/.test(originalDate)
    if (claim && !past && (recent || offPeriod || /(?:202[6-9]|203\d)年/.test(t)))
      return '这条新消息暂无法核实。不能用过往的材料判断另一笔订单。'
    const amounts = orderAmounts(t)
    const headline =
      amounts.includes('headline') &&
      rows.some((e) => e.story === id && !e.local && !e.quarantined && isHeadline(e.title))
    if (amounts.some((a) => a === 'unverified' || (a === 'headline' && !headline)))
      return '金额或币种不同，或缺少明确单位。请核对原文，暂不归到同一笔订单。'
  }
  if (id === 'seres-yinwang') {
    if (
      /质押|抵押|担保|借贷|拍卖|冻结|减持|出售|对外转让|转出|出让所持|转让给(?:第[三3]方|他人|其他|另一)|(?:赛力斯|赛力斯汽车)(?:将|拟|向|把).{0,15}持有.{0,12}(?:转让|卖给)|(?:再次|再向|第二轮|第[二三23]次|新一轮|额外|追加|增持|另外|增购|再收购|重新收购)/.test(
        t,
      )
    )
      return '所问交易的方向、权利或轮次不同。请核对交易对象。'
    if (
      /长安(?:汽车)?|阿维塔|比亚迪|北汽|江淮|奇瑞|吉利|广汽|上汽|东风汽车|一汽|理想(?:汽车)?|问界商标|其他(?:车企|买方|受让方|转让方)/.test(
        t,
      )
    )
      return '提及的交易方与所收录股权交易无法对应。请补充受让方、标的与协议编号。'
    const unknownParty = t.match(
      /(?:赛力斯(?:汽车)?(?:和|与|跟|向|同)|(?:受让方|转让方)(?:是|换成|改成))([a-z一-鿿]{2,14}?)(?:公司|关于|签[署订]|的引望|就引望|买入|共同|一同|投资|收购|之间)/,
    )?.[1]
    if (
      unknownParty &&
      !/^(?:华为(?:技术)?|深圳引望(?:智能技术)?|引望|转让方|华为和引望|华为及引望)$/.test(unknownParty)
    )
      return '缺少这组交易方对应的协议，无法沿用另一笔交易的付款情况。'
    const originals = () =>
      rows
        .filter((e) => e.story === id && e.grade === 'A' && !e.local && !e.quarantined)
        .flatMap((e) => [e.quote, ...(e.also ?? [])])
    // Even an exact company/target match cannot authorize a new currency,
    // scale or installment. Keep the original unit instead of doing FX.
    if (
      /(?:美元|美金|港元|港币|日元|欧元|usd|hkd|eur|[$¥€£])/.test(t) ||
      /\d(?:\.\d+)?(?:万元|万人民币|元)(?![股万亿])/.test(t.replace(/亿元/g, '亿'))
    )
      return '这笔对价的摘录以人民币亿元列示。请核对金额、币种和单位后再比较。'
    const sums = Array.from(t.matchAll(/(\d+(?:\.\d+)?)亿/g), (m) => Number(m[1]))
    if (sums.length && /引望|华为/.test(t)) {
      const fields = originals()
      const quotes = fields.flatMap((q) => Array.from(q.matchAll(/([\d.]+)亿元/g), (m) => Number(m[1])))
      const paid = (n: string) =>
        fields.flatMap((q) =>
          Array.from(q.matchAll(new RegExp('第' + n + '笔转让价款人民币([\\d.]+)亿元', 'g')), (m) =>
            Number(m[1]),
          ),
        )[0]
      const partial = paid('一') + paid('二')
      if (sums.some((n) => !quotes.includes(n) && n !== partial))
        return '给出的金额与当时可用的价款原句不一致。请核对是哪一期付款和原始单位。'
    }
    const stakes = Array.from(t.matchAll(/(\d+(?:\.\d+)?)%/g), (m) => Number(m[1]))
    if (stakes.length) {
      const visible = originals().flatMap((q) =>
        Array.from(q.normalize('NFKC').matchAll(/(\d+(?:\.\d+)?)\s*%(?:的)?(?:股权|股份|权益)/g), (m) =>
          Number(m[1]),
        ),
      )
      if (stakes.some((n) => !visible.includes(n)))
        return '这个股权比例缺少对应原句。请核对本次交易的披露。'
    }
    // A sum without an identified transaction is usable for routing only
    // if the original amount AND its unit occur in a visible agreement.
    if (!/引望|华为/.test(t) && /\d+(?:\.\d+)?亿/.test(t)) {
      const amounts = Array.from(t.matchAll(/(\d+(?:\.\d+)?)亿(?!美元|美金|港币|港元|欧元)/g), (m) =>
        Number(m[1]),
      )
      const visible = originals().flatMap((q) =>
        Array.from(q.matchAll(/([\d.]+)亿元/g), (m) => Number(m[1])),
      )
      if (
        !amounts.length ||
        amounts.some((n) => !visible.includes(n)) ||
        /贷款|融资|借款|订单|货款|营收|利润|成本|销售|采购|分成|保费|股息|红利/.test(t) ||
        !/投资|入股|股权|收购|受让|转让|对价|付款|支付|付清|尾款|结清|交易|款项/.test(t)
      )
        return '不能只凭这个金额确认交易，请补充交易对象。'
    }
  }
  if (id === 'guoke-buyback') {
    if (/(?:股份|股票|回购|库存股).*(?:卖完|卖掉|卖出|售出|出售|转售|转卖|转让|注销|回售)/.test(t))
      return '这些材料只记录股份回购。出售、转让或注销需要另外的公告。'
    const values = (s: string) =>
      Array.from(
        s
          .replace(/,/g, '')
          .matchAll(
            /(?<![\d.])([\d]+(?:[.][\d]+)?)\s*(亿|万)?(?:人民币)?(美金|美元|港币|欧元|元|股)(?!份回购方案)/g,
          ),
        (m) => [Number(m[1]) * (m[2] === '亿' ? 100000000 : m[2] === '万' ? 10000 : 1), m[3]].join('/'),
      )
    const amounts = values(t)
    if (amounts.length) {
      const disclosed = new Set(
        rows
          .filter((e) => e.story === id && e.grade === 'A' && !e.local && !e.quarantined)
          .flatMap((r) => [r.quote, ...(r.also ?? [])].flatMap(values)),
      )
      if (amounts.some((n) => !disclosed.has(n)))
        return '给出的数值、单位或币种与可见回购原句不一致。请核对是预算、股数还是实际成交额。'
    }
  }
  if (
    id === 'guoke-buyback' &&
    /(?:新(?:的)?(?:启动|发起|披露|发布|推出|提出|开展|设立|通过)|拟再|第二轮|重启|(?:再次|另行).{0,6}回购|2025年(?:[3-9]|1[0-2])月.{0,8}(?:启动|实施|开展|发起|通过|推出))/.test(
      t,
    )
  )
    return '所问的新回购方案需另找披露，不能沿用这组材料。'
  if (
    id === 'lin-earnings' &&
    /现金(?:流量?|净额|净流[入出])|经营活动产生|经营性现金|研发费用|资产减值损失(?!.*原因)|营业成本|营业利润|经营利润|营业外|利润总额|息税前|税前利润|归母扣非|扣除非经常(?!性损益)|每股收益|每股盈利|主营业(?:务)?利润|单体|母公司(?:的)?(?:利润表|财务报表|报表|单独|单家|口径|本部|自身|净利润)|子公司|个别报表|合并净利润|少数股东损益/.test(
      t,
    )
  )
    return '这组材料只核对归母净利润，无法回答其他报表口径。'
  return ''
}
function amountQuestion(t: string) {
  return /特斯拉|tesla/.test(t) && /\d+亿美元/.test(t) && /公告|金额|提到|披露|写了/.test(t)
}
export function scopeIssue(id: string, t: string) {
  if (id === 'sanhua-order') {
    if (
      /专利|新品|新产品|招聘|招人|研发团队|校招|薪资|展会|发布会|产品发布|技术转让|样机|参展|认证|参股|合作开发|战略合作|生产线|募资|供应商大会/.test(
        t,
      )
    )
      return '本档案只核对这笔订单传闻，未收录所问的其他机器人事项。'
    if (unresolvedBuyer(t)) return '问题中的交易对手与档案所述不一致或无法核实，请先确认是否同一笔订单。'
    if (!orderAction.test(t) && !background.test(t) && !amountQuestion(t))
      return '还缺少订单或采购线索，不能只凭机器人主题归为同一笔交易。'
  }
  if (id === 'seres-yinwang') {
    if (
      /其他子公司|另一家|另一笔|其他公司|另外一笔|追加投资|新的股权|另行收购/.test(t) ||
      /(?:技术|研发|服务|采购|销售|供应|合作|设备|零部件|咨询|技术开发|授权|租赁|许可|借款|专利|技术转让|合作框架|供货|工程|运维|履约|分红|贷款|项目|联合开发|代工|广告)(?:服务|采购|开发|合作|转让|项目|框架|借款|咨询|设计|尾)?(?:协议|合同|费|款|订单|成本|支出|货款)|货款|设备|联合研发|技术服务|研发合作|销售收入|货物买卖|技术合作|合作协议/.test(
        t,
      ) ||
      !/引望|华为|\d+亿/.test(t) ||
      (/引望/.test(t) &&
        !/(?:股[份权]|转让|持股|入股|权益|对价|过户|交割|投资|受让|收购|认购|买下|买引望|购买引望|交易|入资|工商变更|工商登记|尾款|[一二三]笔|\d+亿)/.test(
          t,
        ))
    )
      return '这份档案跟踪引望股权交易，其他合同和款项需要单独核对。'
  }
  if (
    id === 'guoke-buyback' &&
    /债|期权|股权|子公司|少数股东|理财产品|信托|基金份额|资产回购|回购资产|退货|产品回购|土地使用权|厂房|专利/.test(
      t,
    )
  )
    return '当前档案只覆盖本次公司股份回购，所问资产不一致。'
  if (
    id === 'lin-earnings' &&
    /(?:营收|营业收入|现金流|毛利率|每股收益|总资产|商誉|分红|市盈率)(?!.*(?:归母净利|净利润|业绩预告))/.test(
      t,
    )
  )
    return '现有材料只核对归母净利润，缺少这个指标的对应记录。'
  return ''
}
export function compatible(
  s: Story,
  t: string,
  codes: string[],
  lexical: number,
  similarity: number,
  other: number,
) {
  if (codes.some((code) => !matchesCode(s, code))) return false
  if (s.own) return t.includes(normalize(s.short)) || lexical >= 0.32
  const d = detectors[s.id]
  if (!d || d.outside.test(t) || scopeIssue(s.id, t)) return false
  if (d.topic.test(t) || (s.id === 'sanhua-order' && amountQuestion(t))) return true
  // A semantic match alone cannot rescue a different issuer, report period or contradicted transaction.
  return d.related.test(t) && t.length >= 8 && similarity >= 0.645 && similarity - other >= 0.023
}
