import { useState, useLayoutEffect, type RefObject, type CSSProperties } from 'react'
import {
  ChevronRight,
  ChevronsDown,
  ChevronsUp,
  ChevronLeft,
  ChevronDown,
  ArrowUpDown,
  Play,
  Pause,
  CornerDownRight,
  CalendarClock,
  SearchX,
  Info,
  Link2,
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
} from 'lucide-react'
import type { Evidence, Step, Story, Decision } from '../core/types'
import { kinds } from '../core/types'
import { sources, pairsFor, rootGroups, trackChanges, kindLabel } from '../core/engine'
import { shortDate, shortAt } from '../core/time'
import { OutLink } from './Shared'

export function Player({
  points,
  index,
  playing,
  go,
  play,
  latest,
  cutoff,
}: {
  points: Step[]
  index: number
  playing: boolean
  go: (n: number) => void
  play: () => void
  latest: () => void
  cutoff?: string
}) {
  const current = points[index]
  if (!current) return null
  return (
    <div className="player" aria-label="按披露时间回放" data-testid="player">
      <button
        className="play"
        title={playing ? '暂停' : '从头回放'}
        aria-label={playing ? '暂停回放' : '播放事件回放'}
        disabled={points.length < 2}
        onClick={play}
      >
        {playing ? <Pause /> : <Play />}
      </button>
      <div
        className="scale"
        style={{ '--dot-pad': points.length <= 15 ? 50 / points.length + '%' : '0px' } as CSSProperties}
      >
        <div className="track">
          <span
            style={{
              transform: 'scaleX(' + (points.length < 2 ? 1 : index / (points.length - 1)) + ')',
            }}
          />
        </div>
        <div className="points">
          {points.length <= 15 ? (
            points.map((p, i) => (
              <button
                key={p.at}
                className={i === index ? 'current' : i < index ? 'past' : ''}
                onClick={(e) => {
                  e.currentTarget.focus({ preventScroll: true })
                  go(i)
                }}
                onKeyDown={(e) => {
                  const next =
                    e.key === 'ArrowRight'
                      ? i + 1
                      : e.key === 'ArrowLeft'
                        ? i - 1
                        : e.key === 'Home'
                          ? 0
                          : e.key === 'End'
                            ? points.length - 1
                            : -1
                  if (next >= 0 && next < points.length) {
                    e.preventDefault()
                    go(next)
                    e.currentTarget.parentElement?.querySelectorAll('button')[next]?.focus()
                  }
                }}
                title={i + 1 + ' / ' + points.length + ' · ' + p.at}
                aria-label={'回放至 ' + p.at}
                aria-current={i === index ? 'step' : undefined}
              >
                <i />
              </button>
            ))
          ) : (
            <input
              type="range"
              aria-label="时间点"
              min={0}
              max={points.length - 1}
              value={index}
              onChange={(e) => go(Number(e.target.value))}
            />
          )}
        </div>
      </div>
      <div className="asof">
        <span>
          {current.type === 'expiry'
            ? '期限过后'
            : cutoff && current.at !== cutoff
              ? '最近披露'
              : '回放至'}
        </span>{' '}
        <time>{current.at}</time>
      </div>
      <label className="point-picker">
        <span>
          {index + 1}/{points.length}
        </span>
        <ChevronDown />
        <select aria-label="选择回放时点" value={index} onChange={(e) => go(Number(e.target.value))}>
          {points.map((p, i) => (
            <option key={p.at} value={i}>
              {i + 1} · {p.at}
              {p.type === 'expiry' ? ' · 到期' : ''}
            </option>
          ))}
        </select>
      </label>
      <div className="steps">
        <button
          className="icon outline"
          aria-label="上一条披露"
          title="上一条"
          onClick={() => go(index - 1)}
          disabled={index === 0}
        >
          <ChevronLeft />
        </button>
        <button
          className="icon outline"
          aria-label="下一条披露"
          title="下一条"
          onClick={() => go(index + 1)}
          disabled={index === points.length - 1}
        >
          <ChevronRight />
        </button>
      </div>
      {index !== points.length - 1 && (
        <button className="return" onClick={latest}>
          回到末条
        </button>
      )}
    </div>
  )
}
export type TimelinePosition = {
  story: string
  tab: string
  filter: string
  asc: boolean
  flat: boolean
  expanded: string[]
}
export function Timeline({
  position,
  startOrigins,
  rows,
  selected,
  select,
  points,
  index,
  jump,
  story,
  openAudit,
}: {
  position: RefObject<TimelinePosition | null>
  startOrigins: boolean
  rows: Evidence[]
  selected?: Evidence
  select: (r: Evidence) => void
  points: Step[]
  index: number
  jump: (id: string) => void
  story: Story
  openAudit?: () => void
}) {
  const [saved] = useState(() => (position.current?.story === story.id ? position.current : undefined))
  const [tab, setTab] = useState(saved?.tab ?? (startOrigins ? '来源追溯' : '证据时间线'))
  const [filter, setFilter] = useState(saved?.filter ?? '全部来源')
  const [asc, setAsc] = useState(saved?.asc ?? false)
  const [flat, showAll] = useState(saved?.flat ?? false)
  const [expanded, setExpanded] = useState<string[]>(saved?.expanded ?? [])
  useLayoutEffect(() => {
    position.current = { story: story.id, tab, filter, asc, flat, expanded }
  }, [position, story.id, tab, filter, asc, flat, expanded])
  const sorted = asc ? rows : rows.slice().reverse()
  const visible = sorted.filter(
    (r) =>
      filter === '全部来源' ||
      kindLabel(r) === filter ||
      (filter === '仅看原件' && r.grade === 'A') ||
      (filter === '本机线索' && r.local),
  )
  const folds = new Map(
    rootGroups(visible)
      .filter(
        (g) =>
          g.length > 1 && g.every((r) => !r.local && r.role === g[0].role && r.grade === g[0].grade),
      )
      .map((g) => [g[0].family, g]),
  )
  const pointsSoFar = points.slice(0, index + 1)
  const history = trackChanges(rows, pointsSoFar)
  const origin = rows.find((e) => !e.local || story.own)
  const groups = rootGroups(rows)
  const isFeed = tab === '证据时间线'
  const chronological = pointsSoFar
    .filter((s) => s.type === 'expiry')
    .map((step) => ({ id: 'expiry', published: step.at, step }))
  const merged = [
    ...visible.map((e) => ({ id: e.id, published: e.published, doc: e })),
    ...(filter === '全部来源' ? chronological : []),
  ].sort(
    (a, b) =>
      (asc ? 1 : -1) *
      (points.findIndex((p) => p.at === a.published) - points.findIndex((p) => p.at === b.published)),
  )
  // Only public, decision-bearing steps lead. Same-source reports stay together.
  const notes = visible.filter((r) => r.local)
  const material = visible.filter((r) => !r.local)
  const pivotal = material.filter((r) => !['context', 'trace'].includes(r.role))
  const previous = pivotal.length > 4 && story.id !== 'sanhua-order' ? pivotal.slice(1, -3) : []
  const core = pivotal.filter((r) => !previous.includes(r))
  const labels = [
    { name: '关键进展', list: core, expiry: true },
    { name: '更早的披露', list: previous },
    {
      name: story.id === 'lin-earnings' ? '后续问询与回复' : '首发追溯',
      list: material.filter((r) => r.role === 'trace'),
    },
    { name: '报道观点与推测', list: material.filter((r) => r.role === 'context') },
    { name: '本机线索', list: notes },
  ]
  const clusters = labels
    .map((group) => {
      const items = merged.filter((o) => ('step' in o ? !!group.expiry : group.list.includes(o.doc)))
      const nodes =
        new Set(group.list.map((r) => (folds.has(r.family) ? 'family:' + r.family : 'doc:' + r.id)))
          .size + items.filter((x) => 'step' in x).length
      return { ...group, items, nodes }
    })
    .filter((x) => x.items.length)
  const grouped = filter === '全部来源' && !flat && clusters.length > 0
  const renderItem = (o: (typeof merged)[number]) => {
    if ('step' in o)
      return (
        <div key={o.published} className="break-row">
          <div className="stamp">
            <b>{shortDate(o.published)}</b>
            <small>{o.published.slice(0, 4)}年</small>
          </div>
          <CalendarClock />
          <div>
            <strong>方案期限已过，等待结果公告</strong>
            <span>按已披露期限计算 · 无新公告</span>
          </div>
        </div>
      )
    const r = o.doc
    const same = folds.get(r.family) ?? []
    const group = same.length > 1
    const rep = same.find((x) => x.id === selected?.id) ?? same[0]
    const isOpen = expanded.includes(r.family)
    if (group && !isOpen && r.id !== rep?.id) return null
    const selectedRow = selected?.id === r.id
    const later = rows.some((x) => x.replaces === r.id)
    const skipYear =
      r.published.includes(' ') && rows.every((x) => x.published.slice(0, 4) === r.published.slice(0, 4))
    return (
      <div key={r.id} className={'dispatch ' + (selectedRow ? 'selected' : '')}>
        <button
          className="dispatch-body"
          data-testid={'row-' + r.id}
          aria-pressed={selectedRow}
          onClick={() => select(r)}
        >
          <span className="stamp" title={r.published}>
            <b>{shortDate(r.published)}</b>
            <small>{skipYear ? r.published.slice(11, 16) : r.published.slice(0, 4) + '年'}</small>
            {!skipYear && r.published.length > 10 && <small>{r.published.slice(11, 16)}</small>}
          </span>
          <span className="node">
            <i />
          </span>
          <span className="dispatch-info">
            <strong>{r.label}</strong>
            <span className="byline">
              <span className={'type-' + kindLabel(r)}>{kindLabel(r)}</span>
              <span>{r.source}</span>
              <span title={sources[r.grade].explain}>
                {r.local
                  ? r.checked
                    ? '个人核对'
                    : r.recordedOnly
                      ? '录入时间 · 披露待补'
                      : '待核'
                  : r.grade + ' · ' + sources[r.grade].label}
              </span>
              {later && <span className="replaced">旧版</span>}
              {group && !isOpen && <span className="blue-text">同源 {same.length}</span>}
            </span>
            <ChevronRight className="chev" />
          </span>
        </button>
        {group && r.id === rep?.id && (
          <button
            className="fold"
            aria-expanded={isOpen}
            onClick={() =>
              setExpanded(isOpen ? expanded.filter((f) => f !== r.family) : [...expanded, r.family])
            }
          >
            <CornerDownRight />
            {isOpen ? '收起同源报道' : '展开 ' + same.length + ' 篇同源报道'} <ChevronDown />
          </button>
        )}
      </div>
    )
  }
  return (
    <section className="timeline" aria-label="事件材料">
      <div className="toolbar">
        <div className="view-nav">
          {['证据时间线', '来源追溯', '结论变化'].map((label) => (
            <button
              className={tab === label ? 'active' : ''}
              key={label}
              onClick={() => setTab(label)}
              aria-pressed={tab === label}
            >
              {label}
            </button>
          ))}
        </div>
        {isFeed && rows.length > 0 && (
          <div className="filters">
            <button
              className="icon"
              title={asc ? '切换为最新在前' : '切换为最早在前'}
              aria-label={asc ? '最新在前' : '最早在前'}
              onClick={() => {
                showAll(true)
                setAsc((v) => !v)
              }}
            >
              <ArrowUpDown />
            </button>
            <div className="sel">
              <select aria-label="筛选材料" value={filter} onChange={(e) => setFilter(e.target.value)}>
                {['全部来源', '仅看原件', ...kinds, '本机线索'].map((f) => (
                  <option key={f}>{f}</option>
                ))}
              </select>
              <ChevronDown />
            </div>
          </div>
        )}
      </div>
      {isFeed ? (
        <div className="wire">
          {!merged.length && (
            <div className="empty">
              <SearchX />
              {rows.length === 0 ? (
                <p>
                  {story.own
                    ? '还没有能核对的材料。可从「AI 核对线索」补充原文。'
                    : '截至所问时点，档案内还没有可用的披露。'}
                </p>
              ) : (
                <>
                  <p>这个时点没有符合筛选条件的材料</p>
                  {filter !== '全部来源' && (
                    <button className="mini" onClick={() => setFilter('全部来源')}>
                      查看全部来源
                    </button>
                  )}
                </>
              )}
            </div>
          )}
          {merged.length > 0 && filter === '全部来源' && (
            <div className="key-head">
              <strong>{grouped ? clusters[0].name : '全部进展'}</strong>
              <span>
                {grouped
                  ? clusters[0].nodes + ' 个节点 · 含 ' + clusters[0].list.length + ' 份材料'
                  : visible.length + ' 份材料'}
              </span>
              {clusters.length > 1 && (
                <button
                  aria-expanded={flat}
                  onClick={() => {
                    showAll(!flat)
                    if (!flat) setExpanded([...folds.keys()])
                    else {
                      setExpanded([])
                      setAsc(false)
                    }
                  }}
                >
                  {flat ? <ChevronsUp /> : <ChevronsDown />}
                  {flat ? '只看关键' : '全部展开'}
                </button>
              )}
            </div>
          )}
          {grouped
            ? clusters.map((c, i) => {
                if (i === 0)
                  return (
                    <div className="milestones" key={c.name}>
                      {c.items.map(renderItem)}
                    </div>
                  )
                const open = c.list.some((r) => r.id === selected?.id)
                return (
                  <details key={c.name} className="wire-fold" open={open || undefined}>
                    <summary>
                      <ChevronRight />
                      <strong>{c.name}</strong>
                      <span>{c.list.length} 份</span>
                    </summary>
                    {c.items.map(renderItem)}
                  </details>
                )
              })
            : merged.map(renderItem)}
          {openAudit && (
            <button className="isolated" onClick={openAudit}>
              <AlertTriangle />有 1 篇报道的版本时间存疑，已隔离
              <ChevronRight />
            </button>
          )}
          <p className="wire-foot">
            按披露时间排列 · 北京时间 · {rows.length} 份材料，{groups.length} 组来源
            {rows.some((e) => e.recordedOnly) && '。披露待补的线索按本机录入时间排列。'}
          </p>
        </div>
      ) : tab === '来源追溯' ? (
        <div className="sourceView">
          <div className="originIntro">
            <h3>{story.id === 'sanhua-order' ? '首发仍待核实' : '本档案最早可见材料'}</h3>
            {origin && (
              <button className="mini" onClick={() => select(origin)}>
                {origin.source} · {shortAt(origin.published)}
                <ChevronRight />
              </button>
            )}
            {origin && story.id === 'sanhua-order' && (
              <p>
                {rows.some((x) => x.id === 'yi2')
                  ? '第一财经在后续报道中回溯到一篇 9 月 29 日的已删帖子。未取得原帖，不能认定首发。'
                  : '最早收录的报道也在转述消息。尚未取得发帖原件或订单。'}
              </p>
            )}
            {rows.some((x) => x.id === 'stcn') && (
              <p>证券时报还提到 9 月下旬的东财股吧帖子。两处线索无法排定先后。</p>
            )}
            {rows.some((x) => x.id === 'yi2') && (
              <button className="path" onClick={() => select(rows.find((x) => x.id === 'yi2')!)}>
                国内帖子
                <ArrowRight />
                海外转述
                <ArrowRight />
                境内回流
                <ArrowUpRight />
              </button>
            )}
            {origin && story.id === 'guoke-buyback' && (
              <p>2024-008 指向更早的 2024-006。本档案从可复核的董事会决议转述开始。</p>
            )}
          </div>
          <h3>
            {rows.length} 份材料，归为 {groups.length} 组
          </h3>
          <p className="quiet">
            同源转载合并计算。分组数不代表有多少证据支持这件事。
            {rows.some((e) => e.local) && '本机线索单列，未经公开核验。'}
          </p>
          {groups.map((group) => (
            <div className="root-group" key={group[0].family}>
              <strong>
                <Link2 />
                {group[0].origin || group[0].source + (group[0].number ? ' · ' + group[0].number : '')}
                <small>{group.length} 份</small>
              </strong>
              {group.map((e) => (
                <button key={e.id} onClick={() => select(e)}>
                  {e.source} · {e.label}
                  <ChevronRight />
                </button>
              ))}
            </div>
          ))}
          {openAudit && (
            <button className="isolated" onClick={openAudit}>
              <AlertTriangle />
              另有 1 篇版本不明的报道，查看原因
              <ChevronRight />
            </button>
          )}
        </div>
      ) : (
        <div className="changes">
          <p className="quiet">只列出判断或核心依据变化的时点。点击可回到当时。</p>
          {history.map(({ step, before, after }) => (
            <button
              className="change"
              key={step.at}
              onClick={() => jump(step.type === 'expiry' ? 'expiry-' + step.at : step.key)}
            >
              <time>{shortAt(step.at)}</time>
              <strong>
                {before && before.status !== after.status && (
                  <>
                    <span>{before.status}</span>
                    <ArrowRight />
                  </>
                )}
                {after.status}
                <ChevronRight />
              </strong>
              <p>{after.summary}</p>
            </button>
          ))}
        </div>
      )}
    </section>
  )
}

