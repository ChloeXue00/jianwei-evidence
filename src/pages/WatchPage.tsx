import { StockLink } from '../components/Stock'
import { useId, useRef, useState } from 'react'
import { ArrowRight, CalendarClock, ChevronDown, ChevronRight, Star } from 'lucide-react'
import type { Decision, Evidence, Step, Story } from '../core/types'
import { watchFilters, watchSummary, type WatchFilter, type WatchSummary } from '../core/watch'
import './watch.css'

type WatchProps = {
  stories: Story[]
  rows: Evidence[]
  marks: Record<string, string>
  current: { storyId: string; at: string }
  onMark: (storyId: string, at: string | null) => Promise<boolean>
  onOpen: (storyId: string, at: string, recordId?: string) => void
  onCompare: (storyId: string, from: string, to: string) => void
  onBrowse: () => void
}

function Checkpoint({ label, step, decision }: { label: string; step: Step; decision: Decision }) {
  return (
    <div className="watch-point">
      <span>{label}</span>
      <strong data-tone={decision.tone}>
        {decision.status}
        {decision.lead?.id === 'se5' ? '，尾款待付' : ''}
      </strong>
      <time dateTime={step.at.replace(' ', 'T')}>
        {step.at}
        {step.at.length === 10 ? ' 日末' : ''}
      </time>
    </div>
  )
}

function Changes({ info }: { info: WatchSummary }) {
  const { changes, stale, saved, latest, story } = info
  if (!latest)
    return <p>还没有可回放的材料，提问不计作披露。{stale && '原来的阅读位置已失效，可清除位置。'}</p>
  if (!changes)
    return (
      <p>
        {stale
          ? '原来的阅读位置已失效，请重新选择。'
          : saved
            ? '已读至档案末条。'
            : '记录上次读到的位置，再看后续变化。'}
      </p>
    )
  return (
    <>
      <p>
        {changes.added ? (
          <>
            <span>
              新增 {changes.added} 份{story.own ? '本机线索' : '材料'}
            </span>
            <span>{changes.sources} 组新来源</span>
            {changes.sameSource > 0 && <span>{changes.sameSource} 份同源补充</span>}
          </>
        ) : (
          '没有新增材料'
        )}
      </p>
      {!changes.statusChanged && (
        <p>
          {!changes.basisChanged
            ? '前后判断相同。'
            : story.own
              ? '状态相同，本机线索已更新。'
              : '状态相同，依据已更新。'}
        </p>
      )}
      {changes.expiry > 0 && (
        <p className="watch-expiry">
          <CalendarClock />
          另有 {changes.expiry} 个到期节点，按期限推算。
        </p>
      )}
    </>
  )
}

type RowProps = Pick<WatchProps, 'current' | 'onMark' | 'onOpen' | 'onCompare'> & {
  info: WatchSummary
  onRemoved: () => void
}

