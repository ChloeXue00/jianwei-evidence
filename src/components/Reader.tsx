import { useLayoutEffect, useRef, useState } from 'react'
import {
  FileText,
  ChevronRight,
  Info,
  ArrowLeftRight,
  Link2,
  ChevronDown,
  Trash2,
  Clock3,
  Undo2,
} from 'lucide-react'
import type { Evidence, Story } from '../core/types'
import { sources, kindLabel } from '../core/engine'
import { pageFor } from '../core/data'
import { clockTime } from '../core/time'
import { StockLink } from './Stock'
import { OutLink, Grade, Marked } from './Shared'

export interface ReaderProps {
  item: Evidence
  at: string
  status: string
  conflict?: Evidence
  story: Story
  visible: Evidence[]
  lead?: Evidence
  select: (e: Evidence) => void
  jump: (id: string) => void
  onDelete: (e: Evidence) => void
  onRelink: (e: Evidence) => void
  onAmend: (e: Evidence) => void
  onCompare?: () => void
  modal?: boolean
  reference?: string
}
export function Reader({
  item: e,
  at,
  status,
  conflict,
  story,
  visible,
  lead,
  select,
  jump,
  onDelete,
  onRelink,
  onAmend,
  onCompare,
  modal,
  reference,
}: ReaderProps) {
  const page = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (modal) page.current?.closest('.dialog-body')?.scrollTo({ top: 0 })
  }, [modal, e.id, reference])
  const [check, setCheck] = useState(false)
  const related = story.links.filter((l) => visible.some((x) => x.id === l.basis))
  const same = visible.filter((x) => x.id !== e.id && e.family === x.family)
  const prior = visible.find((x) => x.id === e.replaces)
  const later = visible.find((x) => x.replaces === e.id)
  const basis = lead?.id === e.id || conflict?.id === e.id
  const old = e.role === 'forecast' ? '旧版预告' : '旧版材料'
  const newerName = later?.role === 'final' ? '正式年报' : later?.local ? '更正记录' : '修正公告'
  const version =
    e.kind === '提问'
      ? '我的提问'
      : later
        ? old
        : e.quarantined
          ? '时间存疑'
          : e.local && !e.checked
            ? '待核线索'
            : basis
              ? conflict
                ? '冲突依据'
                : '当时依据'
              : '相关材料'
  // Both fields are from the same original document. Reading a payment
  // question should show the unpaid amount without opening a second panel.
  const requested =
    reference && (reference === e.quote || e.also?.includes(reference)) ? reference : undefined
  const priority =
    requested ??
    (e.id === 'se4'
      ? e.also?.find((q) => q.includes('第二笔转让价款'))
      : e.id === 'se5'
        ? e.also?.find((q) => q.includes('尚需'))
        : e.role === 'update' && status.startsWith('已到期')
          ? e.also?.find((q) => q.includes('实施期限'))
          : undefined)
  const selectedPage = pageFor(e, priority)
  const cited =
    priority && priority !== e.quote
      ? {
          ...e,
          quote: priority,
          mark:
            [
              '6.85亿美元',
              '递延所得税资产',
              '57.5亿元',
              '34.50亿元',
              '12个月内',
              '不属实',
              '交割日',
              '股权转让款',
              '未接受',
              '已删除',
            ].find((token) => priority.includes(token)) ?? priority.slice(0, 22),
        }
      : e
  const otherQuotes = requested
    ? [e.quote, ...(e.also ?? [])].filter((q) => q !== requested)
    : priority
      ? [...(e.id === 'se4' ? [] : [e.quote]), ...(e.also ?? []).filter((q) => q !== priority)]
      : e.also
  const reason =
    !basis && lead && e.grade !== 'A' && !e.local && !e.quarantined ? '不替代当前依据。' : ''
  const context = (
    <>
      <div className="interpret">
        {basis ? (
          <strong className="blue-text">当前依据</strong>
        ) : (
          <strong>{e.quarantined ? '时间存疑' : e.local ? '个人记录' : '解读边界'}</strong>
        )}
        <p>
          {basis && !e.local && e.role === 'deny'
            ? '否认范围限于本次传言，不能推断公司没有机器人业务。'
            : e.role === 'reported-deny' && !visible.some((r) => r.role === 'deny')
              ? '这份材料是媒体转述，当前时点尚未收录澄清公告原件。'
              : e.detail}{' '}
          {reason}
        </p>
        {prior && (
          <button className="mini" onClick={() => select(prior)}>
            <Undo2 />
            查看上一版
          </button>
        )}
        {onCompare && (
          <button className="mini" onClick={onCompare}>
            <ArrowLeftRight />
            对照说法
          </button>
        )}
        {e.local && (
          <div className="note-actions">
            {!e.checked && e.kind !== '提问' && (
              <button onClick={() => onAmend(e)}>
                <FileText />
                补充来源
              </button>
            )}
            {e.kind !== '提问' && (
              <button onClick={() => onRelink(e)}>
                <Link2 />
                调整归属
              </button>
            )}
            {check ? (
              <>
                <button className="danger" onClick={() => onDelete(e)}>
                  确认删除
                </button>
                <button onClick={() => setCheck(false)}>取消</button>
              </>
            ) : (
              <button className="danger" onClick={() => setCheck(true)}>
                <Trash2 />
                删除
              </button>
            )}
          </div>
        )}
      </div>
      {same.length > 0 && (
        <details className="same">
          <summary>
            <Link2 />
            同源材料 {same.length + 1} 份，合计 1 条依据
            <ChevronDown />
          </summary>
          {same.map((r) => (
            <button key={r.id} onClick={() => select(r)}>
              {r.source} · {r.published}
              <ChevronRight />
            </button>
          ))}
        </details>
      )}
    </>
  )
  return (
    <div ref={page} className="reader-content" data-testid="reader">
      <div className="reader-heading">
        <h2>
          <FileText />
          {e.kind === '提问' ? '本机提问' : modal ? '证据详情' : '原文核对'}
        </h2>
        {e.kind !== '提问' && <OutLink item={e} quote={cited.quote} />}
      </div>
      {((modal && !reference) || later || !basis || e.role === 'forecast' || e.local || conflict) && (
        <div className={'read-context' + (later || conflict ? ' read-caution' : '')}>
          <div>
            {e.askedAt ? '提问时点' : '截至'} {at} <strong>{version}</strong>
          </div>
          {later ? (
            <div>
              <span>
                {later.published.slice(0, 10)} 已
                {later.role === 'final' ? '披露年报' : later.local ? '更正' : '修正'}
              </span>
              <button className="mini" onClick={() => select(later)}>
                查看{newerName}
                <ChevronRight />
              </button>
            </div>
          ) : (
            <div>
              <span>
                {status}
                {e.role === 'forecast' ? ' · 未经审计' : ''}
              </span>
              {lead && !basis && (
                <button className="mini" onClick={() => select(lead)}>
                  {e.kind === '提问' ? '查看当时依据' : '查看结论依据'}
                  <ChevronRight />
                </button>
              )}
              {conflict && lead && basis && (
                <button className="mini" onClick={() => select(e.id === lead.id ? conflict : lead)}>
                  查看另一份依据
                  <ChevronRight />
                </button>
              )}
            </div>
          )}
        </div>
      )}
      {e.kind !== '提问' && (
        <dl className="metadata">
          <div className="source-headline">
            <dt>{e.number ? '公告名称' : '原文标题'}</dt>
            <dd>{e.title}</dd>
          </div>
          <div>
            <dt>{e.grade === 'A' ? '发布主体' : '材料来源'}</dt>
            <dd>
              {e.source}
              {e.channel && <span className="channel"> · {e.channel}</span>}
            </dd>
          </div>
          <div>
            <dt>材料性质</dt>
            <dd>
              {kindLabel(e)}
              <Grade item={e} />
            </dd>
          </div>
          {e.number && (
            <div>
              <dt>公告编号</dt>
              <dd>{e.number}</dd>
            </div>
          )}
        </dl>
      )}
      {e.kind === '提问' && e.title !== '待查问题' && <p className="note-topic">核对主题 · {e.title}</p>}
      <div className="quote" key={e.id}>
        <blockquote>
          <span aria-hidden>“</span>
          {e.kind === '提问' ? e.quote : <Marked item={cited} />}
          <span aria-hidden>”</span>
        </blockquote>
        {!requested && e.id === 'se4' && priority && <p className="same-filing">{e.quote}</p>}
        <div className="quote-controls">
          <div className="quote-location">
            {e.kind === '提问'
              ? '个人提问 · 不计入材料和来源'
              : selectedPage && selectedPage !== e.page
                ? '第 ' + selectedPage + ' 页 · 同一公告补充原文'
                : e.location}
          </div>
          {!!otherQuotes?.length && (
            <details className="more">
              <summary>
                <ChevronRight />
                同一来源的其他原句或字段
              </summary>
              {otherQuotes.map((s) => (
                <p key={s}>
                  {s}
                  {pageFor(e, s) !== e.page && (
                    <>
                      {' '}
                      <OutLink item={e} quote={s} caption={'第 ' + pageFor(e, s) + ' 页'} />
                    </>
                  )}
                </p>
              ))}
            </details>
          )}
        </div>
      </div>
      {context}
      {e.number === '2025-093' && story.id === 'sanhua-order' && !e.local && (
        <a
          className="mini backup-source"
          href="https://notice.10jqka.com.cn/api/pdf/ea6b9e5c19439d97.pdf#page=1"
          referrerPolicy="no-referrer"
          rel="noopener noreferrer"
          target="_blank"
        >
          同花顺公告原件 · 第 1 页 <ChevronRight />
        </a>
      )}
      {e.kind === '提问' ? (
        <p className="quiet note-time">本机保存于 {clockTime(e.capturedAt)}。按提问时点核对公开材料。</p>
      ) : (
        <>
          <details className="reader-fold" open={e.local || undefined}>
            <summary>
              <ChevronRight />
              时间口径{' '}
              <span>
                {e.recordedOnly
                  ? '披露时间待补'
                  : e.quarantined
                    ? '页面标时 ' + e.published
                    : '披露 ' + e.published}
              </span>
            </summary>
            <div className="clocks">
              <dl>
                {e.validThrough && (
                  <div>
                    <dt>有效至</dt>
                    <dd>{e.validThrough}</dd>
                  </div>
                )}
                <div>
                  <dt>
                    {e.role === 'deny' && !e.local
                      ? '公告落款'
                      : e.occurred?.includes('年度')
                        ? '报告期间'
                        : '事件发生'}
                  </dt>
                  <dd>{e.occurred || '未核实'}</dd>
                </div>
                <div>
                  <dt>{e.quarantined ? '页面标时' : '对外披露'}</dt>
                  <dd>{e.recordedOnly ? '待补' : e.published}</dd>
                </div>
                <div>
                  <dt>{e.local ? '本机录入' : '数据抓取'}</dt>
                  <dd>{clockTime(e.capturedAt)}</dd>
                </div>
                <div>
                  <dt>记录更新</dt>
                  <dd>{clockTime(e.updatedAt)}</dd>
                </div>
              </dl>
              <div className="clock-note">
                <Info />
                {e.timeNote || '均为北京时间。抓取和整理时间不参与历史披露排序。'}
              </div>
            </div>
          </details>
          <details className="reader-fold related">
            <summary>
              <ChevronRight />
              关联标的<span>{related.length ? related.length + ' 个' : '尚待核对'}</span>
            </summary>
            <section className="assets">
              {related.map((l) => {
                const basis = visible.find((r) => r.id === l.basis)!
                return (
                  <details key={l.name + l.code}>
                    <summary>
                      <strong>{l.name}</strong>
                      <span>{l.code || l.role}</span>
                      <ChevronRight />
                    </summary>
                    <p>
                      {l.code ? l.role + '。' : ''}
                      {l.detail}
                    </p>
                    {!!l.code && <StockLink name={l.name} code={l.code} className="mini asset-trend" />}
                    <button className="mini" onClick={() => select(basis)}>
                      核对关系出处
                      <ChevronRight />
                    </button>
                  </details>
                )
              })}
              {!related.length && (
                <p className="quiet">
                  {story.own
                    ? story.name + ' ' + story.code + ' · 本机手动指定，关联待核。'
                    : '此时点缺少关联材料。'}
                </p>
              )}
            </section>
          </details>
          <details className="footnote">
            <summary>
              证据等级与文件记录 <ChevronDown />
            </summary>
            <p>{sources[e.grade].explain}</p>
            <p>
              抓取 {clockTime(e.capturedAt)} · 更新 {clockTime(e.updatedAt)}，北京时间。
            </p>
            {e.sha256 && (
              <>
                <p>本次抓取文件的 SHA-256 指纹。动态网页的内容可能随访问变化。</p>
                <code>{e.sha256}</code>
              </>
            )}
            <p>
              原始链接由发布方维护。若外站暂时无法打开，可按公告编号或原文标题检索，当前摘录仅代表抓取时的版本。
            </p>
          </details>
          {!e.quarantined && (
            <button className="mini time-jump" onClick={() => jump(e.id)}>
              <Clock3 />
              {e.recordedOnly ? '回到这条线索录入时' : '回到这条材料披露时'}
            </button>
          )}
        </>
      )}
    </div>
  )
}