export function Comparisons({
  story,
  visible,
  decision,
  choose,
}: {
  story: Story
  visible: Evidence[]
  decision: Decision
  choose: (e: Evidence, quote: string) => void
}) {
  const pairs = pairsFor(story, visible)
  return (
    <div className="compare">
      <p className="quiet">
        <Info />
        只对照已回放到的材料。点击引文可查看其完整出处。
      </p>
      {pairs.map((p) => (
        <section key={p.title}>
          <h3>{p.title}</h3>
          <div className="pair">
            {[p.first, p.second].map((e, i) => (
              <div key={e.id}>
                <div>
                  <span>
                    {e.kind} · {e.source}
                  </span>
                  <OutLink caption="原文" item={e} quote={i === 0 ? p.left : p.right} />
                </div>
                <button
                  className="pair-quote"
                  onClick={() => choose(e, (i === 0 ? p.left : p.right) || e.quote)}
                >
                  “{(i === 0 ? p.left : p.right) || e.quote}”<ChevronRight />
                </button>
                <small>
                  {e.published} {e.id === 'lin3' ? '· 元' : e.id.startsWith('lin') ? '· 万元' : ''}
                </small>
              </div>
            ))}
          </div>
          <p>{p.analysis}</p>
        </section>
      ))}
      {!pairs.length && (
        <section>
          <h3>{decision.status}</h3>
          <p>{decision.reason}</p>
        </section>
      )}
    </div>
  )
}
