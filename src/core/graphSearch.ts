import { paths, type Atom, type EvidenceGraph, type Relation, type Walk } from './evidenceGraph.ts'
import { fieldNames, type Field } from './graphFields.ts'
import type { Hit } from './passages.ts'
import type { RankedSearch } from './retrieval.ts'
import { normalize } from './routing.ts'

type Goal =
  | 'attribution'
  | 'history'
  | 'reportedOriginal'
  | 'settlementPath'
  | 'registrationPath'
  | 'forecastPath'
  | 'expiryPath'
  | 'repurchaseTotals'
  | 'transferAt'
  | 'interviewCheck'
  | 'components'
  | 'versions'
  | 'unitCheck'
  | 'spending'
  | 'boardDate'
export type Plan = {
  goal: Goal
  fields: Field[]
  rules: Relation[]
  /** synthesize only an explicitly requested joint finding */
  synthesize: boolean
}
function route(goal: Goal, fields: Field[], rules: Relation[], synthesize = false): Plan {
  return { goal, fields, rules, synthesize }
}

function asksLink(t: string) {
  return /串起来|从.+到|梳理|按顺序|过程|脉络|怎么变|怎么走|每一步|各阶段|变化|前后经过|核查经过|怎么演变|证据链|各自|各说什么|分别|每一[步种份]|对照|几步|怎么核对|各证明/.test(
    t,
  )
}
// Infer the *question*, including which links would be needed. No company id,
// filing number or precomputed answer is in the planner. A plan that asks for
// a future endpoint cannot create that endpoint.
export function readingPlan(text: string, graph: EvidenceGraph): Plan | undefined {
  const t = normalize(text)
  const fields = new Set(Array.from(graph.atoms.values(), (a) => a.field))
  const has = (...keys: Field[]) => keys.some((f) => fields.has(f))
  const link = asksLink(t)
  if (has('checking', 'rumor', 'denial', 'reported', 'noComment')) {
    const original = /公司|原件|澄清|公告|正式|官方|发行人/.test(t)
    const media = /媒体|澎湃|报道|转述|转发|记者|新闻|转载/.test(t)
    const start = /网传|传闻|传言|最初|传出|金额|美元|大单|订单|前后|最早/.test(t)
    if (/电话|核实/.test(t) && /采访|受访/.test(t))
      return route('interviewCheck', ['checking', 'interview'], ['答复范围'])
    if (
      (start && original && (link || (media && /之后|再到|后来|如何更新/.test(t)))) ||
      /从.*(?:传言|传闻|网传|消息).*到.*(?:否认|澄清)/.test(t)
    ) {
      const includeBuyer = /客户|买方|未回应|没有回应|未表态|第一财经/.test(t)
      return route(
        'history',
        includeBuyer ? ['rumor', 'noComment', 'reported', 'denial'] : ['rumor', 'reported', 'denial'],
        ['未证实', '转述否认', '转引'],
        true,
      )
    }
    if (media && original && /否认|公告|原件|转述/.test(t) && !/多家|金额|几组|条件/.test(t))
      return route(
        'reportedOriginal',
        ['reported', 'denial'],
        ['转引'],
        link && /转述|澎湃|先后/.test(t),
      )
    if (
      /同源|几组|同一[个份]?(?:采访|来源|消息|出处)|独立信源|共同来源|重复|几次确认|多家|算几|同花顺|天天基金/.test(
        t,
      )
    )
      return route('attribution', ['rumor', 'checking'], ['转引'])
  }
  if (
    has(
      'plan',
      'signing',
      'price',
      'delivery',
      'transfer',
      'settlement',
      'balance',
      'firstPayment',
      'pastPayments',
    )
  ) {
    const register = /过户|登记|名下|工商/.test(t)
    const price = /合同|协议|交易额|总对价|总价|签约|签署|约定/.test(t)
    const paid =
      /付清|结清|已付|付款|清偿|尾款|剩余|还差|待付|余款|付完|付齐|全款|款都|价款|全部对价|打齐|钱/.test(
        t,
      )
    const untilEnd =
      /最终|终期|最后|后来|末笔|结清公告|付清公告|何时才|什么时候才|第三笔|何时付清|哪天才|全部付清/.test(
        t,
      )
    if (
      register &&
      paid &&
      ((price && (link || untilEnd || /还剩|剩余|未付/.test(t))) ||
        (untilEnd && (link || /何时|哪天|何时才|后来|之后|再到|再看|仍|还差|尚欠/.test(t))))
    ) {
      const start = price ? (['price'] as Field[]) : []
      const end = untilEnd || /从.*到.*(?:付清|结清|结果)/.test(t) ? (['settlement'] as Field[]) : []
      return route(
        end.length ? 'settlementPath' : 'registrationPath',
        [...start, 'transfer', 'balance', ...end],
        ['过户', '余款待付', '付清'],
        true,
      )
    }
    if (register && paid && /过户|登记|名下/.test(t) && !/分别|分几笔|第三笔|最终|后来/.test(t))
      return route('transferAt', ['transfer', 'balance'], ['余款待付'])
    if (register && /交割/.test(t))
      return route('versions', ['delivery', 'awaiting', 'transfer'], ['尚待登记', '过户'])
    if (/前两笔|头两笔|已付多少|第一笔.*第二笔/.test(t))
      return route('components', ['firstPayment', 'secondPayment'], ['前序履约'])
  }
  if (has('initial', 'revised', 'result', 'reason', 'rounded')) {
    const first = /原先|原预|最初|首次|一开始|初版|起初|原来|预盈|第一版|之前|最早/.test(t)
    const change = /更正|修正|改口|调低|由盈转亏|预亏|改成|改为|变化/.test(t)
    const final = /年报|年[度终]报告|最终|审计|实绩|实际数|正式报告/.test(t)
    if (
      final &&
      (first || (change && /从|各阶段|按顺序|前后|怎么变|三[个版份次]|每一步|证据链|一路/.test(t))) &&
      (link || change)
    )
      return route('forecastPath', ['initial', 'revised', 'result'], ['更正', '替代'], true)
    if (/元.*万元|单位|口径|四舍五入|折合|换算|精确到元/.test(t))
      return route('unitCheck', ['result', 'rounded'], ['口径换算'])
    if (change && final) return route('versions', ['revised', 'result'], ['替代'])
    if (first || change) return route('versions', ['initial', 'revised'], ['更正'])
  }
  if (has('board', 'approval', 'duration', 'completed', 'shares', 'firstBuy', 'spend')) {
    const date = /何时|从哪天|哪天|起算|开始算|董事会|通过日|起点|依据|哪日/.test(t)
    const ends = /到期|期限|满期|截止|有效期|多久|个月|届满|期满/.test(t)
    const done = /完[成毕]|结束|买完|终期|结果|做完|完工|收官|结论/.test(t)
    const totals = /累计|一共|总共|股数|多少股|数量|几股|成交额|交易费|手续费|花了|回购金额|金额/.test(t)
    if (done && totals && !date && !/从.+到|几个阶段/.test(t) && has('completed'))
      return route('repurchaseTotals', ['completed', 'finalShares', 'finalSpend'], ['同份披露'])
    if (ends && done)
      return route(
        'expiryPath',
        ['approval', 'duration', 'completed'],
        ['期限', '实施结果'],
        link || date,
      )
    if (ends || (date && /方案/.test(t))) return route('boardDate', ['approval', 'duration'], ['期限'])
    if (/金额|成交额|花费|费用/.test(t) && /累计|进展|加|和|相同|一致/.test(t))
      return route('spending', ['spend', 'finalSpend'], ['后续引述'])
  }
  return
}

