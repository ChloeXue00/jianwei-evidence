import type { Story } from './types.ts'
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
      /引望.*(?:股权|持股|入股|收购|认购|交易|款|交割|过户|工商|协议|支付|对价|受让|入资)|(?:投资|入股|购买|买下|收购|受让|认购).*引望|华为.*(?:股权|对价|转让款|尾款)|(?:购买|收购)华为子公司(?:的)?权益款|115亿|575亿|345亿/,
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
  if (!d || d.outside.test(t)) return false
  if (d.topic.test(t)) return true
  // A semantic match alone cannot rescue a different issuer, report period or contradicted transaction.
  return d.related.test(t) && t.length >= 8 && similarity >= 0.645 && similarity - other >= 0.023
}
