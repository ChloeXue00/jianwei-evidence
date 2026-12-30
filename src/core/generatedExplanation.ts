import { decide } from './engine.ts'
import type { Passage } from './passages.ts'
import { buildGraph, type EvidenceGraph, type Relation } from './evidenceGraph.ts'
import { agreedAmt, balanceAmt, ranges, type Field } from './graphFields.ts'
import { publicSnapshot, storyAt } from './temporal.ts'
import { parseWall, visibleKey, wall } from './time.ts'
import type { Evidence, Story } from './types.ts'

// Both processes derive the same finite grammar from the permitted public passages.
// A model may word each part and attribute it; it never decides which facts are true.
export const explanationModel = 'qwen2.5:1.5b'
type Intent = 'origin' | 'denial' | 'settlement' | 'correction' | 'expiry'
type Issue = { storyId: string; at: string; intent: Intent; refs: string[] }
type Clause = { subject: string[]; finding: string[]; refs: string[] }
type Line = { text: string; refs: string[] }
export type ExplanationResult =
  { ok: true; model: string; lines: Line[] } | { ok: false; reason: string }
export type ExplanationPlan = {
  request: Issue
  clauses: Clause[]
  // Echo only the licensed, public edition. Reusing a doc:index key after a
  // correction must not allow a cached result to fit the changed passage.
  edition: string[]
  evidence: { source: string; published: string; quote: string; location: string; origin?: string }[]
}

