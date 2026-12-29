import { useState } from 'react'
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
import { sources } from '../core/engine'
import { clockTime } from '../core/time'
import { OutLink, Grade, Marked } from './Shared'

export interface ReaderProps {
  item: Evidence
  story: Story
  visible: Evidence[]
  lead?: Evidence
  select: (e: Evidence) => void
  jump: (id: string) => void
  onDelete: (e: Evidence) => void
  onRelink: (e: Evidence) => void
  onCompare?: () => void
  modal?: boolean
}
export function Reader({
  item: e,
  story,
  visible,
  lead,
  select,
  jump,
  onDelete,
  onRelink,
  onCompare,
  modal,
}: ReaderProps) {
  const [check, setCheck] = useState(false)
  const related = story.links.filter((l) => visible.some((x) => x.id === l.basis))
  const same = visible.filter((x) => x.id !== e.id && e.family === x.family)
  const prior = visible.find((x) => x.id === e.replaces)
  const later = visible.find((x) => x.replaces === e.id)
  const basis = lead?.id === e.id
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
            : e.detail}{' '}
          {reason}
        </p>
        {prior && (
          <button className="mini" onClick={() => select(prior)}>
            <Undo2 />
            查看上一版
          </button>
        )}
        {later && (
          <button className="mini" onClick={() => select(later)}>
            <ArrowLeftRight />
            已被后续版本替代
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
            <button onClick={() => onRelink(e)}>
              <Link2 />
              调整归属
            </button>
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
    <div className="reader-content" data-testid="reader">
      <div className="reader-heading">
        <h2>
          <FileText />
          {modal ? '证据详情' : '原文核对'}
        </h2>
        <OutLink item={e} />
      </div>
      <dl className="metadata">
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
            {e.kind}
            <Grade item={e} />
          </dd>
        </div>
        {e.number && (
          <div>
            <dt>公告编号</dt>
            <dd>{e.number}</dd>
          </div>
        )}
        <div>
          <dt>{e.number ? '公告名称' : '原文标题'}</dt>
          <dd>{e.title}</dd>
        </div>
      </dl>
      <div className="quote" key={e.id}>
        <blockquote>
          <span aria-hidden>“</span>
          <Marked item={e} />
          <span aria-hidden>”</span>
        </blockquote>
        <div className="quote-controls">
          <div className="quote-location">{e.location}</div>
          {e.also && (
            <details className="more">
              <summary>
                <ChevronRight />
                同一来源的其他原句或字段
              </summary>
              {e.also.map((s) => (
                <p key={s}>{s}</p>
              ))}
            </details>
          )}
        </div>
      </div>
      {e.local && context}
      <div className="clocks">
        <dl>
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
            <dd>{e.published}</dd>
          </div>
          <div>
            <dt>数据抓取</dt>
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
      <section className="assets">
        <h3>关联标的</h3>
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
      {!e.local && context}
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
          回到这条材料披露时
        </button>
      )}
    </div>
  )
}
