import { useState, useRef, useLayoutEffect, useMemo, useEffect, type ReactNode } from 'react'
import {
  ArrowUp,
  ArrowUpRight,
  ArrowLeft,
  BookOpenText,
  FileSearch,
  ChevronRight,
  CornerDownRight,
  MessagesSquare,
  MessageCircleQuestion,
  RotateCcw,
  Sparkles,
  X,
  CircleHelp,
} from 'lucide-react'
import { scopeNotice } from '../core/finance'
import { ask, objectiveQuery, followupQuestions, type Answer, type AskCitation } from '../core/ask'
import type { Story, Evidence } from '../core/types'
import { StockLink } from './Stock'
import { parseWall, visibleKey } from '../core/time'
import { publicSnapshot, storyAt } from '../core/temporal'
import { decide } from '../core/engine'
import { pageFor } from '../core/data'
import { Reader } from './Reader'
import { Dialog } from './Shared'
import { ExcerptReview } from './ExcerptReview'

export interface Turn {
  text: string
  answer: Answer
}
export interface Selection {
  turn: number
  which: number
  answer: Answer
  ref: AskCitation
}
export interface Thread {
  turns: Turn[]
  selected?: Selection
  expanded?: number
}
const emptyThread: Thread = { turns: [] }
type DialogueProps = {
  story: Story
  stories: Story[]
  records: Evidence[]
  limit: string
  labelTime: string
  thread?: Thread
  setThread: (t: Thread) => void
  open: boolean
  onOpen: () => void
  onClose: () => void
  viewProof: (s: Selection) => void
  onTimeline: (id: string, time: string, key?: string, ix?: number) => void
  onNote?: (turn: Turn) => void
  children?: ReactNode
  embed?: boolean
  initialDraft?: string
}
export const initialTurn = (
  text: string,
  story: Story,
  at: string,
  stories: Story[],
  records: Evidence[],
  previous?: Answer,
): Turn => {
  const answer = ask({ text, story, at, stories, records, previous })
  const visible = answer.factsOnly ? objectiveQuery(text) : text
  return { text: answer.kind === 'blocked' || !visible ? '此条输入未用于核对' : visible, answer }
}
export const selectedSource = (turn: Turn, idx: number, which = 0): Selection | undefined => {
  const ref = turn.answer.citations[which]
  return ref ? { answer: turn.answer, ref, turn: idx, which } : undefined
}

export function ProofFromChat({
  item,
  stories,
  records,
  onSelect,
  onTimeline,
  modal = false,
}: {
  item: Selection
  stories: Story[]
  records: Evidence[]
  onSelect: (s: Selection) => void
  onTimeline: (id: string, time: string, key?: string, ix?: number) => void
  modal?: boolean
}) {
  const { answer, ref, which } = item
  const subject = stories.find((s) => s.id === answer.storyId)
  const sourceRows = records.filter((x) => !x.local && !x.quarantined && x.story === answer.storyId)
  const pool = parseWall(answer.at) ? publicSnapshot(sourceRows, answer.at) : []
  const e = pool.find((r) => r.id === ref.id && (r.quote === ref.quote || r.also?.includes(ref.quote)))
  if (!subject || !e)
    return (
      <p role="alert" className="empty">
        未能核对原句或披露时间，已停止展示。
      </p>
    )
  const decision = decide(pool, answer.at)
  return (
    <div className="chat-source" key={item.turn + '-' + which + '-' + ref.id}>
      <div className="proof-caption">
        <span>{which >= 0 ? '出处 ' + (which + 1) : '相关材料'}</span>
        {ref.label}
        <small>截至 {answer.at}</small>
      </div>
      <Reader
        item={e}
        story={storyAt(subject, pool)}
        status={decision.status}
        at={answer.at}
        visible={pool}
        modal={modal}
        lead={decision.lead}
        reference={ref.quote}
        select={(r) => {
          const n = answer.citations.findIndex((c) => c.id === r.id)
          onSelect({
            ...item,
            which: n,
            ref:
              n >= 0
                ? answer.citations[n]
                : {
                    id: r.id,
                    source: r.source,
                    label: r.label,
                    quote: r.quote,
                    published: r.published,
                    page: pageFor(r),
                  },
          })
        }}
        jump={(id) => {
          const item = pool.find((row) => row.id === id)
          if (item)
            onTimeline(
              subject.id,
              item.published,
              item.id,
              item.id === ref.id ? [item.quote, ...(item.also ?? [])].indexOf(ref.quote) : undefined,
            )
        }}
        onDelete={async () => {}}
        onAmend={() => {}}
        onRelink={() => {}}
      />
    </div>
  )
}