function clause(ps: Passage[], subject: string[], finding: string[]): Clause {
  return { subject, finding, refs: ps.map((p) => p.id) }
}
function reading(
  pool: Passage[],
  visible: Evidence[],
  story: Story,
  graph: EvidenceGraph,
): [Intent, Clause[]] | undefined {
  const { at, atoms, neighbors, roots } = graph
  const firstOf = (field: Field) => pool.find((p) => atoms.get(p.id)?.field === field)
  const linked = (a: Passage, b: Passage, rel: Relation) =>
    neighbors
      .get(a.id)
      ?.some(
        (e) =>
          e.from === a.id &&
          e.to === b.id &&
          e.relation === rel &&
          e.refs.includes(a.id) &&
          e.refs.includes(b.id) &&
          visibleKey(e.knownAt) <= visibleKey(at),
      )
  const sameOrigin = (a: Passage, b: Passage) =>
    a.row.id !== b.row.id &&
    !!a.row.origin &&
    a.row.origin === b.row.origin &&
    roots.get(a.row.id) === roots.get(b.row.id)
  if (pool.some((p) => p.row.grade === 'A' && (p.row.source !== story.name || p.row.format !== 'PDF')))
    return
  const rumors = pool.filter((p) => p.row.role === 'rumor')
  const rumor = firstOf('rumor')
  const money = rumor?.quote.match(/[\d.]+亿美元/)?.[0].replace('亿美元', ' 亿美元')
  const customer = story.links.find((r) => r.role.includes('采购方'))
  if (rumor && (!rumor.quote.includes(story.name) || !customer || !rumor.quote.includes(customer.name)))
    return
  const first = rumor ?? rumors[0]
  const repeats = first ? rumors.filter((p) => p === first || sameOrigin(first, p)) : []
  const media = firstOf('reported'),
    denial = firstOf('denial'),
    noInfo = firstOf('noComment')
  if (rumors.length || media || denial || noInfo) {
    if (
      rumors.length !== repeats.length ||
      (rumor && (!money || !/传闻称.+下达了价值[\d.]+亿美元.+订单/.test(rumor.quote))) ||
      (media && !/^经核实，该传言不属实$/.test(media.quote)) ||
      (denial && !/^以上关于.+获得机器人大额订单的传言不属实$/.test(denial.quote)) ||
      (noInfo && !/^内部没有关于此订单可供对外传播的官方信息$/.test(noInfo.quote)) ||
      (denial && media && (!sameOrigin(media, denial) || !linked(media, denial, '转引'))) ||
      (first && noInfo && !linked(first, noInfo, '未证实')) ||
      (media && (noInfo || first) && !linked(noInfo || first, media, '转述否认')) ||
      (rumor && denial && !linked(rumor, denial, '否认'))
    )
      return
    const lines: Clause[] = []
    const same = repeats.length > 1 && new Set(repeats.map((p) => p.row.source)).size === repeats.length
    if (rumor && money)
      lines.push(
        clause(
          [rumor],
          [rumor.row.source + '提到的 ' + money, '报道中的 ' + money],
          [' 只是传闻中的金额', ' 来自传闻，不能视作已确认的金额'],
        ),
      )
    if (!rumor && same) {
      const progress = repeats.find((p) => p.quote.includes('公司内部正在紧急核实'))
      if (progress)
        lines.push(
          clause(
            [progress],
            [progress.row.source + '转述的情况', '这条核实进度'],
            ['只能说明当时正在核实，不能据此确认订单', '显示仍在核实，订单尚不能由此证实'],
          ),
        )
    }
    if (same) {
      const sources = repeats.map((p) => p.row.source)
      lines.push(
        clause(
          repeats,
          ['这些报道', sources.slice(0, -1).join('、') + '和' + sources.at(-1)],
          [
            '都转引' + first.row.origin + '，只能算一组来源',
            '的共同来源是' + first.row.origin + '，转发不增加独立证据',
          ],
        ),
      )
    }
    if (noInfo)
      lines.push(
        clause(
          [noInfo],
          [noInfo.row.source + '记录的答复', '这条对外答复'],
          ['只说没有可对外发布的官方信息，不能当作否认', '没有确认订单，也没有明确否认'],
        ),
      )
    if (media)
      lines.push(
        clause(
          [media],
          [media.row.source, '这篇报道'],
          ['转述了“该传言不属实”', '提供了否认传言的转述，不能据此确定公告上线时间'],
        ),
      )
    if (denial)
      lines.push(
        clause(
          media ? [media, denial] : [denial],
          ['公司原件', denial.row.source + '的澄清公告'],
          media
            ? ['否认了机器人大额订单传言，和这篇转述同源', '和媒体转述指向同一份澄清，不能算两次否认']
            : ['否认的是获得机器人大额订单的传言', '明确否认了传闻中的机器人大额订单'],
        ),
      )
    return [denial || media ? 'denial' : 'origin', lines]
  }

  const price = firstOf('price'),
    owner = firstOf('transfer'),
    balance = firstOf('balance'),
    paid = firstOf('settlement')
  const amount = balance && balanceAmt(balance.quote)
  if (owner && balance && amount && linked(owner, balance, '余款待付')) {
    const assignee = story.links.find((r) => r.role === '受让方')
    if (
      !assignee ||
      !owner.quote.includes(assignee.name) ||
      !owner.row.title.includes('过户') ||
      !/^标的公司[\d.]+%股权已登记至.+名下$/.test(owner.quote) ||
      !/^尚需根据《股权转让协议》的约定支付剩余第三期交易价款[\d.]+亿元$/.test(balance.quote)
    )
      return
    const lines = [
      clause([owner], ['过户公告', '这份公告'], ['确认了股权登记', '写明股权已经登记到受让方名下']),
      clause(
        [balance],
        ['同一份公告', '公告中的付款条款'],
        ['显示当时第三期仍有 ' + amount + ' 亿元待付', '写明当时还需支付第三期款项 ' + amount + ' 亿元'],
      ),
    ]
    if (price) {
      const total = agreedAmt(price.quote)
      if (!total || !linked(price, owner, '过户')) return
      lines.unshift(
        clause(
          [price],
          ['协议中的交易金额', '约定的股权转让价款'],
          [
            '为人民币 ' + total + ' 亿元，不能据此判断付款进度',
            '是人民币 ' + total + ' 亿元，仍要看付款公告',
          ],
        ),
      )
    }
    if (paid) {
      if (
        !linked(balance, paid, '付清') ||
        !/^第三笔转让价款人民币[\d.]+亿元，受让方已支付完毕本次交易的全部对价$/.test(paid.quote)
      )
        return
      lines.push(
        clause(
          [paid],
          [paid.row.published + ' 的付款公告', '后来的进展公告'],
          ['才确认全部对价已付清', '明确写出已付清全部对价，披露日不能直接当作付款日'],
        ),
      )
    }
    return ['settlement', lines]
  }

  const forecast = firstOf('initial'),
    revision = firstOf('revised'),
    annual = firstOf('result')
  if (forecast && revision && linked(forecast, revision, '更正')) {
    const old = ranges(forecast.quote)[0]?.join(' ～ ')
    const to = ranges(revision.quote)[1]?.join(' ～ ')
    if (
      !old ||
      !to ||
      !forecast.quote.includes('归属于上市公司股东的净利润') ||
      !/原预计.*最新预计/.test(revision.row.location)
    )
      return
    const lines = [
      clause(
        [forecast],
        ['原预告', '初次披露的预告'],
        ['中的归母净利润区间为 ' + old + ' 万元', '给出的归母净利润区间为 ' + old + ' 万元'],
      ),
      clause(
        [revision],
        ['修正公告', '后续的修正预告'],
        ['把预计区间改为 ' + to + ' 万元', '将同一期间的预计值改为 ' + to + ' 万元'],
      ),
    ]
    if (annual) {
      const raw = annual.quote.match(/^归属于上市公司股东的净利润\s+([-−\d,.]+)$/)?.[1]
      if (!raw || !linked(revision, annual, '替代')) return
      lines.push(
        clause(
          [annual],
          ['年报表格', '年报的归母净利润栏'],
          ['列示 ' + raw + ' 元，注意单位变化', '的单位变为元，列示值为 ' + raw + ' 元'],
        ),
      )
    }
    return ['correction', lines]
  }

  const board = firstOf('approval'),
    duration = firstOf('duration'),
    done = firstOf('completed')
  if (board && duration && linked(board, duration, '期限') && duration.row.validThrough) {
    const end = duration.row.validThrough
    const months = Number(duration.quote.match(/(\d+)个月内/)?.[1])
    if (!Number.isSafeInteger(months) || months <= 0 || visibleKey(at) <= visibleKey(end)) return
    const lines = [
      clause(
        [board, duration],
        ['按董事会审议日和公告期限', '从董事会审议日按' + months + '个月'],
        ['推算，回购期限截至' + end, '计算，' + end + '是回购期限的最后一天'],
      ),
    ]
    if (done && linked(duration, done, '实施结果') && visibleKey(done.row.published) > visibleKey(end)) {
      lines.push(
        clause(
          [done],
          ['结果公告', done.row.published + ' 的结果公告'],
          ['明确写了回购方案实施完毕', '才给出回购实施完毕的直接依据'],
        ),
      )
    } else if (!done && decide(visible, at).expiry === end) {
      lines.push(
        clause(
          [board, duration],
          ['这两条依据', '审议日期和实施期限'],
          ['只能证明期限已过，仍待结果公告', '不能证明是否完成，还需核对结果公告'],
        ),
      )
    } else return
    return ['expiry', lines]
  }
}

