import { sameOrigin } from './provenance.ts'
import { cite, field, finding, gap, line, role, type Finding, type Review } from './askCitations.ts'
import type { Evidence } from './types.ts'

// All numeric parsing is applied to original quotations, never the user’s
// text. Normalising a query removes signs and decimal separators.
const toNumber = (s?: string) =>
  s === undefined ? NaN : Number(s.replaceAll(',', '').replace('−', '-'))
const fixed = (n: number) =>
  n.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const windows = (s: string) =>
  Array.from(s.matchAll(/([-−]?[\d,]+(?:\.\d+)?)\s*[～~至]\s*([-−]?[\d,]+(?:\.\d+)?)/g), (m) => ({
    low: toNumber(m[1]),
    high: toNumber(m[2]),
    text: m[1] + ' 至 ' + m[2],
  }))
const profitText = /净利润(?:为|约)?\s*([-−]?[\d,]+(?:\.\d+)?)\s*万元/
const sharesText = /回购[^，。]*?([\d,]+)股/
const turnover = /([\d,]+(?:\.\d+)?)元[（(]([^）)]+交易费用)[）)]/
const lowerBound = /不低于(?:人民币)?([\d,]+(?:\.\d+)?)万元([（(]含[）)])?/

// Approval and publication may have different dates. Find the quoted date
// matching the event metadata, even if the list of excerpts is reordered.
export function approvalDate(plan?: Evidence) {
  if (!plan?.occurred) return
  const [year, month, day] = plan.occurred.split('-')
  const value = year + '年' + Number(month) + '月' + Number(day) + '日'
  return cite(plan, '董事会通过日', value)
}

