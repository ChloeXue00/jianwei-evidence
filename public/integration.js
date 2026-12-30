// Only public article metadata and a sample watchlist live in this example host.
const posts = {
  cls: {
    title: '天价订单传闻引发直线涨停 三花智控回应：正在紧急核查',
    published: '2025-10-15 15:03:52',
    source: '财联社',
  },
  tp2: {
    title: '三花智控：获得机器人大额订单的传言不属实',
    published: '2025-10-15 22:32',
    source: '澎湃新闻',
  },
  sanhua: {
    title: '关于市场不实传言的澄清公告',
    published: '2025-10-16',
    source: '三花智控',
    number: '2025-093',
  },
  se4: {
    title: '关于重大资产购买的进展公告',
    published: '2025-03-01',
    source: '赛力斯',
    number: '2025-023',
  },
  se5: {
    title: '关于重大资产购买之标的资产完成过户的公告',
    published: '2025-04-01',
    source: '赛力斯',
    number: '2025-045',
  },
  finaldoc: {
    title: '关于重大资产购买的进展公告',
    published: '2025-09-30',
    source: '赛力斯',
    number: '2025-079',
  },
  lin1: {
    title: '2025 年度业绩预告',
    published: '2026-01-30',
    source: '林州重机',
    number: '2026-0002',
  },
  lin2: {
    title: '2025 年度业绩预告修正公告',
    published: '2026-04-28',
    source: '林州重机',
    number: '2026-0016',
  },
  lin3: {
    title: '2025 年年度报告摘要',
    published: '2026-04-29',
    source: '林州重机',
    number: '2026-0018',
  },
  gko: {
    title: '关于回购公司股份的进展公告',
    published: '2024-10-09',
    source: '国科微',
    number: '2024-049',
  },
  guo2: {
    title: '关于回购公司股份的进展公告',
    published: '2025-01-02',
    source: '国科微',
    number: '2025-001',
  },
  guo3: {
    title: '关于回购股份期限届满暨回购实施结果的公告',
    published: '2025-02-06',
    source: '国科微',
    number: '2025-011',
  },
}
const sample = {
  '002050': ['三花智控', '公司确认过订单金额吗？', ['cls', 'tp2', 'sanhua'], 2],
  601127: ['赛力斯', '股权过户时，钱付清了吗？', ['se4', 'se5', 'finaldoc'], 1],
  '002535': ['林州重机', '公司怎么解释修正原因？', ['lin1', 'lin2', 'lin3'], 1],
  300672: ['国科微', '回购到期就算完成吗？', ['gko', 'guo2', 'guo3'], 2],
  600519: ['贵州茅台', '有新的公司公告吗？', []],
}
const get = (k) => document.getElementById(k)
const base = ['002050', '601127', '002535', '300672', '600519']
let codes = [...base]
let code = codes[0]
let surface = 'wencai'
let article = ''
let upper = ''
let chatting = false
let badLink = false
let emptyScope = false
// A question stays in memory. Only a verified public milestone is serialized.
let publicAt = ''
const ids = {
  '002050': 'sanhua-order',
  601127: 'seres-yinwang',
  '002535': 'lin-earnings',
  300672: 'guoke-buyback',
}
const timeKey = (stamp) => stamp + ' 23:59:59'.slice(stamp.length - 10)
const valid = (stamp) => {
  if (!/^20\d\d-\d\d-\d\d(?: \d\d:\d\d(?::\d\d)?)?$/.test(stamp)) return false
  const p = timeKey(stamp).replace(' ', 'T')
  const parsed = new Date(p + '+08:00')
  return (
    Number.isFinite(+parsed) &&
    +parsed <= Date.now() &&
    new Date(+parsed + 28800000).toISOString().startsWith(p)
  )
}
// The ceiling survives stock, list and module changes. Only explicit
// actions establish it. Default examples merely select an article.
let focus = ''
let atEnd = false
function lock(stamp, anchor = '') {
  upper = stamp
  publicAt = anchor
  atEnd = false
}
get('latest').onclick = () => {
  badLink = emptyScope = false
  lock('')
  atEnd = true
  switchContext()
}
const check = get('check')
function drawList() {
  const list = get('stockset')
  list.replaceChildren()
  for (const k of codes) {
    const btn = document.createElement('button')
    btn.textContent = sample[k]?.[0] || k
    if (sample[k]) {
      const num = document.createElement('small')
      num.textContent = k
      btn.append(num)
    }
    btn.setAttribute('aria-pressed', String(k === code))
    btn.onclick = () => {
      if (k === code && !badLink) return
      badLink = atEnd = false
      code = k
      switchContext()
      btn.focus({ preventScroll: true })
    }
    list.append(btn)
  }
  get('codes').value = codes.join('，')
}
function choose(stock) {
  if (!stock) return
  code = stock
  if (!codes.includes(code)) {
    codes = [code, ...codes.slice(0, 49)]
    drawList()
  }
}
function switchContext(fromAnswer = false) {
  if (!fromAnswer) {
    focus = ''
    chatting = false
  }
  for (const [i, btn] of Array.from(get('stockset').children).entries()) {
    btn.setAttribute('aria-pressed', String(codes[i] === code))
    const tag = btn.querySelector('small')
    if (tag) tag.textContent = codes[i]
  }
  get('counts').textContent = ''
  const [name, question, links, current] = sample[code] || ['', '有新的公司公告吗？', []]
  const visible = emptyScope
    ? []
    : links.filter((id) => !upper || timeKey(posts[id].published) <= timeKey(upper))
  article = (atEnd || upper ? visible.at(-1) : visible[current]) || 'absent'
  get('contextName').textContent = '自选 · ' + name + ' ' + code
  if (!fromAnswer)
    get('question').value =
      emptyScope || surface === 'news' ? '' : atEnd || upper ? '当时披露了什么？' : question
  get('versions').replaceChildren()
  if (surface === 'news')
    for (const ref of visible) {
      const button = document.createElement('button')
      button.textContent = posts[ref].published.replace(/-/g, '.')
      button.onclick = () => {
        lock(posts[ref].published, posts[ref].published)
        switchContext()
      }
      button.setAttribute('data-id', ref)
      button.setAttribute('aria-pressed', String(ref === article))
      get('versions').append(button)
    }
  render(fromAnswer, true)
}
function address(tab) {
  const params = new URLSearchParams()
  if (ids[code]) params.set('s', ids[code])
  else params.set('scope', 'uncovered')
  if (emptyScope || (upper && !publicAt)) params.set('scope', 'empty')
  else if (publicAt) params.set('t', publicAt)
  else if (atEnd && ids[code]) params.set('scope', 'latest')
  return '#' + tab + '&' + params
}
function syncAddress() {
  const next = address(surface)
  if (next !== location.hash) history.replaceState(null, '', next)
  for (const tab of ['news', 'wencai']) get('tab-' + tab).href = address(tab)
  const post = surface === 'news' && posts[article]
  const target = post?.published || focus || publicAt
  const params = new URLSearchParams()
  if (ids[code]) params.set('s', ids[code])
  if (emptyScope || (upper && !target)) params.set('scope', 'empty')
  else if (target) {
    params.set('t', target)
    if (post) params.set('r', article)
  }
  get('home').href = document.querySelector('.brand').href = params.size ? './#' + params : './'
}
function render(fromAnswer = false, preview = false) {
  const news = surface === 'news'
  for (const key of ['news', 'wencai']) {
    if (key === surface) get('tab-' + key).setAttribute('aria-current', 'page')
    else get('tab-' + key).removeAttribute('aria-current')
  }
  get('ask-host').hidden = emptyScope || news || chatting
  get('tip').hidden = chatting
  get('news-host').hidden = emptyScope || !news
  get('headline').textContent = get('byline').textContent = ''
  const post = posts[article]
  if (news && !emptyScope) {
    get('headline').textContent =
      post?.title || (upper ? '截至该时点未收录这只股票的资讯' : '当前示例中没有对应资讯')
    get('byline').textContent = post
      ? [post.source, post.number, post.published].filter(Boolean).join(' · ')
      : ''
  }
  get('tip').textContent = emptyScope
    ? '切换股票或入口会保留当前范围。可回到档案末条查看已收录披露。'
    : news
      ? post
        ? '切换资讯日期，核对当时的判断。只有日期的公告按北京时间日末计入。'
        : '可切换至其他自选股或问财，查看当前范围内的已收录事件。'
      : '试着点击出处或直接追问。问题只在本页处理，切换自选股会重新核对。'
  get('bounded').hidden = !upper && !emptyScope
  get('time').textContent = emptyScope
    ? '此时暂无已收录的公开材料'
    : upper
      ? '核对至 ' + upper + (upper.length === 10 ? ' 日末' : '')
      : ''
  syncAddress()
  if (fromAnswer) return
  check.context = emptyScope
    ? { surface: 'news', code, articleId: 'absent', watchlist: [] }
    : {
        surface,
        code,
        watchlist: codes,
        ...(upper ? { at: upper } : {}),
        ...(news ? { articleId: article } : { question: get('question').value, preview }),
      }
}
function route() {
  const entry = new URLSearchParams(location.hash.slice(1))
  const selected = Object.keys(ids).find((k) => ids[k] === entry.get('s'))
  const time = entry.get('t') || ''
  surface = entry.has('news') ? 'news' : 'wencai'
  emptyScope = entry.get('scope') === 'empty'
  if (
    (entry.has('s') && !selected) ||
    (entry.has('t') && !valid(time)) ||
    entry.getAll('s').length > 1 ||
    entry.getAll('t').length > 1 ||
    entry.getAll('scope').length > 1
  ) {
    badLink = true
    if (
      (entry.has('t') && (!valid(time) || entry.getAll('t').length !== 1)) ||
      entry.getAll('scope').length > 1
    )
      emptyScope = true
    lock(emptyScope ? '' : time, Object.values(posts).some((p) => p.published === time) ? time : '')
    get('question').value = ''
    get('home').href = document.querySelector('.brand').href = './#scope=empty'
    get('bounded').hidden = true
    get('tip').hidden = false
    get('tab-wencai').href = address('wencai')
    get('tab-news').href = address('news')
    get('versions').replaceChildren()
    get('counts').textContent = get('headline').textContent = get('byline').textContent = ''
    drawList()
    check.context = null
    get('contextName').textContent = '链接中的标的或日期无效'
    get('ask-host').hidden = get('news-host').hidden = true
    get('tip').textContent = '请切换自选股或重新选择问财、资讯。'
    return
  }
  badLink = false
  choose(selected || (entry.get('scope') === 'uncovered' ? codes.find((k) => !ids[k]) || '600519' : ''))
  // Never copy an arbitrary inbound time into links. The child verifies all
  // other milestones against its integrity-checked catalog before forwarding.
  lock(
    emptyScope ? '' : time,
    !emptyScope && Object.values(posts).some((p) => p.published === time) ? time : '',
  )
  atEnd = !time && entry.get('scope') === 'latest'
  switchContext()
}
for (const tab of ['news', 'wencai']) {
  get('tab-' + tab).onclick = (e) => {
    if (badLink || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return
    e.preventDefault()
    if (surface === tab) return
    surface = tab
    switchContext()
  }
}
check.addEventListener('jw-subject', ({ detail }) => {
  if (emptyScope || badLink) return
  const resolved = Object.keys(ids).find((k) => ids[k] === detail?.id)
  const when = detail.at || upper
  if (!resolved || (when && !valid(when)) || (upper && when && timeKey(when) > timeKey(upper))) return
  if (detail.anchor && (!valid(detail.anchor) || !when || timeKey(detail.anchor) > timeKey(when))) return
  if (detail.focus && (!valid(detail.focus) || (when && timeKey(detail.focus) > timeKey(when)))) return
  if (detail.omit || detail.followup) get('question').value = ''
  focus = detail.focus
  if (resolved !== code || when !== upper || detail.anchor !== publicAt) {
    choose(resolved)
    lock(when, detail.anchor)
    switchContext(true)
  } else syncAddress()
})
check.addEventListener('jw-anchor', ({ detail }) => {
  if (
    !upper ||
    badLink ||
    emptyScope ||
    !valid(detail.anchor) ||
    timeKey(detail.anchor) > timeKey(upper)
  )
    return
  publicAt = detail.anchor
  syncAddress()
})
check.addEventListener('jw-matches', (e) => {
  if (badLink || emptyScope) return
  const r = e.detail
  for (const [i, btn] of Array.from(get('stockset').children).entries()) {
    const tag = btn.querySelector('small')
    if (!tag) continue
    const ev = r?.events.find((s) => s.code.split('.')[0] === codes[i])
    tag.textContent = codes[i] + (ev ? ' · ' + ev.topic : upper ? ' · 当时暂无材料' : ' · 档案暂无材料')
  }
  get('counts').textContent = r
    ? (upper || surface === 'news' ? '截至当时匹配 ' : '档案匹配 ') +
      r.matched +
      '/' +
      codes.length +
      ' 只 · ' +
      r.events.length +
      ' 个事件'
    : '当前输入无法核对'
})
check.addEventListener('jw-dialogue', (e) => {
  chatting = !!e.detail.open
  get('ask-host').hidden = emptyScope || badLink || surface === 'news' || chatting
  get('tip').hidden = chatting
  if (!chatting && check.getBoundingClientRect().top < 12)
    get('contextName').scrollIntoView({ block: 'center' })
})
get('search').onsubmit = (e) => {
  e.preventDefault()
  if (!get('question').value.trim()) {
    get('question').focus()
    return
  }
  focus = ''
  render()
  get('question').blur()
}
get('apply').onclick = () => {
  const arr = [
    ...new Set(
      get('codes')
        .value.normalize('NFKC')
        .trim()
        .split(/[\s,、;]+/)
        .filter(Boolean),
    ),
  ]
  if (
    !arr.length ||
    arr.length > 50 ||
    arr.some(
      (s) =>
        !/^(?:(?:60[0135]|68[89]|00[0-3]|30[01]|430|83\d|87\d|920)\d{3})$/.test(s) || s === '000000',
    )
  ) {
    get('error').textContent = '请输入 1 至 50 个有效的六位股票代码。'
    return
  }
  setList(arr)
}
function setList(arr) {
  codes = arr
  badLink = atEnd = false
  code = codes[0]
  get('error').textContent = ''
  get('edit').open = false
  drawList()
  switchContext()
}
get('reset').onclick = () => setList([...base])
window.addEventListener('hashchange', route)
drawList()
route()
