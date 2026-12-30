import { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  Check,
  ChevronDown,
  FileText,
  Paperclip,
  ScanSearch,
  AlertCircle,
  ChevronRight,
  Info,
  Cpu,
  FileCheck2,
  BookOpen,
  Link2,
} from 'lucide-react'
import type { Story, Evidence, NoteKind, Role } from '../core/types'
import { noteKinds } from '../core/types'
import { reviewEvidence, askedTime } from '../core/review'
import { visibleKey } from '../core/time'
import { chronicle } from '../core/engine'
import { analyze, isQuestion, normalize, restricted, type Analysis } from '../core/analyze'
import { locateDisclosure, lookupReference, type Lookup } from '../core/lookup'
import { loadEncoder } from '../core/model'
import { portable } from '../core/edition'
import { compact } from '../core/compact'
import { blankDraft, readPDF, confirmable, type Draft } from '../core/input'
import { notices, type ImportedNotice } from '../core/notices'
import { Marked, OutLink } from './Shared'

const samples = [
  ['机器人订单', '群里转发说，三花智控接到了特斯拉 6.85 亿美元的人形机器人订单。这单属实吗？'],
  ['过户和付款', '有人说赛力斯在引望股权过户那天就已经付清了 115 亿元。'],
  ['回购期限','国科微的股份回购期限届满，是否就能认定已经完成？'],
  ['业绩修正', '林州重机发布了 2025 年度业绩预告修正公告，预计净利润由盈转亏。'],
]
const roles: Partial<Record<Role, string>> = {
  update: '补充进展',
  pending: '未获确认',
  plan: '公布计划',
  confirm: '确认事项',
  deny: '否认说法',
  correct: '更正旧版',
  complete: '执行完成',
  forecast: '发布预告',
  final: '正式年报',
  transfer: '过户完成',
}
function inputLabel(a: Analysis, text: string) {
  if (a.duplicate) return '原话匹配'
  if (isQuestion(text)) return '输入 · 提问'
  if (a.kind !== '事实') return '输入 · ' + a.kind
  const intent =
    a.role === 'plan'
      ? '计划中'
      : a.role === 'pending'
        ? '尚未完成或确认'
        : (roles[a.role] ?? '待核陈述')
  return '输入声称 · ' + intent
}
interface Props {
  initialText?:string
  initialCode?:string
  all: Evidence[]
  stories: Story[]
  replay?: { story?: string; at: string }
  saved: (draft: Draft, destination: string) => Promise<void>
  open: (id: string, key: string, at?: string, origin?: boolean) => void
}
export function Intake({ all, stories, saved, open, replay, initialText, initialCode }: Props) {
  const [attempted, attempt] = useState(false)
  const [saving, setSaving] = useState(false)
  const [d, setDraft] = useState<Draft>(()=>({...blankDraft(),text:initialText||'',code:initialCode||''}))
  const [result, resultSet] = useState<Analysis>()
  const [dest, target] = useState('')
  const [error, warn] = useState('')
  const [notice, say] = useState('')
  const [phase, busy] = useState('')
  const [docs, setDocs] = useState<ImportedNotice[]>([])
  const [fallback, quick] = useState(false)
  const [form, edit] = useState(false)
  const [uploaded, verified] = useState<Evidence>()
  const [lookup, showLookup] = useState<Lookup>()
  const [full, setFull] = useState(false)
  const [progress, setProgress] = useState(0)
  const transfer = useRef<AbortController | undefined>(undefined)
  const [help, expand] = useState(false)
  const area = useRef<HTMLTextAreaElement>(null)
  const container = useRef<HTMLDivElement>(null)
  const generation = useRef(0)
  const story = stories.find((s) => s.id === dest)
  const rows = chronicle(all.filter((e) => e.story === dest))
  const [when, reviewAt] = useState('')
  const boundaryFor = (id: string) => (replay && (!replay.story || replay.story === id) ? replay.at : '')
  const cut = boundaryFor(dest)
  const check = reviewEvidence(result ? d.text : '', rows, when, cut)
  const { decision, lead: source, excerpt } = check
  const version = rows.filter((e) => e.local && e.checked && e.published < d.published)
  const candidate =
    result?.nearest && check.use.some((e) => e.id === result.nearest?.id) ? result.nearest : undefined
  const matched = story && story.id === result?.match?.id
  const rumorSource =
    matched &&
    !check.origin &&
    /[百千万亿美]元|金额|多少钱|多少元|订单数额|\d\s*亿|美金|美元|usd|\$/i.test(d.text) &&
    check.use.find((e) => e.id === 'cls')
  const hasStatement = check.use.some((e) => e.id === 'sanhua')
  const update = (patch: Partial<Draft>) => setDraft((prev) => ({ ...prev, ...patch }))
  const clear = () => {
    transfer.current?.abort()
    quick(false)
    attempt(false)
    reviewAt('')
    resultSet(undefined)
    warn('')
    say('')
    verified(undefined)
    showLookup(undefined)
    edit(false)
    busy('')
    generation.current++
  }
  useEffect(
    () => () => {
      transfer.current?.abort()
      generation.current++
    },
    [],
  )
  useEffect(() => {
    if (error) container.current?.querySelector('[role=alert]')?.scrollIntoView({ block: 'nearest' })
  }, [error])
  async function run(text = d.text, useBGE = full) {
    const clean = text.trim()
    const guard = restricted(clean)
    if (guard || normalize(clean).length < 6 || clean.length > 3000) {
      warn(guard || '请填写 6 至 3,000 字的有效原文，尽量带上主体和事项。')
      return
    }
    let until: string | undefined
    try {
      until = askedTime(clean)
    } catch (e) {
      warn((e as Error).message)
      return
    }
    warn('')
    const key = ++generation.current
    transfer.current?.abort()
    const candidates = all.filter((e) => {
      const boundary = until || boundaryFor(e.story)
      return !boundary || visibleKey(e.published) <= visibleKey(boundary)
    })
    const hit =
      locateDisclosure(clean, candidates, d.format === '扶摇' ? d.published : undefined) ??
      lookupReference(clean, candidates, until)
    if (hit) {
      resultSet(undefined)
      busy('')
      showLookup(hit)
      requestAnimationFrame(() =>
        container.current?.querySelector('.notice-lookup')?.scrollIntoView({ block: 'nearest' }),
      )
      return
    }
    const ctrl = new AbortController()
    transfer.current = ctrl
    setProgress(0)
    let vec: number[] | undefined
    let useLite = !useBGE
    if (useBGE) {
      busy('正在本机比对语义…')
      resultSet(undefined)
      try {
        const encode = await loadEncoder(ctrl.signal, (p) => {
          if (key === generation.current) setProgress(p)
        })
        if (key !== generation.current) return
        vec = await encode(clean)
      } catch {
        useLite = true
      }
    }
    if (key !== generation.current) return
    if (useLite) vec = compact(clean, stories)
    quick(useBGE && useLite)
    const a = analyze(clean, stories, candidates, vec, useLite ? '轻量模型' : 'BGE')
    resultSet(a)
    busy('')
    target(a.match?.id ?? '')
    update({
      text: clean,
      kind: isQuestion(clean) && !a.duplicate ? '提问' : a.kind,
      role: a.role,
      name: a.suggestedName,
      code: a.suggestedCode,
      checked: false,
      replaceId: '',
    })
    requestAnimationFrame(() => container.current?.querySelector('.intake-scroll')?.scrollTo({ top: 0 }))
  }
  function chooseSample(s: string) {
    clear()
    setDraft({ ...blankDraft(), text: s })
    requestAnimationFrame(() => area.current?.focus())
  }
  async function importFile(file?: File) {
    if (!file) return
    clear()
    setDraft(blankDraft())
    setDocs([])
    const key = generation.current
    try {
      busy('正在本机读取文件…')
      if (file.name.toLowerCase().endsWith('.json')) {
        if (file.size > 800000) throw Error('公告索引超过 800 KB。')
        const list = notices(await file.text())
        if (key === generation.current) {
          setDocs(list)
          say('已读取扶摇公告索引。只把标题当作线索，请打开原件核对。')
        }
      } else {
        const f = await readPDF(file, all)
        if (generation.current !== key) return
        if (f.existing) {
          verified(f.existing)
          say('文件指纹与已核验的公开原件完全一致。该材料已在档案中，无需重复添加。')
        } else if (f.text) {
          update({ format: 'PDF', text: f.text })
          say(
            '已提取本机 PDF 前 ' +
              Math.min(6, f.pages) +
              ' 页（最多 3,000 字）。请校读后只保留一条关键陈述，核对披露日期。',
          )
        }
      }
    } catch (e) {
      if (generation.current === key)
        warn(
          e instanceof SyntaxError
            ? '文件格式错误，无法读取。'
            : (e as Error).message?.match(/[\u4e00-\u9fa5]/)
              ? (e as Error).message
              : '读取失败，文件可能受保护或已损坏。请粘贴文字重试。',
        )
    } finally {
      if (generation.current === key) busy('')
    }
  }
  async function save() {
    if (saving) return
    if (!dest && (!normalize(d.name) || !normalize(d.short))) {
      warn('')
      attempt(true)
      requestAnimationFrame(() => {
        const el = container.current?.querySelector<HTMLInputElement>('input[aria-invalid=true]')
        el?.focus({ preventScroll: true })
        el?.scrollIntoView({ block: 'center' })
      })
      return
    }
    setSaving(true)
    try {
      await saved(
        { ...d, askedAt: d.kind === '提问' && matched && !story.own ? check.at : undefined },
        dest,
      )
    } catch (e) {
      warn((e as Error).message)
    } finally {
      setSaving(false)
    }
  }
  function changeStory(id: string) {
    attempt(false)
    warn('')
    target(id)
    reviewAt('')
    update({ replaceId: '', checked: false })
    if (id === '') edit(true)
  }
  return (
    <div ref={container} className="intake-body">
      <div className="intake-scroll">
        {result ? (
          <button
            className="submitted"
            aria-label="修改待核实的原话"
            onClick={() => {
              clear()
              requestAnimationFrame(() => area.current?.focus())
            }}
          >
            <span>{d.text}</span>
            <b>修改</b>
          </button>
        ) : (
          <>
            <p className="intro">
              {portable
                ? '离线版 · 使用本机轻量模型。可粘贴消息、识别已收录的 PDF 原件。'
                : '粘贴一条消息，核对它和已有事件的关系。文字和文件只在浏览器处理。'}
            </p>
            <label className="text-box">
              <span>待核实的原话</span>
              <textarea
                value={d.text}
                maxLength={3000}
                rows={4}
                ref={area}
                placeholder="例如，网传三花智控接到了特斯拉的机器人订单……"
                onChange={(e) => {
                  clear()
                  update({ text: e.target.value })
                }}
                onKeyDown={(e) => {
                  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') void run()
                }}
              />
              <small>{d.text.length} / 3000</small>
            </label>
          </>
        )}
        <div className="samples">
          <span>试一条</span>
          {samples.map(([k, v]) => (
            <button key={k} disabled={!!phase} onClick={() => chooseSample(v)}>
              {k}
            </button>
          ))}
        </div>
        <div className="file-options" style={result ? { display: 'none' } : undefined}>
          <label className="file-label">
            <Paperclip />
            读取 PDF / 扶摇索引
            <input
              type="file"
              aria-label="读取 PDF 或扶摇索引"
              accept=".json,.pdf"
              onChange={(e) => {
                void importFile(e.target.files?.[0])
                e.target.value = ''
              }}
            />
          </label>
          <button className="mini" onClick={() => expand(!help)}>
            接入说明
            <ChevronDown />
          </button>
        </div>
        {help && !result && (
          <div className="how">
            <p>
              {portable
                ? '离线版可核对 10 MB 内的已收录 PDF。其他材料请粘贴文本。'
                : '可在本机读取文字 PDF（10 MB 内）。文件与收录原件指纹一致时直接定位原文，其他文件都标为待核。'}
            </p>
            <p>
              还可以输入公司和公告编号，例如「三花智控 2025-093」。输入「601127.SH
              关于重大资产购买的进展公告」可按日期选同名版本。
            </p>
            <p>
              扶摇需独立授权。克隆源码，在本机设置 FUYAO_API_KEY，运行{' '}
              <code>npm run fuyao -- 002050.SZ</code>，选择生成的
              JSON。仅提取来源和标题，网站不接收密钥。公开版未连接实时接口。
            </p>
          </div>
        )}
        {docs.length > 0 && (
          <label>
            选择一项公告
            <select
              className="full"
              defaultValue=""
              onChange={(e) => {
                if (e.target.value === '') {
                  clear()
                  setDraft(blankDraft())
                  return
                }
                const item = docs[Number(e.target.value)]
                clear()
                setDraft({
                  ...blankDraft(),
                  url: item.url,
                  published: item.published,
                  format: '扶摇',
                  text: item.text,
                  source: item.source,
                })
                say('目前只有标题。请核对原文，再摘录关键句。')
              }}
            >
              <option value="" disabled>
                请选择
              </option>
              {docs.map((x, i) => (
                <option key={i} value={i}>
                  {x.published} · {x.title}
                </option>
              ))}
            </select>
          </label>
        )}
        {notice && (
          <p className="advice">
            <Info />
            {notice}
          </p>
        )}
        {lookup ? (
          <section className="match notice-lookup" data-testid="notice-matches">
            <h3>
              {lookup.matches.length === 0
                ? '未定位到对应公告'
                : lookup.matches.length > 1
                  ? '有 ' + lookup.matches.length + ' 份同名公告，请按披露日选版本'
                  : '找到一份对应公告'}
            </h3>
            <p>
              {lookup.issuer} · {lookup.byNumber ? '按公司和编号查找' : '按公司和标题查找'}
              {lookup.date ? ' · ' + lookup.date : ''}
              {lookup.cutoff && ' · 截至 ' + lookup.cutoff}
            </p>
            <p>
              {lookup.matches.length
                ? '只检索当前可见的文档。点击回到该版披露时点，核对公告原句。'
                : '该时点的档案中没有同时满足条件的原件。请核对日期、编号或粘贴原句。'}
            </p>
            {lookup.matches.map((e) => (
              <button
                key={e.id}
                className="notice-link"
                onClick={() => open(e.story, e.id, e.published)}
              >
                <span>
                  <b>
                    {e.published} · {e.number}
                  </b>
                  <br />
                  {e.title}
                </span>
                <ChevronRight />
              </button>
            ))}
          </section>
        ) : uploaded ? (
          <section className="match">
            <h3>
              <FileCheck2 />
              已核对原件 · {uploaded.number}
            </h3>
            <p>{uploaded.title}</p>
            {replay &&
              boundaryFor(uploaded.story) &&
              visibleKey(uploaded.published) > visibleKey(replay.at) && (
                <p className="caution">这份文件晚于当前回放时点。打开后将切换至其披露日。</p>
              )}
            <blockquote>
              <Marked item={uploaded} />
            </blockquote>
            <button
              className="primary"
              onClick={() => open(uploaded.story, uploaded.id, uploaded.published)}
            >
              在时间线打开
              <ArrowRight />
            </button>
          </section>
        ) : (
          <>
            <div className="run">
              {result ? (
                <small>
                  <Cpu />
                  {result.method === 'BGE' ? 'BGE 中文模型' : result.method} · 本机运行
                </small>
              ) : phase.includes('比对') ? (
                <small role="status">
                  <Cpu />
                  {progress < 100 ? '加载 BGE · ' + progress + '%' : '正在启动 BGE'}
                </small>
              ) : (
                <span className="engine-choice">
                  <Cpu />
                  <select
                    aria-label="核对模型"
                    value={full ? 'bge' : 'compact'}
                    onChange={(e) => setFull(e.target.value === 'bge')}
                  >
                    <option value="compact">轻量模型 · 本机运行</option>
                    {!portable && <option value="bge">BGE 中文模型 · 约 35 MB</option>}
                  </select>
                </span>
              )}
              {!result && (
                <button className="primary" disabled={!!phase} onClick={() => void run()}>
                  <ScanSearch />
                  {phase || 'AI 核对'}
                </button>
              )}
            </div>
            {!result && phase.includes('比对') && (
              <button
                className="mini"
                onClick={() => {
                  setFull(false)
                  void run(d.text, false)
                }}
              >
                停止下载，使用轻量模型
              </button>
            )}
            {result && (
              <section className="match" data-testid="analysis">
                {fallback && (
                  <p className="caution" role="status">
                    <AlertCircle />
                    BGE 加载或推理失败。
                    {result.method === '轻量模型' ? '本次改用轻量模型，建议核实归属。' : ''}
                    <button className="mini" disabled={!!phase} onClick={() => void run(d.text, true)}>
                      重试 BGE
                    </button>
                  </p>
                )}
                {result.method === '关键词' && (
                  <p className="caution">未获得可靠的语义表示。本次仅用关键词和规则，请核对归属。</p>
                )}
                <div className="match-title">
                  <span>
                    {result.duplicate
                      ? '已收录该原话'
                      : result.match
                        ? '建议归入已有事件'
                        : '建议另建事件'}
                  </span>
                  <span>{inputLabel(result, d.text)}</span>
                </div>
                <h3>
                  {check.origin && matched
                    ? '这条订单传闻最早从哪里传出？'
                    : result.match?.question || '暂未找到可确认的同一事件'}
                </h3>
                <p className={matched ? 'match-advice' : undefined}>
                  {matched ? '请确认归属，保存仅影响本机记录。' : result.reason}
                </p>
                {result.nearby && (
                  <details className="past-event">
                    <summary>
                      相近历史事件 · {result.nearby.short}
                      <ChevronDown />
                    </summary>
                    <p>仅供比对，不能据此判断当前说法。要保留本条消息，请先另建事件。</p>
                    <button className="mini" onClick={() => open(result.nearby!.id, '')}>
                      单独打开历史档案
                      <ChevronRight />
                    </button>
                  </details>
                )}
                {result.uncertain && <p className="caution">措辞有歧义，请核对分类和原句。</p>}
                {matched && (
                  <div className="match-proof">
                    <label className="asof-select">
                      <span>截至</span>
                      <select
                        value={check.at}
                        aria-label="核对时点"
                        onChange={(e) => reviewAt(e.target.value)}
                      >
                        {!check.steps.some((p) => p.at === check.at) && (
                          <option value={check.at}>
                            {check.at}
                            {check.at.length === 10 ? ' · 日末' : ''}
                          </option>
                        )}
                        {check.steps.map((p) => (
                          <option key={p.at} value={p.at}>
                            {p.at}
                            {p.type === 'expiry' ? ' · 到期' : p.at.length === 10 ? ' · 日末' : ''}
                          </option>
                        ))}
                      </select>
                      <span className="asof-note">{check.note}</span>
                    </label>
                    {check.beyond && (
                      <p className="caution">
                        档案只覆盖到 {check.last}。以下为历史判断，无法据此确认后续进展。
                      </p>
                    )}
                    <div>
                      <strong className={decision.tone}>
                        {decision.status}
                        {source?.id === 'se5' ? '，尾款待付' : ''}
                      </strong>
                      {source && <OutLink item={source} quote={excerpt} />}
                    </div>
                    <p>
                      {check.response
                        ? '据媒体转述，公司当时正在核实，未确认订单。'
                        : (check.explanation ?? decision.summary)}
                    </p>
                    {source && (
                      <>
                        <blockquote>
                          {excerpt === source.quote ? <Marked item={source} /> : excerpt}
                        </blockquote>
                        <p>
                          {source.source} · {source.published} {source.number || ''}
                        </p>
                      </>
                    )}
                    {check.intraday && (
                      <p className="precision-note">按北京时间核对。只写日期的材料到当天结束才计入。</p>
                    )}
                    {check.second && check.secondQuote && (
                      <>
                        <blockquote>{check.secondQuote}</blockquote>
                        <p>
                          {check.second.source} · {check.second.published}{' '}
                          <OutLink
                            item={check.second}
                            quote={check.secondQuote}
                            caption={check.secondLabel ?? (check.origin ? '核对另一条线索' : '核对期限')}
                          />
                        </p>
                      </>
                    )}
                    {decision.status === '证据冲突' && decision.affected && (
                      <>
                        <blockquote>{decision.affected.quote}</blockquote>
                        <p>
                          {decision.affected.source} · {decision.affected.published}{' '}
                          <OutLink item={decision.affected} />
                        </p>
                      </>
                    )}
                    {check.supplement && (
                      <details className="supplement">
                        <summary>
                          同份原文的另一处说明 <ChevronDown />
                        </summary>
                        <p>
                          {check.supplement}{' '}
                          {source?.alsoPages && <OutLink item={source} quote={check.supplement} />}
                        </p>
                      </details>
                    )}
                    {rumorSource && (
                      <p className="amount-note">
                        <OutLink item={rumorSource} caption="财联社原文" /> 转述的 6.85 亿美元仅为传闻。
                        {result.headlineOnly && check.use.some((e) => e.id === 'jie') && (
                          <>
                            <OutLink
                              item={check.use.find((e) => e.id === 'jie')!}
                              caption="另一篇标题"
                            />
                            提到“50 亿”，两种表述不能直接等同。
                          </>
                        )}
                        {hasStatement ? '公告未列客户和金额。' : '尚无合同原件可核。'}
                      </p>
                    )}
                    {source && (
                      <button
                        className="mini"
                        onClick={() => open(source.story, source.id, check.at, check.origin)}
                      >
                        <BookOpen />
                        {check.origin ? '查看来源追溯' : '在时间线核对'}
                        <ChevronRight />
                      </button>
                    )}
                  </div>
                )}
                <details>
                  <summary>
                    为什么这样归类 <ChevronDown />
                  </summary>
                  <p>
                    {result.method === 'BGE'
                      ? 'BGE 比较文本和事件描述、原句的语义距离，叠加主体与事项检查。'
                      : result.method === '轻量模型'
                        ? '轻量模型根据字词组合估计语义向量，参照 BGE 编码的样例，再检查主体、事项与期间。'
                        : '关键词与主体、事项规则匹配。'}
                    {result.hits.length > 0 && '命中 ' + result.hits.join('、') + '。'}
                  </p>
                  {result.semantic !== undefined && (
                    <p>
                      语义相似度 {result.semantic.toFixed(3)}
                      ，取事件描述、检索短句和可用材料中的最高余弦相似度。它只用于找相关内容，不是真实概率。
                    </p>
                  )}
                  {!portable && result.method !== 'BGE' && !fallback && (
                    <button
                      className="mini"
                      onClick={() => {
                        setFull(true)
                        void run(d.text, true)
                      }}
                    >
                      用 BGE 重新核对原话（约 35 MB）
                    </button>
                  )}
                  {candidate && <p>相近材料 · {candidate.label}</p>}
                  {candidate && result.related && (
                    <p>文字与一条材料相近。请核对消息是否转述自同一来源。</p>
                  )}
                </details>
                {result.duplicate ? (
                  <button
                    className="secondary"
                    onClick={() =>
                      open(result.duplicate!.story, result.duplicate!.id, result.duplicate!.published)
                    }
                  >
                    <Link2 />
                    打开已有出处
                  </button>
                ) : (
                  <>
                    <div className="decision-controls">
                      <label>
                        归档到
                        <select value={dest} onChange={(e) => changeStory(e.target.value)}>
                          {stories.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name} · {s.short}
                            </option>
                          ))}
                          <option value="">新建事件</option>
                        </select>
                      </label>
                      <label>
                        信息性质
                        <select
                          value={d.kind}
                          onChange={(e) => {
                            const kind = e.target.value as NoteKind
                            update({
                              kind,
                              role: kind === '事实' ? 'update' : kind === '传闻' ? 'rumor' : 'context',
                              checked: false,
                              replaceId: '',
                            })
                          }}
                        >
                          {noteKinds.map((k) => (
                            <option key={k} value={k}>
                              {k === '事实' ? '事实陈述（待核）' : k}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                    {!story && (
                      <div className="two">
                        <label>
                          公司或主体
                          <input
                            required
                            aria-invalid={attempted && !normalize(d.name)}
                            maxLength={24}
                            value={d.name}
                            placeholder="填写主体"
                            onChange={(e) => update({ name: e.target.value })}
                          />
                          {attempted && !normalize(d.name) && (
                            <small role="alert" className="caution">
                              请填写公司或主体
                            </small>
                          )}
                        </label>
                        <label>
                          证券代码（选填）
                          <input
                            maxLength={16}
                            value={d.code}
                            placeholder="例如 000001.SZ"
                            onChange={(e) => update({ code: e.target.value })}
                          />
                        </label>
                        <label className="span">
                          事件名称
                          <input
                            required
                            aria-invalid={attempted && !normalize(d.short)}
                            maxLength={32}
                            value={d.short}
                            placeholder="例如 2025 年度业绩预告"
                            onChange={(e) => update({ short: e.target.value })}
                          />
                          {attempted && !normalize(d.short) && (
                            <small role="alert" className="caution">
                              请填写事件名称
                            </small>
                          )}
                        </label>
                      </div>
                    )}
                    <button className="mini expand-info" onClick={() => edit(!form)}>
                      <FileText />
                      补充来源、披露日期与有效期
                      <ChevronDown />
                    </button>
                    {(form || !story || d.kind === '事实') && (
                      <SourceFields d={d} update={update} version={version} />
                    )}
                    <p className="quiet">
                      {d.kind === '提问'
                        ? '问题仅存本机，不计入证据。' +
                          (matched && !story.own ? '再次打开时回到 ' + check.at + '。' : '')
                        : '未填披露时间时，按录入时刻暂存。线索仅存本机，不能更改公开判断。'}
                    </p>
                  </>
                )}
              </section>
            )}
          </>
        )}
        {error && (
          <p role="alert" className="caution">
            <AlertCircle />
            {error}
          </p>
        )}
      </div>
      {result && !result.duplicate && (
        <div className="actionbar">
          <small>仅存本机 · {story ? story.name + ' ' + story.short : '另建事件'}</small>
          <button className="secondary" onClick={() => clear()}>
            重新核对
          </button>
          <button className="primary" disabled={saving} onClick={save}>
            <Check />
            {story ? '保存到此事件' : '新建并保存'}
          </button>
        </div>
      )}
    </div>
  )
}