/** A plan and its exact IDs travel separately. Never serialize a plan into a request. */
export function explanationPlan(
  story: Story,
  records: Evidence[],
  at: string,
  keys: string[],
): ExplanationPlan | undefined {
  if (
    !story ||
    story.own ||
    !parseWall(at) ||
    visibleKey(at) > visibleKey(wall()) ||
    !Array.isArray(keys) ||
    keys.length < 2 ||
    keys.length > 8 ||
    new Set(keys).size !== keys.length
  )
    return
  const rows = publicSnapshot(records, at).filter((x) => x.story === story.id)
  if (
    !rows.length ||
    new Set(rows.map((r) => r.id)).size !== rows.length ||
    decide(rows, at).tone === 'warning'
  )
    return
  const subject = storyAt(story, rows)
  const graph = buildGraph(subject, rows, at)
  const pool = Array.from(graph.atoms.values(), (a) => a.p).filter((p) => keys.includes(p.id))
  if (pool.some((p) => graph.atoms.get(p.id)?.field === 'unknown')) return
  if (pool.length !== keys.length) return
  const readingPlan = reading(pool, rows, subject, graph)
  if (!readingPlan) return
  const [intent, clauses] = readingPlan
  const selected = pool.filter((p) => clauses.some((c) => c.refs.includes(p.id)))
  if (selected.length < 2 || clauses.length < 2 || clauses.length > 5) return
  return {
    request: { storyId: story.id, at, intent, refs: selected.map((p) => p.id) },
    clauses,
    edition: selected.map(({ row, quote, page }) =>
      JSON.stringify([
        row.sha256,
        row.published,
        row.source,
        row.number,
        row.origin,
        page,
        row.location,
        quote,
      ]),
    ),
    evidence: selected.map(({ row, quote, page }) => ({
      source: row.source,
      published: row.published,
      quote,
      origin: row.origin,
      location: page && page !== row.page ? '第' + page + '页' : row.location,
    })),
  }
}

