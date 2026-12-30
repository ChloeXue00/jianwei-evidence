import { StockLink } from '../components/Stock'
import { ArrowRight, CalendarClock, ChevronDown, ChevronRight, History, Info } from 'lucide-react'
import { Marked, OutLink } from '../components/Shared'
import { compareAt, comparisonQuote, type Reading } from '../core/compare'
import { sources } from '../core/engine'
import { visibleKey } from '../core/time'
import type { Evidence, Step, Story } from '../core/types'
import './compare.css'

interface CompareProps {
  story: Story
  rows: Evidence[]
  until: string
  from?: string
  to?: string
  onRange: (from: string, to: string) => void
  onOpen: (storyId: string, at: string, recordId?: string) => void
}

function TimePicker({
  side,
  reading,
  choices,
  choose,
}: {
  side: '起点' | '终点'
  reading: Reading
  choices: Step[]
  choose: (date: string) => void
}) {
  const { step, decision } = reading
  const [day, hour] = step.at.split(' ')
  const label = side === '起点' ? '选择起点' : '选择终点'
  return (
    <div className="cmp-endpoint">
      <label className="cmp-picker">
        <span className="cmp-picker-value" aria-hidden="true">
          <span className="cmp-picker-side">{side}</span>
          <span>{day}</span>
          <span className="cmp-hour">{hour ?? '日末'}</span>
          <ChevronDown />
        </span>
        <select aria-label={label} value={step.at} onChange={(e) => choose(e.target.value)}>
          {choices.map((p) => (
            <option key={p.at} value={p.at}>
              {p.at}
              {p.at.length === 10 ? ' · 日末' : ''}
            </option>
          ))}
        </select>
      </label>
      <strong className={'cmp-verdict cmp-tone-' + decision.tone}>
        {decision.status}
        {decision.lead?.id === 'se5' ? '，尾款待付' : ''}
      </strong>
      <span className="cmp-count">
        {reading.count} 份材料 · {reading.groups} 组来源
      </span>
    </div>
  )
}

function Quote({ source, expired = false }: { source: Evidence; expired?: boolean }) {
  const excerpt = comparisonQuote(source, expired)
  return (
    <blockquote className="cmp-excerpt">
      <span aria-hidden="true">“</span>
      <Marked item={excerpt} />
      <span aria-hidden="true">”</span>
      <small>{source.location}</small>
    </blockquote>
  )
}

function Basis({
  side,
  reading,
  sharedEnd,
  open,
}: {
  side: '起点' | '终点'
  reading: Reading
  sharedEnd?: string
  open: (at: string, id: string) => void
}) {
  const { decision, step } = reading
  const { lead, affected } = decision
  if (!lead) return <p>{decision.summary}</p>
  const conflict = decision.status === '证据冲突' && affected
  const excerpt = comparisonQuote(lead, !!decision.expiry)
  return (
    <article className="cmp-basis" aria-label={sharedEnd ? '共同依据' : side + '依据'}>
      <div className="cmp-source">
        <h3>
          <span>{sharedEnd ? '共同依据' : side}</span>
          {lead.source}
          {lead.number && ' · ' + lead.number}
        </h3>
        <small>
          {lead.local ? '本机线索' : lead.grade + ' · ' + sources[lead.grade].label}
          {' · '}
          {lead.recordedOnly ? '录入 ' : ''}
          <time>{lead.published}</time>
        </small>
      </div>
      <Quote source={lead} expired={!!decision.expiry} />
      <div className="cmp-comment">
        {conflict && (
          <div className="cmp-conflict">
            <strong>
              相反依据 · {conflict.source} · {conflict.published}
            </strong>
            <Quote source={conflict} />
            <button type="button" onClick={() => open(step.at, conflict.id)}>
              查看相反依据
              <ChevronRight />
            </button>
          </div>
        )}
        <p>{decision.summary}</p>
      </div>
      <div className="cmp-actions">
        {lead.url && <OutLink item={lead} quote={excerpt.quote} />}
        <button
          type="button"
          aria-label={'回放' + side + ' ' + step.at}
          onClick={() => open(step.at, lead.id)}
        >
          <History />
          回放{side}
        </button>
        {sharedEnd && (
          <button
            type="button"
            aria-label={'回放终点 ' + sharedEnd}
            onClick={() => open(sharedEnd, lead.id)}
          >
            <History />
            回放终点
          </button>
        )}
      </div>
    </article>
  )
}

