import type { NoteKind, Story, Evidence, Ledger, Role } from './types.ts'
import { portable } from './edition.ts'
import { httpsLink, digest } from './data.ts'
import { normalize, restricted, quoteKey } from './analyze.ts'
import { parseWall, wall } from './time.ts'

export interface Draft {
  text: string
  url: string
  source: string
  name: string
  code: string
  short: string
  published: string
  occurred: string
  validThrough: string
  kind: NoteKind
  role: Role
  checked: boolean
  format: '摘录' | 'PDF' | '扶摇'
  replaceId: string
  askedAt?: string
}
export const blankDraft = (): Draft => ({
  text: '',
  url: '',
  source: '',
  name: '',
  code: '',
  short: '',
  published: '',
  occurred: '',
  validThrough: '',
  kind: '传闻',
  role: 'rumor',
  checked: false,
  format: '摘录',
  replaceId: '',
})
export const confirmable = (d: Draft) =>
  !!(
    d.kind === '事实' &&
    d.url &&
    httpsLink(d.url) &&
    d.source.trim() &&
    d.published &&
    !['context', 'rumor', 'trace', 'reported-deny'].includes(d.role)
  )
export function addLocal(
  d: Draft,
  s: Story | undefined,
  base: Ledger,
  all: Evidence[],
  stamp = new Date(),
  editing?: Evidence,
) {
  if (editing) {
    const current = base.extras.find((x) => x.id === editing.id)
    if (
      !current ||
      current.story !== s?.id ||
      current.updatedAt !== editing.updatedAt ||
      current.checked ||
      current.quote !== d.text ||
      !current.local
    )
      throw Error('记录已在其他页面变更或已核对，请重新打开该记录。')
  }
  const clean = d.text.trim()
  const err = restricted([clean, d.source, d.name, d.code, d.short, d.url].join(' '))
  if (err) throw Error(err)
  const bookmark = d.kind === '提问' && !!s && !s.own && !!d.askedAt
  if (clean.length > 3000 || normalize(clean).length < (bookmark ? 1 : 6)) throw Error('请填写有效的原文，普通线索需要 6 至 3,000 字。')
  const published = d.published || wall(editing ? new Date(editing.capturedAt) : stamp)
  if (!parseWall(published) || published > wall(stamp))
    throw Error('请填写有效的披露时间，不能晚于现在。')
  if (d.occurred && (!parseWall(d.occurred) || d.occurred > published.slice(0, 10)))
    throw Error('发生日不能晚于披露日。未来的日期可填写在有效期。')
  if (d.validThrough && !d.published) throw Error('请先填写披露时间，再设置有效期。')
  if (d.validThrough && (!parseWall(d.validThrough) || d.validThrough < published.slice(0, 10)))
    throw Error('有效期不能早于披露日。')
  if (d.url && !httpsLink(d.url)) throw Error('原文链接必须使用 HTTPS，且不能携带账号或密码。')
  if (!s && (!normalize(d.name) || !normalize(d.short))) throw Error('请填写关注主体和事件名称。')
  if (
    !s &&
    base.own.some(
      (x) => normalize(x.name) === normalize(d.name) && normalize(x.short) === normalize(d.short),
    )
  )
    throw Error('本机已有同名事件，请从归档列表选择。')
  if (d.askedAt && (!parseWall(d.askedAt) || d.askedAt>wall(stamp))) throw Error('请确认提问的核对时点。')
  if (d.checked && !confirmable(d)) throw Error('请先补充发布主体、披露时间及原文链接。')
  if (!editing && base.extras.length >= 150) throw Error('已达本机 150 条上限，请先导出并清理线索。')
  if ([d.name, d.code, d.short, d.source].some((x) => x.length > 80) || d.url.length > 1500)
    throw Error('字段过长，请缩短名称或链接。')
  const id = editing?.id ?? 'note-' + crypto.randomUUID(),
    time = stamp.toISOString()
  const dest: Story = s ?? {
    own: true,
    id: 'local-' + crypto.randomUUID(),
    name: d.name.trim(),
    code: d.code.trim().toUpperCase(),
    short: d.short.trim(),
    question: d.name.trim() + ' · ' + d.short.trim(),
    terms: [d.name.trim(), d.code.trim(), d.short.trim()].filter(Boolean),
    description: d.short.trim(),
    links: [],
    comparisons: [],
  }
  const existing = all.filter((e) => e.story === dest.id && !e.quarantined && e.id !== editing?.id)
  if (existing.some((e) => quoteKey(clean) === quoteKey(e.quote) &&
    !(bookmark && e.kind==='提问' && !!e.askedAt && e.askedAt !== d.askedAt)))
    throw Error('此段原话已归档，不重复计入。')
  const replaced = existing.find((e) => e.id === d.replaceId)
  if (
    d.replaceId &&
    (!replaced?.local ||
      !replaced.checked ||
      !d.checked ||
      replaced.published >= d.published ||
      d.role !== 'correct')
  )
    throw Error('更正必须晚于已核对的本机旧版。')
  const same = existing.find(
    (e) => e.local && d.url && httpsLink(e.url) === httpsLink(d.url) && e.published === d.published,
  )
  const record: Evidence = {
    id,
    story: dest.id,
    format: d.format,
    family: same?.family ?? id,
    source: d.source.trim() || (d.kind === '提问' ? '我的提问' : '来源待补'),
    url: d.url.trim(),
    title: editing?.title || d.short.trim() || (d.kind === '提问' ? '待查问题' : '个人保存的线索'),
    location: d.format === 'PDF' ? '本机 PDF 摘录' : '本机录入的文本',
    quote: clean,
    mark: clean.slice(0, Math.min(22, clean.length)),
    label: clean.slice(0, 50) + (clean.length > 50 ? '…' : ''),
    kind: d.kind,
    role: d.kind === '传闻' ? 'rumor' : d.kind === '事实' ? d.role : 'context',
    grade: 'U',
    checked: d.checked,
    local: true,
    detail:
      d.kind === '提问'
        ? '这是一条待查问题，未提供可采纳的事实。'
        : d.checked
          ? '由本人核对来源，未经过平台验证。'
          : '原始说法待核，不作为确定事实。',
    published,
    askedAt: d.kind === '提问' && !dest.own ? (d.askedAt ?? editing?.askedAt) : undefined,
    recordedOnly: d.published ? undefined : true,
    occurred: d.occurred || null,
    validThrough: d.validThrough || undefined,
    capturedAt: editing?.capturedAt ?? time,
    updatedAt: time,
    replaces: replaced?.id,
    timeNote:
      d.kind === '提问'
        ? '个人提问不作为证据。录入时间不代表披露时间。'
        : d.published
          ? '披露日由录入者填写。抓取为本机保存时间，回放按所填的披露时点排列。'
          : '披露时间待补，仅按本机录入时间排列。',
  }
  return {
    dest,
    record,
    ledger: {
      ...base,
      extras: editing ? base.extras.map((x) => (x.id === id ? record : x)) : [...base.extras, record],
      own: s ? base.own : [...base.own, dest],
    },
  }
}
import { joinPDFPages } from './extractFields.ts'

