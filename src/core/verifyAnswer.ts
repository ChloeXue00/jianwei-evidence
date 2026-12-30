import { integrityIssue } from './integrity.ts'
import { cite, finding, gap, type Finding } from './askCitations.ts'
import { buildGraph, type EvidenceGraph, type Edge } from './evidenceGraph.ts'
import { extendSearch, type MaterialPath } from './graphSearch.ts'
import {
  fieldNames,
  balanceAmt,
  agreedAmt,
  numberValue,
  ranges,
  statedPeriod,
  type Field,
} from './graphFields.ts'
import { retrieve, type RankedSearch } from './retrieval.ts'
import { parseWall, visibleKey, addDay } from './time.ts'
import { decide } from './engine.ts'
import { publicSnapshot } from './temporal.ts'
import type { Passage } from './passages.ts'
import type { Answer } from './ask.ts'
import type { Story, Evidence } from './types.ts'

export interface ProofStep {
  key: string
  label: string
  /** Edges and their anchors are rechecked before the user opens a passage. */
  edge?: Pick<Edge, 'relation' | 'via' | 'knownAt' | 'refs'>
  /** This related passage did not itself establish a claim in the answer. */
  related?: boolean
}
export interface Proof {
  mode: RankedSearch['mode']
  documents: number
  excerpts: number
  groups: number
  steps: ProofStep[]
  purpose?: string
  missing?: string
  hops: number
  origin?: string
  repeats?: number
  /** Only opaque public keys, never the pasted question or a device note. */
  hits: string[]
}