export function ComparePage({ story, rows, until, from, to, onRange, onOpen }: CompareProps) {
  const { points, range, message, invalid, recovery, defaultEnd } = compareAt(
    story,
    rows,
    until,
    from,
    to,
  )
  const heading = (
    <div className="cmp-identity">
      <h2>
        <StockLink name={story.name} code={story.code} /> · {story.short}
      </h2>

      <small>{story.own ? '仅本机记录' : '仅公开材料'}</small>
    </div>
  )
  if (!range)
    return (
      <div className="cmp-page">
        {heading}
        <div className="cmp-empty" role={invalid ? 'alert' : 'status'}>
          <CalendarClock />
          <p>{message}</p>
          {recovery && (
            <button type="button" onClick={() => onRange(...recovery)}>
              {invalid ? '重新选择可用区间' : '对比前两个时点'}
              <ChevronRight />
            </button>
          )}
        </div>
      </div>
    )

  const { earlier, later, changes, added, newGroups, explanation } = range
  const left = earlier.step.at,
    right = later.step.at
  const isBetween = until !== defaultEnd && defaultEnd === right
  const recent = later.step.type === 'expiry' ? '最近到期节点' : story.own ? '最近记录' : '最近披露'
  const shared =
    !!earlier.decision.lead &&
    earlier.decision.lead.id === later.decision.lead?.id &&
    earlier.decision.status === later.decision.status &&
    earlier.decision.affected?.id === later.decision.affected?.id
  const open = (at: string, id: string) => onOpen(story.id, at, id)
  const beyond = visibleKey(right) > visibleKey(until)
  return (
    <div className="cmp-page">
      {heading}
      {(isBetween || beyond) && (
        <p className="cmp-cutoff">
          <Info />
          <span>
            原回放截至 <time>{until}</time>。
            {beyond ? (
              '所选终点晚于原回放时点。'
            ) : (
              <>
                终点取{recent} <time>{right}</time>。
              </>
            )}
          </span>
        </p>
      )}
      <section className="cmp-dates" aria-label="选择对比区间">
        <TimePicker
          side="起点"
          reading={earlier}
          choices={points.filter((p) => visibleKey(p.at) < visibleKey(right))}
          choose={(value) => onRange(value, right)}
        />
        <ArrowRight className="cmp-arrow" aria-hidden="true" />
        <TimePicker
          side="终点"
          reading={later}
          choices={points.filter((p) => visibleKey(p.at) > visibleKey(left))}
          choose={(value) => onRange(left, value)}
        />
      </section>
      <div className="cmp-delta" role="status" aria-atomic="true">
        <strong>
          新增 {added} 份材料 · {newGroups} 组新来源
        </strong>
        <span>{explanation}</span>
      </div>
      <div className={shared ? 'cmp-shared' : 'cmp-column'}>
        <Basis side="起点" reading={earlier} sharedEnd={shared ? right : undefined} open={open} />
        {!shared && <Basis side="终点" reading={later} open={open} />}
      </div>
      <section className="cmp-timeline" aria-label="区间变化">
        <h2>区间变化</h2>
        <ol>
          {changes.map((row) => (
            <li key={row.type + row.source.id}>
              <button
                type="button"
                className="cmp-row"
                onClick={() => onOpen(story.id, row.at, row.source.id)}
              >
                <time>
                  {row.source.recordedOnly && row.type === 'filing' ? '录入 ' : ''}
                  {row.at}
                </time>
                <strong>{row.label}</strong>
                <span className="cmp-attribution">
                  {row.source.source} · {row.reason}
                </span>
                <span className="cmp-link">
                  {row.type === 'expiry' ? '看期限依据' : '查看依据'}
                  <ChevronRight />
                </span>
              </button>
            </li>
          ))}
        </ol>
      </section>
    </div>
  )
}
