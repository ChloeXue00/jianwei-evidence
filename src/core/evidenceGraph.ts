import { lineage } from './provenance.ts'
import { excerpts, type Passage } from './passages.ts'
import { parseWall, visibleKey, wall } from './time.ts'
import {
  fieldNames,
  fieldOf,
  statedPeriod,
  ownership,
  numberValue,
  ranges,
  balanceAmt,
  type Field,
} from './graphFields.ts'
import type { Story, Evidence } from './types.ts'

export type Relation =
  | '归属'
  | '披露'
  | '原始出处'
  | '转引'
  | '载明'
  | '声称'
  | '支持'
  | '否认'
  | '未证实'
  | '更正'
  | '替代'
  | '说明原因'
  | '同份披露'
  | '过户'
  | '尚待登记'
  | '约定价款'
  | '付款'
  | '余款待付'
  | '付清'
  | '前序履约'
  | '起算'
  | '期限'
  | '实施结果'
  | '累计进展'
  | '口径换算'
  | '相反陈述'
  | '后续引述'
  | '答复范围'
  | '转述否认'
export type NodeKind = '主体' | '事件' | '主张' | '材料版本' | '来源' | '原文字段'
export interface Node {
  id: string
  kind: NodeKind
  label: string
}
export interface Edge {
  from: string
  to: string
  relation: Relation
  via: '人工标注' | '原句规则'
  /** Both endpoint passages, where applicable. Never an unattributed hint. */
  refs: string[]
  knownAt: string
}
export type Atom = { p: Passage; field: Field }
export type Walk = { keys: string[]; edges: Edge[] }
export interface EvidenceGraph {
  at: string
  storyId: string
  nodes: Map<string, Node>
  edges: Edge[]
  atoms: Map<string, Atom>
  neighbors: Map<string, Edge[]>
  roots: Map<string, string>
}

const rolePair = (a: Field, b: Field, left: Field, right: Field) => a === left && b === right
const within = (a: Atom, b: Atom) => a.p.row.id === b.p.row.id
const seq = (a: Atom, b: Atom) => visibleKey(a.p.row.published) < visibleKey(b.p.row.published)
const equalPeriod = (a: Atom, b: Atom) => !!statedPeriod(a.p) && statedPeriod(a.p) === statedPeriod(b.p)
const sameNumbers = (q1: string, q2: string) => {
  const a = ranges(q1)[0],
    b = ranges(q2)[0]
  return a && b && numberValue(a[0]) === numberValue(b[0]) && numberValue(a[1]) === numberValue(b[1])
}