const periodDay = (p: Passage) => p.row.published + (p.row.published.length === 10 ? ' 日末' : '')
const money = (p: Passage) => p.quote.match(/([\d,.]+)\s*((?:亿|万)?(?:美元|人民币|欧元|元))/)
const transferUnit = (p: Passage) => p.quote.match(/([^，。]+?)股权已登记至([^，。]+?)名下/)
function groupedFinding(path: MaterialPath, g: EvidenceGraph): Finding | undefined {
  const { plan, keys } = path
  if (!plan.synthesize) return
  const link = keys.map((id) => g.atoms.get(id)!)
  const lookup = (f: Field) => link.find((a) => a.field === f)?.p
  const refs = link.map(({ p, field }) => cite(p.row, fieldNames[field], p.quote))
  const halt = (reason: string) => gap(plan.goal, reason + '。请核对原文或选择其他披露时点。', ...refs)
  if (path.missing) {
    const registered = lookup('transfer'),
      rest = lookup('balance')
    if (rest && registered) {
      const remain = balanceAmt(rest.quote)
      return gap(
        plan.goal,
        (remain ? '登记时仍有 ' + remain + ' 亿元待付。' : '') +
          '本次范围没有可衔接的结清依据，无法判断此后是否付清。请查看后续付款公告。',
        ...refs,
      )
    }
    if (registered) return halt('只能核对股权登记，缺少登记时的余款原句，不能推断付款情况')
    if (lookup('reported') && !lookup('denial'))
      return halt('只有媒体转述，尚缺可用的公司原件，不能认定公告已在这一时点披露')
    if (lookup('duration') && !lookup('completed')) {
      const deadline = lookup('duration')!.row.validThrough
      const passed = deadline && visibleKey(g.at) >= addDay(deadline) + ' 00:00:00'
      return gap(
        plan.goal,
        (deadline ? '按已披露期限推至 ' + deadline + '。' : '') +
          (passed ? '期限已过，' : '') +
          '还没有可核对的结果公告，不能仅凭日期认定实施完毕。请查看实施结果原文。',
        ...refs,
      )
    }
    return halt(path.missing + '，停止跨材料判断')
  }
  if (refs.some((r) => !r)) return halt('缺少可回查的原文')
  if (plan.goal === 'history' || plan.goal === 'reportedOriginal') {
    const from = lookup('rumor'),
      media = lookup('reported'),
      original = lookup('denial'),
      customer = lookup('noComment')
    if (!original || !media || !original.row.origin || original.row.origin !== media.row.origin)
      return halt('缺少能与这篇转述对应的公司原件')
    const dollars = from && money(from)
    const amount = dollars ? dollars[1] + ' ' + dollars[2] + '仅为传闻。' : ''
    const buyer = customer ? '客户称没有可对外传播的官方信息，不能据此认定其否认。' : ''
    const when =
      media.row.source +
      '于 ' +
      periodDay(media) +
      ' 转述否认。公司公告按 ' +
      periodDay(original) +
      '纳入，否认这笔大额订单传闻。'
    return finding(
      plan.goal,
      from ? '公司原件否认了订单传闻' : '媒体先转述，原件按披露日纳入',
      amount + buyer + when + '两者指向同一公告。',
      ...refs,
    )
  }
  if (plan.goal === 'settlementPath' || plan.goal === 'registrationPath') {
    const contract = lookup('price'),
      registered = lookup('transfer'),
      rest = lookup('balance'),
      end = lookup('settlement')
    if (!registered || !rest) return halt('登记和余款需要分别核对')
    const left = balanceAmt(rest.quote),
      total = contract && agreedAmt(contract.quote)
    const paid = end && balanceAmt(end.quote)
    const holder = transferUnit(registered)?.[2]
    if (
      !left ||
      !holder ||
      (contract && !total) ||
      (end && (!paid || numberValue(paid) !== numberValue(left))) ||
      (total && numberValue(left) > numberValue(total))
    )
      return halt('过户对象或余款口径无法对应')
    const prefix = total ? '协议约定人民币 ' + total + ' 亿元。' : ''
    const remaining =
      periodDay(registered) +
      '纳入的公告显示，股权已登记至' +
      holder +
      '名下，仍有 ' +
      left +
      ' 亿元待付。'
    const close = end
      ? periodDay(end) + '纳入的公告披露第三笔 ' + paid + ' 亿元，确认全部对价已付清。'
      : ''
    return finding(
      plan.goal,
      end ? '先过户，后披露全部付清' : '过户时仍有尾款待付',
      prefix + remaining + close + '披露日不等于实际付款日。',
      ...refs,
    )
  }
  if (plan.goal === 'forecastPath') {
    const first = lookup('initial'),
      correction = lookup('revised'),
      actual = lookup('result')
    if (!first || !correction || !actual) return halt('缺少可对应的预告、修正或年报原句')
    const previous = ranges(first.quote)[0],
      next = ranges(correction.quote)[1]
    const raw = actual.quote.match(/利润\s*([-−]?[\d,.]+)/)?.[1]
    const year = statedPeriod(actual)
    if (!previous || !next || !raw || !year) return halt('期间、数值或表格单位无法对应')
    if (
      numberValue(previous[0]) > numberValue(previous[1]) ||
      numberValue(next[0]) > numberValue(next[1])
    )
      return halt('预告上下限顺序异常')
    const inRange =
      numberValue(raw) / 10000 >= numberValue(next[0]) &&
      numberValue(raw) / 10000 <= numberValue(next[1])
    const changed = numberValue(previous[0]) > 0 && numberValue(next[1]) < 0
    return finding(
      plan.goal,
      (changed ? '预盈改为预亏，' : '') + '年报数值' + (inRange ? '在' : '不在') + '修正区间内',
      year +
        ' 年度归母净利润最初预计 ' +
        previous[0] +
        ' 万至 ' +
        previous[1] +
        ' 万元，后修正为 ' +
        next[0] +
        ' 万至 ' +
        next[1] +
        ' 万元。年报原表为 ' +
        raw +
        ' 元。前两版均为预计数。',
      ...refs,
    )
  }
  if (plan.goal === 'expiryPath') {
    const day = lookup('approval'),
      term = lookup('duration'),
      end = lookup('completed')
    if (!day || !term?.row.validThrough || !end) return halt('起算日、期限和实施结果未能同时核实')
    const months = term.quote.match(/之日起(\d+)个月内/)?.[1]
    if (!months) return halt('缺少期限原句')
    return finding(
      plan.goal,
      '期限可推算，完成要看结果公告',
      '董事会于 ' +
        day.quote +
        ' 审议通过。按 ' +
        months +
        ' 个月期限推至 ' +
        term.row.validThrough +
        '。' +
        periodDay(end) +
        '纳入的结果公告写明“' +
        end.quote +
        '”。',
      ...refs,
    )
  }
}

