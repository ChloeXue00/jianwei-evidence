import { useEffect, useMemo, useRef, useState } from 'react'
import {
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
  Trash2,
  Clipboard,
  Link2,
  X,
} from 'lucide-react'
import { stories as builtIn } from './data/stories'
import type { Evidence } from './core/types'
import { empty, readLedger, STORAGE } from './core/data'
import { addLocal, type Draft } from './core/input'
import {
  updateLedger,
  changeNote,
  follow,
  requireStory,
  queueFollow,
  interruptedFollows,
  type Edit,
} from './core/ledger'
import { decide, stepsFor, pairsFor, atTime, opposes, rootGroups } from './core/engine'
import { wall, parseWall, visibleKey } from './core/time'
import { portable, webHome } from './core/edition'
import { report, saveText } from './core/export'
import { Dialog, Help } from './components/Shared'
import { Player, Timeline, Comparisons } from './components/Timeline'
import { Reader } from './components/Reader'
import { Intake, AmendSource } from './components/Intake'
type Panel =
  'help' | 'compare' | 'library' | 'evidence' | 'add' | 'share' | 'move' | 'personal' | 'amend' | null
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
const localNow = () => wall().slice(0, 10)
function App({ archive }: { archive: Evidence[] }) {
  const [start] = useState(initial)
  const [ledger, setLedger] = useState(start.ledger)
  const [warn, warning] = useState(start.warning)
  const [date, updateDate] = useState(localNow)
  const [location] = useState(() => new URLSearchParams(window.location.hash.slice(1)))
  const stories = useMemo(() => [...builtIn, ...ledger.own], [ledger.own])
  const all = useMemo(() => [...archive, ...ledger.extras], [archive, ledger.extras])
  // Keep a local selection across refresh in this history entry only. Never
  // put personal identifiers, content or a private replay time into the URL.
  const [restored] = useState(() =>
    !location.get('s')
      ? start.ledger.extras.find((x) => x.id === window.history.state?.localRecord)
      : undefined,
  )
  const [storyKey, setStory] = useState(location.get('s') ?? restored?.story ?? builtIn[0].id)
  const [startOrigins, preferOrigins] = useState(false)
  const [time, setTime] = useState(location.get('t') ?? restored?.askedAt ?? '')
  const [focus, setFocus] = useState(location.get('r') ?? restored?.id ?? '')
  const [editing, setEditing] = useState<Evidence>()
  const [shared, setShared] = useState(location.get('r') ?? '')
  const [panel, show] = useState<Panel>(null)
  const [following, tab] = useState(false)
  const [query, search] = useState('')
  const [playing, play] = useState(false)
  const [toast, tell] = useState('')
  const [moveTo, move] = useState('')
  const [confirm, clear] = useState(false)
  const [timing, bump] = useState(0)
  const primary = useRef<HTMLElement>(null)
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
    : time && !parseWall(time)
      ? '链接中的回放时间无效。'
      : index < 0 && !question?.askedAt
        ? '该时点之前没有可用的披露。'
        : ''
  const current = points[index]
  const at = time && parseWall(time) ? time : (current?.at ?? date)
  const vis = atTime(material, at)
  const future = index < points.length - 1
  const decision = decide(vis, at)
  const lead = decision.lead
  const held = rows.find((e) => e.quarantined)
  const chosen =
    question ??
    vis.find((e) => e.id === focus) ??
    (held && held.id === focus && !future ? held : undefined) ??
    lead
  const sharedItem = vis.find((e) => !e.local && e.id === shared && e.id !== lead?.id)
  const comparisons = pairsFor(story, vis)
  const record = ledger.follows.includes(story.id)
  const latestPublic = vis.filter((e) => !e.local).at(-1)
  const localCount = vis.filter((x) => x.local).length
  const protectedClaim = lead && !lead.local && vis.some((e) => e.local && opposes(lead.role, e.role))
  const favorites = stories.filter((s) => ledger.follows.includes(s.id))
  const navList = following ? favorites : stories
  const matches = navList.filter((s) =>
    [s.name, s.short, s.code, s.question, ...s.terms]
      .join(' ')
      .toLowerCase()
      .includes(query.toLowerCase().trim()),
  )
  const currentShare = new URL(portable ? webHome : window.location.href)
  currentShare.search = ''
  currentShare.hash = new URLSearchParams({
    s: story.id,
    t: at,
    ...(chosen && !chosen.local ? { r: chosen.id } : {}),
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
      clear(false)
      setLedger(fresh.ledger)
      warning('')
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
    const id = setTimeout(() => tell(''), 3600)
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
    if (invalid) return
    if (story.own || localShare || !playing) {
      const local = new URL(window.location.href)
      local.hash = story.own || localShare ? '' : currentShare.hash
      const localRecord = chosen?.local ? chosen.id : undefined
      if (local.href !== window.location.href || localRecord !== window.history.state?.localRecord)
        window.history.replaceState(localRecord ? { localRecord } : null, '', local.href)
    }
  }, [story.id, at, chosen?.id, playing, localShare, invalid])
  useEffect(() => {
    function onHash() {
      const q = new URLSearchParams(window.location.hash.slice(1))
      play(false)
      setStory(q.get('s') ?? builtIn[0].id)
      setTime(q.get('t') ?? '')
      setFocus(q.get('r') ?? '')
      setShared(q.get('r') ?? '')
      preferOrigins(false)
      tab(false)
      show(null)
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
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
    tell(has ? '已取消关注' : '已添加到我的关注')
    if (has && following && id === story.id && next.follows.length) change(next.follows[0], '', true)
  }
  function change(id: string, r = '', keepTab = false) {
    play(false)
    const note = ledger.extras.find((e) => e.id === r && e.story === id)
    setTime(note?.askedAt ?? '')
    setShared('')
    preferOrigins(false)
    setFocus(r)
    setStory(id)
    search('')
    bump((x) => x + 1)
    if (!keepTab) tab(false)
    show(null)
    primary.current?.scrollTo(0, 0)
    window.scrollTo(0, 0)
  }
  function go(i: number) {
    if (i < 0 || i >= points.length) return
    play(false)
    setShared('')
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
  function view(e: Evidence) {
    play(false)
    setFocus(e.id)
    if (e.askedAt) setTime(e.askedAt)
    reader.current?.scrollTo(0, 0)
    if (window.matchMedia('(max-width: 1100px)').matches) show('evidence')
    else show(null)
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
  function dismiss() {
    show(null)
    clear(false)
  }
  function switchTab(on: boolean) {
    tab(on)
    search('')
    if (on) {
      if (favorites.length && !record) change(favorites[0].id, '', true)
      if (window.matchMedia('(max-width: 800px)').matches) show('library')
    }
  }
  const library = (
    <>
      <div className="library-title">
        <h2>{following ? '我的关注' : '事件库'}</h2>
        <span>{navList.length}</span>
      </div>
      <label className="search">
        <Search />
        <input
          value={query}
          aria-label="搜索公司或事件"
          placeholder="搜索公司或事件"
          onChange={(e) => search(e.target.value)}
        />
        {query && (
          <button className="icon" aria-label="清空搜索" onClick={() => search('')}>
            <X />
          </button>
        )}
      </label>
      <div className="story-list">
        {!matches.length && (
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
          const selected = story.id === s.id
          const per = all.filter((e) => e.story === s.id)
          const latest = stepsFor(per, date + ' 23:59:59').at(-1)
          const chosenAt = selected ? at : (latest?.at ?? date)
          const datePrefix =
            selected && (future || at !== latest?.at) ? '回放至 ' : following ? '末条 ' : ''
          const d = selected ? decision : decide(per, date + ' 23:59:59')
          const star = ledger.follows.includes(s.id)
          return (
            <div className={'story-item ' + (selected ? 'on' : '')} key={s.id}>
              <button
                aria-current={selected ? 'page' : undefined}
                className="case-button"
                data-testid={'story-' + s.id}
                onClick={() => change(s.id, '', true)}
              >
                <strong>
                  {s.name} <span>{s.short}</span>
                </strong>
                <span className={datePrefix ? 'case-info dated' : 'case-info'}>
                  {s.code || '本机事件'}
                  <i />
                  <span>
                    {datePrefix}
                    {chosenAt.slice(0, 10)}
                  </span>
                </span>
                <span className={'state ' + d.tone}>
                  <i />
                  {d.status}
                  {s.own ? ' · 本机' : ''}
                </span>
              </button>
              <button
                className={'icon star ' + (star ? 'star-on' : '')}
                aria-label={(star ? '取消关注' : '关注') + s.name + s.short}
                aria-pressed={star}
                onClick={() => favorite(s.id)}
              >
                <Star />
              </button>
            </div>
          )
        })}
      </div>
      <div className="side-end">
        <button onClick={() => show('personal')}>
          <FolderOpen />
          本机记录{ledger.extras.length ? ' · ' + ledger.extras.length : ''}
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
        story,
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
  if (invalid)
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
          <button className={!following ? 'active' : ''} onClick={() => switchTab(false)}>
            事件追踪
          </button>
          <button className={following ? 'active' : ''} onClick={() => switchTab(true)}>
            我的关注
          </button>
        </nav>
        <div className="tools">
          <button
            className="icon"
            aria-label="使用说明和判定规则"
            title="使用说明和判定规则"
            onClick={() => show('help')}
          >
            <CircleHelp />
          </button>
          <i />
          <button className="primary add" aria-label="AI 核对线索，添加线索" onClick={() => show('add')}>
            <Plus />
            <span>
              AI 核对<span className="wide-text">线索</span>
            </span>
          </button>
        </div>
      </header>
      {warn && (
        <div className="warning-strip" role="alert">
          <AlertTriangle />
          {warn}
        </div>
      )}
      <div className="workspace">
        <aside className="library" aria-label="事件库">
          {library}
        </aside>
        <main ref={primary} className="primary-pane" key={story.id}>
          <div className="case-heading">
            <div className="overline">
              <button className="mini drawer-link" onClick={() => show('library')} aria-label="切换事件">
                <PanelLeft />
                事件库
                <ChevronRight />
              </button>
              <span className="ticker">{story.code || '自建'}</span>
              <span className="stock-name">{story.name}</span>
              <span className="divider" />
              <span className="history">
                <History />
                {story.own ? '本机回放' : '历史回放'}
              </span>
              <div className="case-tools">
                <button
                  className={'icon mobile-star ' + (record ? 'star-on' : '')}
                  aria-label={record ? '取消关注本事件' : '关注本事件'}
                  aria-pressed={record}
                  onClick={() => favorite(story.id)}
                >
                  <Star />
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
            <h1 className={story.own ? '' : 'case-title'}>{story.question}</h1>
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
                  {lead?.id === 'se5' ? '，尾款待付' : ''}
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
              <span className="evidence-total">
                {vis.length} 份材料 · {rootGroups(vis).length} 组来源
              </span>
              {lead?.validThrough && <span className="quiet">有效至 {lead.validThrough}</span>}
            </div>
            {sharedItem && (
              <button className="mini shared-item" onClick={() => view(sharedItem)}>
                <Link2 />
                查看分享材料 · {sharedItem.published.slice(5, 10).replace('-', '.')} {sharedItem.source}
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
            startOrigins={startOrigins}
            rows={vis}
            selected={chosen}
            select={view}
            points={points}
            index={index}
            jump={jump}
            story={story}
            openAudit={held && !future ? () => view(held) : undefined}
          />
        </main>
        <aside className="reader" ref={reader} aria-label="原文核对">
          {readerProps ? (
            <Reader key={chosen?.id} {...readerProps} />
          ) : (
            <div className="empty">请先选择一条有来源的材料。</div>
          )}
        </aside>
      </div>
      {toast && (
        <div className="toast" role="status">
          <Check />
          {toast}
        </div>
      )}
      {panel === 'help' && (
        <Dialog title="使用说明与判定规则" onClose={dismiss}>
          <Help archive={archive} />
        </Dialog>
      )}
      {panel === 'add' && (
        <Dialog title="AI 核对线索" onClose={dismiss} size="intake">
          <Intake
            all={all}
            stories={stories}
            replay={future || at !== current?.at ? { story: story.id, at } : undefined}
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
        <Dialog title="说法对照" onClose={dismiss} size="wide">
          <Comparisons story={story} visible={vis} decision={decision} choose={view} />
        </Dialog>
      )}
      {panel === 'library' && (
        <Dialog title="切换事件" onClose={dismiss} size="library-drawer">
          {library}
        </Dialog>
      )}
      {panel === 'evidence' && readerProps && (
        <Dialog title="原文核对" onClose={dismiss} size="source-dialog">
          <Reader key={chosen?.id} modal {...readerProps} />
        </Dialog>
      )}
      {panel === 'share' && (
        <Dialog title="分享与导出" onClose={dismiss}>
          <h3>{story.question}</h3>
          <p className="quiet">
            截至 {at} · {vis.length} 份可用材料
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
      {panel === 'personal' && (
        <Dialog title="本机记录" onClose={dismiss}>
          <div className="note-log">
            <h3>
              关注 {favorites.length} 个事件，保存{' '}
              {ledger.extras.filter((e) => e.kind !== '提问').length} 条线索
              {ledger.extras.some((e) => e.kind === '提问') &&
                '、' + ledger.extras.filter((e) => e.kind === '提问').length + ' 条提问'}
            </h3>
            <p className="quiet">个人记录只在本机浏览器保存。选择线索可补充来源、调整归属或删除。</p>
            {ledger.extras
              .slice()
              .reverse()
              .map((r) => (
                <button
                  className="log-entry"
                  key={r.id}
                  onClick={() => {
                    change(r.story, r.id)
                    if (window.innerWidth <= 1100) show('evidence')
                  }}
                >
                  <span>
                    {r.kind === '提问' && (
                      <>
                        <b>我的提问{r.askedAt && ' · ' + r.askedAt}</b>
                        <br />
                      </>
                    )}
                    {r.label}
                  </span>
                  <ChevronRight />
                </button>
              ))}
            <button
              className="secondary"
              disabled={!ledger.extras.length}
              onClick={() =>
                saveText('见微-个人记录.json', JSON.stringify(ledger, null, 2), 'application/json')
              }
            >
              <Clipboard />
              导出个人记录
            </button>
            {confirm ? (
              <button
                className="danger secondary"
                onClick={async () => {
                  if (
                    await safeStore((fresh) => {
                      if (JSON.stringify(fresh) !== JSON.stringify(ledger))
                        throw Error('其他页面已更新记录，请重新确认清空。')
                      return { ...empty }
                    })
                  ) {
                    dismiss()
                    change(builtIn[0].id)
                    tell('已清空本机记录')
                  }
                }}
              >
                确认清空线索和关注
              </button>
            ) : (
              <button
                className="secondary danger"
                disabled={!ledger.extras.length && !favorites.length}
                onClick={() => clear(true)}
              >
                <Trash2 />
                清空记录
              </button>
            )}
          </div>
        </Dialog>
      )}
      {panel === 'amend' && editing && (
        <Dialog title="补充来源" size="intake" onClose={dismiss}>
          <AmendSource
            item={editing}
            cancel={dismiss}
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
              change(editing.story, editing.id)
              if (draft.kind !== '提问') setTime('')
              if (window.innerWidth <= 1100) show('evidence')
              tell('来源已更新，保留首次录入时间')
            }}
          />
        </Dialog>
      )}
      {panel === 'move' && chosen && (
        <Dialog title="调整线索归属" onClose={dismiss}>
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
