import { lazy, Suspense, useEffect, useState, Component, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { fetchSet } from './core/data'
import {
  parseContext,
  publicAnchor,
  pocketCase,
  pocketMatch,
  newsChange,
  type Context,
} from './core/pocket'
import type { Evidence } from './core/types'
import { StockLink, QuoteHelp } from './components/Stock'
import { stockHref } from './core/watchlist'
import { PocketCard } from './components/PocketCard'
import './style.css'
import './workspace.css'
import './pocket.css'

declare const __CATALOG_SHA__: string
const PocketDialogue = lazy(() => import('./components/PocketDialogue'))
const root = document.querySelector<HTMLElement>('#root')!
const send = (type: string, body: object = {}) => {
  if (window.parent !== window && location.origin !== 'null')
    window.parent.postMessage({ type, version: 1, ...body }, location.origin)
}

class ReadingGuard extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? (
      <Notice error>
        核对组件加载失败。<button onClick={() => location.reload()}>重试</button>
      </Notice>
    ) : (
      this.props.children
    )
  }
}
function Notice({ children, error }: { children: ReactNode; error?: boolean }) {
  return (
    <p className="pocket-note" role={error ? 'alert' : 'status'}>
      {children}
    </p>
  )
}
function Display({ context, archive, seq }: { context: Context; archive: Evidence[]; seq: number }) {
  const [more, show] = useState(false)
  const entry = pocketCase(context, archive)
  useEffect(() => {
    if (!entry.company || context.surface === 'news')
      send('jw:matches', {
        seq,
        anchor: publicAnchor(archive, context.at || ''),
        result: pocketMatch(context, archive),
      })
  }, [archive, context, seq, entry.company?.id])
  if (!entry.company)
    return (
      <Notice>
        {entry.error}{' '}
        {stockHref(context.code, 'filings') && (
          <StockLink name={context.code} code={context.code} kind="filings">
            查同花顺公告
          </StockLink>
        )}
      </Notice>
    )
  const { company, limit, time, visible, row } = entry
  const storyProps = {
    company,
    limit,
    time,
    archive,
    onSubject(id: string, bound: string, answerAt: string, omit: boolean, followup: boolean) {
      const at = bound || context.at || ''
      const anchor = publicAnchor(archive, at)
      const focus = publicAnchor(archive, answerAt || at, id)
      send('jw:subject', { seq, id, at, anchor, focus, omit, followup })
      send('jw:matches', {
        seq,
        result: pocketMatch({ ...context, at: at || undefined }, archive),
      })
    },
  }
  if (!row)
    return <PocketDialogue {...storyProps} question={context.question} preview={context.preview} />
  const change = newsChange(visible, row)
  if (!change) return <Notice error>本条资讯暂时不能核对。</Notice>
  const card = (open: () => void, count = 0) => (
    <PocketCard
      resume={count > 0}
      company={company}
      time={time}
      title={change.title}
      summary={change.summary}
      prefix={change.change}
      refs={change.refs}
      onChat={open}
    />
  )
  return more ? <PocketDialogue {...storyProps} renderNews={card} /> : card(() => show(true))
}
function Pocket() {
  const [msg, setMsg] = useState<{ context: Context | null; seq: number }>()
  const [archive, fill] = useState<Evidence[]>()
  const [error, fail] = useState(false)
  const [attempt, retry] = useState(0)
  useEffect(() => {
    const receive = ({ data, origin, source }: MessageEvent) => {
      if (
        source !== window.parent ||
        origin !== location.origin ||
        origin === 'null' ||
        data?.type !== 'jw:context' ||
        data.version !== 1 ||
        !Number.isSafeInteger(data.seq)
      )
        return
      const room = Number(data.height)
      if (Number.isFinite(room))
        root.style.setProperty('--embed-room', Math.min(570, Math.max(340, room - 82)) + 'px')
      const context = parseContext(data.data)
      setMsg({ context, seq: data.seq })
    }
    window.addEventListener('message', receive)
    const resize = () =>
      send('jw:height', {
        px: root.getBoundingClientRect().height,
        chat: !!root.querySelector('.embedded-chat'),
      })
    const observer = new ResizeObserver(resize)
    observer.observe(root)
    send('jw:ready')
    return () => {
      window.removeEventListener('message', receive)
      observer.disconnect()
    }
  }, [])
  useEffect(() => {
    const c = new AbortController()
    const timeout = setTimeout(() => c.abort(), 12000)
    let mounted = true
    fetchSet('./evidence.json', __CATALOG_SHA__, c.signal)
      .then((data) => {
        if (mounted) fill(data)
      })
      .catch(() => {
        if (mounted) fail(true)
      })
      .finally(() => clearTimeout(timeout))
    return () => {
      mounted = false
      clearTimeout(timeout)
      c.abort()
    }
  }, [attempt])
  useEffect(() => {
    if (msg && !msg.context && archive) send('jw:matches', { seq: msg.seq, result: null })
  }, [msg, archive])
  if (window.parent === window)
    return (
      <Notice>
        这是供页面内嵌的核对组件。<a href="./integration.html">查看接入示例</a>
      </Notice>
    )
  if (error)
    return (
      <Notice error>
        材料未通过核验，暂停显示结论。
        <button
          onClick={() => {
            fail(false)
            retry((n) => n + 1)
          }}
        >
          重试
        </button>
      </Notice>
    )
  if (!archive || !msg) return <Notice>正在核对材料…</Notice>
  if (!msg.context) return <Notice error>股票、问题或时点无法识别，未生成结论。</Notice>
  return (
    <Suspense fallback={<Notice>正在检索已收录的原句…</Notice>} key={msg.seq}>
      <Display context={msg.context} archive={archive} seq={msg.seq} />
    </Suspense>
  )
}
createRoot(root).render(
  <ReadingGuard>
    <Pocket />
    <QuoteHelp />
  </ReadingGuard>,
)
