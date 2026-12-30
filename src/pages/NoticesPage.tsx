import { StockLink } from '../components/Stock'
import { useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  ChevronRight,
  FileText,
  Search,
  SearchX,
  X,
} from 'lucide-react'
import { Marked, OutLink } from '../components/Shared'
import { pageFor } from '../core/data'
import { noticeDateLabel, noticeIndex, type NoticeFilter } from '../core/notices'
import { parseWall } from '../core/time'
import type { Evidence, Story } from '../core/types'
import './notices.css'

type Props = NoticeFilter & {
  local?: boolean
  stories: Story[]
  rows: Evidence[]
  query: string
  onQuery: (query: string) => void
  onFilter: (filter: NoticeFilter, action?: 'open' | 'close') => void
  onOpen: (storyId: string, at: string, recordId?: string) => void
}

function CutoffEditor({
  until,
  apply,
  close,
}: {
  until?: string
  apply: (value?: string) => void
  close: () => void
}) {
  const initial = parseWall(until) ? until : undefined
  const [day, setDay] = useState(initial?.slice(0, 10) ?? '')
  const [clock, setClock] = useState(initial?.slice(11) ?? '')
  const [error, setError] = useState('')
  return (
    <form
      className="notice-page-editor"
      aria-label="设置公告截止时间"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation()
          close()
        }
      }}
      onSubmit={(e) => {
        e.preventDefault()
        const value = clock
          .trim()
          .normalize('NFKC')
          .replace(/^(\d):/, '0$1:')
        const point = day + (value ? ' ' + value : '')
        if (!parseWall(point)) {
          setError(day ? '请填写有效的时分或时分秒。' : '请先选择截止日期。')
          return
        }
        apply(point)
      }}
    >
      <label>
        截止日期
        <input type="date" value={day} onChange={(e) => setDay(e.target.value)} />
      </label>
      <label>
        时刻（选填）
        <input
          value={clock}
          placeholder="如 10:30"
          maxLength={24}
          onChange={(e) => setClock(e.target.value)}
        />
      </label>
      <div className="notice-page-apply">
        <button type="submit" className="primary">
          应用时间
        </button>
        <button type="button" onClick={() => apply()}>
          不限时间
        </button>
        <button type="button" onClick={close}>
          取消
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
    </form>
  )
}

function Preview({
  row,
  company,
  versions,
  choose,
  onOpen,
}: {
  row: Evidence
  company: Story
  versions: Evidence[]
  choose: (item: Evidence, keyboard: boolean) => void
  onOpen: Props['onOpen']
}) {
  return (
    <section
      className="notice-page-preview"
      data-testid="notice-preview"
      aria-label="公告原文预览"
      tabIndex={-1}
    >
      <div className="notice-page-caption">
        <strong>
          <FileText />
          原文预览
        </strong>
        <span>
          {row.channel || row.source} · {row.format}
        </span>
      </div>
      <p className="notice-page-meta">
        <StockLink name={company.name} code={company.code} />
        　/　{row.number}
      </p>
      <h2>{row.title}</h2>
      <dl className="notice-page-dates">
        <div>
          <dt>对外披露</dt>
          <dd>{row.published}</dd>
        </div>
        <div>
          <dt>{noticeDateLabel(row)}</dt>
          <dd>{row.occurred || '未核实'}</dd>
        </div>
      </dl>
      <div className="notice-page-quote">
        <blockquote>
          <span aria-hidden="true">“</span>
          <Marked item={row} />
          <span aria-hidden="true">”</span>
        </blockquote>
        <small>{row.location}</small>
        {row.also?.map((text) => (
          <p key={text}>
            {text}
            {pageFor(row, text) !== row.page && (
              <>
                {' '}
                <OutLink item={row} quote={text} caption={'第 ' + pageFor(row, text) + ' 页'} />
              </>
            )}
          </p>
        ))}
      </div>
      {row.timeNote && <p className="notice-page-explanation">{row.timeNote}</p>}
      <div className="notice-page-open">
        <button className="primary" onClick={() => onOpen(row.story, row.published, row.id)}>
          回到披露时点
          <ArrowRight />
        </button>
        <OutLink item={row} />
      </div>
      {versions.length > 1 && (
        <div className="notice-page-siblings">
          <h3>
            同名公告 <span>· {versions.length} 份</span>
          </h3>
          {versions.map((other) => (
            <button
              key={other.id}
              onClick={(e) => choose(other, e.detail === 0)}
              aria-current={other.id === row.id ? 'true' : undefined}
            >
              {other.published}
              <span>{other.number}</span>
            </button>
          ))}
        </div>
      )}
    </section>
  )
}

