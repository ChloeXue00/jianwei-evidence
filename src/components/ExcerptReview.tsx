import { useLayoutEffect, useMemo, useRef } from 'react'
import { ArrowUpRight, ChevronRight, FileSearch } from 'lucide-react'
import { citationLink } from '../core/data'
import { excerpts, relevantQuotes, excerptLocation, fieldLabel, type Passage } from '../core/passages'
import { sources } from '../core/engine'
import { cite } from '../core/askFindings'
import type { Story, Evidence } from '../core/types'
import type { Turn, Selection } from './Dialogue'

interface Props {
  turn: Turn
  index: number
  company: Story
  records: Evidence[]
  open: (s: Selection) => void
}
export function ExcerptReview({ turn, index, company, records, open }: Props) {
  const root = useRef<HTMLElement>(null)
  const { text, answer } = turn
  const { primary, nearby, pool } = useMemo(() => {
    const pool = excerpts(records, company, answer.at)
    const primary = answer.citations.map((c) =>
      pool.find((p) => p.row.id === c.id && p.quote === c.quote && p.page === c.page),
    )
    // The retrieval result never promotes itself to a verified citation.
    const nearby =
      answer.kind === 'answer'
        ? relevantQuotes(text, records, company, answer.at).filter(
            (p) =>
              !primary.some(
                (x) => p.id === x?.id || (p.row.family === x?.row.family && p.row.id !== x.row.id),
              ),
          )
        : []
    return { primary, nearby, pool }
  }, [answer, text, records, company])
  useLayoutEffect(() => {
    const pane = root.current?.closest('.messages')
    if (root.current && pane) {
      const offset = root.current.getBoundingClientRect().top - pane.getBoundingClientRect().top
      if (offset > pane.clientHeight * 0.35) pane.scrollTop += offset - 46
    }
  }, [])
  if (primary.some((p) => !p)) return <p role="alert">原句、时点或页码无法对应，已暂停对照。</p>
  function quote(p: Passage, i: number) {
    const row = p.row
    const title = i >= 0 ? answer.citations[i].label : fieldLabel(p)
    const ref = i >= 0 ? answer.citations[i] : cite(row, title, p.quote)
    const siblings = pool.filter((x) => x.row.family === row.family && x.index === 0)
    return (
      <section className="excerpt-row" key={p.id}>
        <div className="excerpt-meta">
          <b>
            {i >= 0 ? i + 1 + ' · ' : ''}
            {title}
          </b>
          <span>
            {row.source} · {row.number || row.published}
          </span>
        </div>
        <blockquote>“{p.quote}”</blockquote>
        <div className="excerpt-where">
          {row.number && row.published + ' · '}
          {excerptLocation(p)}
        </div>
        <div className="excerpt-tools">
          <span>
            {row.kind} · {sources[row.grade].label}
            {siblings.length > 1 ? ' · 同源 ' + siblings.length + ' 份' : ''}
          </span>
          <button
            onClick={() => {
              if (ref) open({ turn: index, which: i, ref, answer })
            }}
          >
            核对上下文
            <ChevronRight />
          </button>
          <a href={citationLink(row, p.quote)} rel="noopener noreferrer" target="_blank">
            原文
            <ArrowUpRight />
          </a>
        </div>
      </section>
    )
  }
  return (
    <section className="excerpt-review" ref={root} aria-label="逐句核对">
      <div className="excerpt-title">
        <FileSearch />
        {company.name} · 截至 {answer.at}
        {answer.at.length === 10 ? ' 日末' : ''}
      </div>
      {primary.map((p, i) => p && quote(p, i))}
      {nearby.length > 0 && (
        <details className="excerpt-extra">
          <summary>
            <ChevronRight />
            相关原文 {nearby.length} 条
          </summary>
          <p>这些摘录与问题相关，未用来支持上面的回答。同源材料按一组计算。</p>
          {nearby.map((p) => quote(p, -1))}
        </details>
      )}
    </section>
  )
}
