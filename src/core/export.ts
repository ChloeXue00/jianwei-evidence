import type { Story, Evidence, Decision } from './types.ts'
import { rootGroups, pairsFor, sources } from './engine.ts'
import { wall, clockTime } from './time.ts'
import { httpsLink } from './data.ts'

const safe = (s: string) => s.replace(/[\r\n]+/g, ' ').replace(/([\\*_[\]<>#\x60|~!])/g, '\\$1')
export function report(story: Story, rows: Evidence[], dec: Decision, at: string) {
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
    dec.lead ? '核心依据为第 ' + (1 + rows.indexOf(dec.lead)) + ' 条。' : '暂无可靠依据。',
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
        e.kind +
        ' · ' +
        e.grade +
        ' ' +
        sources[e.grade].label +
        ' · ' +
        safe(e.origin ?? e.number ?? e.format),
      '',
      '> ' + safe(e.quote),
      '',
      ...(e.also || []).map((t) => '> ' + safe(t) + '\n'),
      safe(e.detail),
      '',
      '发生 ' +
        safe(e.occurred ?? '未核实') +
        ' / 披露 ' +
        e.published +
        ' / 抓取 ' +
        clockTime(e.capturedAt) +
        ' / 更新 ' +
        clockTime(e.updatedAt),
      safe(e.title) + ' · ' + safe(e.location),
      httpsLink(e.url)
        ? '[打开出处](<' +
          httpsLink(e.url).replaceAll('>', '%3E') +
          (e.page ? '#page=' + e.page : '') +
          '>)'
        : '没有提供原文链接',
      e.timeNote || '',
      '',
    ]),
    '只收录给定时点可用的材料，按披露日期重建。发生时间不等于披露时间。无可核对修订时间的可疑报道不纳入。个人记录不属于公开核验集。本报告不构成投资建议。',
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