// Restricted, directed links between *fields*. No traversal via a common issuer,
// event, calendar date, headline, link count or untyped semantic neighbor.
function infer(
  left: Atom,
  right: Atom,
  uniqueTrade: boolean,
  uniqueClaim: boolean,
): Relation | undefined {
  const { p: a, field: x } = left,
    { p: b, field: y } = right
  const pair = (one: Field, two: Field) => rolePair(x, y, one, two)
  if (a.row.story !== b.row.story || x === 'unknown' || y === 'unknown') return
  if (within(left, right)) {
    if (pair('denial', 'interview')) return '答复范围'
    if (pair('signing', 'price')) return '约定价款'
    if (pair('delivery', 'awaiting')) return '尚待登记'
    if (pair('delivery', 'secondPayment')) return '付款'
    if (pair('transfer', 'balance')) return '余款待付'
    if (pair('pastPayments', 'settlement')) return '付清'
    if (pair('transferDate', 'settlement')) return '同份披露'
    if (pair('revised', 'reason')) return '说明原因'
    if (pair('result', 'rounded') && equalPeriod(left, right)) {
      const raw = numberValue(a.quote.match(/利润\s*([-−\d,.]+)/)?.[1])
      const rounded = numberValue(b.quote.match(/([-−\d,.]+)万元/)?.[1])
      if (Number.isFinite(raw) && Number.isFinite(rounded) && Math.abs(raw / 10000 - rounded) <= 0.005)
        return '口径换算'
    }
    if (pair('board', 'approval')) return '起算'
    if (
      pair('duration', 'firstBuy') ||
      pair('duration', 'limit') ||
      pair('shares', 'spend') ||
      pair('minimum', 'spend') ||
      pair('completed', 'finalShares') ||
      pair('completed', 'finalSpend') ||
      pair('finalShares', 'finalSpend')
    )
      return '同份披露'
    return
  }
  if (!seq(left, right)) return
  if ((pair('denial', 'affirmative') || pair('affirmative', 'denial')) && !b.row.replaces)
    return '相反陈述'
  if (uniqueClaim) {
    if (pair('rumor', 'noComment') || pair('checking', 'noComment')) return '未证实'
    if ((x === 'rumor' || x === 'checking' || x === 'noComment') && y === 'reported') return '转述否认'
    if (pair('rumor', 'denial') && /机器人/.test(b.quote) && /(?:Optimus|机器人|执行器)/i.test(a.quote))
      return '否认'
    if (pair('checking', 'interview')) return '答复范围'
  }
  if (uniqueTrade) {
    if (pair('plan', 'signing')) return '支持'
    if (pair('signing', 'firstPayment') && /股权转让协议/.test(b.quote)) return '付款'
    if (pair('firstPayment', 'secondPayment') && b.row.requires?.includes(a.row.id)) return '前序履约'
    if (pair('awaiting', 'transfer')) return '过户'
    // Ownership must match at contract and registration. A purchase price by
    // itself does not prove that any of it was paid.
    if (pair('price', 'transfer') && ownership(a.quote) === ownership(b.quote)) return '过户'
    if (pair('transfer', 'transferDate') && ownership(a.quote) === ownership(b.quote)) return '后续引述'
    if (
      pair('balance', 'settlement') &&
      numberValue(balanceAmt(a.quote)) === numberValue(balanceAmt(b.quote))
    )
      return '付清'
    if ((x === 'firstPayment' || x === 'secondPayment') && y === 'pastPayments') {
      const quoted = a.quote.match(/第[一二]笔转让价款人民币[\d,.]+亿元/)?.[0]
      if (quoted && b.quote.includes(quoted)) return '后续引述'
    }
  }
  if (equalPeriod(left, right)) {
    if (pair('initial', 'revised') && b.row.replaces === a.row.id && sameNumbers(a.quote, b.quote))
      return '更正'
    if (pair('revised', 'result') && b.row.replaces === a.row.id && b.row.requires?.includes(a.row.id))
      return '替代'
    if (pair('rounded', 'retrospective') && b.quote.includes(a.quote)) return '后续引述'
  }
  if (pair('approval', 'duration') && b.row.validThrough && a.row.occurred) {
    const months = Number(b.quote.match(/之日起(\d+)个月内/)?.[1])
    const day = new Date(a.row.occurred + 'T00:00:00Z')
    if (months && Number.isFinite(day.valueOf())) {
      day.setUTCMonth(day.getUTCMonth() + months)
      if (day.toISOString().slice(0, 10) === b.row.validThrough) return '期限'
    }
  }
  if (pair('duration', 'completed') && a.row.validThrough && b.row.occurred === a.row.validThrough)
    return '实施结果'
  if (pair('firstBuy', 'shares') || pair('shares', 'finalShares') || pair('shares', 'shares'))
    return '累计进展'
  if (pair('limit', 'minimum') && a.quote.includes(b.quote)) return '后续引述'
  if (pair('spend', 'finalSpend') && a.quote.includes(b.quote)) return '后续引述'
}

