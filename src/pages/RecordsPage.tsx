import { useState } from 'react'
import { ArrowRight, ClipboardList, Download, FilePenLine, Search, Trash2, X } from 'lucide-react'
import { clockTime } from '../core/time'
import type { Evidence, Ledger, Story } from '../core/types'
import { filterNames, personalRows, type RecordFilter } from '../core/records'
import { saveText } from '../core/export'
import { Dialog } from '../components/Shared'
import './records.css'

export function RecordsPage({
  ledger,
  stories,
  filter,
  query,
  onQuery,
  onFilter,
  onOpen,
  onAmend,
  onAdd,
  onClear,
}: {
  ledger: Ledger
  stories: Story[]
  filter: RecordFilter
  query: string
  onQuery: (q: string) => void
  onFilter: (f: RecordFilter) => void
  onOpen: (r: Evidence) => void
  onAmend: (r: Evidence) => void
  onAdd: () => void
  onClear: (expected: Ledger) => Promise<boolean>
}) {
  const [ask, setAsk] = useState<Ledger>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const { rows, counts } = personalRows(ledger.extras, stories, query, filter)
  const hasData = !!(ledger.follows.length || ledger.extras.length || ledger.stocks?.length)
  const filtering = query.length > 0 || filter !== 'all'
  const reset = () => {
    onQuery('')
    onFilter('all')
  }
  const close = () => {
    if (!busy) {
      setAsk(undefined)
      setError('')
    }
  }
  return (
    <div className="records-page">
      <div className="records-intro">
        <p>仅存本机。提问保留核对时点，不计入证据。</p>
        {hasData && (
          <button
            className="mini"
            onClick={() =>
              saveText('见微-个人记录.json', JSON.stringify(ledger, null, 2), 'application/json')
            }
          >
            <Download />
            导出个人记录
          </button>
        )}
      </div>
      {ledger.extras.length > 0 && (
        <div className="records-tools">
          <div role="group" aria-label="记录分类" className="records-filters">
            {(Object.keys(filterNames) as RecordFilter[]).map((k) => (
              <button key={k} aria-pressed={filter === k} onClick={() => onFilter(k)}>
                {filterNames[k]}
                <small>{counts[k]}</small>
              </button>
            ))}
          </div>
          <label className="records-search">
            <Search />
            <input
              value={query}
              aria-label="搜索本机记录"
              placeholder="搜索原话、公司或代码"
              type="text"
              maxLength={300}
              onChange={(e) => onQuery(e.target.value)}
            />
            {!!query && (
              <button aria-label="清空记录搜索" onClick={() => onQuery('')}>
                <X />
              </button>
            )}
          </label>
        </div>
      )}
      <span className="records-result" role="status">
        {rows.length} 条{filterNames[filter]}记录
      </span>
      {rows.length > 0 ? (
        <ul className="records-list">
          {rows.map(({ r, story, missing, question }) => (
            <li key={r.id}>
              <button className="records-item" onClick={() => onOpen(r)}>
                <span className="records-meta">
                  <b className={missing.length ? 'records-pending' : ''}>
                    {question
                      ? '我的提问'
                      : missing.length
                        ? '待补来源'
                        : r.checked
                          ? '本人已核对'
                          : '个人线索'}
                  </b>
                  {story.name} · {story.short}
                </span>
                <strong>{r.quote}</strong>
                <span className="records-stamp">
                  {r.askedAt
                    ? '核对时点 ' + r.askedAt
                    : missing.length
                      ? '待补 ' + missing.join('、')
                      : question
                        ? '提问未设核对时点'
                        : '披露于 ' + r.published}
                  <span>保存于 {clockTime(r.capturedAt)}</span>
                </span>
                <span className="records-link">
                  {r.askedAt ? '回到当时' : question ? '查看提问' : '查看线索'}
                  <ArrowRight />
                </span>
              </button>
              {missing.length > 0 && (
                <button className="records-amend mini" onClick={() => onAmend(r)}>
                  <FilePenLine />
                  补充来源
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <div className="records-empty">
          <ClipboardList aria-hidden="true" />
          <h2>
            {!ledger.extras.length
              ? '还没有保存的提问或线索'
              : query
                ? '没有匹配的记录'
                : filter === 'missing'
                  ? '没有待补来源的线索'
                  : '这个分类下还没有记录'}
          </h2>
          <p>
            {!ledger.extras.length
              ? '保存一次核对结果，之后就能从这里回到提问时点。'
              : '可以换个关键词，或查看全部记录。'}
          </p>
          <button className="secondary" onClick={filtering && ledger.extras.length ? reset : onAdd}>
            {filtering && ledger.extras.length ? '查看全部记录' : '核对一条线索'}
          </button>
        </div>
      )}
      {hasData && (
        <div className="records-foot">
          <span>
            关注 {ledger.follows.length} 个事件　·　共 {ledger.extras.length} 条个人记录
            {ledger.stocks?.length ? '　·　本机自选 ' + ledger.stocks.length + ' 只' : ''}
          </span>
          <button
            className="mini danger"
            onClick={() => {
              setError('')
              setAsk(ledger)
            }}
          >
            <Trash2 />
            清空记录
          </button>
        </div>
      )}
      {ask && (
        <Dialog title="清空本机记录？" onClose={close}>
          <p>
            将移除 {ask.extras.length} 条个人记录、{ask.own.length} 个自建事件、{ask.follows.length}{' '}
            个关注及阅读位置、{ask.stocks?.length ?? 0}{' '}
            个本机自选代码。公开档案不受影响。清空后无法撤销。
          </p>
          {error && <p role="alert">{error}</p>}
          <div className="records-confirm">
            <button className="secondary" disabled={busy} onClick={close}>
              取消
            </button>
            <button
              className="secondary danger"
              disabled={busy || !!error}
              onClick={async () => {
                setBusy(true)
                try {
                  if (await onClear(ask)) {
                    setAsk(undefined)
                    reset()
                  } else setError('没有清空，请先返回列表检查记录和存储权限。')
                } finally {
                  setBusy(false)
                }
              }}
            >
              确认清空线索和关注
            </button>
          </div>
        </Dialog>
      )}
    </div>
  )
}
