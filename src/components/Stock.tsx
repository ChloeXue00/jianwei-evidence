import { useEffect, useState, type ReactNode } from 'react'
import { ArrowUpRight, X } from 'lucide-react'
import { stockHref } from '../core/watchlist'

// Both the name and the code are part of the link. Use the native touch
// website on phones. A new tab keeps the user's evidence and local draft.
function stockScreen() {
  // Narrow cards honor the host layout. Cross-origin frames cannot supply context.
  try {
    return window.parent.matchMedia('(max-width: 800px)')
  } catch {
    return window.matchMedia('(max-width: 800px)')
  }
}
export function StockLink({
  name,
  code,
  kind = 'market',
  children,
  className = '',
}: {
  name: string
  code: string
  kind?: 'market' | 'news' | 'filings'
  children?: ReactNode
  className?: string
}) {
  const [phone, mobile] = useState(() => stockScreen().matches)
  useEffect(() => {
    const mq = stockScreen()
    const changed = () => mobile(mq.matches)
    mq.addEventListener('change', changed)
    return () => mq.removeEventListener('change', changed)
  }, [])
  const text =
    kind === 'market' ? '行情走势' : kind === 'filings' ? 'F10 新闻公告' : phone ? '个股资讯' : '资讯'
  const url = stockHref(code, kind, phone)
  const desc = [...new Set([name, code])].join(' ') + ' · 同花顺' + text + '（新窗口）'
  const inside = children ?? (
    <>
      <strong>{name}</strong>
      <span className="market-code">{code}</span>
    </>
  )
  return url ? (
    <a
      href={url}
      onClick={() => {
        if (!phone && kind !== 'filings')
          window.dispatchEvent(new CustomEvent('jw:quote', { detail: { code, kind, name } }))
      }}
      referrerPolicy="no-referrer"
      className={'stock-link ' + className}
      aria-label={desc}
      title={desc}
      target="_blank"
      rel="noopener noreferrer"
    >
      {inside}
      <ArrowUpRight aria-hidden />
    </a>
  ) : children ? (
    <>{children}</>
  ) : (
    <span className="stock-local">{inside}</span>
  )
}

// The remote page is cross-origin. Offer an alternate official view on return
// without requesting or trying to infer a remote tab's contents.
export function QuoteHelp() {
  type Target = { code: string; kind: 'market' | 'news'; name: string }
  const [target, offer] = useState<Target>()
  const [copy, copied] = useState('')
  useEffect(() => {
    let pending: Target | undefined
    const opened = (e: Event) => {
      const detail = (e as CustomEvent<Target>).detail
      if (
        detail &&
        typeof detail.code === 'string' &&
        typeof detail.name === 'string' &&
        (detail.kind === 'market' || detail.kind === 'news') &&
        stockHref(detail.code, detail.kind, true)
      ) {
        pending = detail
        offer(undefined)
      }
    }
    const returned = () => {
      if (document.hidden || !pending) return
      offer(pending)
      copied('')
      pending = undefined
    }
    window.addEventListener('jw:quote', opened)
    window.addEventListener('focus', returned)
    document.addEventListener('visibilitychange', returned)
    return () => {
      window.removeEventListener('jw:quote', opened)
      window.removeEventListener('focus', returned)
      document.removeEventListener('visibilitychange', returned)
    }
  }, [])
  useEffect(() => {
    if (!target) return
    const timer = setTimeout(() => offer(undefined), 14000)
    return () => clearTimeout(timer)
  }, [target])
  if (!target) return null
  const number = target.code.split('.')[0]
  return (
    <aside className="quote-help" aria-label="同花顺备用入口">
      <span>
        {target.name} {number} · {target.kind === 'market' ? '行情' : '资讯'}打不开？
      </span>
      <a
        href={stockHref(target.code, target.kind, true)}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => offer(undefined)}
      >
        看同花顺手机版
      </a>
      <button
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(number)
            copied('已复制')
          } catch {
            copied('请选中代码复制')
          }
        }}
      >
        {copy || '复制代码'}
      </button>
      <button aria-label="关闭备用入口" onClick={() => offer(undefined)}>
        <X size={15} />
      </button>
    </aside>
  )
}
