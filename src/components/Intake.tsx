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
import type { Story, Evidence, Ledger, Kind, Role } from '../core/types'
import { kinds } from '../core/types'
import { reviewEvidence, askedTime } from '../core/review'
import { visibleKey } from '../core/time'
import { chronicle, roleLabels } from '../core/engine'
import { analyze, normalize, restricted, type Analysis } from '../core/analyze'
import { loadEncoder } from '../core/model'
import { addLocal, blankDraft, readPDF, confirmable, type Draft } from '../core/input'
import { notices, type ImportedNotice } from '../core/notices'
import { Marked, OutLink } from './Shared'

const samples = [
  ['机器人订单', '群里转发说，三花智控接到了特斯拉 6.85 亿美元的人形机器人订单。这单属实吗？'],
  ['过户和付款', '有人说赛力斯在引望股权过户那天就已经付清了 115 亿元。'],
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
interface Props {
  all: Evidence[]
  stories: Story[]
  ledger: Ledger
  replay?: { story: string; at: string }
  saved: (next: Ledger, id: string, r: string) => void
  open: (id: string, key: string, at?: string) => void
}
export function Intake({ all, stories, ledger, saved, open, replay }: Props) {
  const [d, setDraft] = useState<Draft>(blankDraft)
  const [result, resultSet] = useState<Analysis>()
  const [dest, target] = useState('')
  const [error, warn] = useState('')
  const [notice, say] = useState('')
  const [phase, busy] = useState('')
  const [docs, setDocs] = useState<ImportedNotice[]>([])
  const [fallback, quick] = useState(false)
  const [form, edit] = useState(false)
  const [uploaded, verified] = useState<Evidence>()
  const [net, setNet] = useState<'idle' | 'loading' | 'ready' | 'failed'>('idle')
  const [help, expand] = useState(false)
  const area = useRef<HTMLTextAreaElement>(null)
  const container = useRef<HTMLDivElement>(null)
  const generation = useRef(0)
  const story = stories.find((s) => s.id === dest)
  const rows = chronicle(all.filter((e) => e.story === dest))
  const [when, reviewAt] = useState('')
  const cut = replay?.story === dest ? replay.at : ''
  const check = reviewEvidence(result ? d.text : '', rows, when, cut)
  const { decision, lead: source, excerpt } = check
  const version = rows.filter((e) => e.local && e.checked && e.published < d.published)
  const candidate =
    result?.nearest && check.use.some((e) => e.id === result.nearest?.id) ? result.nearest : undefined
  const matched = story && story.id === result?.match?.id
  const update = (patch: Partial<Draft>) => setDraft((prev) => ({ ...prev, ...patch }))
  const clear = () => {
    reviewAt('')
    resultSet(undefined)
    warn('')
    say('')
    verified(undefined)
    edit(false)
    busy('')
    generation.current++
  }
  useEffect(() => {
    let ok = true
    setNet('loading')
    loadEncoder()
      .then(() => {
        if (ok) setNet('ready')
      })
      .catch(() => {
        if (ok) setNet('failed')
      })
    return () => {
      ok = false
      generation.current++
    }
  }, [])
  useEffect(() => {
    if (error) container.current?.querySelector('[role=alert]')?.scrollIntoView({ block: 'nearest' })
  }, [error])
  async function run(text = d.text, force = false) {
    const clean = text.trim()
    const guard = restricted(clean)
    try {
      askedTime(clean)
    } catch (e) {
      warn((e as Error).message)
      return
    }
    if (guard || normalize(clean).length < 6 || clean.length > 3000) {
      warn(guard || '请填写 6 至 3,000 字的有效原文，尽量带上主体和事项。')
      return
    }
    warn('')
    busy('正在本机比对语义…')
    const key = ++generation.current
    let vec: number[] | undefined
    if (!force) {
      try {
        const encode = await loadEncoder()
        vec = await encode(clean)
        setNet('ready')
      } catch {
        setNet('failed')
      }
    }
    if (generation.current !== key) return
    const until = askedTime(clean)
    const candidates = all.filter((e) => {
      const boundary = until || (replay && replay.story === e.story ? replay.at : undefined)
      return !boundary || visibleKey(e.published) <= visibleKey(boundary)
    })
    const a = analyze(clean, stories, candidates, vec)
    quick(!vec)
    resultSet(a)
    busy('')
    target(a.match?.id ?? '')
    update({
      text: clean,
      kind: a.kind,
      role: a.role,
      name: a.suggestedName,
      code: a.suggestedCode,
      checked: false,
      replaceId: '',
    })
    setTimeout(() => container.current?.querySelector('.match')?.scrollIntoView({ block: 'nearest' }), 0)
  }
  function chooseSample(s: string) {
    clear()
    setDraft({ ...blankDraft(), text: s })
    area.current?.focus()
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
  function save() {
    try {
      const next = addLocal(d, story, ledger, all)
      saved(next.ledger, next.dest.id, next.record.id)
    } catch (e) {
      warn((e as Error).message)
    }
  }
  function changeStory(id: string) {
    target(id)
    reviewAt('')
    update({ replaceId: '', checked: false })
    if (id === '') edit(true)
  }
  return (
    <div ref={container} className="intake-body">
      <p className="intro">粘贴一条消息，核对它和已有事件的关系。文字和文件只在浏览器处理。</p>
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
      <div className="samples">
        <span>试一条</span>
        {samples.map(([k, v]) => (
          <button key={k} disabled={!!phase} onClick={() => chooseSample(v)}>
            {k}
          </button>
        ))}
      </div>
      <div className="file-options">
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
      {help && (
        <div className="how">
          <p>
            可在本机读取文字 PDF（10 MB 内）。文件与收录原件指纹一致时直接定位原文，其他文件都标为待核。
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
      {uploaded ? (
        <section className="match">
          <h3>
            <FileCheck2 />
            已核对原件 · {uploaded.number}
          </h3>
          <p>{uploaded.title}</p>
          <blockquote>
            <Marked item={uploaded} />
          </blockquote>
          <button className="primary" onClick={() => open(uploaded.story, uploaded.id)}>
            在时间线打开
            <ArrowRight />
          </button>
        </section>
      ) : (
        <>
          <div className="run">
            <small className={net === 'failed' ? 'caution' : ''}>
              <Cpu />
              {net === 'ready'
                ? 'BGE 中文模型 · 本机运行'
                : net === 'loading'
                  ? '加载本机模型 · 首次约 35 MB'
                  : net === 'failed'
                    ? '模型不可用 · 可用关键词核对'
                    : '模型准备中'}
            </small>
            {!result && (
              <button className="primary" disabled={!!phase} onClick={() => void run()}>
                <ScanSearch />
                {phase || 'AI 核对'}
              </button>
            )}
          </div>
          {!result && phase.includes('比对') && (
            <button className="mini" onClick={() => void run(d.text, true)}>
              跳过模型下载，先用关键词匹配
            </button>
          )}
          {result && (
            <section className="match" data-testid="analysis">
              {fallback && (
                <p className="caution">
                  <AlertCircle />
                  未使用语义模型。本次仅用关键词和规则，归属需人工核对。
                  <button className="mini" disabled={!!phase} onClick={() => void run()}>
                    重试模型
                  </button>
                </p>
              )}
              <div className="match-title">
                <span>
                  {result.duplicate
                    ? '已收录该原话'
                    : result.match
                      ? '建议归入已有事件'
                      : '建议另建事件'}
                </span>
                <span>
                  {result.kind} · {roleLabels[result.role]}
                </span>
              </div>
              <h3>{result.match?.question || '暂未找到可确认的同一事件'}</h3>
              <p>{result.reason}</p>
              {result.uncertain && <p className="caution">措辞有歧义，请核对分类和原句。</p>}
              {matched && (
                <div className="match-proof">
                  <div>
                    <strong>{decision.status}</strong>
                    {source && <OutLink item={source} />}
                  </div>
                  <p>{decision.summary}</p>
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
                  <label className="asof-select">
                    {check.note}
                    <select
                      value={check.at}
                      aria-label="核对时点"
                      onChange={(e) => reviewAt(e.target.value)}
                    >
                      {!check.steps.some((p) => p.at === check.at) && (
                        <option value={check.at}>{check.at}</option>
                      )}
                      {check.steps.map((p) => (
                        <option key={p.at} value={p.at}>
                          {p.at}
                          {p.type === 'expiry' ? ' · 到期' : ''}
                        </option>
                      ))}
                    </select>
                  </label>
                  {check.beyond && (
                    <p className="caution">档案只覆盖到 {check.last}。无法据此判断之后的新进展。</p>
                  )}
                  {source && (
                    <button className="mini" onClick={() => open(source.story, source.id, check.point)}>
                      <BookOpen />
                      在时间线核对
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
                    : '关键词与主体、事项规则匹配。'}
                  {result.hits.length > 0 && '命中 ' + result.hits.join('、') + '。'}
                </p>
                {result.semantic !== undefined && (
                  <p>
                    语义相似度 {result.semantic.toFixed(3)}
                    ，取事件描述、检索短句和可用材料中的最高余弦相似度。它只用于找相关内容，不是真实概率。
                  </p>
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
                          const kind = e.target.value as Kind
                          update({
                            kind,
                            role: kind === '事实' ? 'update' : kind === '传闻' ? 'rumor' : 'context',
                            checked: false,
                            replaceId: '',
                          })
                        }}
                      >
                        {kinds.map((k) => (
                          <option key={k}>{k}</option>
                        ))}
                      </select>
                    </label>
                  </div>
                  {!story && (
                    <div className="two">
                      <label>
                        公司或主体
                        <input
                          maxLength={24}
                          value={d.name}
                          placeholder="填写主体"
                          onChange={(e) => update({ name: e.target.value })}
                        />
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
                          maxLength={32}
                          value={d.short}
                          placeholder="例如 2025 年度业绩预告"
                          onChange={(e) => update({ short: e.target.value })}
                        />
                      </label>
                    </div>
                  )}
                  <button className="mini expand-info" onClick={() => edit(!form)}>
                    <FileText />
                    补充来源、披露日期与有效期
                    <ChevronDown />
                  </button>
                  {(form || !story || d.kind === '事实') && (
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
                          onChange={(e) =>
                            update({ published: e.target.value.replace('T', ' '), checked: false })
                          }
                        />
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
                        <input
                          type="date"
                          value={d.occurred}
                          onChange={(e) => update({ occurred: e.target.value })}
                        />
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
                              onChange={(e) =>
                                update({ role: e.target.value as Role, replaceId: '', checked: false })
                              }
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
                              <select
                                value={d.replaceId}
                                onChange={(e) => update({ replaceId: e.target.value })}
                              >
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
                  )}
                  <p className="quiet">
                    未填披露时间时，按录入时刻暂存。线索仅存本机，不能更改公开判断。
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
      {result && !result.duplicate && (
        <div className="actionbar">
          <button className="secondary" onClick={() => clear()}>
            重新核对
          </button>
          <button className="primary" onClick={save}>
            <Check />
            {story ? '保存到此事件' : '新建并保存'}
          </button>
        </div>
      )}
    </div>
  )
}