function requiredName(field: Field) {
  const neutral: Partial<Record<Field, string>> = {
    rumor: '传闻的原始转述',
    checking: '另一篇报道的原始出处',
    reported: '媒体对公司口径的转述',
    denial: '公司澄清原件',
    noComment: '客户的原话',
    transfer: '过户登记',
    balance: '登记时的付款情况',
    settlement: '后续付款进度',
    revised: '同一报告期的修正预告',
    result: '同一报告期的年报',
    completed: '实施结果公告',
  }
  return neutral[field] ?? fieldNames[field]
}

export interface MaterialPath extends Walk {
  plan: Plan
  missing?: string
  seeds: string[]
}
const scoreFor = (key: string, rank: Map<string, number>) => 1 / (1 + (rank.get(key) ?? 100))
// Join the two sides of an interior seed. Every consecutive edge must be in a
// BFS trace, in the requested direction, and the whole walk is at most 3 hops.
export function explainPath(graph: EvidenceGraph, search: RankedSearch, plan: Plan): MaterialPath {
  const seeds = search.hits.slice(0, 3).map((h) => h.chunk.id)
  const rank = new Map(search.hits.map((h, i) => [h.chunk.id, i]))
  const walks = paths(graph, seeds, new Set(plan.rules))
  const usable = new Set(walks.flatMap((walk) => walk.edges))
  const atoms = Array.from(graph.atoms.values())
  const visible = (field: Field) => atoms.filter((a) => a.field === field)
  const sortByRelevance = (a: Atom, b: Atom) => scoreFor(b.p.id, rank) - scoreFor(a.p.id, rank)
  const result = (walk: Walk, missing?: string) => ({ ...walk, seeds, plan, missing })
  const start = visible(plan.fields[0]).sort(sortByRelevance)
  let routes: Walk[] = start.map((a) => ({ keys: [a.p.id], edges: [] }))
  let missing = ''
  for (const field of plan.fields.slice(1)) {
    const targets = visible(field).sort(sortByRelevance)
    const next: Walk[] = []
    for (const walk of routes) {
      const end = walk.keys.at(-1)!
      for (const edge of graph.neighbors.get(end) ?? []) {
        if (!usable.has(edge) || !plan.rules.includes(edge.relation)) continue
        const id = edge.from === end ? edge.to : edge.from
        if (edge.from !== end && edge.relation !== '转引') continue
        if (!targets.some((x) => x.p.id === id) || walk.keys.includes(id) || walk.edges.length >= 3)
          continue
        next.push({ keys: [...walk.keys, id], edges: [...walk.edges, edge] })
      }
    }
    if (!next.length) {
      missing = targets.length
        ? '还无法确认“' + requiredName(field) + '”和上一步属于同一事项'
        : '没有找到“' + requiredName(field) + '”的原句'
      break
    }
    routes = next
  }
  if (!start.length)
    return result({ keys: [], edges: [] }, '没有找到“' + requiredName(plan.fields[0]) + '”的原句')
  const weight = (r: Walk) => r.keys.reduce((v, k) => v + scoreFor(k, rank), 0)
  const complete = routes
    .filter((r) => r.keys.some((k) => seeds.includes(k)))
    .sort((a, b) => weight(b) - weight(a))[0]
  if (!complete) {
    const direct = start.find((a) => rank.has(a.p.id))
    return result(
      { keys: direct ? [direct.p.id] : [], edges: [] },
      missing || '当前材料无法把所问的几步连起来',
    )
  }
  return result(complete, missing || undefined)
}

export function extendSearch(text: string, graph: EvidenceGraph, search: RankedSearch) {
  const plan = !search.exact && readingPlan(text, graph)
  if (!plan) return { hits: search.hits, path: undefined }
  const path = explainPath(graph, search, plan)
  if (path.missing) return { hits: search.hits, path }
  // Retrieval and fact selection are distinct. A path can bring a weaker
  // lexical hit into view. It cannot raise its grade or certify a fact.
  const top = path.keys.flatMap((key) => {
    const atom = graph.atoms.get(key)
    return atom
      ? [{ chunk: atom.p, score: search.hits.find((h) => h.chunk.id === key)?.score ?? 0 }]
      : []
  })
  const rest = search.hits.filter((h) => !path.keys.includes(h.chunk.id))
  const hits: Hit[] = [...top, ...rest]
  return { hits, path }
}
