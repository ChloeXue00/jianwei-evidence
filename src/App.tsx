import { useEffect, useMemo, useRef, useState } from 'react'
import { privateInput } from './core/finance'
import { noticeIndex } from './core/notices'
import { usePanels } from './components/WorkspacePanels'
import {
  Dialogue,
  ProofFromChat,
  type Thread,
  type Turn,
  type Selection,
  withinBound,
} from './components/Dialogue'
import { StockPicker, StockGaps, NoPicks, type SaveStocks } from './components/StockPicker'
import { byStocks, marketCode, pickStocks, stockAliases, stockHref, watches } from './core/watchlist'
import { StockLink, QuoteHelp } from './components/Stock'
import { ListPlus, Settings2, PanelRight } from 'lucide-react'
import {
  ArrowLeft,
  Bookmark,
  GitCompareArrows,
  CircleHelp,
  Plus,
  Search,
  Star,
  Check,
  CircleCheck,
  History,
  ChevronRight,
  CalendarClock,
  SearchX,
  AlertTriangle,
  ArrowLeftRight,
  PauseCircle,
  PanelLeft,
  Download,
  FileSearch,
  Info,
  Share2,
  FolderOpen,
  Link2,
  X,
} from 'lucide-react'
import { stories as builtIn } from './data/stories'
import type { Evidence, Ledger, Story } from './core/types'
import { empty, readLedger, STORAGE } from './core/data'
import { addLocal, blankDraft, type Draft } from './core/input'
import {
  updateLedger,
  setCheckpoint,
  changeNote,
  follow,
  requireStory,
  queueFollow,
  interruptedFollows,
  type Edit,
} from './core/ledger'
import { decide, stepsFor, pairsFor, atTime, opposes, rootGroups } from './core/engine'
import { publicSnapshot, storyAt } from './core/temporal'
import { wall, parseWall, visibleKey } from './core/time'
import { portable, webHome } from './core/edition'
import { report, saveText } from './core/export'
import { Dialog, Help } from './components/Shared'
import { Player, Timeline, Comparisons, type TimelinePosition } from './components/Timeline'
import { Reader } from './components/Reader'
import { Intake, AmendSource } from './components/Intake'
import { ComparePage } from './pages/ComparePage'
import { NoticesPage } from './pages/NoticesPage'
import { WatchPage } from './pages/WatchPage'
import { RecordsPage } from './pages/RecordsPage'
import {
  type Filters,
  type Subpage,
  pageFrom,
  pageAddress,
  titles,
  trackedRows,
  findRecord,
} from './core/navigation'
import type { RecordFilter } from './core/records'

const readPage = () => {
  const state = window.history.state
  const removed =
    state?.privatePage && state.localRecord && !findRecord(initial().ledger, state.localRecord)
  return pageFrom(window.location.hash, removed ? undefined : state?.privatePage)
}
const workspaceParams = (page: Subpage | null) => {
  if (!page) return new URLSearchParams(window.location.hash.slice(1))
  // A personal question owns its cutoff. If it has been deleted in another
  // tab, a stale history entry must not recreate the time or event.
  if (window.history.state?.localRecord) return new URLSearchParams()
  const under = window.history.state?.workspace
  if (under) return new URLSearchParams(under)
  if (page.view === 'compare')
    return new URLSearchParams({ s: page.storyId, t: page.until ?? page.to ?? '' })
  return new URLSearchParams()
}
type Panel =
  | 'outside-time'
  | 'stocks'
  | 'help'
  | 'compare'
  | 'library'
  | 'evidence'
  | 'add'
  | 'share'
  | 'move'
  | 'save-turn'
  | 'amend'
  | null