function checkReports(t: string, r: Review): Finding | undefined {
  const official = role(r, 'deny')
  const reported = role(r, 'reported-deny')
  const interview = role(r, 'pending')
  const asksMoney = /币种|计价|价值|几亿|多少(?![个次份条家篇组])|价格|金额|美元|美金/.test(t)
  const asksIndependence =
    /同源|同一(?:消息源|信源|出处)|原始信源|独立|两家|两篇|多家|同时报道|也登了|各自确认|都证实|都确认|重复|几组|几份依据/.test(
      t,
    )
  const throughMedia = /报道|转述|转发|媒体|同花顺|天天基金|财联社|原始出处/.test(t)
  if (asksMoney && asksIndependence && throughMedia && !/多少(?:条|份|家|个|组)来源/.test(t)) {
    const amount = /([\d.,]+)\s*(亿|万)?\s*(美元|港元|欧元|人民币)/
    const rumor = r.use.find((row) => row.role === 'rumor' && field(row, amount))
    const source = line(rumor, amount, '报道中的传闻金额')
    const quoted = source?.quote.match(amount)
    if (!source || !quoted || !rumor) return gap('amount', '没有收录能够核对金额及币种的原始转述。')
    const candidates = r.use.filter(
      (row) => row.role === 'rumor' && row !== rumor && field(row, /核实|核查/),
    )
    const target = t.match(/同花顺|天天基金/)?.[0]
    const other = target ? candidates.find((row) => row.source.includes(target)) : candidates.at(-1)
    const status = line(other, /核实|核查/, '电话核实进度')
    const money = quoted[1] + ' ' + (quoted[2] ?? '') + quoted[3]
    if (!other || !status)
      return gap(
        'amount',
        source.source + '转述的 ' + money + ' 仅为传闻。尚缺另一篇对应报道，不能确认有多个独立来源。',
        source,
      )
    const same = sameOrigin(other, rumor)
    const origin = rumor.origin && other.origin === rumor.origin ? rumor.origin : '同一消息源'
    const provenance = same ? '两篇均来自' + origin + '，只计一组。' : '两篇出处不同，仍需核实原始依据。'
    const qualification = /若.*辟谣/.test(status.quote) ? '，若不实才会辟谣' : ''
    return finding(
      'amount',
      money + '仅为传闻',
      source.source +
        '转述金额，' +
        other.source +
        '写的是正在核实' +
        qualification +
        '。' +
        provenance +
        '不能算两次确认。',
      source,
      status,
    )
  }
  if (
    /前提|先满足|必要条件|得先|取决于|什么条件|在什么情况下/.test(t) &&
    /收入|增长|观点|券商|研报|预测|推测|量产|业务/.test(t)
  ) {
    const projection = r.use.find((row) => row.kind === '推测' && /有望|预计|可能/.test(row.quote))
    const clause = projection?.quote.match(/^(?:随着|如果|假设|在)(.+?)[，,](.+)$/)
    if (!projection || !clause) return gap('opinion', '可见材料中没有明确写出这项预测的前提。')
    return finding(
      'opinion',
      '前提是' + clause[1],
      projection.source + '转述的“' + clause[2] + '”是有条件的预测，不能证明订单已经签下。',
      cite(projection, '预期及前提'),
    )
  }
  if (
    /特斯拉|买方|采购方|客户|对方/.test(t) &&
    /去问|向.+求证|向.+询问|对方的?回复|向.+核实|对外传播|官方信息/.test(t) &&
    /否认|承认|回应|回复|怎么说|官方信息/.test(t)
  ) {
    const words = line(interview, /没有.*官方信息/, '对方答复')
    if (!interview || !words) return gap('buyer', '该时点没有可核对的对方答复。')
    return finding(
      'buyer',
      '不能据此认定对方否认下单',
      interview.source + '引述“' + words.quote + '”。这一表态既不确认，也未明确否认。',
      words,
    )
  }
  if (
    /原件|原文|交易所|正式公告/.test(t) &&
    /澄清|否认|辟谣|核查|核实/.test(t) &&
    !/两条证据|同源|几组|几条|采访|客户|金额/.test(t)
  ) {
    const media = /报道|转述|澎湃|媒体/.test(t)
    const excerpt = line(reported, /不属实/, '媒体转述')
    if (media && reported && excerpt) {
      return finding(
        'state',
        reported.source + '转述“' + excerpt.quote + '”',
        official
          ? '另有公司原件可核对。媒体转述的时间不能代替原件上线时间。'
          : '当时仅有报道，未收录交易所公告原件，无法倒推原件上线时间。',
        excerpt,
        cite(official, '公司原件'),
      )
    }
    if (!official)
      return gap('notice', '该时点未收录可核验的交易所正式澄清原件，无法断言公司已正式否认。')
  }
}

