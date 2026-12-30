import type { Evidence } from '../core/types.ts'

// Curated identity checks for the two passages in this collection that name
// the alleged order. These fields are transcribed from their *own* editions,
// not filled in from the later response. Their job is to reject a mismatch,
// never to infer that the unnamed buyer was acknowledged in a filing.
export function unboundClaim(row: Evidence): string | undefined {
  if (row.story !== 'sanhua-order' || row.local || row.quarantined) return
  const q = row.quote
  if (row.role === 'deny' && row.grade === 'A') {
    if (!q.includes(row.source) || !/三花(?:智控|智能控制)/.test(q))
      return '澄清原句中的主体与本次订单档案不符。'
    if (!/机器人.{0,12}订单/.test(q) || /家用电器|家电|制冷|空调/.test(q))
      return '澄清原句的业务或事项无法与这条订单传闻对应。'
  }
  if (row.role === 'rumor' && /(?:订单|采购)/.test(q) && /美元|美金|欧元|亿元/.test(q)) {
    // One known claim template. An unseen formulation needs re-attribution.
    const match = q.match(
      /(?:传闻|传言|网传)(?:称|说)?[，,:： ]*([^，,。\s]+?)(?:已)?向(?:中国供应商)?([^，,。\s]+?)(?:下达|订购|采购|购买)/,
    )
    if (!match || !/^特斯拉(?:公司|汽车)?$/i.test(match[1]))
      return '传闻中所指客户与登记的消息不一致，不能把其他客户的订单并入本事件。'
    if (!/^三花(?:智控|智能控制)$/.test(match[2]) || !/Optimus|机器人|线性执行器/i.test(q))
      return '传闻的供应商或产品与本事件不一致。'
  }
}