type FieldProps = { d: Draft; update: (patch: Partial<Draft>) => void; version: Evidence[] }
function SourceFields({ d, update, version }: FieldProps) {
  return (
    <div className="two">
      <label>
        发布主体
        <input
          maxLength={55}
          value={d.source}
          placeholder="未填写则标为待补"
          onChange={(e) => update({ source: e.target.value, checked: false })}
        />
      </label>
      <label>
        披露时间（北京时间）
        <input
          type="datetime-local"
          value={d.published.length === 10 ? '' : d.published.replace(' ', 'T')}
          onChange={(e) => update({ published: e.target.value.replace('T', ' '), checked: false })}
        />
        {!d.published && <small>留空标为待补，按录入时刻排序</small>}
        {d.published.length === 10 && <small>索引只提供日期 {d.published}</small>}
      </label>
      <label className="span">
        原文链接
        <input
          type="url"
          value={d.url}
          maxLength={1500}
          placeholder="https://"
          onChange={(e) => update({ url: e.target.value, checked: false })}
        />
      </label>
      <label>
        发生日（选填）
        <input type="date" value={d.occurred} onChange={(e) => update({ occurred: e.target.value })} />
      </label>
      <label>
        有效至（选填）
        <input
          type="date"
          value={d.validThrough}
          onChange={(e) => update({ validThrough: e.target.value })}
        />
      </label>
      {d.kind === '事实' && (
        <>
          <label>
            事项变化
            <select
              value={d.role}
              onChange={(e) => update({ role: e.target.value as Role, replaceId: '', checked: false })}
            >
              {Object.entries(roles).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          {d.role === 'correct' && version.length > 0 && (
            <label>
              被更正的本人记录
              <select value={d.replaceId} onChange={(e) => update({ replaceId: e.target.value })}>
                <option value="">无对应旧版</option>
                {version.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.published} · {v.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="ack span">
            <input
              type="checkbox"
              checked={d.checked}
              disabled={!confirmable(d)}
              onChange={(e) => update({ checked: e.target.checked })}
            />
            我已核对发布主体和原文，仅用于个人记录
          </label>
        </>
      )}
    </div>
  )
}

export function AmendSource({
  item,
  save,
  cancel,
}: {
  item: Evidence
  save: (d: Draft) => Promise<void>
  cancel: () => void
}) {
  const [d, set] = useState<Draft>(() => ({
    ...blankDraft(),
    text: item.quote,
    format: item.format === 'PDF' || item.format === '扶摇' ? item.format : '摘录',
    kind: item.kind,
    role: item.role,
    source: item.source === '来源待补' ? '' : item.source,
    url: item.url,
    published: item.recordedOnly ? '' : item.published,
    occurred: item.occurred ?? '',
    validThrough: item.validThrough ?? '',
  }))
  const [error, fail] = useState('')
  const [busy, lock] = useState(false)
  const update = (patch: Partial<Draft>) => set((prev) => ({ ...prev, ...patch }))
  async function submit() {
    if (busy) return
    lock(true)
    try {
      if (!d.url && !d.source.trim() && !d.published) throw Error('请补充发布主体、披露时间或原文链接。')
      await save(d)
    } catch (e) {
      fail((e as Error).message)
    } finally {
      lock(false)
    }
  }
  return (
    <div className="intake-body">
      <div className="intake-scroll">
        <p className="submitted">
          <span>{item.quote}</span>
        </p>
        <p className="quiet">保留原话和首次录入时间。补充原文后仍为本机记录。</p>
        <label>
          信息性质
          <select
            value={d.kind}
            onChange={(e) => {
              const kind = e.target.value as NoteKind
              update({
                kind,
                role: kind === '事实' ? 'update' : kind === '传闻' ? 'rumor' : 'context',
                checked: false,
              })
            }}
          >
            {noteKinds.map((k) => (
              <option key={k} value={k}>
                {k === '事实' ? '事实陈述（待核）' : k}
              </option>
            ))}
          </select>
        </label>
        <SourceFields d={d} update={update} version={[]} />
      </div>
      <div className="actionbar">
        {error && (
          <small className="caution" role="alert">
            {error}
          </small>
        )}
        <button className="secondary" onClick={cancel}>
          取消
        </button>
        <button className="primary" disabled={busy} onClick={submit}>
          保存来源
        </button>
      </div>
    </div>
  )
}
