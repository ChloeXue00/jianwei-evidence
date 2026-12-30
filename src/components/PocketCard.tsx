import { useState, type ReactNode } from 'react'
import { ArrowUpRight, ChevronRight, MessageCircleQuestion } from 'lucide-react'
import { citationLink, pageFor } from '../core/data'
import { detailURL } from '../core/pocket'
const showTime = (t: string) => (t.length === 10 ? t + ' 日末' : t)
import type { Evidence, Story } from '../core/types'
import { StockLink } from './Stock'

export type CardRef = { item: Evidence; quote: string; label: string }
interface Props {
  company: Story
  time: string
  linkTime?: string
  title: string
  summary: string
  refs: CardRef[]
  prefix?: string
  caution?: boolean
  question?: string
  children?: ReactNode
  onChat: (question?: string) => void
  resume?: boolean
}
export function PocketCard({
  company,
  time,
  linkTime = time,
  title,
  summary,
  refs,
  prefix,
  question,
  onChat,
  caution,
  children,
  resume,
}: Props) {
  const [which, pin] = useState(-1)
  const active = refs[which]
  const link = detailURL(company.id, linkTime, refs[0]?.item.id)
  return (
    <article className="event-card">
      <div className="card-line">
        <div className="card-issuer">
          <span>核对</span>
          <StockLink name={company.name} code={company.code} />
        </div>
        <span>截至 {showTime(time)}</span>
      </div>
      <div className="card-conclusion">
        <h2>{title}</h2>
        {prefix && <span>{prefix}</span>}
      </div>
      <p className="card-summary">{summary}</p>
      {refs.length > 0 && (
        <div className="card-references" aria-label="核对出处">
          {refs.map(({ item, quote, label }, i) => (
            <button key={i} aria-expanded={which === i} onClick={() => pin(which === i ? -1 : i)}>
              <span>{i + 1}</span>
              {refs.some((other, n) => n !== i && other.item.id === item.id)
                ? label
                : item.source +
                  (item.number && refs.some((other, n) => n !== i && other.item.source === item.source)
                    ? ' ' + item.number
                    : '')}{' '}
              · {pageFor(item, quote) ? '第 ' + pageFor(item, quote) + ' 页' : label}
              <ChevronRight />
            </button>
          ))}
        </div>
      )}
      {active && (
        <section className="card-proof">
          <strong>{active.item.title}</strong>
          <blockquote>“{active.quote}”</blockquote>
          <p className="card-position">
            {pageFor(active.item, active.quote) === active.item.page
              ? active.item.location
              : '第 ' + pageFor(active.item, active.quote) + ' 页 · ' + active.label}
          </p>
          <div>
            <span>
              {active.item.source} · {active.label} · {showTime(active.item.published)}
              {active.item.number ? ' · ' + active.item.number : ''}
            </span>
            <a target="_blank" rel="noreferrer" href={citationLink(active.item, active.quote)}>
              原文
              <ArrowUpRight />
            </a>
          </div>
        </section>
      )}
      {question && (
        <button className="card-next" onClick={() => onChat(question)}>
          <MessageCircleQuestion />
          {question}
          <ChevronRight />
        </button>
      )}
      {children}
      <footer className="card-actions">
        <button onClick={() => onChat()}>
          {resume ? '继续对话' : question ? '更多追问' : '追问这条消息'}
          <ChevronRight />
        </button>
        {link && !caution && (
          <a target="_blank" rel="noreferrer" href={link}>
            完整时间线
            <ArrowUpRight />
          </a>
        )}
        <span>历史档案</span>
      </footer>
    </article>
  )
}
