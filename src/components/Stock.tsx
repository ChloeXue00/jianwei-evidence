import { useEffect, useState, type ReactNode } from 'react'
import { ArrowUpRight } from 'lucide-react'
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
