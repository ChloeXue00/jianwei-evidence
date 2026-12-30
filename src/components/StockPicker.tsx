import { useMemo, useState } from 'react'
import { CircleCheck, FileUp, X, ChevronRight, SearchX, Plus, ListPlus } from 'lucide-react'
import type { Story } from '../core/types'
import { parseStocks, byStocks, watches, stockHref } from '../core/watchlist'
import { stockFile } from '../core/listFile'
import { StockLink } from './Stock'
import { Dialog } from './Shared'

export type SaveStocks = (
  added: string[],
  removed: string[],
  expected?: string[],
) => Promise<string[] | null>
export function StockPicker({
  stories,
  stocks,
  close,
  save,
  apply,
}: {
  stories: Story[]
  stocks: string[]
  close: () => void
  save: SaveStocks
  apply: (result: string[]) => void
}) {
  const [raw, setText] = useState('')
  const [remove, drop] = useState<string[]>([])
  const [error, warn] = useState('')
  const [busy, wait] = useState(false)
  const [base] = useState(stocks)
  const changed = base.join() !== stocks.join()
  const [fileName, file] = useState('')
  const parsed = useMemo(() => {
    try {
      return { ...parseStocks(raw, stories), fail: '' }
    } catch (e) {
      return { fail: (e as Error).message, codes: [] as string[], repeated: 0, unknown: [] as string[] }
    }
  }, [raw, stories])
  const additions = parsed.codes.filter((x) => !stocks.includes(x))
  const saved = stocks.filter((x) => !remove.includes(x))
  const list = [...saved, ...additions]
  const preview = byStocks(stories, list)
  const altered = remove.length > 0 || additions.length > 0
  const load = async (f?: File) => {
    if (!f) return
    warn('')
    wait(true)
    setText('')
    file('')
    try {
      const t = await stockFile(f)
      setText(t)
      file(f.name)
      if (!t.trim()) throw Error('文件中没有可读的股票代码。')
    } catch (e) {
      warn((e as Error).message || '无法读取文件，请粘贴代码。')
    } finally {
      wait(false)
    }
  }
  const invalid =
    !!parsed.fail || !!error || changed || (!!raw.trim() && !parsed.codes.length) || list.length > 500
  return (
    <Dialog title={stocks.length ? '管理本机自选' : '导入自选股'} onClose={close} size="stock-dialog">
      <p className="stock-intro">
        按代码自动归集已收录的事件。只保存代码到本机，不读取或改动同花顺账号。无表头时请只粘贴代码列，导入前核对预览。
      </p>
      <div className="stock-filebar">
        <label htmlFor="pickedlist">股票代码或简称</label>
        <label className="pickfile">
          <FileUp />
          读取清单
          <input
            disabled={busy}
            aria-label="选择自选股文件"
            type="file"
            accept=".txt,.csv,.tsv,.xlsx"
            onChange={(e) => {
              void load(e.currentTarget.files?.[0])
              e.currentTarget.value = ''
            }}
          />
        </label>
      </div>
      <textarea
        id="pickedlist"
        spellCheck={false}
        value={fileName ? '' : raw}
        disabled={busy}
        onChange={(e) => {
          file('')
          warn('')
          setText(e.target.value)
        }}
        placeholder={
          fileName
            ? '已读取文件。输入内容将替换本次预览。'
            : '例如 002050、601127，或从自选股列表复制代码列'
        }
      />
      <div className="stock-hint">
        <span>{fileName ? '已读取 ' + fileName : 'TXT、CSV、TSV、XLSX 首表，最多 500 只'}</span>
        {raw ? (
          <button
            onClick={() => {
              setText('')
              file('')
              warn('')
            }}
          >
            重填
          </button>
        ) : (
          <button
            disabled={busy}
            onClick={() => {
              warn('')
              setText('002050、601127、002535、300672')
            }}
          >
            填入四只示例
          </button>
        )}
      </div>
      {(changed || error || parsed.fail || list.length > 500) && (
        <p className="stock-error" role="alert">
          {changed
            ? '自选股已在另一个页面改动。请关闭后重新打开。'
            : error || parsed.fail || '合并后超过 500 只，请缩小清单。'}
        </p>
      )}
      <div className="stock-results" aria-live="polite">
        {busy ? (
          <span>正在核对代码…</span>
        ) : (
          <>
            <strong>
              已匹配 {preview.hit.length} / {list.length} 只
            </strong>
            <span>共 {preview.events.length} 个事件</span>
          </>
        )}
      </div>
      {parsed.unknown.length > 0 && (
        <p className="stock-error">
          有 {parsed.unknown.length} 项未识别，将跳过（
          {[...new Set(parsed.unknown)].slice(0, 3).join('、')}）。请使用六位代码或已收录的简称。
        </p>
      )}
      {parsed.repeated + parsed.codes.length - additions.length > 0 && (
        <p className="stock-hint">
          已合并 {parsed.repeated + parsed.codes.length - additions.length} 个重复或已有代码。
        </p>
      )}
      {list.length > 0 && (
        <div className="stock-previews">
          {list.map((c) => {
            const rows = stories.filter((s) => watches(s, c))
            return (
              <div className="stock-preview" key={c}>
                <span>
                  <b>{rows[0]?.links.find((x) => x.code === c)?.name || rows[0]?.name}</b> {c}
                </span>
                {rows.length ? (
                  <span className="stock-found">
                    <CircleCheck />
                    {rows.length === 1 ? rows[0].short : rows.length + ' 个事件'}
                  </span>
                ) : (
                  <span>暂未覆盖</span>
                )}
                {stocks.includes(c) && (
                  <button
                    className="icon"
                    aria-label={'移除自选 ' + c}
                    onClick={() => drop([...remove, c])}
                  >
                    <X />
                  </button>
                )}
              </div>
            )
          })}
        </div>
      )}
      {remove.length > 0 && (
        <p className="stock-hint">
          将移除 {remove.length} 只，保留单独跟踪的事件。
          <button onClick={() => drop([])}>撤回移除</button>
        </p>
      )}
      <p className="stock-footnote">
        范围为 4 个历史案例和本机已建事件。暂未覆盖仅表示这里还没有对应资料。
      </p>
      <div className="stock-submit">
        <button className="secondary" onClick={close}>
          取消
        </button>
        <button
          className="primary"
          disabled={busy || invalid || (!list.length && !altered)}
          onClick={async () => {
            if (!altered) {
              apply(list)
              return
            }
            wait(true)
            try {
              const result = await save(additions, remove, base)
              if (result) apply(result)
              else warn('未能保存，请检查本机存储权限或重新打开。')
            } finally {
              wait(false)
            }
          }}
        >
          {altered ? (remove.length ? '保存自选' : '导入 ' + additions.length + ' 只') : '查看自选事件'}
        </button>
      </div>
    </Dialog>
  )
}
export function StockGaps({
  codes,
  add,
  edit,
}: {
  codes: string[]
  add: (code: string) => void
  edit: () => void
}) {
  if (!codes.length) return null
  return (
    <details className="stock-gaps" open={codes.length < 5}>
      <summary>
        <ChevronRight />
        暂未覆盖 {codes.length} 只
      </summary>
      <p>这里还没有对应材料。可查同花顺公告，或添加线索。</p>
      {codes.map((code) => (
        <div key={code}>
          <b>{code}</b>
          {stockHref(code, 'filings') && (
            <StockLink code={code} name={code} kind="filings">
              公告
            </StockLink>
          )}
          <button aria-label={'给 ' + code + ' 添加线索'} onClick={() => add(code)}>
            <Plus />
            线索
          </button>
        </div>
      ))}
      <button className="mini" onClick={edit}>
        管理自选
      </button>
    </details>
  )
}
export function NoPicks({ select, edit }: { select: () => void; edit: () => void }) {
  return (
    <div className="empty no-picks">
      <SearchX />
      <p>还没有本机自选股</p>
      <small>点股票旁的「加自选」，或导入一份清单。</small>
      <button className="mini" onClick={edit}>
        <ListPlus />
        导入自选股
      </button>
      <button className="mini" onClick={select}>
        看全部事件
      </button>
    </div>
  )
}
