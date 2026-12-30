import { useMemo, useState, useEffect, type ReactNode } from 'react'
import { stories } from '../data/stories'
import { scopeNotice } from '../core/finance'
import { publicSnapshot } from '../core/temporal'
import { followupQuestions } from '../core/ask'
import { detailURL, publicAnchor } from '../core/pocket'
import { visibleKey, wall } from '../core/time'
import type { Evidence, Story } from '../core/types'
import {
  Dialogue,
  ProofFromChat,
  initialTurn,
  selectedSource,
  type Thread,
  type Turn,
  type Selection,
} from './Dialogue'
import { PocketCard, type CardRef } from './PocketCard'
import { Dialog } from './Shared'

interface Props {
  company: Story
  archive: Evidence[]
  limit: string
  time: string
  question?: string
  preview?: boolean
  onSubject?: (id: string, bound: string, answerAt: string, omit: boolean, followup: boolean) => void
  renderNews?: (open: () => void, count: number) => ReactNode
}
export default function PocketDialogue({
  company,
  archive,
  limit,
  time,
  question,
  preview,
  renderNews,
  onSubject,
}: Props) {
  const [first] = useState(() =>
    question ? initialTurn(question, company, limit, stories, archive) : undefined,
  )
  // An example can illustrate an earlier milestone without locking the host.
  // Explicit dates and a user's question about an earlier event do narrow it.
  function ceiling(turn: Turn | undefined, prior: string, example = false) {
    const answer = turn?.answer
    if (!answer) return prior
    if (answer.queryAt) return answer.queryAt
    if (example || !answer.at || !['answer', 'insufficient'].includes(answer.kind)) return prior
    const bound = prior || limit
    const lastStep = bound || publicAnchor(archive, wall(), answer.storyId)
    if (lastStep && visibleKey(answer.at) < visibleKey(lastStep)) return answer.at
    // A cross-company follow-up still refers to the news item's publication.
    // The host must not switch to an unrelated default article on return.
    return renderNews && answer.storyId !== company.id ? bound : prior
  }
  const [session, setSession] = useState<{ thread: Thread; active?: Turn; bound: string }>(() => ({
    thread: first ? { turns: [first], selected: selectedSource(first, 0) } : { turns: [] },
    active: first,
    bound: ceiling(first, '', preview),
  }))
  const { thread, active, bound } = session
  const [reading, read] = useState<Selection>()
  const [open, show] = useState(!question)
  const turns = thread.turns
  const last = active?.answer
  const subject = stories.find((s) => s.id === last?.storyId) ?? company
  const effective = bound || limit
  function save(next: Thread) {
    const turn = next.turns.at(-1)
    // New chat clears the transcript, never the security or its ceiling.
    if (!turn || turn === active) return setSession({ ...session, thread: next })
    const cutoff = ceiling(turn, bound)
    if (cutoff && cutoff !== bound) {
      const kept = next.turns.filter(
        (t) => t === turn || (t.answer.at && visibleKey(t.answer.at) <= visibleKey(cutoff)),
      )
      next = { turns: kept, selected: selectedSource(turn, kept.length - 1) }
    }
    setSession({ thread: next, active: turn, bound: cutoff })
  }
  useEffect(() => {
    if (!last) return
    onSubject?.(
      subject.id,
      bound,
      last.at,
      last.kind === 'blocked' || !!last.factsOnly,
      active !== first,
    )
  }, [onSubject, last, subject.id, bound, active, first])
  const next = useMemo(
    () => followupQuestions({ story: subject, stories, records: archive, turns, at: effective })[0],
    [subject, turns, archive, effective],
  )
  function enter(text?: string) {
    if (text) {
      const one = initialTurn(text, subject, effective, stories, archive, last)
      save({ turns: [...turns, one], selected: selectedSource(one, turns.length) })
    }
    show(true)
  }
  function visit(id: string, stamp: string, key?: string, ix?: number) {
    const url = detailURL(id, publicAnchor(archive, stamp, id), key, ix)
    if (url) window.open(url, '_blank', 'noopener,noreferrer')
  }
  if (!open) {
    if (!last || (renderNews && subject.id === company.id && (!bound || bound === limit)))
      return <>{renderNews?.(() => show(true), turns.length)}</>
    const claim = last
    const shownAt = claim.at || effective || time
    const refs: CardRef[] = []
    const allowed = publicSnapshot(archive, shownAt)
    for (const c of claim.citations) {
      const item = allowed.find(
        (r) =>
          r.id === c.id &&
          r.story === claim.storyId &&
          !r.local &&
          !r.quarantined &&
          (r.quote === c.quote || r.also?.includes(c.quote)),
      )
      if (!item) return <p role="alert">未能核对原件，已暂停展示这条回答。</p>
      refs.push({ item, quote: c.quote, label: c.label })
    }
    return (
      <PocketCard
        company={subject}
        time={shownAt}
        linkTime={publicAnchor(archive, shownAt, subject.id)}
        title={claim.title}
        summary={claim.detail + (claim.factsOnly ? ' ' + scopeNotice : '')}
        refs={refs}
        onChat={enter}
        resume={(!!turns.length && turns[0] !== first) || turns.length > 1}
        question={
          claim.kind === 'blocked' || turns.length !== 1 || turns[0] !== first ? undefined : next
        }
        caution={!refs.length}
      />
    )
  }
  return (
    <section className="embedded-chat">
      <Dialogue
        story={subject}
        stories={stories}
        records={archive}
        limit={effective}
        labelTime={effective || last?.at || time}
        thread={thread}
        setThread={save}
        open
        embed
        onOpen={() => show(true)}
        onClose={() => show(false)}
        viewProof={read}
        onTimeline={visit}
      />
      {reading && (
        <Dialog title="回答出处" onClose={() => read(undefined)} size="source-dialog">
          <ProofFromChat
            item={reading}
            records={archive}
            stories={stories}
            onSelect={(s) => {
              read(s)
              save({ ...thread, selected: s })
            }}
            onTimeline={visit}
            modal
          />
        </Dialog>
      )}
    </section>
  )
}
