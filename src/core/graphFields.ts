import { unboundClaim } from '../data/assertions.ts'
import type { Passage } from './passages.ts'

// Captions, keywords, numeric similarity and publication order do not authorize
// a relationship. Each classifier reads the literal passage and its attributed
// issuer, document role, period and table unit. An unknown shape stays untyped.
export const fieldNames = {
  rumor: '传闻金额',
  checking: '转述核实进度',
  noComment: '客户对外口径',
  reported: '媒体转述否认',
  denial: '公司原件否认',
  interview: '采访说明',
  affirmative: '相反原件',
  assumption: '有前提的判断',
  sourceTrace: '传播线索',
  plan: '投资筹划',
  signing: '协议签署',
  price: '协议金额',
  firstPayment: '首笔支付',
  secondPayment: '第二笔支付',
  delivery: '交割日',
  awaiting: '待办登记',
  transfer: '过户登记',
  balance: '尚需支付',
  settlement: '全部对价付清',
  pastPayments: '前两笔价款',
  transferDate: '过户日期',
  initial: '最初预计',
  revised: '修正后预计',
  reason: '修正原因',
  result: '年报原表',
  rounded: '年报万元口径',
  retrospective: '后续引述',
  board: '董事会通过',
  approval: '方案起算日',
  duration: '实施期限',
  limit: '计划上下限',
  firstBuy: '首次回购',
  shares: '累计回购',
  spend: '成交金额',
  minimum: '金额下限',
  completed: '结果公告',
  finalShares: '终期股数',
  finalSpend: '终期金额',
  unknown: '原文摘录',
} as const
export type Field = keyof typeof fieldNames

export function fieldOf({ row: r, quote: q }: Passage): Field {
  if (r.local || r.quarantined || unboundClaim(r)) return 'unknown'
  if (r.role === 'rumor' && r.grade === 'D' && r.kind === '传闻') {
    if (/(?:传闻|传言|网传).*(?:订单|采购)/.test(q) && /\d+(?:\.\d+)?(?:亿|万)?(?:美元|元|欧元)/.test(q))
      return 'rumor'
    if (/正在.*核实/.test(q)) return 'checking'
  }
  if (r.role === 'context' && (r.kind === '推测' || r.kind === '观点')) return 'assumption'
  if (r.kind !== '事实') return 'unknown'
  if (r.grade === 'B') {
    if (r.role === 'pending' && /没有.*(?:可供对外|官方信息)|未回应/.test(q)) return 'noComment'
    if (r.role === 'reported-deny' && /传言不属实|否认该/.test(q)) return 'reported'
    if (r.role === 'trace') return 'sourceTrace'
  }
  if (r.grade !== 'A' || !r.number) return 'unknown'
  if (r.role === 'confirm') return 'affirmative'
  if (r.role === 'deny') {
    if (/未接受.*采访/.test(q)) return 'interview'
    if (/订单.*(?:传言|传闻)不属实/.test(q)) return 'denial'
  }
  if (r.role === 'plan') {
    if (/交易价格.*最终交易文件/.test(q)) return 'plan'
    if (/审议通过.*回购.*方案/.test(q)) return 'board'
    const d = q.match(/^(\d{4})年(\d{1,2})月(\d{1,2})日$/)
    if (
      d &&
      [d[1], d[2].padStart(2, '0'), d[3].padStart(2, '0')].join('-') === r.occurred &&
      [r.quote, ...(r.also ?? [])].some((s) => /审议通过.*回购.*方案/.test(s))
    )
      return 'approval'
  }
  if (r.role === 'update') {
    if (/签署了?附条件生效.*股权转让协议/.test(q)) return 'signing'
    if (/\d+(?:\.\d+)?%股权.*交易金额为人民币[\d,.]+亿元/.test(q)) return 'price'
    if (/已向.*支付完毕.*第一笔转让价款人民币[\d,.]+亿元/.test(q)) return 'firstPayment'
    if (/第二笔转让价款人民币[\d,.]+亿元/.test(q)) return 'secondPayment'
    if (/确定以.*为本次交易的交割日/.test(q)) return 'delivery'
    if (/尽快办理.*变更登记/.test(q)) return 'awaiting'
    if (/回购.*实施期限.*董事会.*\d+个月内/.test(q)) return 'duration'
    if (/实施了首次回购.*[\d,]+股/.test(q)) return 'firstBuy'
    if (/不低于人民币[\d,.]+万元/.test(q)) return /不超过/.test(q) ? 'limit' : 'minimum'
    if (/累计回购.*\d股/.test(q)) return 'shares'
    if (/成交总金额.*元.*交易费用/.test(q)) return 'spend'
  }
  if (r.role === 'transfer') {
    if (/股权已登记至.*名下/.test(q)) return 'transfer'
    if (/尚需.*支付剩余第[一二三\d]+期.*价款[\d,.]+亿元/.test(q)) return 'balance'
  }
  if (r.role === 'complete') {
    if (/第三笔转让价款人民币[\d,.]+亿元.*受让方已支付完毕本次交易的全部对价/.test(q))
      return 'settlement'
    if (/第一笔转让价款.*第二笔转让价款/.test(q)) return 'pastPayments'
    if (/办理完毕.*股权.*过户手续/.test(q)) return 'transferDate'
    if (/回购方案实施完毕/.test(q)) return 'completed'
    if (/累计回购.*\d股/.test(q)) return 'finalShares'
    if (/[\d,.]+元.*交易费用/.test(q)) return 'finalSpend'
  }
  if (r.role === 'forecast' && /净利润.*[～~]/.test(q) && /单位为万元/.test(r.location)) return 'initial'
  if (r.role === 'correct') {
    if (/[～~].*?[～~]/.test(q) && /单位为万元/.test(r.location)) return 'revised'
    if (/由于.*导致/.test(q)) return 'reason'
  }
  if (r.role === 'final') {
    if (/净利润\s*[-−]?[\d,.]+/.test(q) && /单位为元/.test(r.location)) return 'result'
    if (/净利润为[-−]?[\d,.]+万元/.test(q)) return 'rounded'
  }
  if (r.role === 'trace' && /经审计的\d{4}年度净利润/.test(q)) return 'retrospective'
  return 'unknown'
}

export function statedPeriod(p: Passage) {
  const { row } = p
  const date = row.occurred?.match(/^(\d{4})\s*年度$/)?.[1]
  const title = row.title.match(/(\d{4})\s*年(?:度)?(?:业绩|年报|年度报告)/)?.[1]
  const quoted = p.quote.match(/(\d{4})年度净利润/)?.[1]
  if (!date || (title && title !== date) || (quoted && quoted !== date)) return
  return date
}
export function ranges(s: string) {
  return Array.from(
    s.matchAll(/([-−]?[\d,]+(?:\.\d+)?)\s*[～~至]\s*([-−]?[\d,]+(?:\.\d+)?)/g),
    (m) => [m[1], m[2]] as const,
  )
}
export const numberValue = (s?: string) => (s ? Number(s.replace(/,/g, '').replace('−', '-')) : NaN)
export const ownership = (q: string) => numberValue(q.match(/([\d.]+)%股权/)?.[1])
export const balanceAmt = (q: string) =>
  q.match(/(?:第三笔转让价款人民币|剩余第三期交易价款)([\d,.]+)亿元/)?.[1]
export const agreedAmt = (q: string) => q.match(/交易金额为人民币([\d,.]+)亿元/)?.[1]