export function Dialogue({
  story,
  stories,
  records,
  limit,
  labelTime,
  thread = emptyThread,
  setThread,
  open,
  onOpen,
  onClose,
  viewProof,
  onTimeline,
  onNote,
  children,
  embed,
  initialDraft = '',
}: DialogueProps) {
  const [draft, type] = useState(initialDraft),
    [help, explain] = useState(false),
    [warning, warn] = useState('')
  const compare = thread.expanded ?? -1
  const input = useRef<HTMLInputElement>(null),
    scroller = useRef<HTMLDivElement>(null),
    last = useRef<HTMLDivElement>(null)
  const { turns, selected } = thread
  const current = turns.at(-1)
  const valid = turns.findLast(
    (t) => t.answer.kind === 'answer' || t.answer.kind === 'insufficient',
  )?.answer
  const context = stories.find((s) => s.id === valid?.storyId) ?? story
  const point = valid?.at || limit || labelTime
  const questions = useMemo(
    () => followupQuestions({ story: context, stories, records, at: limit, turns }),
    [context, stories, records, limit, turns],
  )
  const scrollToAnswer = () => {
    const s = scroller.current
    if (s && last.current) {
      const top = last.current.getBoundingClientRect().top - s.getBoundingClientRect().top + s.scrollTop
      const response = last.current.querySelector('.answer-line')
      const offset = response
        ? response.getBoundingClientRect().top - last.current.getBoundingClientRect().top
        : 0
      s.scrollTop = Math.max(0, offset > s.clientHeight * 0.45 ? top + offset - 24 : top - 10)
    }
  }
  useLayoutEffect(() => {
    if (open) scrollToAnswer()
  }, [open, turns.length])
  useEffect(() => {
    if (embed) return
    const resize = () => {
      if (!window.visualViewport) return
      if (document.activeElement !== input.current || window.innerWidth > 800) {
        document.documentElement.style.removeProperty('--keyboard-height')
        return
      }
      const v = window.visualViewport
      document.documentElement.style.setProperty(
        '--keyboard-height',
        Math.max(0, window.innerHeight - v.height - v.offsetTop) + 'px',
      )
    }
    window.visualViewport?.addEventListener('resize', resize)
    window.visualViewport?.addEventListener('scroll', resize)
    const el = input.current
    el?.addEventListener('focus', resize)
    el?.addEventListener('blur', resize)
    return () => {
      window.visualViewport?.removeEventListener('resize', resize)
      window.visualViewport?.removeEventListener('scroll', resize)
      el?.removeEventListener('focus', resize)
      el?.removeEventListener('blur', resize)
      document.documentElement.style.removeProperty('--keyboard-height')
    }
  }, [embed])
  function send(raw: string, typed = false) {
    const q = raw.trim()
    if (!q) {
      warn('请输入要核对的问题或消息。')
      return
    }
    if (q.length > 1000) {
      warn('请缩短到 1,000 字以内，再核对原话。')
      return
    }
    const recent = current?.answer
    const previous = recent?.kind === 'clarify' || recent?.kind === 'later' ? recent : valid
    // The collapsed composer belongs to the visible event. Resume keeps
    // the other issuer and its time only after an explicit return to chat.
    const reset = !open && (context.id!==story.id || !!previous?.queryAt)
    const one = initialTurn(q, reset ? story : context, limit, stories, records, reset ? undefined : previous)
    setThread({ turns: [...turns, one], selected: selectedSource(one, turns.length) })
    if (typed) type('')
    input.current?.blur()
    warn('')
    onOpen()
  }
  const evidence = (t: Turn, i: number, which: number) => {
    const ref = selectedSource(t, i, which)
    if (ref) {
      setThread({ ...thread, selected: ref })
      viewProof(ref)
    }
  }
  const next =
    questions.length > 0 ? (
      <div className="next-prompts" aria-label="继续追问">
        <b>
          <CornerDownRight />
          继续追问
        </b>
        {questions.map((q) => (
          <button key={q} onClick={() => send(q)}>
            {q}
            <ChevronRight />
          </button>
        ))}
      </div>
    ) : null
  const start = (
    <div className="opening-questions" aria-label="可以这样问">
      <MessageCircleQuestion aria-hidden />
      {questions.slice(0, 3).map((q) => (
        <button key={q} onClick={() => send(q)}>
          {q}
        </button>
      ))}
    </div>
  )
  return (
    <>
      {children && (
        <div className="workspace-stack" hidden={open}>
          {children}
        </div>
      )}
      {open && (
        <section aria-label="事件问答" className="dialogue">
          <div className="dialogue-nav">
            <button className="back-chat" onClick={onClose}>
              <ArrowLeft />
              {embed ? '返回' : '返回证据'}
            </button>
            <strong>事件问答</strong>
            <div className="right-tools">
              <button className="icon" aria-label="问答范围与引用规则" onClick={() => explain(true)}>
                <CircleHelp />
              </button>
              {!!turns.length && (
                <button
                  className="new-chat"
                  onClick={() => {
                    setThread({ turns: [] })
                    type('')
                    warn('')
                  }}
                >
                  <RotateCcw />
                  新对话
                </button>
              )}
            </div>
          </div>
          <div className="dialogue-context">
            <StockLink name={context.name} code={context.code} className="dialogue-stock" />
            <span>
              {context.own
                ? '本机事件'
                : limit || (valid?.at && valid.at !== labelTime)
                  ? '按时点回看'
                  : '历史档案'}
              {point ? ' · ' + point : ''}
            </span>
          </div>
          <div className="messages" ref={scroller} tabIndex={0} aria-label="本次对话">
            {!turns.length && (
              <div className="start-chat">
                <h2>想核对哪条消息？</h2>
                <p>可粘贴原话，或点一个问题。只使用已收录且当时可见的材料。</p>
                {questions.length > 0 && (
                  <div className="next-prompts">
                    {questions.map((q) => (
                      <button key={q} onClick={() => send(q)}>
                        {q}
                        <ChevronRight />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
            {turns.map((t, i) => {
              const a = t.answer,
                newest = i === turns.length - 1
              const issuer = stories.find((s) => s.id === a.storyId)
              const bound = a.kind === 'answer' || a.kind === 'insufficient' || a.citations.length > 0
              const money = a.intent === 'amount' && a.citations[0]?.label === '传闻金额'
              const marker = (n: number) => (
                <button
                  aria-label={'查看出处 ' + (n + 1)}
                  className="inline-ref"
                  onClick={() => evidence(t, i, n)}
                >
                  [{n + 1}]
                </button>
              )
              return (
                <div key={i} className="exchange" data-testid="turn" ref={newest ? last : undefined}>
                  <div className="asked">{t.text}</div>
                  <div className="answer-line" data-kind={a.kind}>
                    {bound && (i > 0 || issuer?.id !== context.id || a.at !== point) && (
                      <div className="answer-by">
                        {issuer?.name} · 截至 {a.at}
                        {a.at?.length === 10 ? ' 日末' : ''}
                      </div>
                    )}
                    <h3>
                      {a.title}
                      {money && marker(0)}
                    </h3>
                    <p>
                      {money && a.citations[1] ? (
                        <>
                          {a.detail.slice(0, -4)}
                          <span className="keep-ref">
                            {a.detail.slice(-4)}
                            {marker(1)}
                          </span>
                        </>
                      ) : (
                        a.detail
                      )}
                    </p>
                    {a.factsOnly && <div className="answer-by">{scopeNotice}</div>}
                    {a.citations.length > 0 && (
                      <div className="source-list" aria-label="回答出处">
                        {a.citations.map((c, n) => (
                          <button
                            key={n}
                            className="answer-source"
                            aria-pressed={selected?.turn === i && selected?.which === n}
                            onClick={() => evidence(t, i, n)}
                          >
                            <span className="reference-number">{n + 1}</span>
                            <span>
                              {c.source} · {c.label}
                              {a.citations.some(
                                (other, j) =>
                                  j !== n &&
                                  other.source === c.source &&
                                  c.id !== other.id &&
                                  other.label === c.label,
                              )
                                ? ' ' + (records.find((r) => r.id === c.id)?.number ?? c.published)
                                : ''}
                            </span>
                            <small>{c.page ? '第 ' + c.page + ' 页' : c.published}</small>
                            <ChevronRight />
                          </button>
                        ))}
                      </div>
                    )}
                    {!a.citations.length && a.kind !== 'blocked' && (
                      <small className="answer-scope">
                        范围仅含三花智控、赛力斯、林州重机和国科微的已收录事件，未检索实时全网。
                      </small>
                    )}
                    {newest && next}
                    <div className="answer-links">
                      {issuer && !!a.citations.length && (
                        <button
                          aria-expanded={compare === i}
                          onClick={() =>
                            setThread({ ...thread, expanded: compare === i ? undefined : i })
                          }
                        >
                          <BookOpenText />
                          {compare === i ? '收起依据' : '如何得出'}
                        </button>
                      )}
                      {bound && a.citations.length > 0 && (
                        <button onClick={() => onTimeline(a.storyId, a.at, a.citations[0].id)}>
                          <FileSearch />
                          看回答时点
                        </button>
                      )}
                      {a.kind === 'later' && a.requestedAt && (
                        <button onClick={() => onTimeline(a.storyId, a.requestedAt!)}>
                          <ArrowUpRight />
                          切换到 {a.requestedAt}
                        </button>
                      )}
                      {onNote && bound && !!a.at && <button onClick={() => onNote(t)}>保存提问</button>}
                      {bound && (
                        <span>{a.proof ? a.proof.documents + ' 份材料' : '本地核对'} · 仅查档案</span>
                      )}
                    </div>
                    {compare === i && issuer && !!a.citations.length && (
                      <ExcerptReview
                        company={issuer}
                        onTimeline={onTimeline}
                        embed={embed}
                        records={records}
                        turn={t}
                        index={i}
                        open={(s) => {
                          setThread({ ...thread, selected: s })
                          viewProof(s)
                        }}
                      />
                    )}
                  </div>
                  {newest && !next && bound && (
                    <div className="prompt-end">
                      当前材料的相关问题已看完。可输入新问题或返回证据查看原文。
                    </div>
                  )}
                </div>
              )
            })}
          </div>
          <span className="a11y-talk" role="status" aria-live="polite">
            {current?.answer.title} {current?.answer.detail}
          </span>
        </section>
      )}
      <div className="dialogue-dock">
        {!open &&
          (turns.length ? (
            <button className="resume-talk" onClick={onOpen}>
              <MessagesSquare />
              继续对话 · {context.id!==story.id ? context.name + ' · ' : ''}{turns.length} 轮 <span>{current?.text}</span>
              <ChevronRight />
            </button>
          ) : (
            questions.length > 0 && start
          ))}
        {warning && (
          <div className="chat-warning" role="alert">
            {warning}
            <button aria-label="关闭提示" onClick={() => warn('')}>
              <X />
            </button>
          </div>
        )}
        <form
          className="composer"
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229))
              e.preventDefault()
          }}
          onSubmit={(e) => {
            e.preventDefault()
            send(draft, true)
          }}
        >
          <Sparkles aria-hidden />
          <input
            value={draft}
            ref={input}
            onChange={(e) => {
              type(e.target.value)
              warn('')
            }}
            enterKeyHint="send"
            autoComplete="off"
            aria-label="问事件或粘贴消息"
            placeholder={
              open
                ? '继续追问，或粘贴消息'
                : limit
                  ? '按当前时点提问，或粘贴原话'
                  : '问' + story.name + '，或粘贴一条消息'
            }
          />
          <button type="submit" title="发送" aria-label="发送问题" disabled={!draft.trim()}>
            <ArrowUp />
          </button>
        </form>
      </div>
      {help && (
        <Dialog title="回答使用了哪些材料" onClose={() => explain(false)}>
          <div className="guide">
            <p>
              在本机识别问题、匹配事件，从已收录资料里找支持判断的原句。已隔离的材料、其他用户的说法和本机线索不会变成公开证据。
            </p>
            <p>
              对话沿用当前回放上限。只有日期的公告按北京时间日末计入。点击出处查看原文，点「回到当时」还原事件。
            </p>
            <p>
              「如何得出」按这条回答的披露上限核对原文摘录。只在有明确出处时合并转述，文字相似不能证明事实。默认使用检索与规则解释，不预测股价。
            </p>
            <p>本轮问答只在当前页面内存中保留。刷新会清除未保存的对话。公开分享不带输入内容和自选股。</p>
          </div>
        </Dialog>
      )}
    </>
  )
}

export const withinBound = (s: Selection | undefined, limit: string) =>
  !!s && parseWall(s.answer.at) && (!limit || visibleKey(s.answer.at) <= visibleKey(limit))
