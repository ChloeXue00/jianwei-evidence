import { publicSnapshot, storyAt } from './temporal.ts'
import { atTime, decide, rootGroups, stepsFor } from './engine.ts'
import { trackedRows } from './navigation.ts'
import { wall } from './time.ts'
import type { Evidence, Story } from './types.ts'

export const watchFilters = ['全部', '有变化', '已读', '未记录'] as const
export type WatchFilter = (typeof watchFilters)[number]

/** A saved position is an exact replay step. A changed or removed step must
 * not silently create an unread count. The comparison uses the same scope as
 * the two-point reader, including deadline steps without a new disclosure. */
export function watchSummary(
  story: Story,
  rows: Evidence[],
  mark?: string,
  through = wall().slice(0, 10),
) {
  const available = atTime(
    rows.filter((row) => row.story === story.id && row.kind !== '提问'),
    through,
  )
  const tracked = trackedRows(story, available)
  const material = story.own ? tracked : publicSnapshot(tracked, through)
  const steps = stepsFor(material, through)
  const last = steps.at(-1)
  const index = steps.findIndex((step) => step.at === mark)
  const saved = steps[index]
  const next = saved ? steps[index + 1] : undefined
  const latest = last ? decide(material, last.at) : undefined
  const state: WatchFilter = !saved ? '未记录' : next ? '有变化' : '已读'
  const info = {
    story: story.own || through === wall().slice(0, 10) ? story : storyAt(story, material),
    material,
    steps,
    last,
    latest,
    state,
    saved,
    next,
    stale: !!mark && !saved,
    personalCount: story.own ? 0 : available.length - material.length,
  }
  if (!saved || !next || !latest) return { ...info, changes: undefined }
  const previous = story.own ? atTime(material, saved.at) : publicSnapshot(tracked, saved.at)
  const before = decide(previous, saved.at)
  const added = material.length - previous.length
  const sources = rootGroups(material).length - rootGroups(previous).length
  const expiry = steps.slice(index + 1).filter((step) => step.type === 'expiry').length
  return {
    ...info,
    changes: {
      before,
      added,
      sources,
      sameSource: added - sources,
      expiry,
      statusChanged: before.status !== latest.status,
      basisChanged: before.lead?.id !== latest.lead?.id,
    },
  }
}

export type WatchSummary = ReturnType<typeof watchSummary>
