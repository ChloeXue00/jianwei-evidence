import { useMemo, useRef, useState, useLayoutEffect } from 'react'
import { ChevronRight } from 'lucide-react'
import { extractFields, type PageRange, type TextField } from '../core/extractFields'
import './fieldsPreview.css'

interface Props {
  text: string
  names: string[]
  pageRanges?: PageRange[]
  locate: (field: TextField) => void
}
const primary = /^(金额|数量|区间|待核单位)$/
const lacksUnit = (f: TextField) =>
  f.type === '待核单位' ||
  (f.type === '区间' && !/(?:元|股|%|％|人民币|USD|CNY|RMB|HKD|[￥¥$])/i.test(f.raw))

/** A local preview, never a source in the public evidence graph. */
export function FieldsPreview({ text, names, pageRanges, locate }: Props) {
  const fields = useMemo(() => {
    const first: TextField[] = [],
      repeats: TextField[] = []
    const seen = new Set<string>()
    // Keep every occurrence clickable without filling the first ten rows
    // with an identical qualification or reporting period.
    for (const field of extractFields(text, { names, pageRanges })) {
      const key = field.type + '|' + field.raw.replace(/\s+/g, '') + '|' + field.page
      if ((field.type === '限定' || field.type === '报告期') && seen.has(key)) repeats.push(field)
      else first.push(field)
      seen.add(key)
    }
    return [...first, ...repeats]
  }, [text, names, pageRanges])
  const [selection, select] = useState<number>()
  const [opened, open] = useState(false)
  const [limit, show] = useState(10)
  const fragment = useRef<HTMLDivElement>(null)
  const mark = useRef<HTMLElement>(null)
  const current =
    fields.find((f) => f.start === selection) ??
    fields.slice(0, limit).find((f) => primary.test(f.type)) ??
    fields[0]
  useLayoutEffect(() => {
    // Scroll the local context only. The user's input cursor should not move.
    if (!opened || !fragment.current || !mark.current) return
    const area = fragment.current
    area.scrollTop = mark.current.offsetTop - area.clientHeight / 2
  }, [current, opened])
  if (!current && (!pageRanges || !text.trim())) return null
  return (
    <details className="fields-preview" onToggle={(e) => open(e.currentTarget.open)}>
      <summary>
        <ChevronRight />
        核对原文字段<small>{fields.length ? fields.length + ' 处 · 待核' : '未识别到字段'}</small>
      </summary>
      {opened &&
        (current ? (
          <>
            <div className="fp-proof" aria-live="polite">
              <div className="fp-byline">
                <b>
                  {current.page ? 'PDF 第 ' + current.page + ' 页' : '输入原文'} · {current.type}
                </b>
                <button type="button" onClick={() => locate(current)}>
                  定位到输入
                </button>
              </div>
              <div
                ref={fragment}
                className="fp-fragment"
                role="region"
                tabIndex={0}
                aria-label="所选字段上下文"
              >
                {text.slice(current.contextStart, current.start)}
                <mark ref={mark}>{current.raw}</mark>
                {text.slice(current.end, current.contextEnd)}
              </div>
            </div>
            <p className={lacksUnit(current) ? 'fp-warn' : ''}>
              {lacksUnit(current)
                ? '数字旁缺少单位。请回原页核对表头、行名和新旧列。'
                : '点字段对照原句。日期用途、数字单位和表格列名均需核实。'}
            </p>
            <div className="fp-options" role="group" aria-label="原文字段">
              {fields.slice(0, limit).map((f) => (
                <button
                  key={f.start}
                  type="button"
                  aria-pressed={current === f}
                  onClick={() => select(f.start)}
                >
                  <small>{f.type}</small>
                  <span>{f.raw}</span>
                  {f.page && <small>第 {f.page} 页</small>}
                </button>
              ))}
            </div>
            {fields.length > 10 && (
              <button
                className="fp-more"
                type="button"
                onClick={() => {
                  if (limit >= fields.length) {
                    show(10)
                    select(undefined)
                  } else show((n) => n + 10)
                }}
              >
                {limit >= fields.length
                  ? '收起多余字段'
                  : '再看 ' + Math.min(10, fields.length - limit) + ' 处'}
              </button>
            )}
          </>
        ) : (
          <p>只提取到文字。请手动核对主体、原文和披露日。</p>
        ))}
    </details>
  )
}