const compactScreen = '(max-width: 840px)'

export function NoticesPage({
  local,
  stories,
  rows,
  issuer,
  until,
  selected,
  query,
  onQuery,
  onFilter,
  onOpen,
}: Props) {
  const [editing, edit] = useState(false)
  const [compact, setCompact] = useState(() => window.matchMedia(compactScreen).matches)
  const search = useRef<HTMLInputElement>(null)
  const cutoff = useRef<HTMLButtonElement>(null)
  const current = useRef<HTMLDivElement>(null)
  const pane = useRef<HTMLDivElement>(null)
  const { issuers, companies, results, chosen, versions, issue } = noticeIndex(
    stories,
    rows,
    { issuer, until, selected },
    query,
  )
  const first = results[0]
  const multiple =
    results.length > 1 && results.every((e) => e.title === first.title && e.story === first.story)
  const active = chosen ?? (!compact && !multiple && !issue ? first : undefined)
  const focused = useRef(false)
  useEffect(() => {
    const media = window.matchMedia(compactScreen)
    const listener = () => setCompact(media.matches)
    media.addEventListener('change', listener)
    return () => media.removeEventListener('change', listener)
  }, [])
  useEffect(() => {
    pane.current?.scrollTo(0, 0)
    if (!selected || !current.current) return
    const row = current.current
    const box = row.getBoundingClientRect()
    if (compact || box.top < 0 || box.bottom > window.innerHeight)
      row.scrollIntoView({ block: compact ? 'start' : 'nearest' })
    if (focused.current) {
      const preview = (pane.current ?? row).querySelector<HTMLElement>('[data-testid="notice-preview"]')
      preview?.focus({ preventScroll: true })
      focused.current = false
    }
  }, [selected, compact])
  const setText = (value: string) => {
    onQuery(value)
    if (selected !== undefined) onFilter({ issuer, until })
  }
  const choose = (item: Evidence, keyboard = false) => {
    if (item.id === selected) {
      if (keyboard) {
        const host = pane.current ?? current.current
        host?.querySelector<HTMLElement>('[data-testid="notice-preview"]')?.focus()
      }
      return
    }
    if (!results.includes(item)) onQuery(item.title)
    focused.current = keyboard
    onFilter({ issuer, until, selected: item.id }, compact ? 'open' : undefined)
  }
  const collapse = () => {
    current.current?.querySelector('button')?.focus({ preventScroll: true })
    current.current?.scrollIntoView({ block: 'nearest' })
    onFilter({ issuer, until }, 'close')
  }
  const reset = () => {
    edit(false)
    onQuery('')
    onFilter({})
    search.current?.focus()
  }
  const closeEditor = () => {
    edit(false)
    cutoff.current?.focus()
  }
  const preview = active && (
    <Preview
      key={active.id}
      row={active}
      company={companies.get(active.story)!}
      versions={versions(active)}
      choose={choose}
      onOpen={onOpen}
    />
  )
  const hasFilter = !!query || [issuer, until, selected].some((v) => v !== undefined)
  return (
    <div className="notice-page-root">
      <p className="notice-page-intro">
        {local ? '已沿用本机回放时点，复制链接不会带出这个时间。' : '仅收录案例中的公司披露。'}
        以北京时间为准，未注明时分的公告按披露日结束时计入。
      </p>
      <div className="notice-page-bar" role="search" aria-label="查找公告">
        <div className="notice-page-search">
          <Search />
          <input
            ref={search}
            aria-label="搜索公司、代码、公告编号或标题"
            placeholder="搜索公司、代码、公告编号或标题"
            maxLength={180}
            value={query}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape' && query) {
                e.stopPropagation()
                setText('')
              }
            }}
          />
          {query && (
            <button
              onClick={() => {
                setText('')
                search.current?.focus()
              }}
              aria-label="清空公告搜索"
            >
              <X />
            </button>
          )}
        </div>
        <label className="notice-page-issuer">
          公司
          <select
            aria-label="筛选公司"
            value={issuer ?? ''}
            onChange={(e) => onFilter({ issuer: e.target.value || undefined, until })}
          >
            <option value="">全部公司</option>
            {issuers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <ChevronDown />
        </label>
        <button
          className="notice-page-cutoff"
          ref={cutoff}
          aria-expanded={editing}
          onClick={() => edit(!editing)}
        >
          <span>截止</span>
          <strong>{until === undefined ? '不限' : parseWall(until) ? until : '时间无效'}</strong>
          <ChevronDown />
        </button>
      </div>
      {editing && (
        <CutoffEditor
          key={until ?? 'all'}
          until={until}
          apply={(value) => {
            onFilter({ issuer, until: value })
            closeEditor()
          }}
          close={closeEditor}
        />
      )}
      {issue && (
        <p role="alert" className="notice-page-warning">
          {issue}
        </p>
      )}
      <div className="notice-page-layout">
        <section aria-label="公告列表">
          <div className="notice-page-count">
            <span role="status">共 {results.length} 份公告　·　按披露日倒序</span>
            {hasFilter && <button onClick={reset}>重置筛选</button>}
          </div>
          {!results.length && (
            <div className="notice-page-empty">
              <SearchX />
              <h2>没有符合条件的公告</h2>
              <p>请检查公司、编号或披露时间。未收录不代表没有公告。</p>
              {hasFilter && (
                <button className="secondary" onClick={reset}>
                  查看全部公告
                </button>
              )}
            </div>
          )}
          {results.map((row) => {
            const on = active?.id === row.id
            const count = versions(row).length
            return (
              <div className="notice-page-row" key={row.id} ref={on ? current : null}>
                <button
                  className="notice-page-item"
                  data-testid={'notice-' + row.id}
                  onClick={(e) => {
                    if (on && compact) collapse()
                    else choose(row, e.detail === 0)
                  }}
                  aria-current={!compact && on ? 'true' : undefined}
                  aria-expanded={compact ? on : undefined}
                >
                  <time>{row.published}</time>
                  <span className="notice-page-row-meta">
                    {row.source}　{row.number}
                    {count > 1 && <span>同名 {count} 份</span>}
                  </span>
                  <strong>{row.title}</strong>
                  <span className="notice-page-row-note">{row.label}</span>
                  <ChevronRight />
                </button>
                {compact && on && (
                  <>
                    {preview}
                    <button className="mini notice-back" onClick={collapse}>
                      <ArrowLeft />
                      返回公告列表
                    </button>
                  </>
                )}
              </div>
            )
          })}
        </section>
        {!compact && results.length > 0 && (
          <div className="notice-page-side" ref={pane}>
            {preview ?? (
              <div className="notice-page-pick">
                <h2>
                  <FileText />
                  {multiple ? '请选择披露版本' : '请选择一份公告'}
                </h2>
                <p>
                  {multiple
                    ? '同名公告会分别记录不同进展，选中后可核对该次披露的原句。'
                    : '点击列表中的公告，查看当时的原文与页码。'}
                </p>
                {multiple &&
                  results.map((row) => (
                    <button key={row.id} onClick={(e) => choose(row, e.detail === 0)}>
                      <time>{row.published}</time>
                      <span>{row.label}</span>
                      <ChevronRight />
                    </button>
                  ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