const purposes: Record<MaterialPath['plan']['goal'], string> = {
  history: '追踪传闻、转述和公司原件',
  reportedOriginal: '核对报道与原件的先后',
  attribution: '核对多篇报道的原始出处',
  settlementPath: '分开核对股权登记与全部付款',
  registrationPath: '核对协议、登记和待付款项',
  forecastPath: '按同一报告期逐版核对',
  repurchaseTotals: '对照实施结果、股数与金额口径',
  expiryPath: '先计算期限，再查实施结果',
  transferAt: '核对过户时的付款状态',
  interviewCheck: '区分核实进度与正式采访',
  components: '核对各期付款',
  versions: '核对前后披露',
  unitCheck: '核对原表单位与舍入',
  spending: '核对累计口径',
  boardDate: '核对起算依据',
}
export function citationPassages(answer: Answer, pool: Passage[]) {
  return answer.citations.map((c) =>
    pool.find(
      (p) =>
        p.row.id === c.id &&
        p.page === c.page &&
        p.quote === c.quote &&
        p.row.source === c.source &&
        p.row.published === c.published,
    ),
  )
}
// The original deterministic reader may supply exact field matches not present
// in the first three search results. Validate these against the very same
// visible index and report them separately from search hits in the audit.
export function verifyAnswer(input: {
  text: string
  subject: Story
  records: Evidence[]
  answer: Answer
  vector?: number[]
  compact?: boolean
  graph?: boolean
}): Answer {
  const { subject, text, records } = input
  let a = input.answer
  if (
    !parseWall(a.at) ||
    subject.own ||
    subject.id !== a.storyId ||
    !['answer', 'insufficient', 'clarify'].includes(a.kind) ||
    (a.kind === 'clarify' && !a.citations.length)
  )
    return a
  const available = publicSnapshot(records, a.at).filter((r) => r.story === subject.id)
  const search = retrieve(text, subject, available, a.at, {
    vector: input.vector,
    compact: input.compact,
  })
  const g = buildGraph(subject, available, a.at)
  const state = decide(available, a.at)
  const locked =
    a.kind === 'clarify' ||
    (a.intent === 'conflict' && !state.missing) ||
    a.intent === 'document' ||
    state.status === '证据冲突' ||
    search.exact
  const expanded =
    input.graph === false || locked
      ? { hits: search.hits, path: undefined }
      : extendSearch(text, g, search)
  const plan = expanded.path
  if (plan?.plan.synthesize && (!state.missing || plan.missing)) {
    const found = groupedFinding(plan, g)
    if (found) a = { ...a, ...found }
  }
  const refs = citationPassages(a, search.pool)
  if (refs.some((p) => !p || visibleKey(p.row.published) > visibleKey(a.at) || !g.atoms.has(p.id)))
    return {
      ...a,
      ...gap('invalidSource', '原句、披露时间或页码无法对应，已停止核对。请重新打开档案。'),
      followups: [],
    }
  const primary = refs.filter((p): p is Passage => !!p)
  const direct = primary.map((p) => p.id)
  const overlap = plan?.keys.some((k) => direct.includes(k))
  const scoped = plan && (plan.plan.synthesize || overlap) ? plan : undefined
  const pathKeys = scoped?.keys ?? []
  const audit =
    state.status === '证据冲突' && a.intent !== 'document' && primary.length
      ? integrityIssue(available, a.at)
      : undefined
  const operands = new Map<string, string>()
  for (const ref of audit?.fullRefs ?? []) {
    const p = search.pool.find((p) => p.row.id === ref.row.id && p.quote === ref.quote)
    if (p && g.atoms.has(p.id)) operands.set(p.id, ref.label)
  }
  const ordered = Array.from(new Set([...pathKeys, ...direct, ...operands.keys()]))
  // Only connect real, evidenced edges. Independent citations may be listed
  // together, without implying a causal chain between them.
  const steps: ProofStep[] = ordered.map((k, i) => {
    const ref = g.atoms.get(k)!
    const n = direct.indexOf(k)
    const label =
      operands.get(k) ??
      (ref.field === 'unknown' && n >= 0 ? a.citations[n].label : fieldNames[ref.field])
    const previous = ordered.slice(0, i)
    const edge =
      scoped?.edges.find(
        (e) => (e.to === k && previous.includes(e.from)) || (e.from === k && previous.includes(e.to)),
      ) ??
      (input.graph !== false
        ? g.neighbors.get(k)?.find((e) => previous.includes(e.from) || previous.includes(e.to))
        : undefined)
    return {
      key: k,
      label,
      edge: edge && { relation: edge.relation, via: edge.via, knownAt: edge.knownAt, refs: edge.refs },
      ...(n < 0 && !operands.has(k) ? { related: true } : {}),
    }
  })
  const group = primary
    .map(({ row }) => available.filter((r) => g.roots.get(r.id) === g.roots.get(row.id)))
    .sort((x, y) => y.length - x.length)[0]
  const same =
    group && group.length > 1 && group[0].origin && group.every((r) => r.origin === group[0].origin)
  const proof: Proof = {
    mode: search.mode,
    documents: available.length,
    groups: new Set(g.roots.values()).size,
    excerpts: search.pool.length,
    steps,
    hops: scoped?.edges.length ?? 0,
    purpose: audit ? '交叉核对冲突的原句' : scoped ? purposes[scoped.plan.goal] : undefined,
    missing: scoped?.missing || (state.missing ? '缺少前序材料，无法核对版本之间的变化。' : undefined),
    ...(same ? { origin: group[0].origin, repeats: group.length } : {}),
    hits: expanded.hits.slice(0, 3).map((h) => h.chunk.id),
  }
  return { ...a, proof }
}
