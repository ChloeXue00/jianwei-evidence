import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ArrowUpRight, ChevronRight, FileSearch, History, Sparkles } from 'lucide-react'
import { citationLink } from '../core/data'
import { excerpts, excerptLocation, fieldLabel, type Passage } from '../core/passages'
import { sources } from '../core/engine'
import { cite } from '../core/askCitations'
import { objectiveQuery } from '../core/ask'
import { buildGraph } from '../core/evidenceGraph'
import { extendSearch } from '../core/graphSearch'
import { citationPassages, type ProofStep } from '../core/verifyAnswer'
import { retrieve } from '../core/retrieval'
import { portable } from '../core/edition'
import { loadEncoder } from '../core/model'
import {
  explainLocally,
  explanationPlan,
  localExplanationAvailable,
  type ExplanationPlan,
  type ExplanationResult,
} from '../core/generatedExplanation'
import type { Story, Evidence } from '../core/types'
import type { Turn, Selection } from './Dialogue'

interface Props {
  turn: Turn
  index: number
  company: Story
  records: Evidence[]
  embed?: boolean
  onTimeline: (story: string, at: string, key: string, ix: number) => void
  open: (s: Selection) => void
}
const dateLabel = (stamp: string) => stamp + (stamp.length === 10 ? ' 日末' : '')
const canSearch = !portable && typeof WebAssembly !== 'undefined' && !!globalThis.crypto?.subtle
// Interpret a link in the direction of the two displayed passages. In a
// direct lookup a later disclosure may precede the earlier claim on screen.
function relationText(step: ProofStep, at: number, prev: Passage) {
  const lead = '第 ' + (at + 1) + ' 步'
  const link = step.edge!
  const first = link.refs[0] === prev.id
  switch (link.relation) {
    case '转引':
      return '与' + lead + '来自同一出处'
    case '转述否认':
      return first ? '报道转述了对' + lead + '所涉传言的否认' : lead + '是媒体转述，需核对公司原件'
    case '否认':
      return first ? '公告否认了' + lead + '所述订单传言' : lead + '的公告否认了这条传言'
    case '过户':
      return first ? '此处披露股权登记情况，付款需另查' : lead + '披露股权过户，本条说明前期约定'
    case '余款待付':
      return first ? '同一公告还列出了尚待支付的金额' : '与' + lead + '同一份过户公告'
    case '付清':
      return first ? '后续披露给出' + lead + '中余款的支付结果' : '本条是' + lead + '披露之前的付款状态'
    case '更正':
      return first ? '这份公告更正了' + lead + '的同一报告期预告' : lead + '更正了这份预告'
    case '替代':
      return first ? '年报给出同一报告期的最终数据' : '同一报告期的预告，最终数据见' + lead
    case '期限':
      return first ? '从' + lead + '的通过日计算回购期限' : '本条是' + lead + '的起算依据'
    case '实施结果':
      return first ? '是否完成需单独核对实施结果' : '本条只说明期限，结果见' + lead
    case '同份披露':
      return '与' + lead + '来自同一份材料'
    case '未证实':
      return '对方未公开确认，不能推断为否认'
    case '口径换算':
      return '与' + lead + '单位不同，需核对舍入'
    default:
      return '与' + lead + '对照 · ' + link.relation
  }
}
function LocalExplanation({
  plan,
  steps,
  inspect,
}: {
  plan: ExplanationPlan
  steps: ProofStep[]
  inspect: (k: string) => void
}) {
  const [result, change] = useState<ExplanationResult>()
  const [busy, setBusy] = useState(false)
  const task = useRef<AbortController | null>(null)
  useEffect(() => () => task.current?.abort(), [plan])
  async function run() {
    if (task.current) return
    const ctrl = (task.current = new AbortController())
    setBusy(true)
    const answer = await explainLocally(plan, ctrl.signal)
    if (!ctrl.signal.aborted) {
      change(answer)
      task.current = null
      setBusy(false)
    }
  }
  return (
    <div className="explain-local" aria-live="polite">
      {result?.ok ? (
        <>
          <b>本机模型解释 · {result.model}</b>
          {result.lines.map((line, i) => (
            <p key={i}>
              {line.text}
              {line.refs.map((key) => (
                <button
                  key={key}
                  onClick={() => inspect(key)}
                  aria-label={'查看第 ' + (steps.findIndex((s) => s.key === key) + 1) + ' 步的原句'}
                >
                  [{steps.findIndex((s) => s.key === key) + 1}]
                </button>
              ))}
            </p>
          ))}
        </>
      ) : (
        <>
          <button className="local-action" disabled={busy} onClick={run}>
            <Sparkles />
            {busy ? '本机生成并核验引文…' : result ? '重新生成解释' : '用本机模型解释'}
          </button>
          <span>{result?.reason || '只发送公开材料编号、解释类型与截止时间到本机。'}</span>
        </>
      )}
    </div>
  )
}
// One in-memory ordering per answer and exact visible edition. Only passage
// ids survive panel collapse. Editing a quote or switching time invalidates it.
const checked = new WeakMap<Turn, { edition: string; order: string[]; message: string }>()
export function ExcerptReview({ turn, index, company, records, open, onTimeline, embed }: Props) {
  const root = useRef<HTMLElement>(null)
  const { text, answer } = turn
  const proof = answer.proof
  const prompt = objectiveQuery(text) || text
  const { primary, steps, pool, plan, nearby, valid } = useMemo(() => {
    const pool = excerpts(records, company, answer.at)
    const primary = citationPassages(answer, pool)
    const steps: ProofStep[] =
      proof?.steps ??
      primary.flatMap((x, i) => (x ? [{ key: x.id, label: answer.citations[i].label }] : []))
    const ids = steps.map((s) => s.key)
    const valid =
      primary.every((p) => p && ids.includes(p.id)) &&
      steps.every(
        (s) =>
          pool.some((p) => p.id === s.key) &&
          (!s.edge || s.edge.refs.every((k) => pool.some((p) => p.id === k))),
      )
    const plan =
      valid && !embed && localExplanationAvailable() && answer.kind === 'answer' && !proof?.missing
        ? explanationPlan(company, records, answer.at, ids)
        : undefined
    const nearby =
      answer.kind === 'answer' && proof?.mode !== '编号定位'
        ? retrieve(prompt, company, records, answer.at).hits.map((h) => h.chunk)
        : []
    return { primary, steps, pool, plan, nearby, valid }
  }, [answer, prompt, records, company, proof, embed])
  const edition = JSON.stringify([
    company.id,
    answer.at,
    pool.map((p) => [p.id, p.row.published, p.quote, p.row.sha256, p.row.family, p.page]),
  ])
  const cached = checked.get(turn)
  const previous = cached?.edition === edition ? cached : undefined
  const [more, update] = useState<Passage[] | undefined>(() =>
    previous?.order.flatMap((k) => pool.filter((p) => p.id === k)),
  )
  const [status, tell] = useState(previous?.message ?? '')
  const [busy, setBusy] = useState(false)
  const task = useRef<AbortController | null>(null)
  useEffect(() => () => task.current?.abort(), [])
  useLayoutEffect(() => {
    const pane = root.current?.closest('.messages')
    if (root.current && pane) {
      const offset = root.current.getBoundingClientRect().top - pane.getBoundingClientRect().top
      if (offset > pane.clientHeight * 0.35) pane.scrollTop += offset - 46
    }
  }, [])
  if (!valid) return <p role="alert">原句、时点或页码无法对应，已暂停对照。</p>
  const selected = steps.map((s) => pool.find((p) => p.id === s.key)!)
  function additional(items: Passage[]) {
    const keep: Passage[] = []
    for (const p of items) {
      if (
        !selected.some(
          (x) => x.id === p.id || (x.row.family === p.row.family && x.row.id !== p.row.id),
        ) &&
        !keep.some((x) => x.row.family === p.row.family)
      )
        keep.push(p)
      if (keep.length === 3) break
    }
    return keep
  }
  const other = additional(more ?? nearby)
  function inspect(p: Passage) {
    const which = primary.findIndex((x) => x?.id === p.id)
    const ref = which >= 0 ? answer.citations[which] : cite(p.row, fieldLabel(p), p.quote)
    if (ref) open({ turn: index, which, ref, answer })
  }
  async function rerun() {
    if (task.current) {
      task.current.abort()
      task.current = null
      setBusy(false)
      tell('已取消，保留原有摘句。')
      return
    }
    const ctrl = (task.current = new AbortController())
    const active = () => task.current === ctrl && !ctrl.signal.aborted
    setBusy(true)
    tell('准备本机检索…')
    try {
      const encode = await loadEncoder(ctrl.signal, (v) => {
        if (active()) tell('加载中文模型 ' + v + '%')
      })
      if (!active()) return
      tell('正在比对当前时点的摘句…')
      const vector = await encode(prompt)
      if (!active()) return
      const search = retrieve(prompt, company, records, answer.at, { vector })
      if (search.mode !== 'BGE 融合') throw Error()
      const graph = buildGraph(company, records, answer.at)
      const hits = extendSearch(prompt, graph, search).hits.map((h) => h.chunk)
      const changed =
        additional(hits)
          .map((p) => p.id)
          .join('/') !==
        additional(nearby)
          .map((p) => p.id)
          .join('/')
      update(hits)
      const message =
        '已用 BGE 和关键词复查。' +
        (changed ? '相关摘句已重新排序。' : '相关摘句排序一致。') +
        '原回答与引文不变。'
      checked.set(turn, { edition, order: hits.map((p) => p.id), message })
      tell(message)
    } catch {
      if (active()) tell('模型加载或校验失败，仍可核对当前摘句。请检查网络后重试。')
    } finally {
      if (active()) {
        task.current = null
        setBusy(false)
      }
    }
  }
  function quote(p: Passage, step?: ProofStep, n?: number) {
    const row = p.row
    const from = step?.edge?.refs
      .map((k) => steps.findIndex((s) => s.key === k))
      .find((i) => i >= 0 && i < (n ?? 0))
    const origin =
      proof?.origin &&
      row.origin === proof.origin &&
      selected.find((x) => x.row.origin === row.origin) === p
    return (
      <section className="excerpt-row" key={p.id} data-passage={p.id}>
        <div className="excerpt-meta">
          <b>
            {n !== undefined && <i>{n + 1}</i>}
            {step?.label || fieldLabel(p)}
          </b>
          <span>{dateLabel(row.published)}</span>
        </div>
        {step?.edge && from !== undefined && (
          <div className="evidence-link">
            {relationText(step, from, selected[from])}
            {step.edge.knownAt !== row.published && ' · 自 ' + dateLabel(step.edge.knownAt) + ' 可核对'}
          </div>
        )}
        {origin && (
          <div className="evidence-lineage">
            {proof?.repeats} 份材料的共同出处为{proof?.origin}，合计 1 组来源。
          </div>
        )}
        {step?.related && <div className="evidence-link">补充背景，未单独用作结论依据</div>}
        <button
          className="passage-open"
          onClick={() => inspect(p)}
          aria-label={'查看上下文，' + (step?.label || fieldLabel(p))}
        >
          <span>“{p.quote}”</span>
          <ChevronRight />
        </button>
        <div className="excerpt-where">
          {row.source} · {row.number ? row.number + ' · ' : ''}
          {excerptLocation(p)}
        </div>
        <div className="excerpt-tools">
          <span>
            {row.kind} · {sources[row.grade].label}
          </span>
          <button onClick={() => onTimeline(company.id, row.published, row.id, p.index)}>
            <History />
            回到当时{embed && <ArrowUpRight />}
          </button>
          <a href={citationLink(row, p.quote)} rel="noopener noreferrer" target="_blank">
            原文
            <ArrowUpRight />
          </a>
        </div>
      </section>
    )
  }
  const mayDeepen = !embed && canSearch && nearby.length > 0 && !answer.factsOnly
  return (
    <section className="excerpt-review" ref={root} aria-label="逐句核对">
      <div className="excerpt-title">
        <b>
          <FileSearch />
          {proof?.purpose || '逐句核对'}
        </b>
        <span>
          {company.name} · 截至 {dateLabel(answer.at)}
        </span>
      </div>
      {proof?.missing && <p className="evidence-gap">{proof.missing}</p>}
      {plan && (
        <LocalExplanation
          plan={plan}
          steps={steps}
          inspect={(key) => inspect(pool.find((p) => p.id === key)!)}
        />
      )}
      {selected.map((p, i) => quote(p, steps[i], i))}
      {(other.length > 0 || mayDeepen || proof) && (
        <details className="excerpt-extra" open={!!previous}>
          <summary>
            <ChevronRight />
            {other.length ? '其他相关摘句与检索范围' : '检索范围'}
          </summary>
          {proof && (
            <p>
              在 {proof.documents} 份公开材料、{proof.groups} 组来源的 {proof.excerpts}{' '}
              条原文摘句内核对，未检索全文。{proof.mode} · 规则核查。
            </p>
          )}
          {steps.some((s) => s.edge) && (
            <p>
              关联方式
              {steps
                .flatMap((s, i) =>
                  s.edge
                    ? [' · 第 ' + (i + 1) + ' 步 ' + s.edge.relation + '（' + s.edge.via + '）']
                    : [],
                )
                .join('')}
            </p>
          )}
          {other.length > 0 && <p>以下摘句供进一步对照，未用于上面的回答。</p>}
          {mayDeepen && (
            <div className="deep-search">
              <button
                className="local-action"
                aria-disabled={!!more}
                onClick={() => {
                  if (!more) void rerun()
                }}
              >
                {more ? '已复查' : busy ? '取消' : '深度检索'}
              </button>
              <span role="status">
                {status || '只复查本事件摘句，保留原回答。BGE 模型首次约 35 MB，问题留在浏览器内。'}
              </span>
            </div>
          )}
          {other.map((p) => quote(p))}
        </details>
      )}
    </section>
  )
}