function WatchItem({ info, current, onMark, onOpen, onCompare, onRemoved }: RowProps) {
  const { story, steps, last, latest, saved, stale, changes, next, state } = info
  const titleId = useId()
  const formId = useId()
  const toggle = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const [selection, select] = useState('')
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const here = story.id === current.storyId ? steps.find((step) => step.at === current.at) : undefined
  const chosen = steps.find((step) => step.at === selection)
  const selectedRow = info.material.find((row) => row.id === chosen?.key)
  function go(step: Step) {
    onOpen(story.id, step.at, step.type === 'source' ? step.key : undefined)
  }
  function edit() {
    select(saved?.at ?? here?.at ?? '')
    setFailed(false)
    setOpen(!open)
  }
  async function save(at: string | null) {
    if (busy) return
    setBusy(true)
    setFailed(false)
    try {
      if (!(await onMark(story.id, at))) {
        setFailed(true)
        return
      }
      setOpen(false)
      requestAnimationFrame(() => {
        if (toggle.current) toggle.current.focus({ preventScroll: true })
        else onRemoved()
      })
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <article className="watch-row" aria-labelledby={titleId} data-testid={'watch-' + story.id}>
      <div className="watch-identity">
        <h2 id={titleId}>
          <StockLink name={story.name} code={story.code} /> <span>{story.short}</span>
        </h2>
        <p>
          {story.own ? '本机事件' : ''}
          <span className="watch-state" data-read={state}>
            {state}
          </span>
        </p>
      </div>
      <div className="watch-detail">
        {last && latest && (
          <div className="watch-trail">
            {saved && changes && (
              <>
                <Checkpoint label="上次读到" step={saved} decision={changes.before} />
                <ArrowRight aria-hidden />
              </>
            )}
            <Checkpoint label="档案末条" step={last} decision={latest} />
          </div>
        )}
        <div className="watch-extra">
          <Changes info={info} />
          {info.personalCount > 0 && <p>另有 {info.personalCount} 条本机线索，未计入公开变化。</p>}
        </div>
      </div>
      {(last || stale) && (
        <div className="watch-actions">
          {next && (
            <button className="watch-next" onClick={() => go(next)}>
              接着看 <ChevronRight />
            </button>
          )}
          {next && saved && last && (
            <button onClick={() => onCompare(story.id, saved.at, last.at)}>时点对比</button>
          )}
          {!next && last && <button onClick={() => go(last)}>查看末条</button>}
          <button
            ref={toggle}
            className={saved || stale ? 'watch-toggle' : 'watch-next'}
            aria-expanded={open}
            aria-controls={open ? formId : undefined}
            onClick={edit}
            disabled={busy}
          >
            {saved || stale ? '调整位置' : '记录位置'} <ChevronDown />
          </button>
        </div>
      )}
      {open && (
        <div className="watch-edit" id={formId}>
          {last && (
            <div className="watch-choose">
              <label>
                <span>上次读到</span>
                <span className="watch-picker">
                  <select
                    value={chosen?.at ?? ''}
                    disabled={busy}
                    onChange={(e) => {
                      select(e.target.value)
                      setFailed(false)
                    }}
                  >
                    <option value="" disabled>
                      选择回放节点
                    </option>
                    {steps.map((step) => (
                      <option key={step.at} value={step.at}>
                        {step.at}
                        {step.at.length === 10 ? ' · 日末' : ''}
                        {step.type === 'expiry' ? ' · 到期' : ''}
                        {here?.at === step.at ? ' · 当前回放' : ''}
                      </option>
                    ))}
                  </select>
                  <ChevronDown aria-hidden />
                </span>
              </label>
              {chosen && (
                <p>
                  {chosen.type === 'expiry'
                    ? '期限届满，由有效期推算'
                    : selectedRow?.local
                      ? '本机线索，未计入公开披露'
                      : selectedRow?.label}
                </p>
              )}
            </div>
          )}
          <div className="watch-controls">
            {last && (
              <button
                className="watch-save"
                disabled={busy || !chosen || chosen.at === saved?.at}
                onClick={() => chosen && save(chosen.at)}
              >
                保存位置
              </button>
            )}
            {last && last.at !== saved?.at && (
              <button disabled={busy} onClick={() => save(last.at)}>
                标至末条
              </button>
            )}
            {(saved || stale) && (
              <button disabled={busy} onClick={() => save(null)}>
                清除位置
              </button>
            )}
          </div>
          {failed && <p role="alert">阅读位置未保存，请检查本机存储或刷新后重试。</p>}
        </div>
      )}
    </article>
  )
}

export function WatchPage({
  stories,
  rows,
  marks,
  current,
  onMark,
  onOpen,
  onCompare,
  onBrowse,
}: WatchProps) {
  const [filter, setFilter] = useState<WatchFilter>('全部')
  const filtersRef = useRef<HTMLDivElement>(null)
  const entries = stories.map((story) => watchSummary(story, rows, marks[story.id]))
  const matching = (f: WatchFilter) => entries.filter((a) => f === '全部' || a.state === f)
  const visible = matching(filter)
  function focusFilter() {
    filtersRef.current?.querySelector<HTMLButtonElement>('[aria-pressed=true]')?.focus()
  }
  if (!entries.length)
    return (
      <div className="watch-empty">
        <Star />
        <h2>还没有关注的事件</h2>
        <p>先在事件旁点星标，再记录上次看到的披露。</p>
        <button className="watch-save" onClick={onBrowse}>
          浏览事件库
        </button>
      </div>
    )
  return (
    <div className="watch-list">
      <p className="watch-intro">对比上次读到的位置与档案末条。阅读位置只存本机，历史案例无实时推送。</p>
      <div role="group" aria-label="按阅读进度筛选" className="watch-filters" ref={filtersRef}>
        {watchFilters.map((f) => (
          <button key={f} aria-pressed={filter === f} onClick={() => setFilter(f)}>
            {f}
            <span>{matching(f).length}</span>
          </button>
        ))}
      </div>
      {visible.map((info) => (
        <WatchItem
          key={info.story.id}
          info={info}
          current={current}
          onOpen={onOpen}
          onCompare={onCompare}
          onMark={onMark}
          onRemoved={focusFilter}
        />
      ))}
      {!visible.length && (
        <div className="watch-empty">
          <h2>没有符合筛选条件的事件</h2>
          <button
            className="watch-next"
            onClick={() => {
              setFilter('全部')
              requestAnimationFrame(focusFilter)
            }}
          >
            查看全部关注
          </button>
        </div>
      )}
      <p className="watch-help">“有变化”表示阅读位置后还有材料或到期节点。同源转述不增加来源组数。</p>
    </div>
  )
}
