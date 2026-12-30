import { unzipSync } from 'fflate'
import { codeHeader, marketHeader } from './watchlist.ts'

function xml(bytes: Uint8Array) {
  const s = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  if (/<!DOCTYPE|<!ENTITY/i.test(s)) throw Error('表格含外部定义，请改为粘贴代码列。')
  const doc = new DOMParser().parseFromString(s, 'application/xml')
  if (doc.querySelector('parsererror')) throw Error('无法读取这份工作表。请粘贴代码列。')
  return doc
}
function xlsx(data: Uint8Array) {
  let total = 0
  function extract(...names: string[]) {
    return unzipSync(data, {
      filter: (f) => {
        if (!names.includes(f.name)) return false
        total += f.originalSize
        if (total > 5_000_000) throw Error('表格内容过多，请只粘贴代码列。')
        return true
      },
    })
  }
  // The first tab can be sheet2.xml after a user drags a tab in a workbook.
  const book = 'xl/workbook.xml',
    mapping = 'xl/_rels/workbook.xml.rels'
  const meta = extract(book, mapping, 'xl/sharedStrings.xml')
  if (!meta[book] || !meta[mapping]) throw Error('缺少工作簿目录，请重新导出自选清单。')
  const first = xml(meta[book]).querySelector('sheets sheet')
  const id = first?.getAttribute('r:id')
  const rel = [...xml(meta[mapping]).querySelectorAll('Relationship')].find(
    (n) => n.getAttribute('Id') === id,
  )
  const path = rel?.getAttribute('Target')?.replace(/^\/?xl\//, '')
  if (
    !id ||
    !path ||
    !/^worksheets\/sheet\d+\.xml$/.test(path) ||
    rel?.getAttribute('TargetMode') === 'External'
  )
    throw Error('无法定位第一张工作表，请直接粘贴自选股代码。')
  const target = 'xl/' + path
  const sheet = extract(target)[target]
  if (!sheet) throw Error('没有找到第一张工作表，请直接粘贴自选股代码。')
  const ss = meta['xl/sharedStrings.xml']
  const strings = ss ? [...xml(ss).querySelectorAll('si')].map((n) => n.textContent?.trim() ?? '') : []
  const rows = Array.from(xml(sheet).querySelectorAll('sheetData row'))
  if (rows.length > 2000) throw Error('工作表过长，请仅保留自选代码。')
  const parsed = rows.map((row) =>
    [...row.querySelectorAll('c')].map((cell) => {
      const raw = (cell.querySelector('v') ?? cell.querySelector('is'))?.textContent?.trim() ?? ''
      const kind = cell.getAttribute('t')
      const text = kind === 's' ? (/^\d+$/.test(raw) ? strings[Number(raw)] : null) : raw
      const value = cell.querySelector('f') ? '?' : (text ?? '?')
      return {
        key: cell.getAttribute('r')?.replace(/\d+$/, '') ?? '',
        value,
        numeric: !kind || kind === 'n',
      }
    }),
  )
  const index = parsed.findIndex((r) => r.some((x) => codeHeader.test(x.value)))
  const headers = parsed[index] ?? []
  const codes = headers.filter((x) => codeHeader.test(x.value))
  if (codes.length > 1) throw Error('发现多个代码列，请只粘贴需要的一列。')
  if (index < 0 && parsed.some((row) => row.filter((c) => c.value).length > 1))
    throw Error('多列表格请标明证券代码列，或只粘贴代码。')
  if (codes[0] && !codes[0].key) throw Error('代码列缺少位置，请重新导出表格。')
  const column = codes[0]?.key
  const market = headers.find((x) => marketHeader.test(x.value))?.key
  // Return only the two fields needed for matching. Never use cached formula results or
  // allow separators embedded in a single cell to introduce extra rows or columns.
  const safe = (s: string) => (/[\s",，、;；|]/.test(s) ? '?' : s)
  return parsed
    .map((row, i) => {
      if (i < index || !row.some((c) => c.value)) return ''
      if (i === index) return market ? '代码\t市场' : '代码'
      const c = index < 0 ? row.find((c) => c.value) : row.find((c) => c.key === column)
      const m = market ? (row.find((c) => c.key === market)?.value ?? '') : ''
      const raw = safe(c?.value || '?')
      const code =
        c?.numeric && /^\d{1,5}$/.test(raw)
          ? raw.padStart(/^(?:hk|香港|港交所|港股)$/i.test(m) ? 5 : 6, '0')
          : raw
      return market ? code + '\t' + safe(m) : code
    })
    .join('\n')
}

export async function stockFile(file: File) {
  if (file.size > 2_000_000) throw Error('文件超过 2 MB，请只粘贴代码列。')
  const bytes = new Uint8Array(await file.arrayBuffer())
  if (/\.xlsx$/i.test(file.name)) {
    try {
      return xlsx(bytes)
    } catch (e) {
      throw Error(
        e instanceof Error && /[\u4e00-\u9fff]/.test(e.message)
          ? e.message
          : '无法读取这份 XLSX，请重新导出或只粘贴代码列。',
      )
    }
  }
  if (!/\.(txt|csv|tsv)$/i.test(file.name) || bytes.slice(0, 2).join() === '208,207')
    throw Error('请粘贴代码列，或选择 TXT、CSV、TSV、XLSX 文件。')
  const utf16 =
    bytes[0] === 255 && bytes[1] === 254
      ? 'utf-16le'
      : bytes[0] === 254 && bytes[1] === 255
        ? 'utf-16be'
        : ''
  try {
    let text = ''
    try {
      text = new TextDecoder(utf16 || 'utf-8', { fatal: true }).decode(bytes)
    } catch {
      if (!utf16) text = new TextDecoder('gb18030', { fatal: true }).decode(bytes)
    }
    if (text && !text.includes('\0')) return text
  } catch {
    /* Report a single actionable error below. */
  }
  throw Error('这份文件无法按文本读取，请直接粘贴代码列。')
}