export async function readPDF(file: File, records: Evidence[]) {
  if (file.size > 10 * 1024 * 1024) throw Error('PDF 超过 10 MB，请另存关键页面或直接粘贴原文。')
  const bytes = await file.arrayBuffer()
  if (new TextDecoder().decode(bytes.slice(0, 5)) !== '%PDF-') throw Error('文件没有有效的 PDF 文件头。')
  const hash = await digest(bytes)
  const existing = records.find((r) => !r.local && r.format === 'PDF' && r.sha256 === hash)
  if (existing?.quarantined) throw Error('这份文件的版本时间尚未核清，不能作为已核验原件。')
  if (existing) return { existing }
  if (portable) throw Error('离线版仅核对已收录原件指纹。请粘贴关键原句，或使用网页版提取新 PDF。')
  const [pdf, { default: worker }] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ])
  pdf.GlobalWorkerOptions.workerSrc = worker
  const task = pdf.getDocument({
    data: new Uint8Array(bytes),
    isEvalSupported: false,
    cMapUrl: new URL('runtime/cmaps/', document.baseURI).href,
    cMapPacked: true,
    useSystemFonts: true,
  })
  try {
    const doc = await task.promise
    const pieces: string[] = []
    for (let i = 1; i <= Math.min(6, doc.numPages); i++) {
      const page = await doc.getPage(i)
      try {
        const content = await page.getTextContent()
        pieces.push(
          content.items
            .map((item) => ('str' in item ? item.str + (item.hasEOL ? '\n' : '') : ''))
            .join('')
            .replace(/[^\S\n]+/g, ' ')
            .replace(/\n+/g, '\n')
            .trim(),
        )
      } finally {
        page.cleanup()
      }
    }
    return { ...joinPDFPages(pieces, doc.numPages), pages: doc.numPages }
  } catch (e) {
    if (e instanceof Error && e.name === 'PasswordException') {
      throw Error('PDF 有密码保护。请在自己的设备上打开原件，复制关键原句后粘贴。')
    }
    if (e instanceof Error && e.name === 'InvalidPDFException') {
      throw Error('PDF 无效或已损坏。请重新下载原件，或直接粘贴可复制的文字。')
    }
    throw e
  } finally {
    await task.destroy()
  }
}
