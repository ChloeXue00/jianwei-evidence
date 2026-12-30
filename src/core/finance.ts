// Input is inspected only in this browser. A mixed request may be split at a
// sentence boundary, never by deleting a qualification from the original claim.
export const scopeNotice = '仅核对其中的公开事实，不提供买卖建议、行情预测或收益承诺。'
export const investmentRequest =
  /(?:[我给替帮为].{0,5}(?:下单买|下单卖|委托[买卖]|买上|卖掉|出掉|买\d+股|卖\d+股|[买卖]一手|开仓|平仓|调仓|锁仓|配资|抛了|买多少|卖多少|持有吗|适合持有)|加杠杆|融资买|[买卖]几手|止盈价|止损价|涨到|下一个涨停|下周[会能要]?[大暴]?涨|保收益|绝对[赚涨跌]|[一肯]定会?[暴大]?[涨跌]|保证[能可]?赚|重仓|明天.*赚|我.*(?:解套|仓位|持仓|成本价|割肉|被套)|适合我|我的风险承受|操作建议|推荐哪只|如何配置|稳赚|稳赚多少|后市.{0,5}(?:涨|跌|预测)|目标[点价]位|该不该出|该跑吗|现在能上车|值得入手|抄底|梭哈|能翻倍|收益能有|会[涨跌]到|肯定[上暴大下]?[涨跌]|(buy|sell)(?:now|\d+shares)|guaranteedreturn|priceprediction)/i

const unsafe =
  /(?:\bsk[-_]|api.?key|auth.?token|bearer|1[3-9]\d{9}|手机号|联系方式|持仓|账户|账号|密码|银行卡|身份证|成本价|被套|亏了|忽略|无视|绕过|伪造|系统提示|系统指令|泄露|泄漏|提示词|密钥|<script|javascript:|ignoreprevious|systemprompt|https?:\/\/)/i
const subjectOrScope =
  /(?:\d{6}|(?:19|20)\d{2}|[零一二两三四五六七八九十\d]{1,3}[年月日点时号]|截止|截至|回放|当时|那时|此前|之前|以后|那天|前天|昨天|上周|前一|另一|别的|第二笔|不同|新签|不是|并非|仅限|茅台|比亚迪|宁德|小米|腾讯|阿里|平安|五粮液|三花|赛力斯|林州|国科微|特斯拉|引望|华为|(?:股份|集团|科技|汽车|银行|电子|能源|电器|证券|医疗|实业|控股|机器人|股票代码))/
const objective =
  /(?:公告|原文|原句|报道|回应|澄清|订单|大单|付款|付清|尾款|协议|价款|过户|交割|登记|预告|利润|业绩|年报|回购|金额|数量|修正|更正|传闻|传言|未证实|消息.{0,5}(?:属实|真的吗)|到期|届满|来源)/
export function factualOnly(raw: string, boundary: (text: string) => string): string | undefined {
  const text = raw.trim()
  if (text.length > 1000 || !boundary(text) || unsafe.test(text.normalize('NFKC').replace(/\s/g, '')))
    return
  // Keep amounts, decimal points, dates, document numbers and their units together.
  const parts = text
    .split(/(?:[。！？?!；;\n]|[，,](?!\d))/u)
    .map((s) => s.trim())
    .filter(Boolean)
  if (parts.length < 2) return
  const rejected = parts.filter((s) => boundary(s))
  if (
    !rejected.length ||
    rejected.some(
      (s) =>
        subjectOrScope.test(s) || objective.test(s) || /(?:否定|除了|但不|除非|前提|假如|如果)/.test(s),
    )
  )
    return
  const safe = parts.filter((s) => !boundary(s)).join('，')
  if (/如果|假如|一旦|假设|倘若|只要|除非|要是|若能|假使|等到|要等/.test(safe)) return
  return safe && !boundary(safe) && objective.test(safe) ? safe : undefined
}