function checkEarnings(t: string, r: Review): Finding | undefined {
  const original = role(r, 'forecast'),
    correction = role(r, 'correct'),
    final = role(r, 'final'),
    reply = role(r, 'trace')
  const annual = /年报|年度报告|年终报告|审计|报表|最终值|实际值|实绩/.test(t)
  const compare = /修正|对比|比较|区间|范围|超出|落在|超预期|偏差/.test(t)
  const exact = /精确|原数|多少元|到分|单位为元|以元计|小数|换成元/.test(t)
  const table = /表格|原表|数据表|表内|表中|表里|财务指标/.test(t)
  const prose = /两处|正文|文字|文字描述|文中|文字里|以万元列|文字说明/.test(t)
  const response = /回复|质询|重述|复述/.test(t)
  if (/税率|递延|原因|为何|解释|为什么|扣非|非经常性损益/.test(t)) return
  const first = original && original.location.includes('万元') ? windows(original.quote)[0] : undefined
  const revised =
    correction && correction.location.includes('万元') ? windows(correction.quote).at(-1) : undefined
  const forecastOnly =
    !annual &&
    !response &&
    /预计|预告|净利|归母|盈亏|赚|亏/.test(t) &&
    (!correction || /初次|最初|第一次|初版/.test(t)) &&
    !/修正|更正|变化|后来|改了|改成|改到/.test(t)
  if (forecastOnly && /范围|区间|万元|多少|预盈|盈利|预亏|赚还是亏/.test(t)) {
    if (!original || !first) return gap('forecast', '缺少原预告中可以核对的区间或计量单位。')
    const sign = first.low > 0 ? '预计盈利' : first.high < 0 ? '预计亏损' : '盈亏未定'
    return finding(
      'forecast',
      '初次预告' + sign,
      (original.occurred ?? '该报告期') +
        '归母净利润预计为 ' +
        first.text +
        ' 万元。表中单位已是万元，预告未经审计。',
      cite(original, '原预计区间 · 万元'),
    )
  }
  if (!annual && !table && !response) return
  if (!final) {
    if (exact || /最终值|经审计|年报实绩/.test(t))
      return gap(
        'range',
        '该时点缺少年报中的经审计原数。业绩预告和修正区间均为预计值，不能填作最终净利润。',
      )
    return
  }
  const text = line(final, profitText, '年报摘要正文 · 万元')
  const raw = line(final, /归属.*净利润\s*[-−]?[\d,]+/, '年报摘要表格 · 元')
  const units = raw?.quote.match(/净利润\s*([-−]?[\d,]+(?:\.\d+)?)/)?.[1]
  const tenThousands = final.location.includes('单位为元') ? toNumber(units) / 10000 : NaN
  const rounded = Number(tenThousands.toFixed(2))
  const written = toNumber(text?.quote.match(profitText)?.[1])
  if (response && /万元|正文|文字|两处|摘要中|以万为单位/.test(t)) {
    const statement = line(reply, profitText, '回复原话 · 万元')
    const restated = toNumber(statement?.quote.match(profitText)?.[1])
    if (!statement || !text || !Number.isFinite(restated) || !Number.isFinite(written))
      return gap('response', '缺少可直接比较的回复或年报摘要万元原句。', statement, text)
    if (restated !== written)
      return gap('response', '回复与年报摘要所列金额不同，需要另核口径。', statement, text)
    if (table) {
      if (!raw || rounded !== written)
        return gap(
          'response',
          '表格原值与两处万元列示尚不能核平，需要核对单位和精度。',
          raw,
          text,
          statement,
        )
      return finding(
        'response',
        '回复与年报两处列示一致',
        '年报原表为 ' +
          units +
          ' 元。换算至万元保留两位小数，得到 ' +
          fixed(written) +
          ' 万元，与正文和回复相同。',
        raw,
        text,
        statement,
      )
    }
    return finding(
      'response',
      '回复沿用年报数值',
      '回复与年报摘要正文均列出 ' + fixed(written) + ' 万元，未显示再次修改。',
      statement,
      text,
    )
  }
  if (table && prose) {
    if (!raw || !text || !Number.isFinite(written) || !Number.isFinite(rounded))
      return gap('unit', '缺少年报表格、正文或单位说明，不能比较两个数。', raw, text)
    if (rounded !== written)
      return gap('unit', '原表换算成万元后与正文仍有差异，需要进一步核对。', raw, text)
    return finding(
      'unit',
      '表格和正文单位不同',
      '表格为 ' +
        units +
        ' 元，正文为 ' +
        fixed(written) +
        ' 万元。元数除以 10,000，按万元保留两位小数，二者一致。',
      raw,
      text,
    )
  }
  if (annual && compare && exact) {
    const revisedRef = cite(correction, '修正区间 · 万元')
    if (!raw || !Number.isFinite(tenThousands) || !revised || revised.low > revised.high)
      return gap('range', '缺少可比的年报原值或修正区间。', raw, revisedRef)
    const inside = tenThousands >= revised.low && tenThousands <= revised.high
    const verdict = inside
      ? '落在区间内，未超出。'
      : tenThousands < revised.low
        ? '低于区间下限。'
        : '高于区间上限。'
    return finding(
      'range',
      '年报归母净利润 ' + units + ' 元',
      '约 ' + fixed(tenThousands) + ' 万元。修正预告为 ' + revised.text + ' 万元，实绩' + verdict,
      raw,
      revisedRef,
    )
  }
}

