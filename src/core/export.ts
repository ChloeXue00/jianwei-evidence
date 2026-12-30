import type { Story, Evidence, Decision } from './types.ts'
import { decide, atTime, rootGroups, pairsFor, sources, kindLabel } from './engine.ts'
import { publicSnapshot, storyAt } from './temporal.ts'
import { wall, clockTime, parseWall, visibleKey } from './time.ts'
import { privateInput } from './finance.ts'
import { citationLink, pageFor } from './data.ts'

const safe = (s: string) =>
  privateInput(s)
    ? '此项可能含个人信息，已从报告隐藏'
    : s.replace(/[\r\n]+/g, ' ').replace(/([\\*_[\]<>#\x60|~!])/g, '\\$1')
export function report(story: Story, input: Evidence[], _decision: Decision, at: string) {
  if (!parseWall(at) || visibleKey(at) > visibleKey(wall())) throw Error('核对报告需要有效的历史时点。')
  const subject = input.filter((r) => r.story === story.id && !r.quarantined)
  const rows = atTime(
    [...publicSnapshot(subject, at), ...subject.filter((r) => r.local && r.kind !== '提问')],
    at,
  )
  const questions = subject.filter(
    (r) =>
      r.local &&
      r.kind === '提问' &&
      (r.askedAt ? visibleKey(r.askedAt) === visibleKey(at) : visibleKey(r.published) <= visibleKey(at)),
  )
  // Never trust the caller's last rendered status across a time change.
  const dec = decide(rows, at)
  story = storyAt(story, rows)
  const number = (e?: Evidence) => (e ? rows.findIndex((r) => r.id === e.id) + 1 : 0)
  const lead = number(dec.lead),
    other = number(dec.affected)
  const data = [
    '# ' + safe(story.question),
    '',
    '按披露时间回放至 ' + at + '（北京时间）。整理于 ' + wall() + '。历史样本，仅供信息核对。',
    '',
    '## ' + dec.status,
    '',
    safe(dec.summary),
    '',
    safe(dec.reason),
    dec.status === '证据冲突' && lead && other
      ? '相互冲突的依据为第 ' + other + ' 条与第 ' + lead + ' 条，均需复核。'
      : lead
        ? '核心依据为第 ' + lead + ' 条。'
        : '暂无可靠依据。',
    ...(dec.expiry ? ['有效期至 ' + dec.expiry + '，到期提醒由期限推算。'] : []),
    '',
    '共 ' + rows.length + ' 份材料，按出处归为 ' + rootGroups(rows).length + ' 组。转载不另算支持。',
    '',
    '## 口径对照',
    '',
    ...pairsFor(story, rows).flatMap((p) => [
      '### ' + p.title,
      '',
      p.analysis + '（第 ' + (rows.indexOf(p.first) + 1) + '、' + (rows.indexOf(p.second) + 1) + ' 条）',
      '',
    ]),
    '## 证据时间线',
    '',
    ...rows.flatMap((e, i) => [
      '### ' + (i + 1) + '. ' + safe(e.label),
      '',
      safe(e.source) +
        ' · ' +
        kindLabel(e) +
        ' · ' +
        e.grade +
        ' ' +
        sources[e.grade].label +
        ' · ' +
        safe(e.origin ?? e.number ?? e.format),
      '',
      '> ' + safe(e.quote),
      '',
      ...(e.also || []).map(
        (t) =>
          '> ' +
          safe(t) +
          (pageFor(e, t) !== e.page
            ? ' [第 ' + pageFor(e, t) + ' 页](<' + citationLink(e, t).replaceAll('>', '%3E') + '>)'
            : '') +
          '\n',
      ),
      safe(e.detail),
      '',
      '发生 ' +
        safe(e.occurred ?? '未核实') +
        (e.recordedOnly ? ' / 披露待补 / 录入 ' : ' / 披露 ') +
        e.published +
        ' / 抓取 ' +
        clockTime(e.capturedAt) +
        ' / 更新 ' +
        clockTime(e.updatedAt),
      ...(e.validThrough ? ['有效期至 ' + e.validThrough] : []),
      ...(e.replaces && number(rows.find((r) => r.id === e.replaces))
        ? ['替代第 ' + number(rows.find((r) => r.id === e.replaces)) + ' 条。']
        : []),
      safe(e.title) + ' · ' + safe(e.location),
      citationLink(e)
        ? '[打开出处](<' + citationLink(e).replaceAll('>', '%3E') + '>)'
        : '没有提供原文链接',
      e.timeNote || '',
      '',
    ]),
    ...(questions.length
      ? [
          '## 本机提问（不计入材料与来源）',
          '',
          ...questions.map((q) => (q.askedAt ? '核对至 ' + q.askedAt + ' · ' : '') + safe(q.quote)),
          '',
        ]
      : []),
    '索引覆盖收录的原文摘录。只采用给定时点可用的材料，按公开披露时间重建。抓取、更新是核对记录，不代表系统当时已采集。未收录不代表未发生。发生时间不等于披露时间。无可核对修订时间的可疑报道不纳入。个人记录不属于公开核验集。本报告不构成投资建议。',
  ]
  return data.join('\n')
}
export function saveText(name: string, body: string, type = 'text/markdown') {
  const url = URL.createObjectURL(new Blob([body], { type: type + ';charset=utf-8' }))
  const a = document.createElement('a')
  a.download = name
  a.href = url
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}