function initial() {
  try {
    return { ledger: readLedger(localStorage), warning: '' }
  } catch {
    return {
      ledger: empty,
      warning: '无法读取本机记录。为保护原数据，暂停保存。请检查浏览器存储权限或已有数据。',
    }
  }
}
const questions: Record<string, string> = {
  'sanhua-order': '多家转述，算几份证据？',
  'seres-yinwang': '过户当天，钱付清了吗？',
  'lin-earnings': '哪一版业绩预告有效？',
  'guoke-buyback': '回购到期就算完成吗？',
}
const localNow = () => wall().slice(0, 10)
function App({ archive }: { archive: Evidence[] }) {
  const panels = usePanels()
  const [seed, seedWith] = useState<{ text?: string; code?: string }>({})
  const [outsideTime, setOutsideTime] = useState<Story>()
  const [bookmark, setBookmark] = useState<Turn>()
  const [noteError, setNoteError] = useState('')
  const [noteBusy, setNoteBusy] = useState(false)
  const [threads, saveThreads] = useState<Record<string, Thread>>({})
  const [opened, chat] = useState('')
  const chatFrames = useRef(
    new Map<string, { key: string; top: number; right: number; draft: string; pageStart: number }>(),
  )
  const comeBack = useRef<{
    key: string
    top: number
    right: number
    draft: string
    pageStart: number
  } | null>(null)
  const [start] = useState(initial)
  const [ledger, setLedger] = useState(start.ledger)
  const [warn, warning] = useState(start.warning)
  const [date, updateDate] = useState(localNow)
  const [page, setPage] = useState(readPage)
  const [returnLabel, returnTo] = useState<string>(
    window.history.state?.returnLabel === '问答' ? '' : (window.history.state?.returnLabel ?? ''),
  )
  const [noticeQuery, setNoticeQuery] = useState('')
  // Keep search terms in memory only, keyed to a single browser entry. An
  // opened preview and its results list can have different searches.
  const searches = useRef(new Map<string, string>())
  function noteSearch(value: string) {
    const prior = window.history.state?.noticeKey
    const key = prior ?? crypto.randomUUID()
    if (!prior)
      window.history.replaceState({ ...window.history.state, noticeKey: key }, '', window.location.href)
    searches.current.set(key, value)
    setNoticeQuery(value)
  }
  const [recordQuery, setRecordQuery] = useState('')
  const [recordFilter, setRecordFilter] = useState<RecordFilter>('all')
  const [location] = useState(() => workspaceParams(page))
  const pageTitle = useRef<HTMLHeadingElement>(null)
  const stories = useMemo(() => [...builtIn, ...ledger.own], [ledger.own])
  const all = useMemo(() => [...archive, ...ledger.extras], [archive, ledger.extras])
  // Keep a local selection across refresh in this history entry only. Never
  // put personal identifiers, content or a private replay time into the URL.
  const [restored] = useState(() =>
    !location.get('s')
      ? start.ledger.extras.find((x) => x.id === window.history.state?.localRecord)
      : undefined,
  )
  const picked = useMemo(() => byStocks(stories, ledger.stocks ?? []), [stories, ledger.stocks])
  const autoPick =
    !!start.ledger.stocks?.length &&
    !restored &&
    !page &&
    (!location.get('s') || picked.events.some((s) => s.id === location.get('s')))
  const [picksOnly, limitList] = useState(autoPick)
  const [storyKey, setStory] = useState(
    location.get('s') ??
      restored?.story ??
      (autoPick ? picked.events[0]?.id : undefined) ??
      builtIn[0].id,
  )
  const [startOrigins, preferOrigins] = useState(false)
  const [time, setTime] = useState(
    location.get('scope') === 'empty' ? 'empty' : (location.get('t') ?? restored?.askedAt ?? ''),
  )
  const [focus, setFocus] = useState(location.get('r') ?? restored?.id ?? '')
  const [fragment, selectFragment] = useState(() => ({
    id: location.get('r') ?? '',
    ix: location.has('f') ? Number(location.get('f')) : -1,
  }))
  const [editing, setEditing] = useState<Evidence>()
  const [shared, setShared] = useState(location.get('r') ?? '')
  const [panel, show] = useState<Panel>(null)
  const [following, tab] = useState(window.history.state?.following === true)
  const [query, search] = useState('')
  const [playing, play] = useState(false)
  const [toast, tell] = useState('')
  const [moveTo, move] = useState('')
  const [timing, bump] = useState(0)
  // This state lives only in this tab, never in the share URL. A new event
  // clears it. Returning from an announcement or comparison restores the view.
  const readingPosition = useRef<TimelinePosition | null>(null)
  const primary = useRef<HTMLDivElement>(null)
  const reader = useRef<HTMLElement>(null)
  const story = stories.find((s) => s.id === storyKey) ?? builtIn[0]
  const rows = useMemo(() => all.filter((e) => e.story === story.id), [all, story])
  // A question is a bookmark to a view, never a new disclosure or a vote.
  const question = rows.find((e) => e.kind === '提问' && e.id === focus)
  const material = useMemo(() => rows.filter((e) => e.kind !== '提问'), [rows])
  const points = useMemo(
    () => stepsFor(material.length ? material : rows, date + ' 23:59:59'),
    [rows, material, date],
  )
  const index = !time
    ? points.length - 1
    : parseWall(time)
      ? points.findLastIndex((p) => visibleKey(p.at) <= visibleKey(time))
      : -1
  const invalid = !stories.some((s) => s.id === storyKey)
    ? '该事件不在当前档案内。'
    : time === 'empty'
      ? '该事件在所选范围内尚无可核对的公开材料。'
      : time && (!parseWall(time) || visibleKey(time) > visibleKey(wall()))
        ? '链接中的回放时间无效。'
        : index < 0 && !question?.askedAt
          ? '该时点之前没有可用的披露。'
          : ''
  const current = points[index]
  const at = time && parseWall(time) ? time : (current?.at ?? date)
  const future = index < points.length - 1
  const vis = useMemo(
    () => atTime([...publicSnapshot(material, at), ...material.filter((x) => x.local)], at),
    [material, at],
  )
  const asOfStory = useMemo(() => storyAt(story, vis), [story, vis])
  const heading = future || question?.askedAt || at !== current?.at ? asOfStory : story
  const decision = decide(vis, at)
  const lead = decision.lead
  const held = rows.find((e) => e.quarantined)
  const chosen =
    question ??
    vis.find((e) => e.id === focus) ??
    (held && held.id === focus && !future ? held : undefined) ??
    lead
  const excerpt =
    chosen && !chosen.local && chosen.id === fragment.id && Number.isInteger(fragment.ix)
      ? [chosen.quote, ...(chosen.also ?? [])][fragment.ix]
      : undefined
  const sharedItem = vis.find((e) => !e.local && e.id === shared && e.id !== lead?.id)
  const comparisons = pairsFor(asOfStory, vis)
  const record = ledger.follows.includes(story.id)
  const comparable = useMemo(() => trackedRows(story, all), [all, story])
  const compareSteps = useMemo(() => stepsFor(comparable, date), [comparable, date])
  const latestReadable = compareSteps.findLast((x) => visibleKey(x.at) <= visibleKey(at))
  const recorded = !!latestReadable && ledger.marks?.[story.id] === latestReadable.at
  const compareStory = page?.view === 'compare' ? stories.find((s) => s.id === page.storyId) : undefined
  const latestPublic = vis.filter((e) => !e.local).at(-1)
  const localCount = vis.filter((x) => x.local).length
  const protectedClaim = lead && !lead.local && vis.some((e) => e.local && opposes(lead.role, e.role))
  const favorites = stories.filter((s) => ledger.follows.includes(s.id))
  const navList = following ? favorites : picksOnly ? picked.events : stories
  const outOfList = following ? !record : picksOnly && !picked.events.includes(story)
  const code = marketCode(story.code)
  const stockSelected = !!ledger.stocks?.includes(code)
  const chatLimit = future || question?.askedAt || at !== current?.at || (time && !story.own) ? at : ''
  const conversationKey = story.id + '@' + chatLimit
  const thread = threads[conversationKey]
  const chatVisible = opened === conversationKey && !page && !outOfList
  const activeAnswer = chatVisible
    ? thread?.turns.findLast((t) => t.answer.kind === 'answer' || t.answer.kind === 'insufficient')
        ?.answer
    : undefined
  const displaySubject = stories.find((s) => s.id === activeAnswer?.storyId) ?? story
  const publicCut = activeAnswer?.at || (!story.own && chatLimit ? at : '')
  const knownPoint = archive.some(
    (r) => !r.quarantined && r.story === displaySubject.id && r.published === publicCut,
  )
  // Link only public archive milestones. For a private question between
  // disclosures, choose the last available public step, never a later one.
  const preview =
    page?.view === 'notices' ? noticeIndex(builtIn, archive, page, noticeQuery).chosen : undefined
  const hostId =
    preview?.story ??
    (page?.view === 'compare' ? page.storyId : page?.view === 'notices' ? page.issuer : undefined) ??
    displaySubject.id
  const hostUntil =
    preview?.published ??
    (page?.view === 'compare'
      ? (page.to ?? page.until)
      : page?.view === 'notices'
        ? page.until
        : undefined) ??
    publicCut
  const hostRow =
    hostUntil && parseWall(hostUntil)
      ? stepsFor(
          archive.filter((r) => r.story === hostId && !r.quarantined),
          hostUntil,
        ).at(-1)
      : undefined
  const linkCut = hostUntil ? hostRow?.at : undefined
  const hostAddress =
    './integration.html#wencai' +
    (!builtIn.some((s) => s.id === hostId)
      ? ''
      : '&' +
        new URLSearchParams({
          s: hostId,
          ...(linkCut ? { t: linkCut } : hostUntil ? { scope: 'empty' } : {}),
        }).toString())
  const citation = chatVisible && withinBound(thread?.selected, chatLimit) ? thread?.selected : undefined
  const isMobile = () => window.matchMedia('(max-width: 800px)').matches
  const overlay = useRef(false)
  const backedOut = useRef<{ s: string; at: string; text: string } | null>(null)
  const sourceBefore = useRef<HTMLElement | null>(null)
  const evidencePosition = useRef({ top: 0, right: 0 })
  function enterChat() {
    if (!chatVisible)
      evidencePosition.current = {
        top: primary.current?.scrollTop ?? 0,
        right: reader.current?.scrollTop ?? 0,
      }
    if (!chatVisible && isMobile() && !overlay.current) {
      rememberWorkspace()
      const resumeChat = crypto.randomUUID()
      chatFrames.current.set(resumeChat, {
        key: conversationKey,
        top: 0,
        right: 0,
        draft: '',
        pageStart: 0,
      })
      window.history.pushState(
        { ...window.history.state, resumeChat, chatLayer: true },
        '',
        window.location.href,
      )
    }
    play(false)
    chat(conversationKey)
  }
  function exitChat() {
    if (window.history.state?.chatLayer && !overlay.current) {
      window.history.back()
      return
    }
    chat('')
    requestAnimationFrame(() => {
      primary.current?.scrollTo(0, evidencePosition.current.top)
      reader.current?.scrollTo(0, evidencePosition.current.right)
      document.querySelector<HTMLButtonElement>('.resume-talk')?.focus({ preventScroll: true })
    })
  }
  function setThread(t: Thread) {
    saveThreads((all) => ({ ...all, [conversationKey]: t }))
    reader.current?.scrollTo(0, 0)
  }
  function inspectProof(s: Selection) {
    if (!withinBound(s, chatLimit)) return
    if (!panels.hasRight) {
      if (!overlay.current) {
        rememberWorkspace()
        sourceBefore.current = document.activeElement as HTMLElement
        window.history.pushState(
          { ...window.history.state, articlePopup: true },
          '',
          window.location.href,
        )
        overlay.current = true
      }
      show('evidence')
    } else {
      panels.toggle('right', false)
      reader.current?.scrollTo(0, 0)
    }
  }
  function unhookPopup() {
    if (!overlay.current) return
    overlay.current = false
    if (window.history.state?.articlePopup)
      window.history.replaceState(
        { ...window.history.state, articlePopup: false },
        '',
        window.location.href,
      )
  }
  function closeEvidence() {
    if (overlay.current && window.history.state?.articlePopup) {
      window.history.back()
      return
    }
    dismiss()
  }
  function toTimeline(id: string, stamp: string, key = '', ix?: number) {
    if (!parseWall(stamp) || visibleKey(stamp) > visibleKey(wall())) return
    const sheet = overlay.current && window.history.state?.articlePopup
    unhookPopup()
    if (chatVisible) {
      if (!sheet) rememberWorkspace()
      const state = { returnLabel: '问答' }
      if (sheet) window.history.replaceState(state, '', window.location.href)
      else window.history.pushState(state, '', window.location.href)
      returnTo('问答')
    }
    change(id, key)
    if (key && ix !== undefined) selectFragment({ id: key, ix })
    setTime(stamp)
    if (key) panels.toggle('right', false)
  }
  function proofContent(modal = false) {
    return citation ? (
      <ProofFromChat
        item={citation}
        stories={stories}
        records={archive}
        modal={modal}
        onTimeline={toTimeline}
        onSelect={(v) => {
          if (thread) setThread({ ...thread, selected: v })
        }}
      />
    ) : chatVisible ? (
      <div className="empty proof-empty">
        <FileSearch />
        <p>本次回答暂无可展示的原句</p>
        <small>选择有出处的回答，再查看原文。</small>
      </div>
    ) : readerProps ? (
      <Reader key={chosen?.id} modal={modal} {...readerProps} />
    ) : (
      <div className="empty">请先选择一条有来源的材料。</div>
    )
  }
  function openIntake(text = '', code = '') {
    const draft = backedOut.current
    const resume = !text && !code && draft?.s === story.id && draft.at === at
    seedWith({ text: resume ? draft.text : text, code })
    backedOut.current = null
    show('add')
  }
  const writeStocks: SaveStocks = async (add, remove, expected) => {
    const next = await safeStore((fresh) => {
      if (expected && expected.join() !== (fresh.stocks ?? []).join())
        throw Error('自选股有变化，请重新打开后核对。')
      return pickStocks(fresh, add, remove)
    })
    return next?.stocks ?? null
  }
  function showStockEvents(codes: string[]) {
    const { events, hit, miss } = byStocks(stories, codes)
    limitList(codes.length > 0)
    tab(false)
    search('')
    panels.toggle('left', false)
    if (events.length) change(events[0].id, '', true)
    show(isMobile() ? 'library' : null)
    if (!isMobile())
      tell(
        codes.length
          ? '已匹配 ' +
              hit.length +
              ' / ' +
              codes.length +
              ' 只自选股，' +
              events.length +
              ' 个事件' +
              (miss.length ? '，' + miss.length + ' 只暂未覆盖' : '')
          : '已清空自选股，保留事件关注',
      )
  }
  async function stockClick() {
    const codes = await writeStocks(stockSelected ? [] : [code], stockSelected ? [code] : [])
    if (!codes) return
    if (!stockSelected) {
      limitList(true)
      tab(false)
      panels.toggle('left', false)
      search('')
    } else if (picksOnly && !codes.length) limitList(false)
    else if (picksOnly) {
      const rest = byStocks(stories, codes).events
      if (rest.length && !rest.includes(story)) change(rest[0].id, '', true)
    }
    tell(stockSelected ? '已移出本机自选，事件关注保持不变' : '已加到本机自选，按代码自动归集事件')
  }

  function selectPicks() {
    tab(false)
    limitList(true)
    search('')
    if (!picked.events.includes(story) && picked.events.length) {
      change(picked.events[0].id, '', true)
      if (isMobile()) show('library')
    }
  }
  const boundedArchive = useMemo(
    () => (publicCut ? publicSnapshot(archive, publicCut) : undefined),
    [archive, publicCut],
  )
  const matches = navList.filter((item) => {
    const s = boundedArchive && !item.own ? storyAt(item, boundedArchive) : item
    return [s.name, s.short, s.code, s.question, stockAliases[s.code] ?? '', ...s.terms]
      .join(' ')
      .toLowerCase()
      .includes(query.toLowerCase().trim())
  })
  function chooseLibrary(item: Story) {
    if (!publicCut || item.own) {
      change(item.id, '', true)
      return
    }
    const atOrBefore = stepsFor(
      archive.filter((r) => r.story === item.id && !r.local && !r.quarantined),
      publicCut,
    ).at(-1)?.at
    if (!atOrBefore) {
      setOutsideTime(item)
      show('outside-time')
      return
    }
    change(item.id, '', true)
    // Keep the horizon across issuers. Exact times embedded in a private
    // question are reduced to a visible public event for a different issuer.
    setTime(activeAnswer && !knownPoint ? atOrBefore : publicCut)
  }
  const currentShare = new URL(portable ? webHome : window.location.href)
  currentShare.search = ''
  currentShare.hash = new URLSearchParams({
    s: story.id,
    t: at,
    ...(excerpt ? { f: String(fragment.ix) } : {}),
    ...(chosen && !chosen.local && !chosen.quarantined && vis.some((e) => e.id === chosen.id)
      ? { r: chosen.id }
      : {}),
  }).toString()
  const localShare = !!(story.own || localCount || question)
  const waiting = decision.tone === 'amber' || decision.tone === 'warning' || decision.tone === 'muted'
  useEffect(() => {
    function sync() {
      const fresh = initial()
      if (fresh.warning) {
        warning(fresh.warning)
        return
      }
      if (JSON.stringify(fresh.ledger) === JSON.stringify(ledger)) return
      if (!fresh.ledger.extras.length) {
        setRecordQuery('')
        setRecordFilter('all')
      }
      setLedger(fresh.ledger)
      warning('')
      const state = window.history.state
      if (state?.privatePage && state.localRecord && !findRecord(fresh.ledger, state.localRecord)) {
        setPage({ view: 'invalid' })
        show(null)
      }
      if (story.own && !fresh.ledger.own.some((s) => s.id === story.id)) {
        setStory(builtIn[0].id)
        setTime('')
        setFocus('')
        if (panel !== 'add') show(null)
        tell('当前事件已在另一页面删除')
      } else if (
        chosen?.local &&
        !fresh.ledger.extras.some((e) => e.story === story.id && e.id === chosen.id)
      ) {
        setFocus('')
        setTime('')
        if (panel === 'move' || panel === 'evidence' || panel === 'amend') show(null)
      }
    }
    function external(e: StorageEvent) {
      if (e.key === STORAGE || e.key === null) sync()
    }
    window.addEventListener('storage', external)
    window.addEventListener('focus', sync)
    window.addEventListener('pageshow', sync)
    return () => {
      window.removeEventListener('storage', external)
      window.removeEventListener('focus', sync)
      window.removeEventListener('pageshow', sync)
    }
  }, [ledger, story.id, story.own, chosen?.id, panel])
  useEffect(() => {
    const onFocus = () => updateDate(localNow())
    window.addEventListener('focus', onFocus)
    const timer = setInterval(onFocus, 60000)
    return () => {
      window.removeEventListener('focus', onFocus)
      clearInterval(timer)
    }
  }, [])
  useEffect(() => {
    if (!toast) return
    const id = setTimeout(() => tell(''), 2400)
    return () => clearTimeout(id)
  }, [toast])
  useEffect(() => {
    if (!playing) return
    if (index >= points.length - 1) {
      play(false)
      return
    }
    const timer = window.setTimeout(() => {
      setTime(points[index + 1].at)
      setFocus(points[index + 1].type === 'source' ? points[index + 1].key : '')
    }, 2900)
    return () => clearTimeout(timer)
  }, [playing, index, points])
  useEffect(() => {
    reader.current?.scrollTo(0, 0)
  }, [chosen?.id])
  useEffect(() => {
    if (panel) play(false)
  }, [panel])
  useEffect(() => {
    if (invalid || page || overlay.current) return
    if (outOfList) {
      if (window.location.hash)
        window.history.replaceState(
          { picks: true },
          '',
          window.location.pathname + window.location.search,
        )
      return
    }
    if (story.own || localShare || !playing) {
      const local = new URL(window.location.href)
      local.hash = story.own || localShare ? '' : currentShare.hash
      const localRecord = chosen?.local ? chosen.id : undefined
      if (local.href !== window.location.href || localRecord !== window.history.state?.localRecord)
        window.history.replaceState({ returnLabel, localRecord }, '', local.href)
    }
  }, [
    story.id,
    at,
    chosen?.id,
    excerpt,
    playing,
    localShare,
    invalid,
    page,
    returnLabel,
    outOfList,
    panel,
  ])
  // Push after the URL has settled, so mobile Back closes the top sheet
  // without losing the replay position or returning to the referring site.
  useEffect(() => {
    const sheet =
      !page &&
      !!panel &&
      [
        'library',
        'compare',
        'evidence',
        'add',
        'help',
        'share',
        'save-turn',
        'outside-time',
        'stocks',
      ].includes(panel)
    if (sheet && !overlay.current && window.innerWidth <= 1100) {
      sourceBefore.current = document.activeElement as HTMLElement
      window.history.pushState({ ...window.history.state, articlePopup: true }, '', window.location.href)
      overlay.current = true
    } else if (overlay.current && (!panel || page)) {
      unhookPopup()
      if (!page && !invalid && !localShare && !outOfList)
        window.history.replaceState({ returnLabel }, '', currentShare.href)
    }
  }, [panel, page])
  useEffect(() => {
    document.title = page ? titles[page.view] + ' · 见微' : '见微 · 投资事件追踪'
    if (page) pageTitle.current?.focus({ preventScroll: true })
  }, [page?.view])
  useEffect(() => {
    function onHash() {
      if (overlay.current && !window.history.state?.articlePopup) {
        overlay.current = false
        const field = document.querySelector<HTMLTextAreaElement>('.text-box textarea')
        if (field && field.value.trim() && !privateInput(field.value)) {
          const active = new URLSearchParams(window.location.hash.slice(1))
          const id = active.get('s'),
            instant = active.get('t')
          if (id && instant && parseWall(instant))
            backedOut.current = { s: id, at: instant, text: field.value }
        }
        setBookmark(undefined)
        setNoteError('')
        show(null)
        requestAnimationFrame(() => sourceBefore.current?.focus({ preventScroll: true }))
        return
      }
      const restored = chatFrames.current.get(window.history.state?.resumeChat)
      comeBack.current = restored ?? null
      chat(restored?.key ?? '')
      if (restored)
        requestAnimationFrame(() => {
          document.querySelector('.messages')?.scrollTo(0, restored.top)
          reader.current?.scrollTo(0, restored.right)
          window.scrollTo(0, restored.pageStart)
        })
      const spot = window.history.state?.readingSpot
      if (!restored && spot && !readPage())
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            primary.current?.scrollTo(0, spot.main)
            reader.current?.scrollTo(0, spot.side)
            window.scrollTo(0, spot.window)
          }),
        )
      tell('')
      const next = readPage()
      if (next?.view === 'notices')
        setNoticeQuery(searches.current.get(window.history.state?.noticeKey) ?? '')
      setPage(next)
      returnTo(window.history.state?.returnLabel ?? '')
      play(false)
      const q = workspaceParams(next)
      const local = !q.get('s')
        ? findRecord(initial().ledger, window.history.state?.localRecord)
        : undefined
      setStory(q.get('s') || local?.story || builtIn[0].id)
      setTime(
        q.get('scope') === 'empty'
          ? 'empty'
          : window.history.state?.latest === q.get('s') + '@' + q.get('t')
            ? ''
            : q.get('t') || local?.askedAt || '',
      )
      setFocus(q.get('r') || local?.id || '')
      setShared(q.get('r') ?? '')
      selectFragment({ id: q.get('r') ?? '', ix: q.has('f') ? Number(q.get('f')) : -1 })
      preferOrigins(false)
      tab(window.history.state?.following === true)
      show(null)
    }
    window.addEventListener('hashchange', onHash)
    window.addEventListener('popstate', onHash)
    return () => {
      window.removeEventListener('hashchange', onHash)
      window.removeEventListener('popstate', onHash)
    }
  }, [])
  function rememberWorkspace() {
    const resumeChat = chatVisible ? crypto.randomUUID() : undefined
    if (resumeChat) {
      chatFrames.current.set(resumeChat, {
        key: conversationKey,
        top: document.querySelector('.messages')?.scrollTop ?? 0,
        right: reader.current?.scrollTop ?? 0,
        draft: document.querySelector<HTMLInputElement>('.composer input')?.value ?? '',
        pageStart: window.scrollY,
      })
    }
    window.history.replaceState(
      {
        ...window.history.state,
        following,
        resumeChat,
        latest: time ? undefined : story.id + '@' + at,
        readingSpot: {
          main: primary.current?.scrollTop ?? 0,
          side: reader.current?.scrollTop ?? 0,
          window: window.scrollY,
        },
      },
      '',
      window.location.href,
    )
  }
  function navigate(next: Subpage, replace = false) {
    unhookPopup()
    if (!replace && page?.view === next.view) return
    if (!replace && next.view === 'notices') setNoticeQuery('')
    tell('')
    const url = new URL(window.location.href)
    url.search = ''
    url.hash = pageAddress(next)
    const privatePage =
      (next.view === 'compare' || next.view === 'notices') && next.local ? next : undefined
    const localRecord = chosen?.local ? chosen.id : undefined
    const workspace =
      localRecord || story.own
        ? undefined
        : { s: story.id, t: at, r: chosen?.id ?? '', ...(excerpt ? { f: String(fragment.ix) } : {}) }
    if (replace) {
      window.history.replaceState({ ...window.history.state, privatePage }, '', url)
    } else {
      if (!page) rememberWorkspace()
      window.history.pushState(
        {
          parent: page ? titles[page.view] : '事件追踪',
          privatePage,
          localRecord,
          workspace,
          following,
        },
        '',
        url,
      )
      window.scrollTo(0, 0)
    }
    setPage(next)
    play(false)
    dismiss()
  }
  function updateNotices(filter: Filters, action?: 'open' | 'close') {
    if (page?.view !== 'notices') return
    const next = {
      view: 'notices',
      ...filter,
      local: !!(page.local && filter.until && filter.until === page.until),
    } as const
    const state = window.history.state
    // On narrow screens the preview takes over most of the viewport.
    // Allow Back to restore the result list, even after opening a sibling.
    if (action === 'open' && !page.selected) {
      const key = crypto.randomUUID()
      searches.current.set(key, noticeQuery)
      window.history.pushState(
        { ...state, noticeKey: key, noticeBack: true, privatePage: next.local ? next : undefined },
        '',
        pageAddress(next),
      )
      setPage(next)
    } else if (action === 'close' && state?.noticeBack) {
      back()
    } else {
      if (!next.selected && state?.noticeBack)
        window.history.replaceState({ ...state, noticeBack: false }, '', window.location.href)
      navigate(next, true)
    }
  }
  function back() {
    tell('')
    if (window.history.state?.parent || window.history.state?.noticeBack || returnLabel) {
      window.history.back()
      return
    }
    const id = page?.view === 'compare' && compareStory ? compareStory.id : builtIn[0].id
    const until = page?.view === 'compare' ? page.until : undefined
    window.history.replaceState(null, '', window.location.pathname + window.location.search)
    setPage(null)
    returnTo('')
    setStory(id)
    setTime(until ?? '')
    setFocus('')
    tab(false)
    setShared('')
    play(false)
    dismiss()
    window.scrollTo(0, 0)
  }
  function leavePage() {
    tell('')
    if (!page) return
    const label = titles[page.view]
    window.history.pushState({ returnLabel: label }, '', window.location.pathname)
    setPage(null)
    returnTo(label)
    window.scrollTo(0, 0)
  }
  function openReading(id: string, until: string, r = '') {
    change(id, r)
    setTime(until)
    if (r && window.innerWidth <= 1100) show('evidence')
  }
  function openRecord(r: Evidence) {
    change(r.story, r.id)
    if (window.innerWidth <= 1100) show('evidence')
  }
  function compare(id: string, until: string, from?: string, to?: string) {
    const local = !builtIn.some((s) => s.id === id) || (id === story.id && localShare)
    navigate({ view: 'compare', storyId: id, until, from, to, local })
  }
  async function remember(id: string, stamp: string | null) {
    const result = await safeStore((fresh) => setCheckpoint(fresh, id, stamp, archive))
    if (result) tell(stamp ? '已记到 ' + stamp : '已清除阅读位置')
    return !!result
  }
  async function clearPersonal(expected: Ledger) {
    const result = await safeStore((fresh) => {
      if (JSON.stringify(fresh) !== JSON.stringify(expected))
        throw Error('其他页面已更新记录，请重新确认清空。')
      return { ...empty }
    })
    if (!result) return false
    saveThreads({})
    chat('')
    limitList(false)
    chatFrames.current.clear()
    backedOut.current = null
    comeBack.current = null
    setRecordFilter('all')
    setRecordQuery('')
    if (story.own || chosen?.local || window.history.state?.localRecord) {
      window.history.replaceState(
        { ...window.history.state, localRecord: undefined, workspace: undefined, following: false },
        '',
        window.location.href,
      )
      tab(false)
      setStory(builtIn[0].id)
      setFocus('')
      setTime('')
    }
    tell('已清空本机记录')
    return true
  }
  async function store(edit: Edit) {
    const next = await updateLedger(edit)
    setLedger(next)
    warning('')
    return next
  }
  async function safeStore(edit: Edit) {
    try {
      return await store(edit)
    } catch (e) {
      warning((e as Error).message)
    }
  }
  const recoveryStarted = useRef(false)
  useEffect(() => {
    if (recoveryStarted.current) return
    recoveryStarted.current = true
    for (const { id, desired } of interruptedFollows()) void saveFollow(id, desired)
  }, [])
  async function saveFollow(id: string, desired: boolean) {
    const done = queueFollow(id, desired)
    return safeStore((fresh) => follow(fresh, id, desired)).finally(done)
  }
  async function favorite(id: string) {
    const has = ledger.follows.includes(id)
    const next = await saveFollow(id, !has)
    if (!next) return
    tell(
      has
        ? '已取消关注'
        : id === story.id && latestReadable
          ? '已关注，点「记到这里」保存阅读位置'
          : '已添加到我的关注',
    )
    if (has && following && id === story.id && next.follows.length) change(next.follows[0], '', true)
  }
  function change(id: string, r = '', keepTab = false) {
    unhookPopup()
    selectFragment({ id: '', ix: -1 })
    chat('')
    if (!keepTab && !picked.events.some((s) => s.id === id)) limitList(false)
    leavePage()
    play(false)
    const note = ledger.extras.find((e) => e.id === r && e.story === id)
    setTime(note?.askedAt ?? '')
    setShared('')
    preferOrigins(false)
    setFocus(r)
    setStory(id)
    search('')
    readingPosition.current = null
    bump((x) => x + 1)
    if (!keepTab) tab(false)
    show(null)
    primary.current?.scrollTo(0, 0)
    window.scrollTo(0, 0)
  }
  function go(i: number) {
    if (i < 0 || i >= points.length) return
    chat('')
    play(false)
    setShared('')
    selectFragment({ id: '', ix: -1 })
    setTime(i === points.length - 1 ? '' : points[i].at)
    setFocus(i === points.length - 1 || points[i].type === 'expiry' ? '' : points[i].key)
    reader.current?.scrollTo(0, 0)
  }
  function jump(id: string) {
    const matching = rows.find((e) => e.id === id)
    const i = points.findIndex(
      (p) => p.key === id || p.at === matching?.published || 'expiry-' + p.at === id,
    )
    if (i >= 0) {
      go(i)
      if (!id.startsWith('expiry-')) setFocus(id)
      show(null)
      primary.current?.scrollTo(0, 0)
      window.scrollTo(0, 0)
    }
  }
  function view(e: Evidence, quote?: string) {
    selectFragment({ id: e.id, ix: quote ? [e.quote, ...(e.also ?? [])].indexOf(quote) : -1 })
    play(false)
    setFocus(e.id)
    if (e.askedAt) setTime(e.askedAt)
    reader.current?.scrollTo(0, 0)
    if (!panels.hasRight) show('evidence')
    else {
      panels.toggle('right', false)
      show(null)
    }
  }
  async function saved(draft: Draft, destination: string) {
    const next = await store((fresh) => {
      const dest = destination ? requireStory(fresh, destination) : undefined
      return addLocal(draft, dest, fresh, [...archive, ...fresh.extras]).ledger
    })
    const added = next.extras.at(-1)!
    change(added.story, added.id)
    if (added.askedAt) setTime(added.askedAt)
    tell('已保存在本机，可从「本机记录」找回')
  }
  async function remove(e: Evidence) {
    if (!e.local) return
    const next = await safeStore((fresh) => changeNote(fresh, e))
    if (!next) return
    const keep = !story.own || next.own.some((s) => s.id === e.story)
    change(keep ? e.story : builtIn[0].id)
    tell('已删除本机线索')
  }
  async function relocate(e: Evidence) {
    if (!e.local || !moveTo || e.story === moveTo) return
    if (!(await safeStore((fresh) => changeNote(fresh, e, moveTo)))) return
    change(moveTo, e.id)
    tell('已调整归属，请重新核对来源')
  }
  async function saveBookmark() {
    if (!bookmark || noteBusy) return
    const { text, answer } = bookmark
    setNoteBusy(true)
    setNoteError('')
    try {
      if (!parseWall(answer.at) || answer.kind === 'blocked' || answer.kind === 'later')
        throw Error('核对时点无效，请重新查证。')
      const visible = atTime(
        archive.filter((x) => x.story === answer.storyId && !x.local),
        answer.at,
      )
      if (
        !answer.citations.every((c) =>
          visible.some((x) => x.id === c.id && (x.quote === c.quote || x.also?.includes(c.quote))),
        )
      )
        throw Error('材料已变化，请重新核对后保存。')
      const draft: Draft = {
        ...blankDraft(),
        text,
        kind: '提问',
        role: 'context',
        askedAt: answer.at,
        short: answer.title.slice(0, 80),
      }
      await store(
        (fresh) =>
          addLocal(draft, requireStory(fresh, answer.storyId), fresh, [...archive, ...fresh.extras])
            .ledger,
      )
      dismiss()
      tell('已保存提问和核对时点，可在本机记录中查看')
    } catch (e) {
      setNoteError(e instanceof Error ? e.message : '未能保存，请检查本机存储。')
    } finally {
      setNoteBusy(false)
    }
  }
  function cancelSourceEdit() {
    if (!page && window.innerWidth <= 1100 && chosen) show('evidence')
    else dismiss()
  }
  function dismiss() {
    if (overlay.current && window.history.state?.articlePopup && !page) {
      window.history.back()
      return
    }
    setBookmark(undefined)
    setNoteError('')
    seedWith({})
    show(null)
  }
  function switchTab(on: boolean) {
    if (page) leavePage()
    chat('')
    panels.toggle('left', false)
    limitList(false)
    tab(on)
    search('')
    if (on) {
      if (favorites.length && !record) {
        change(favorites[0].id, '', true)
        if (isMobile()) show('library')
      }
    }
  }
  const library = (
    <>
      <div className="library-title">
        {panels.hasLeft && panels.rail('left')}
        <h2>事件库</h2>
        <span>{!panels.hasLeft ? '共 ' + navList.length + ' 个事件' : navList.length}</span>
        <button className="pick-action" onClick={() => show('stocks')}>
          {ledger.stocks?.length ? (
            <>
              <Settings2 />
              管理自选
            </>
          ) : (
            <>
              <ListPlus />
              导入自选
            </>
          )}
        </button>
      </div>
      <label className="search">
        <Search />
        <input
          value={query}
          aria-label="搜索公司或事件"
          placeholder="股票代码、简称或事件"
          onChange={(e) => search(e.target.value)}
        />
        {query && (
          <button className="icon" aria-label="清空搜索" onClick={() => search('')}>
            <X />
          </button>
        )}
      </label>
      <>
        <div className="pick-tabs" aria-label="事件范围">
          <button
            onClick={() => {
              limitList(false)
              tab(false)
              search('')
            }}
            aria-pressed={!picksOnly && !following}
          >
            全部
          </button>
          <button onClick={selectPicks} aria-pressed={picksOnly}>
            自选股{ledger.stocks?.length ? ' ' + ledger.stocks.length : ''}
          </button>
          <button aria-label="只看已关注" aria-pressed={following} onClick={() => switchTab(true)}>
            已关注
          </button>
        </div>
        {picksOnly && !!ledger.stocks?.length && (
          <div className="pick-review">
            已匹配 {picked.hit.length}/{ledger.stocks.length} 只 · {picked.events.length} 个事件
          </div>
        )}
      </>
      <div className="story-list">
        {picksOnly && !following && !ledger.stocks?.length && (
          <NoPicks select={() => limitList(false)} edit={() => show('stocks')} />
        )}
        {!matches.length && (following || !picksOnly || !!query) && (
          <div className="empty">
            {following && !favorites.length ? (
              <>
                <Star />
                <p>还没有关注的事件</p>
                <small>点击事件旁的星标，回来看后续变化。</small>
                <button
                  className="mini"
                  onClick={() => {
                    tab(false)
                    search('')
                  }}
                >
                  浏览事件库
                </button>
              </>
            ) : (
              <>
                <SearchX />
                <p>没有匹配的事件</p>
                <button className="mini" onClick={() => search('')}>
                  清空搜索
                </button>
              </>
            )}
          </div>
        )}
        {matches.map((s) => {
          const selected = displaySubject.id === s.id
          const per = all.filter((e) => e.story === s.id && e.kind !== '提问')
          const publicInfo = per.filter((r) => !r.local && !r.quarantined)
          const fromChat =
            selected && activeAnswer?.at && parseWall(activeAnswer.at) ? activeAnswer.at : ''
          const reading = s.own ? '' : publicCut
          const limit = reading || date + ' 23:59:59'
          const available =
            reading && boundedArchive ? boundedArchive.filter((e) => e.story === s.id) : publicInfo
          const real = reading ? storyAt(s, available) : s
          const last = atTime(s.own ? per : available, limit).at(-1)
          const emptyAt = reading && !available.length
          const d = reading ? decide(available, limit) : selected ? decision : decide(per, limit)
          const example = s.own
            ? s.question
            : emptyAt
              ? '当时暂无材料，查看其他时点'
              : reading
                ? '当时披露了什么？'
                : questions[s.id]
          const association =
            picksOnly && !following && !ledger.stocks?.includes(s.code)
              ? ledger.stocks?.find((c) => watches(real, c))
              : undefined
          const star = ledger.follows.includes(s.id)
          return (
            <div className={'story-item ' + (selected ? 'on' : '')} key={s.id}>
              <StockLink name={s.name} code={s.code} className="list-stock" />
              <button
                aria-current={selected ? 'page' : undefined}
                className="case-button"
                data-testid={'story-' + s.id}
                onClick={() => chooseLibrary(s)}
              >
                <strong>
                  {real.short}
                  {!emptyAt && <span className={'state ' + d.tone}>{d.status}</span>}
                </strong>
                <span className="case-example">{example}</span>
                <span className="case-info">
                  {reading
                    ? (fromChat ? '问答截至 ' : '回放至 ') + reading
                    : last
                      ? (s.own ? '本机记录 ' : '公开披露 ') + last.published.slice(0, 10)
                      : '该时点暂无已收录披露'}
                  {!reading && !s.own && per.some((x) => x.local) ? ' · 另有本机线索' : ''}
                </span>
                {association && (
                  <small>
                    关联 {association} · {real.links.find((link) => link.code === association)?.role}
                  </small>
                )}
              </button>
              <button
                className={'icon star ' + (star ? 'star-on' : '')}
                aria-label={(star ? '取消关注' : '关注') + real.name + real.short}
                aria-pressed={star}
                onClick={() => favorite(s.id)}
              >
                <Star />
              </button>
            </div>
          )
        })}
      </div>
      {!following && picksOnly && (
        <StockGaps
          codes={picked.miss.filter((c) => !query || c.includes(query.toUpperCase().trim()))}
          add={(c) => openIntake(c + ' ', c)}
          edit={() => show('stocks')}
        />
      )}
      <div className="side-end">
        <button onClick={() => navigate({ view: 'records' })}>
          <FolderOpen />
          最近保存{ledger.extras.length ? ' · ' + ledger.extras.length : ''}
          <ChevronRight />
        </button>
        <p>
          {portable ? '离线案例 · 非实时资讯' : '历史案例 · 非实时资讯'}
          <br />
          仅供信息核对，不构成投资建议
        </p>
      </div>
    </>
  )
  const readerProps = chosen
    ? {
        item: chosen,
        at,
        status: decision.status,
        conflict: decision.status === '证据冲突' ? decision.affected : undefined,
        lead,
        story: asOfStory,
        reference: excerpt,
        visible: vis,
        select: view,
        jump,
        onDelete: remove,
        onAmend: (e: Evidence) => {
          setEditing(e)
          show('amend')
        },
        onRelink: () => {
          move('')
          show('move')
        },
        onCompare: comparisons.some((p) => p.a === chosen.id || p.b === chosen.id)
          ? () => show('compare')
          : undefined,
      }
    : undefined
  if (invalid && !page)
    return (
      <main className="boot">
        <section role="alert">
          <AlertTriangle />
          <h1>无法还原这次回放</h1>
          <p>{invalid} 本次未使用末条材料代替。</p>
          <button className="primary" onClick={() => change(builtIn[0].id)}>
            打开事件库
          </button>
          {story.id === storyKey && points.length > 0 && (
            <button className="secondary" onClick={() => go(0)}>
              查看首条披露
            </button>
          )}
        </section>
      </main>
    )
  return (
    <>
      <header className="mast">
        <button className="wordmark" aria-label="见微首页" onClick={() => change(builtIn[0].id)}>
          <img src="./mark.svg" alt="" />
          <span>见微</span>
        </button>
        <nav aria-label="主导航">
          <button
            className={!page || page.view === 'compare' ? 'active' : ''}
            aria-current={!page || page.view === 'compare' ? 'page' : undefined}
            onClick={() => switchTab(false)}
          >
            事件追踪
          </button>
          <button
            className={page?.view === 'watch' ? 'active' : ''}
            aria-current={page?.view === 'watch' ? 'page' : undefined}
            onClick={() => navigate({ view: 'watch' })}
          >
            我的关注
          </button>
          <button
            className={page?.view === 'notices' ? 'active' : ''}
            aria-current={page?.view === 'notices' ? 'page' : undefined}
            onClick={() => {
              if (page?.view === 'notices') return
              const until =
                page?.view === 'compare'
                  ? (page.to ?? page.until)
                  : !page && (publicCut || future || question?.askedAt)
                    ? publicCut || at
                    : undefined
              const local =
                !!until &&
                (page?.view === 'compare' ? page.local : localShare || (!!activeAnswer && !knownPoint))
              const subject = page?.view === 'compare' ? compareStory : displaySubject
              const issuer = until && subject && !subject.own ? subject.id : undefined
              navigate({ view: 'notices', until, local, issuer })
            }}
          >
            公告库
          </button>
          <button
            className={page?.view === 'records' ? 'active' : ''}
            aria-current={page?.view === 'records' ? 'page' : undefined}
            onClick={() => {
              if (page?.view !== 'records') navigate({ view: 'records' })
            }}
          >
            本机记录
          </button>
        </nav>
        <div className="tools">
          {!portable && (
            <a className="example-entry" href={hostAddress} target="_blank" rel="noreferrer">
              问财 · 资讯接入示例
            </a>
          )}
          {!page && !panels.hasLeft && (
            <button className="mini drawer-link" onClick={() => show('library')} aria-label="切换事件">
              <PanelLeft />
              事件库
            </button>
          )}
          <button
            className="icon"
            aria-label="使用说明和判定规则"
            title="使用说明和判定规则"
            onClick={() => show('help')}
          >
            <CircleHelp />
          </button>
          <i />
          <button
            className="primary add"
            aria-label="AI 核对线索，添加线索"
            onClick={() => openIntake()}
          >
            <Plus />
            <span>添加线索</span>
          </button>
        </div>
      </header>
      {warn && (
        <div className="warning-strip" role="alert">
          <AlertTriangle />
          {warn}
        </div>
      )}
      {page ? (
        <main className={'page-shell page-' + page.view}>
          <button className="page-return" onClick={back}>
            <ArrowLeft />
            返回
            {window.history.state?.noticeBack
              ? '公告列表'
              : (window.history.state?.parent ?? '事件追踪')}
          </button>
          <h1 className="page-heading" ref={pageTitle} tabIndex={-1}>
            {titles[page.view]}
          </h1>
          <div className="page-body">
            {page.view === 'watch' && (
              <WatchPage
                stories={favorites}
                rows={all}
                marks={ledger.marks ?? {}}
                current={{ storyId: story.id, at: latestReadable?.at ?? at }}
                onOpen={openReading}
                onMark={remember}
                onCompare={(id, from, to) => compare(id, to, from, to)}
                onBrowse={() => {
                  switchTab(false)
                  if (window.matchMedia('(max-width: 800px)').matches) show('library')
                }}
              />
            )}
            {page.view === 'compare' && compareStory && (
              <ComparePage
                story={compareStory}
                rows={trackedRows(compareStory, all)}
                until={page.until ?? page.to ?? date}
                from={page.from}
                to={page.to}
                onRange={(from, to) => navigate({ ...page, from, to }, true)}
                onOpen={openReading}
              />
            )}
            {page.view === 'notices' && (
              <NoticesPage
                stories={builtIn}
                rows={archive}
                query={noticeQuery}
                onQuery={noteSearch}
                until={page.until}
                local={page.local}
                issuer={page.issuer}
                selected={page.selected}
                onFilter={updateNotices}
                onOpen={openReading}
              />
            )}
            {page.view === 'records' && (
              <RecordsPage
                ledger={ledger}
                stories={stories}
                filter={recordFilter}
                query={recordQuery}
                onQuery={setRecordQuery}
                onFilter={setRecordFilter}
                onOpen={openRecord}
                onAmend={(r) => {
                  setEditing(r)
                  show('amend')
                }}
                onAdd={() => show('add')}
                onClear={clearPersonal}
              />
            )}
            {(page.view === 'invalid' || (page.view === 'compare' && !compareStory)) && (
              <div className="page-missing">
                <p role="alert">
                  {window.location.hash.includes('range=local')
                    ? '这个截止时点来自本机记录。请从保存提问的浏览器重新打开，或在公告库手动选时间。'
                    : '链接中的事件或时点无效，未加载其他结论。'}
                </p>
                <button className="secondary" onClick={() => change(builtIn[0].id)}>
                  打开事件库
                </button>
              </div>
            )}
          </div>
        </main>
      ) : (
        <div className={'workspace ' + (panels.dragging ? 'dragging' : '')} style={panels.sizes}>
          <aside
            className={'library ' + (!panels.showLeft ? 'closed' : '')}
            id="events-panel"
            aria-label="事件库"
          >
            {panels.showLeft ? library : panels.hasLeft ? panels.rail('left') : null}
          </aside>
          {panels.bar('left')}
          <main className="desk-center">
            {outOfList && following ? (
              <div className="empty no-selected">
                <Star />
                <h1>{favorites.length ? '选择已关注的事件' : '还没有关注的事件'}</h1>
                <p>点事件旁的星标，再到「我的关注」查看变化。</p>
                <button className="secondary" onClick={() => switchTab(false)}>
                  查看全部事件
                </button>
              </div>
            ) : outOfList ? (
              <div className="empty no-selected">
                <SearchX />
                <h1>
                  {picked.events.length
                    ? '选择一条自选事件'
                    : ledger.stocks?.length
                      ? '自选股暂无匹配事件'
                      : '还没有本机自选股'}
                </h1>
                <p>
                  {picked.events.length
                    ? '自选股清单已有变化。'
                    : ledger.stocks?.length
                      ? '当前档案没有这些股票的材料。未收录不代表没有新消息。'
                      : '支持导入清单，按股票代码自动归集已收录事件。'}
                </p>
                <div>
                  {picked.events.length ? (
                    <button className="primary" onClick={() => change(picked.events[0].id, '', true)}>
                      查看{picked.events[0].name}
                    </button>
                  ) : (
                    <button className="primary" onClick={() => show('stocks')}>
                      {ledger.stocks?.length ? '管理自选' : '导入自选'}
                    </button>
                  )}
                  <button className="secondary" onClick={() => limitList(false)}>
                    浏览全部事件
                  </button>
                </div>
              </div>
            ) : (
              <Dialogue
                key={story.id}
                initialDraft={
                  chatVisible && comeBack.current?.key === conversationKey ? comeBack.current.draft : ''
                }
                story={story}
                stories={stories}
                records={archive}
                limit={chatLimit}
                labelTime={latestPublic?.published ?? at}
                thread={thread}
                setThread={setThread}
                open={chatVisible}
                onOpen={enterChat}
                onClose={exitChat}
                viewProof={inspectProof}
                onTimeline={toTimeline}
                onNote={(turn) => {
                  setBookmark(turn)
                  setNoteError('')
                  show('save-turn')
                }}
              >
                <div ref={primary} className="primary-pane" key={story.id}>
                  {returnLabel && (
                    <button className="event-back" onClick={back}>
                      <ArrowLeft />
                      返回{returnLabel}
                    </button>
                  )}
                  <div className="case-heading">
                    <div className="overline">
                      <StockLink name={story.name} code={story.code} className="issuer" />
                      {code && (
                        <button
                          className="watch-stock"
                          aria-label={stockSelected ? '从本机自选股移除' : '加入本机自选股'}
                          aria-pressed={stockSelected}
                          onClick={stockClick}
                          title={stockSelected ? '从本机自选股移除' : '加入本机自选股'}
                        >
                          {stockSelected ? (
                            <>
                              <Check />
                              已自选
                            </>
                          ) : (
                            <>
                              <Plus />
                              加自选
                            </>
                          )}
                        </button>
                      )}
                      <div className="case-tools">
                        {stockHref(story.code, 'market') && (
                          <>
                            <StockLink name={story.name} code={story.code} className="market-action">
                              行情
                            </StockLink>
                            <StockLink
                              name={story.name}
                              code={story.code}
                              className="news-action"
                              kind="news"
                            >
                              资讯
                            </StockLink>
                            <StockLink
                              name={story.name}
                              code={story.code}
                              className="filing-action"
                              kind="filings"
                            >
                              F10 公告
                            </StockLink>
                          </>
                        )}
                        <button
                          className={'icon mobile-star ' + (record ? 'star-on' : '')}
                          aria-label={record ? '取消关注本事件' : '关注本事件'}
                          title={record ? '取消关注本事件' : '关注本事件'}
                          aria-pressed={record}
                          onClick={() => favorite(story.id)}
                        >
                          <Star />
                          <span>
                            {record ? '已关注' : '关注'}
                            <span className="star-target">事件</span>
                          </span>
                        </button>
                        <button
                          className="icon"
                          aria-label="分享与导出"
                          title="分享与导出"
                          onClick={() => show('share')}
                        >
                          <Share2 />
                        </button>
                      </div>
                    </div>
                    <div className="historical">
                      <History />
                      {story.own ? '本机回放' : future || question?.askedAt ? '历史回放' : '历史档案'}
                      <span>
                        {future || question?.askedAt
                          ? '回放至 ' + at
                          : '截至 ' + (latestPublic?.published ?? at).slice(0, 10)}
                      </span>
                      <small className="local-only">自选仅本机</small>
                      {!panels.hasRight && chosen && (
                        <button onClick={() => view(chosen, excerpt)}>
                          <PanelRight />
                          看原文
                        </button>
                      )}
                    </div>
                    <h1 className={story.own ? '' : 'case-title'}>
                      {!story.own && heading.question.includes('，')
                        ? heading.question.split('，').map((chunk, i, parts) => (
                            <span key={i} className="title-phrase">
                              {chunk}
                              {i + 1 < parts.length ? '，' : ''}
                            </span>
                          ))
                        : heading.question}
                    </h1>
                    <div className="answer" aria-live="polite">
                      <h2 className={decision.tone}>
                        {waiting ? (
                          decision.expiry ? (
                            <CalendarClock />
                          ) : decision.tone === 'warning' ? (
                            <AlertTriangle />
                          ) : (
                            <PauseCircle />
                          )
                        ) : (
                          <CircleCheck className="checked" />
                        )}
                        <span>
                          <span data-testid="status">{decision.status}</span>
                          {decision.status === '过户已完成' &&
                          lead?.role === 'transfer' &&
                          lead.also?.some((q) => /尚需.*支付/.test(q))
                            ? '，尾款待付'
                            : ''}
                        </span>
                      </h2>
                      <p data-testid="summary">{decision.summary}</p>
                    </div>
                    <div className="evidence-actions">
                      {lead && (
                        <button className="mini" onClick={() => view(lead)}>
                          <FileSearch />
                          查看依据{lead.number && <span className="proof-number"> · {lead.number}</span>}
                          <ChevronRight />
                        </button>
                      )}
                      {decision.status === '证据冲突' && decision.affected && (
                        <button className="mini" onClick={() => view(decision.affected!)}>
                          <ArrowLeftRight />
                          查看另一份依据
                        </button>
                      )}
                      {comparisons.length > 0 && (
                        <button className="mini" onClick={() => show('compare')}>
                          <ArrowLeftRight />
                          说法对照 {comparisons.length}
                        </button>
                      )}
                      {compareSteps.length >= 2 && latestReadable && (
                        <button className="mini compare-time" onClick={() => compare(story.id, at)}>
                          <GitCompareArrows />
                          时点对比
                        </button>
                      )}
                      <span className="evidence-total">
                        {vis.length} 份材料 · {rootGroups(vis).length} 组来源
                      </span>
                      {lead?.validThrough && <span className="quiet">有效至 {lead.validThrough}</span>}
                    </div>
                    {record && (
                      <div className="mark-row">
                        {latestReadable && (
                          <button
                            className="mini"
                            aria-pressed={recorded}
                            onClick={() => remember(story.id, recorded ? null : latestReadable.at)}
                          >
                            <Bookmark />
                            {recorded ? '已记到这里' : '记到这里'}
                          </button>
                        )}
                        <button className="mini" onClick={() => navigate({ view: 'watch' })}>
                          查看关注变化
                          <ChevronRight />
                        </button>
                      </div>
                    )}
                    {sharedItem && (
                      <button className="mini shared-item" onClick={() => view(sharedItem)}>
                        <Link2 />
                        查看分享材料 · {sharedItem.published.slice(5, 10).replace('-', '.')}{' '}
                        {sharedItem.source}
                        <ChevronRight />
                      </button>
                    )}
                    {question && (
                      <button className="mini saved-question" onClick={() => view(question)}>
                        <History />
                        <span>
                          {question.askedAt ? '按提问时点回看 · ' + question.askedAt : '我的提问'}
                          <br />
                          {question.label}
                        </span>
                        <ChevronRight />
                      </button>
                    )}
                    {current && at !== current.at && (
                      <p className="cutoff-note">
                        截至 {at}，{future ? '最近节点' : '档案末条'}为 {current?.at}。
                        {!future && '此后进展未收录。'}
                      </p>
                    )}
                    {localCount > 0 && !story.own && (
                      <p className="local-note">
                        <Info />
                        {protectedClaim
                          ? '存在相反的本机说法，未覆盖已核对的披露。'
                          : '含 ' +
                            localCount +
                            ' 条本机线索。' +
                            (latestPublic
                              ? '公开材料截至 ' +
                                latestPublic.published.slice(0, 10) +
                                '，判断仅针对当时的事项。'
                              : '本时点未收录公开材料。')}
                      </p>
                    )}
                    {current ? (
                      <Player
                        cutoff={at}
                        points={points}
                        index={index}
                        go={go}
                        latest={() => go(points.length - 1)}
                        playing={playing}
                        play={() => {
                          if (!playing && index === points.length - 1) go(0)
                          play(!playing)
                        }}
                      />
                    ) : (
                      <button className="mini" onClick={() => go(0)}>
                        查看首条披露
                        <ChevronRight />
                      </button>
                    )}
                  </div>
                  <Timeline
                    key={story.id + timing}
                    position={readingPosition}
                    startOrigins={startOrigins}
                    rows={vis}
                    selected={chosen}
                    select={view}
                    points={points}
                    index={index}
                    jump={jump}
                    story={asOfStory}
                    openAudit={held && !future ? () => view(held) : undefined}
                  />
                </div>
              </Dialogue>
            )}
          </main>
          {panels.bar('right')}
          <aside
            className={'reader ' + (panels.showRight ? '' : 'closed')}
            id="evidence-panel"
            ref={reader}
            aria-label="原文核对"
          >
            {panels.hasRight && panels.rail('right')}
            {panels.showRight &&
              (outOfList ? (
                <p className="empty proof-empty">选择有材料的事件后，可在此核对原文。</p>
              ) : (
                proofContent()
              ))}
          </aside>
        </div>
      )}
      <QuoteHelp />
      {toast && (
        <div className="toast" role="status">
          <Check />
          {toast}
        </div>
      )}
      {panel === 'outside-time' && outsideTime && (
        <Dialog title={outsideTime.name + ' · 当前时点暂无材料'} onClose={dismiss}>
          <p>截至 {publicCut}，档案中没有这只股票的可核对材料。未收录不能证明事情没有发生。</p>
          <div className="range-options">
            <button className="secondary" onClick={dismiss}>
              保留当前回放
            </button>
            <button className="primary" onClick={() => change(outsideTime.id, '', true)}>
              退出回放，打开完整档案
            </button>
          </div>
        </Dialog>
      )}
      {panel === 'help' && (
        <Dialog title="使用说明与判定规则" onClose={dismiss}>
          <Help archive={archive} integration={hostAddress} />
        </Dialog>
      )}
      {panel === 'save-turn' && bookmark && (
        <Dialog title="保存到本机记录" onClose={dismiss}>
          <p className="quiet">
            {stories.find((s) => s.id === bookmark.answer.storyId)?.name} · 截至 {bookmark.answer.at}
            {bookmark.answer.at.length === 10 ? ' 日末' : ''}
          </p>
          <h3>{bookmark.text}</h3>
          <p>核对主题 · {bookmark.answer.title}</p>
          <p className="quiet">只在本机保存这条问题、主题和回放位置。提问不计入公开证据。</p>
          {noteError && <p role="alert">{noteError}</p>}
          <button className="primary" onClick={saveBookmark} disabled={noteBusy}>
            {noteBusy ? '正在保存' : '确认保存'}
          </button>
          <button className="secondary" onClick={dismiss} disabled={noteBusy}>
            取消
          </button>
        </Dialog>
      )}
      {panel === 'stocks' && (
        <StockPicker
          stories={stories}
          stocks={ledger.stocks ?? []}
          save={writeStocks}
          apply={showStockEvents}
          close={() => show(isMobile() ? 'library' : null)}
        />
      )}
      {panel === 'add' && (
        <Dialog
          title="AI 核对线索"
          onClose={() => {
            const returnToList = seed.code && isMobile()
            dismiss()
            if (returnToList) show('library')
          }}
          size="intake"
        >
          <Intake
            initialText={seed.text}
            initialCode={seed.code}
            all={all}
            stories={stories}
            replay={
              page?.view === 'notices'
                ? page.until
                  ? { at: page.until }
                  : undefined
                : page?.view === 'compare' && (page.to || page.until)
                  ? { story: page.storyId, at: (page.to || page.until)! }
                  : !page && (publicCut || future || at !== current?.at)
                    ? { story: displaySubject.id, at: publicCut || at }
                    : undefined
            }
            saved={saved}
            open={(id, key, until, origin) => {
              change(id, key)
              if (until) setTime(until)
              if (origin) {
                preferOrigins(true)
                requestAnimationFrame(() =>
                  document.querySelector('.timeline')?.scrollIntoView({ block: 'start' }),
                )
              } else if (window.innerWidth <= 1100 && key) show('evidence')
            }}
          />
        </Dialog>
      )}
      {panel === 'compare' && (
        <Dialog title="说法对照" onClose={closeEvidence} size="wide">
          <Comparisons story={asOfStory} visible={vis} decision={decision} choose={view} />
        </Dialog>
      )}
      {panel === 'library' && (
        <Dialog title="切换事件" onClose={closeEvidence} size="library-drawer">
          {library}
        </Dialog>
      )}
      {panel === 'evidence' && (chatVisible || readerProps) && (
        <Dialog
          title={chatVisible ? '回答出处' : '原文核对'}
          onClose={closeEvidence}
          size="source-dialog"
        >
          {proofContent(true)}
        </Dialog>
      )}
      {panel === 'share' && (
        <Dialog title="分享与导出" onClose={dismiss}>
          <h3>{heading.question}</h3>
          <p className="quiet">
            截至 {at}
            {at.length === 10 ? ' 日末' : ''} · {vis.length} 份可用材料，按公开披露回放
          </p>
          {!localShare ? (
            <>
              <p>
                链接会保留当前回放节点和所选证据，不含个人记录。
                {portable && '链接指向网页版，需要联网打开。'}
              </p>
              <input
                aria-label="分享地址"
                className="full"
                value={currentShare.href}
                readOnly
                onFocus={(e) => e.target.select()}
              />
              <button
                className="primary"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(currentShare.href)
                    tell('链接已复制')
                    dismiss()
                  } catch {
                    document.querySelector<HTMLInputElement>('[aria-label=分享地址]')?.select()
                  }
                }}
              >
                <Link2 />
                复制链接
              </button>
            </>
          ) : (
            <p>本次回放包含个人线索，分享链接无法还原。可导出到本机，分享前请检查隐私。</p>
          )}
          <button
            className="secondary"
            onClick={() => {
              saveText(
                '见微-' + story.name + '-' + at.slice(0, 10) + '.md',
                report(story, question ? [...vis, question] : vis, decision, at),
              )
              dismiss()
            }}
          >
            <Download />
            导出核对报告
          </button>
        </Dialog>
      )}
      {panel === 'amend' && editing && (
        <Dialog title="补充来源" size="intake" onClose={cancelSourceEdit}>
          <AmendSource
            item={editing}
            cancel={cancelSourceEdit}
            save={async (draft) => {
              await store(
                (fresh) =>
                  addLocal(
                    draft,
                    requireStory(fresh, editing.story),
                    fresh,
                    [...archive, ...fresh.extras],
                    new Date(),
                    editing,
                  ).ledger,
              )
              if (page?.view === 'records') {
                dismiss()
                tell('来源已更新，保留首次录入时间')
                return
              }
              change(editing.story, editing.id)
              if (draft.kind !== '提问') setTime('')
              if (window.innerWidth <= 1100) show('evidence')
              tell('来源已更新，保留首次录入时间')
            }}
          />
        </Dialog>
      )}
      {panel === 'move' && chosen && (
        <Dialog title="调整线索归属" onClose={cancelSourceEdit}>
          <p>移动后需重新核对，其他版本和公开原件原位保留。</p>
          <label>
            选择事件
            <select className="full" value={moveTo} onChange={(e) => move(e.target.value)}>
              <option value="">请选择</option>
              {stories
                .filter((s) => s.id !== story.id)
                .map((s) => (
                  <option value={s.id} key={s.id}>
                    {s.question}
                  </option>
                ))}
            </select>
          </label>
          <button className="primary" disabled={!moveTo} onClick={() => relocate(chosen)}>
            移动到这个事件
          </button>
        </Dialog>
      )}
    </>
  )
}
export default App