function buybackTerms(t: string, r: Review): Finding | undefined {
  const plan = role(r, 'plan')
  const approval = approvalDate(plan)
  const vote = line(plan, /审议通过/, '董事会决议')
  const updates = r.use.filter((e) => e.role === 'update' || e.role === 'complete')
  const first = updates.find((e) => field(e, /首次回购.*[\d,]+股/))
  const firstRef = line(first, /首次回购.*[\d,]+股/, '首次回购数量')
  const limit = line(first, /不低于.*不超过/, '预算范围')
  const period = line(first, /实施期限/, '实施期限与起点')
  const done = role(r, 'complete')
  const wantsBudget = /上下限|上限|下限|最低|最多|边界|预算|资金范围|含本数|含不含|最高金额|达标/.test(t)
  const wantsPeriod = /期限|多久|多长时间|起算|开始算|几个月|从哪天算/.test(t)
  const wantsFirst = /首笔|第一笔|首次|第一次|头一笔/.test(t)
  const wantsVolume = /股数|多少股|多少万股|数量|几股|回购量|买了多少/.test(t)
  const wantsMoney = /成交额|成交金额|费用|手续费|佣金|金额|花了多少|成交总额|花了多[少大]/.test(t)
  const wantsResult = /终期|结果公告|实施结果|最终|做完|实施完毕|完成了|有没有完成|结束了/.test(t)
  const finished = line(done, /实施完毕/, '实施结果')
  if (wantsBudget && wantsPeriod) {
    const min = limit?.quote.match(lowerBound)
    const max = limit?.quote.match(/不超过(?:人民币)?([\d,]+(?:\.\d+)?)万元([（(]含[）)])?/)
    const term = period?.quote.match(/自(.+?)之日起(.+?个月内)/)
    if (!min || !max || !term) return gap('budget', '缺少同一方案的资金区间或期限原句。', limit, period)
    const inclusive = min[2] && max[2] ? '上下限均含本数。' : '未找到两端都含本数的说明。'
    const clock = '自' + term[1] + '之日起 ' + term[2] + '。'
    const date = /哪天|几月|几号|日期/.test(t) ? approval : undefined
    return finding(
      'budget',
      '预算 ' + min[1] + ' 万至 ' + max[1] + ' 万元',
      inclusive +
        clock +
        (date ? '对应 ' + date.quote + '。' : '') +
        (wantsFirst ? '不能从首次成交日另算。' : ''),
      limit,
      period,
      date,
    )
  }
  if (
    /董事会|审批日|通过方案|通过回购方案|审议通过|决议日/.test(t) &&
    /哪天|何时|日子|日期|几号|买到|买了|实际|实施了吗|已回购/.test(t) &&
    !wantsPeriod
  ) {
    if (!approval || !vote) return gap('plan', '暂时无法把董事会通过日与披露日期区分开。', vote)
    const actual = firstRef && /买|购入|实施|回购量/.test(t) ? firstRef : undefined
    return finding(
      'plan',
      approval.quote + ' 董事会通过回购方案',
      '通过方案本身不能证明已买入。' +
        (actual && first
          ? '另有 ' + first.published + ' 的首次回购披露。'
          : '仅看该公告不能确认实际回购量。'),
      approval,
      vote,
      actual,
    )
  }
  if (wantsFirst && /累计|已回购|加到|加上|相加|叠加|另加|还得加|重复计|两个数|加起来|合并/.test(t)) {
    const reportMonth = t.match(/(\d{1,2})月(?:的)?(?:进展|披露|公告)/)?.[1]
    const cutoffMonth = t.match(/(\d{1,2})月(?:底|末)/)?.[1]
    const progress = updates.findLast(
      (e) =>
        field(e, /累计回购/) &&
        (!reportMonth || Number(e.published.slice(5, 7)) === Number(reportMonth)) &&
        (!cutoffMonth || Number(e.occurred?.slice(5, 7)) === Number(cutoffMonth)),
    )
    const sum = line(progress, /累计回购/, '累计回购数量')
    const count = firstRef?.quote.match(sharesText)?.[1]
    const accumulated = sum?.quote.match(sharesText)?.[1]
    if (
      !count ||
      !accumulated ||
      !progress?.occurred ||
      !first?.occurred ||
      progress.occurred < first.occurred
    )
      return gap('quantity', '所选时点没有齐备的首次与累计股数，不能直接相加。', firstRef, sum)
    return finding(
      'quantity',
      '首次回购已计入累计数',
      '首次买入 ' +
        count +
        ' 股。截至 ' +
        progress.occurred +
        ' 累计 ' +
        accumulated +
        ' 股，无需再加首笔。',
      firstRef,
      sum,
    )
  }
  if (wantsBudget && wantsMoney && /下限|最低|达标|够不够|达到/.test(t)) {
    const interimOnly = /进展|阶段|年初|当时|年末/.test(t)
    const progress = updates.findLast((e) => (!interimOnly || e.role === 'update') && field(e, turnover))
    const sales = progress?.role === 'complete' ? '终期成交额' : '进展公告成交额'
    const paid = line(progress, turnover, sales)
    const floor =
      line(progress, lowerBound, '同份公告 · 最低金额') ?? line(first, lowerBound, '方案 · 最低金额')
    const amount = paid?.quote.match(turnover),
      minimum = floor?.quote.match(lowerBound)
    if (!amount || !minimum)
      return gap('threshold', '缺少可以直接对照的累计成交额或预算下限。', paid, floor)
    const met = toNumber(amount[1]) >= toNumber(minimum[1]) * 10000
    const source = finished ? '另有终期公告确认已实施完毕。' : '仅凭金额不能确认方案已实施完毕。'
    return finding(
      'threshold',
      met ? '达到下限不代表回购结束' : '该进展金额尚未达到下限',
      (interimOnly ? '该次进展披露成交 ' : '披露成交 ') +
        amount[1] +
        ' 元，' +
        amount[2] +
        '。下限 ' +
        minimum[1] +
        ' 万元' +
        (minimum[2] ? '（含）' : '') +
        '。' +
        source,
      paid,
      floor,
      finished,
    )
  }
  if (wantsResult && (wantsMoney || wantsVolume) && !/相加|叠加|加起来|重复计算/.test(t)) {
    if (!finished) {
      const expired = r.decision.expiry && period && approval && first?.validThrough
      const status = expired
        ? '董事会于 ' + approval.quote + ' 通过方案，按公告期限推算至 ' + expired + '，已届满。'
        : ''
      return gap(
        'outcome',
        status + '尚缺正式实施结果。进展金额不能当作最终成交额，无法断定完成或失败。',
        period,
        approval,
      )
    }
    const units = line(done, /累计回购/, '终期累计股数')
    const value = line(done, turnover, '终期成交金额')
    const count = units?.quote.match(sharesText)?.[1],
      amount = value?.quote.match(turnover)
    if ((wantsVolume && !count) || (wantsMoney && !amount))
      return gap('outcome', '已确认实施完毕，但结果公告中缺少所问的成交字段。', finished, units, value)
    return finding(
      'quantity',
      '结果公告确认回购实施完毕',
      [count ? '累计 ' + count + ' 股' : '', amount ? '成交 ' + amount[1] + ' 元，' + amount[2] : '']
        .filter(Boolean)
        .join('，') + '。',
      finished,
      units,
      value,
    )
  }
}

/** Resolve field combinations before the fallback to a single topic.
 * Every branch reads only the records in this time-bounded review. */
export function compoundFinding(t: string, r: Review): Finding | undefined {
  switch (r.use[0]?.story) {
    case 'sanhua-order':
      return checkReports(t, r)
    case 'lin-earnings':
      return checkEarnings(t, r)
    case 'guoke-buyback':
      return buybackTerms(t, r)
  }
}