// The provider sees short, one-use labels. It cannot supply URLs, document
// identifiers, dates or amounts outside the licensed clauses.
export function proofLabels(plan: ExplanationPlan, clause: Clause) {
  return clause.refs.map((ref) => 'ABCDEFGH'[plan.request.refs.indexOf(ref)]).join('+')
}
const fields = (x: unknown, keys: string[]): x is Record<string, unknown> =>
  !!x &&
  typeof x === 'object' &&
  !Array.isArray(x) &&
  Object.keys(x).length === keys.length &&
  keys.every((k) => Object.hasOwn(x, k))
const fallback = (reason: string): ExplanationResult => ({
  ok: false,
  reason: reason + '，已保留原句和规则核对结果。',
})

/** Validate the entire bundle before returning any line. One wrong citation
 * or even one changed digit invalidates all of it on the server and client. */
export function checkExplanation(plan: ExplanationPlan, value: unknown): ExplanationResult {
  const invalid = () => fallback('本机模型的解释未通过逐句核验')
  if (
    !fields(value, ['model', 'request', 'phrasing', 'edition']) ||
    JSON.stringify(value.edition) !== JSON.stringify(plan.edition) ||
    value.model !== explanationModel ||
    !fields(value.request, ['storyId', 'at', 'intent', 'refs']) ||
    value.request.storyId !== plan.request.storyId ||
    value.request.at !== plan.request.at ||
    value.request.intent !== plan.request.intent ||
    JSON.stringify(value.request.refs) !== JSON.stringify(plan.request.refs)
  )
    return invalid()
  const phrasing = value.phrasing
  const keys = plan.clauses.map((_, i) => 'part' + (i + 1))
  if (!fields(phrasing, keys)) return invalid()
  const lines: Line[] = []
  for (const [i, clause] of plan.clauses.entries()) {
    const part = phrasing[keys[i]]
    if (
      !fields(part, ['subject', 'finding', 'basis']) ||
      typeof part.subject !== 'string' ||
      typeof part.finding !== 'string' ||
      !clause.subject.includes(part.subject) ||
      !clause.finding.includes(part.finding) ||
      part.basis !== proofLabels(plan, clause)
    )
      return invalid()
    lines.push({ text: part.subject + part.finding + '。', refs: [...clause.refs] })
  }
  return { ok: true, model: explanationModel, lines }
}

export function localExplanationAvailable(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.location.protocol === 'http:' &&
    window.location.hostname === '127.0.0.1' &&
    window.location.port !== '' &&
    document.querySelector('meta[name="jianwei-local-explain"]')?.getAttribute('content') ===
      explanationModel
  )
}

export async function explainLocally(
  plan: ExplanationPlan,
  signal?: AbortSignal,
): Promise<ExplanationResult> {
  if (!localExplanationAvailable() || signal?.aborted) return fallback('本机模型不可用')
  const controller = new AbortController()
  const cancel = () => controller.abort()
  const timer = setTimeout(cancel, 19000)
  signal?.addEventListener('abort', cancel, { once: true })
  try {
    const { storyId, at, intent, refs } = plan.request
    const response = await fetch('/api/explain', {
      method: 'POST',
      mode: 'same-origin',
      credentials: 'omit',
      redirect: 'error',
      cache: 'no-store',
      // WebKit sends Origin: null for a no-referrer POST. Send only our own
      // loopback origin (never the event URL) and retain strict server checks.
      referrerPolicy: 'origin',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({ storyId, at, intent, refs }),
    })
    if (!response.ok) {
      if (response.status === 422) return fallback('当前引文或模型解释未通过核验')
      if (response.status === 429) return fallback('本机模型正忙，请稍后重试')
      return fallback('暂时无法使用本机模型，请检查服务后重新启动本机预览')
    }
    const result = await response.json()
    return controller.signal.aborted ? fallback('已取消本机解释') : checkExplanation(plan, result)
  } catch {
    return fallback(controller.signal.aborted ? '本机解释已取消或超时' : '本机解释服务未响应')
  } finally {
    signal?.removeEventListener('abort', cancel)
    clearTimeout(timer)
  }
}
