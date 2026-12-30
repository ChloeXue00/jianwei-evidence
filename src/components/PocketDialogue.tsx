import { useMemo, useState, useEffect, type ReactNode } from 'react'
import { stories } from '../data/stories'
import { scopeNotice } from '../core/finance'
import { publicSnapshot } from '../core/temporal'
import { followupQuestions } from '../core/ask'
import { detailURL } from '../core/pocket'
import type { Evidence, Story } from '../core/types'
import {
  Dialogue,
  ProofFromChat,
  initialTurn,
  selectedSource,
  type Thread,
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
  onSubject?: (id: string, at: string) => void
  renderNews?: (open: () => void, count: number) => ReactNode
}
export default function PocketDialogue({
  company,
  archive,
  limit,
  time,
  question,
  renderNews,
  onSubject,
}: Props) {
  const [first] = useState(() =>
    question ? initialTurn(question, company, limit, stories, archive) : undefined,
  )
  const [thread, save] = useState<Thread>(() => {
    if (!first) return { turns: [] }
    return { turns: [first], selected: selectedSource(first, 0) }
  })
  const [reading, read] = useState<Selection>()
  const [open, show] = useState(!question)
  const turns = thread.turns
  const last = turns.at(-1)?.answer
  const subject = stories.find((s) => s.id === last?.storyId) ?? company
  useEffect(() => {
    if (!onSubject || !last || (last.kind !== 'answer' && last.kind !== 'insufficient')) return
    onSubject(subject.id, last.queryAt || (last.at && (limit || last.at !== time) ? last.at : ''))
  }, [onSubject, last, subject.id, time, limit])
  const next = useMemo(
    () => followupQuestions({ story: subject, stories, records: archive, turns, at: limit })[0],
    [subject, turns, archive, limit],
  )
  function enter(text?: string) {
    if (text) {
      const one = initialTurn(text, subject, limit, stories, archive, last)
      save({ turns: [...turns, one], selected: selectedSource(one, turns.length) })
    }
    show(true)
  }
  function visit(id: string, stamp: string, key?: string) {
    const url = detailURL(id, stamp, key)
    if (url) window.open(url, '_blank', 'noopener,noreferrer')
  }
  if (!open) {
    if (!first) return <>{renderNews?.(() => show(true), turns.length)}</>
    const claim = first.answer
    const refs: CardRef[] = []
    const allowed = publicSnapshot(archive, claim.at)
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
        company={stories.find((s) => s.id === claim.storyId) ?? company}
        time={claim.at || time}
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
        story={company}
        stories={stories}
        records={archive}
        limit={limit}
        labelTime={time}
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