export function buildGraph(subject: Story, records: Evidence[], at: string): EvidenceGraph {
  const graph: EvidenceGraph = {
    at,
    storyId: subject.id,
    nodes: new Map(),
    edges: [],
    atoms: new Map(),
    neighbors: new Map(),
    roots: new Map(),
  }
  if (subject.own || !parseWall(at) || visibleKey(at) > visibleKey(wall())) return graph
  const pool = excerpts(records, subject, at)
  const { nodes, edges, atoms, neighbors, roots } = graph
  const node = (id: string, kind: NodeKind, label: string) => {
    if (!nodes.has(id)) nodes.set(id, { id, kind, label })
    return id
  }
  const added = new Set<string>()
  function link(from: string, to: string, relation: Relation, via: Edge['via'], ...refs: Passage[]) {
    if (from === to || !refs.length || refs.some((p) => !atoms.has(p.id))) return
    const k = JSON.stringify([from, to, relation])
    if (added.has(k)) return
    added.add(k)
    const knownAt = refs.reduce((a, b) =>
      visibleKey(a.row.published) > visibleKey(b.row.published) ? a : b,
    ).row.published
    const edge = { from, to, relation, via, knownAt, refs: refs.map((p) => p.id) }
    edges.push(edge)
    if (!atoms.has(from) || !atoms.has(to)) return
    for (const key of [from, to]) {
      const list = neighbors.get(key) ?? []
      list.push(edge)
      neighbors.set(key, list)
    }
  }
  const first = new Map<string, Passage>()
  for (const p of pool) {
    const field = fieldOf(p)
    atoms.set(p.id, { p, field })
    if (!first.has(p.row.id)) first.set(p.row.id, p)
    const issuer = node('issuer:' + subject.code, '主体', subject.name)
    const event = node('event:' + subject.id, '事件', subject.code + ' · 披露事项')
    const source = node('source:' + p.row.source, '来源', p.row.source)
    const version = node('version:' + p.row.id, '材料版本', p.row.title)
    const claim = node('claim:' + p.id, '主张', fieldNames[field])
    const value = node(p.id, '原文字段', p.quote)
    link(issuer, event, '归属', '人工标注', p)
    link(source, version, '披露', '人工标注', p)
    link(version, event, '归属', '人工标注', p)
    link(version, claim, p.row.kind === '事实' ? '载明' : '声称', '人工标注', p)
    link(
      value,
      claim,
      field === 'denial'
        ? '否认'
        : field === 'noComment'
          ? '未证实'
          : p.row.kind === '事实'
            ? '支持'
            : '声称',
      '原句规则',
      p,
    )
    if (p.row.origin) {
      const origin = node('origin:' + p.row.family + ':' + p.row.origin, '来源', p.row.origin)
      link(version, origin, '原始出处', '人工标注', p)
    }
  }
  const { groups, joins } = lineage([...first.values()].map((p) => p.row))
  for (const group of groups) for (const r of group) roots.set(r.id, group[0].id)
  for (const { a, b } of joins) {
    const left = first.get(a)!,
      right = first.get(b)!
    link('version:' + a, 'version:' + b, '转引', '人工标注', left, right)
    link(left.id, right.id, '转引', '人工标注', left, right)
  }
  const entries = [...atoms.values()]
  const different = (f: Field) =>
    new Set(entries.filter((a) => a.field === f).map((a) => roots.get(a.p.row.id))).size
  const uniqueTrade = (['signing', 'price', 'transfer', 'balance', 'settlement'] as Field[]).every(
    (f) => different(f) <= 1,
  )
  const uniqueClaim = different('rumor') <= 1
  for (const a of entries)
    for (const b of entries) {
      const rel = infer(a, b, uniqueTrade, uniqueClaim)
      if (rel) link(a.p.id, b.p.id, rel, '原句规则', a.p, b.p)
    }
  return graph
}

/** Breadth-first enumeration of short, simple paths, in both directions.
 * Traversing an edge backwards does not reverse its semantic direction. */
export function paths(
  graph: EvidenceGraph,
  seeds: string[],
  allowed: ReadonlySet<Relation>,
  limit: 2 | 3 = 3,
) {
  const queue: Walk[] = Array.from(new Set(seeds))
    .filter((k) => graph.atoms.has(k))
    .map((k) => ({ keys: [k], edges: [] }))
  const visited = new Set<string>()
  const found: Walk[] = []
  for (let pos = 0; pos < queue.length; pos++) {
    const current = queue[pos]
    if (current.edges.length >= Math.min(limit, 3)) continue
    const end = current.keys.at(-1)!
    for (const edge of graph.neighbors.get(end) ?? []) {
      if (!allowed.has(edge.relation) || visibleKey(edge.knownAt) > visibleKey(graph.at)) continue
      const next = edge.from === end ? edge.to : edge.from
      if (current.keys.includes(next)) continue
      const keys = current.keys.concat(next)
      const edges = current.edges.concat(edge)
      const walk = { keys, edges }
      queue.push(walk)
      const sig = [keys.join('|'), keys.slice().reverse().join('|')].sort()[0]
      if (!visited.has(sig)) {
        found.push(walk)
        visited.add(sig)
      }
    }
  }
  return found
}
