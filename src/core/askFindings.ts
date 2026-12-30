import { numberValue, ranges } from './graphFields.ts'
import { rootGroups } from './engine.ts'
import { focusFields } from './fields.ts'
import { orderAmounts } from './orderAmount.ts'
import { approvalDate } from './askCompound.ts'
import type { Evidence } from './types.ts'
import type { AskCitation } from './ask.ts'
import { cite, finding, gap, role, field, line, type Review, type Finding } from './askCitations.ts'
export { cite, finding, gap, type Finding } from './askCitations.ts'
export { compoundFinding } from './askCompound.ts'

export function countSources(t: string, rows: Evidence[]) {
  const groups = rootGroups(rows)
  if (
    rows[0]?.story === 'sanhua-order' &&
    /(?:几家|多少家|几条|几份|几组|几次|多少次).{0,5}(?:确认|证实)|(?:确认|证实).{0,6}(?:几家|多少家|几份|几条|几次|多少次)/.test(
      t,
    ) &&
    !/否认|澄清/.test(t)
  ) {
    const denial = rows.find((r) => r.role === 'deny' || r.role === 'confirm')
    const rumor = rows.find((r) => r.role === 'rumor')
    const report = groups.find((group) => group.some((row) => row.role === 'rumor'))
    const confirmations = groups.filter((g) => g.some((e) => e.role === 'confirm' && e.grade === 'A'))
    if (!confirmations.length)
      return finding(
        'confirmation',
        '没有能证实订单的原件',
        (report && report.length > 1
          ? report.length + ' 份传闻材料同属一组，没有一次构成公司对订单的确认。'
          : '转述无法证明交易成立。') +
          (denial?.role === 'deny' ? denial.detail : '目前不能确认订单属实。'),
        cite(denial, '公司披露'),
        cite(rumor, '转述示例'),
        line(
          report?.findLast((e) => /核实/.test(e.quote)),
          /核实/,
          '电话中的核实进度',
        ),
      )
  }
  const overall =
    /总共|所有|一共|总计|全部|目前有|总数/.test(t) ||
    !/同源|转述|转发|转载|同一|重复|澎湃|记者|多家|财联社|天天基金|同花顺|采访|独立|一组/.test(t)
  const byNotice = /澄清|否认|公告|澎湃/.test(t)
  const repeated = groups.filter((g) => g.length > 1)
  const family = byNotice
    ? groups.find((g) => g.some((e) => e.role === 'reported-deny' || e.role === 'deny'))
    : repeated[0]
  const title = rows.length + ' 份材料，' + groups.length + ' 组来源'
  if (family && family.length > 1 && !overall) {
    const shared = family.find((e) => e.origin)?.origin
    const description = shared ? '都指向 ' + shared + '。' : '依据同一份材料归在一起。'
    return finding(
      'groups',
      family.length + ' 份材料只计 1 组来源',
      family
        .slice(0, 3)
        .map((e) => e.source)
        .join('、') +
        (family.length > 3 ? '等' : '') +
        description +
        '重复转述不增加独立依据。',
      ...family.slice(0, 3).map((e) => cite(e, e.grade === 'A' ? '原件' : '同一出处')),
    )
  }
  return finding(
    'groups',
    title,
    repeated.length
      ? '同一采访或同一公告的转载合并计算。下方列出同源示例。'
      : '按原始出处合并。不同来源也可能是推测或仅有进展，需分别核验。',
    ...(repeated[0] ?? groups.slice(-3).map((g) => g[0]))
      .slice(0, 3)
      .map((e) => cite(e, e.grade === 'A' ? '公司披露' : e.kind)),
  )
}

export function orderFinding(t: string, r: Review): Finding | undefined {
  const denial = role(r, 'deny'),
    reported = role(r, 'reported-deny'),
    interview = role(r, 'pending')
  const claim = r.use.find((e) => e.role === 'rumor' && orderAmounts(e.quote).includes('usd'))
  if (/合同原文|合同原件|原始合同|订单原件|订单原文|有(?:真实|原始|签署|正式)?.?合同吗/.test(t))
    return gap(
      'contract',
      '该档案没有采购合同或下单原件。可查的是相关传闻及公开回应。',
      cite(denial, '公司澄清'),
      cite(claim, '转述'),
    )
  if (
    /(?:数字|金额|美元|数据|数额).*(?:出自|由谁|出处|来源|哪里来|最早|最先|哪一?[家篇条份](?:报道|材料|资讯))|(?:最早|最先).*?(?:金额|数字)/.test(
      t,
    )
  ) {
    if (!claim) return gap('amountSource', '没有收录给出原始币种和金额的对应报道。')
    return finding(
      'amountSource',
      '档案中最早见于' + claim.source,
      claim.published +
        ' 的材料标注来源为 ' +
        (claim.origin ?? claim.source) +
        '。这是最早收录的金额转述，无法据此确认首发者。',
      cite(claim, '金额转述'),
    )
  }
  if (
    /权重|可信度|哪[个条家]可靠|信谁|冲突|一条来源|能[否算].*证实/.test(t) &&
    /媒体|公告|报道|采访|公司|来源|可信|权重|冲突/.test(t)
  ) {
    if (!denial)
      return gap(
        'quality',
        '现在缺少公司原件，仅凭转述不能确认订单成立。',
        cite(reported ?? interview ?? claim, '当前材料'),
      )
    return finding(
      'quality',
      '核对这笔传言，优先看公司原件',
      '公告直接说明了这笔传言的核查结果。转述同一份澄清不会多出一份独立依据。',
      cite(denial, '澄清原件'),
      cite(reported, '媒体转述'),
    )
  }
  if (
    /公告编号|几号公告|公告.*哪一份|(?:公司|三花智控).{0,10}(?:发过|发表|发布|出具|出过|披露).{0,6}(?:文件|否认公告|澄清公告)/.test(
      t,
    )
  ) {
    return denial
      ? finding('notice', '澄清公告 ' + denial.number, denial.detail, cite(denial, '公司原件'))
      : gap('notice', '所选时点没有收录澄清原件。', cite(reported, '可见报道'))
  }
  if (
    /(?:客户|采购方|买方|下单方)(?:是哪|是谁|(?:是|是不是|是否是|到底是不是)特斯拉|名称|呢)|哪家公司是买方|谁下的单|哪家下单/.test(
      t,
    )
  ) {
    if (!claim || !claim.quote.includes('特斯拉'))
      return gap('customer', '当前档案缺少采购方的直接披露。')
    return finding(
      'customer',
      '传闻指向特斯拉，客户身份未获确认',
      denial ? denial.detail : '媒体转述无法证实实际交易对手。',
      cite(claim, '传闻中的客户'),
      cite(denial, '澄清范围'),
    )
  }
  const denialTime = /什么时候|哪天|几点|何时|时间|最早|最先|先后/.test(t) && /否认|辟谣|澄清/.test(t)
  if (
    !denialTime &&
    ((r.origin && !/金额|美元|价款/.test(t)) ||
      /首发|哪[儿里]传出|最先|最早|谁先[发传]|源头|原帖|发帖/.test(t))
  ) {
    const traces = r.use.filter((e) => e.role === 'trace')
    const report = r.use.find((e) => e.role === 'rumor')
    if (!r.origin)
      return gap(
        'origin',
        '现有材料无法确认首发者。',
        ...traces.slice(0, 2).map((e) => cite(e, '回溯线索')),
      )
    const missing = traces.find((e) => /删除/.test(e.quote))
    const comparison = traces.find((e) => /股吧/.test(e.quote))
    const stamp = field(missing, /发帖/)?.match(/\d+月\d+日\s*\d{1,2}:\d{2}/)?.[0]
    const history =
      missing && stamp
        ? missing.source +
          '追溯到 ' +
          stamp.replace('日', '日 ') +
          ' 的发帖，原帖已删除。' +
          (comparison
            ? comparison.source + '提到“' + comparison.quote + '”，无法排定两者先后或认定首发。'
            : '缺少原帖，不能确认首发者。')
        : r.decision.summary
    return finding(
      'origin',
      r.decision.status,
      history,
      ...(missing
        ? [line(missing, /发帖/, '发帖时间'), cite(missing, '原帖状态'), cite(comparison, '另一条线索')]
        : [cite(report, '最早收录的转述'), cite(comparison, '另一条线索')]),
    )
  }
  if (/采访|接听|致电|打电话|电话核实/.test(t)) {
    const phone = r.use.findLast((e) => e.role === 'rumor' && /核实/.test(e.quote))
    const statement = line(denial, /采访/, '公司对采访的说明')
    if (!statement)
      return gap(
        'interview',
        '电话核实中的说法不足以确认公司接受过媒体采访。',
        cite(phone, '报道中的电话答复'),
      )
    return finding(
      'interview',
      '公司称当天未接受媒体采访',
      (phone ? phone.source + '转述公司仍在核实。' : '') +
        '公告称“' +
        statement.quote +
        '”。不能由此推断公司从未接听电话。',
      statement,
      cite(phone, '电话答复'),
    )
  }
  if (
    /特斯拉(?:方面|一方|官方|那边|自己|公司)?(?:(?:有无|有没有|有没|有)(?:正式)?(?:回应|答复|回复|公开信息|表态|证实|确认|承认)|是否(?:有|已|曾)?(?:回应|回答|证实|表态|承认)|如何回应|咋说|怎么说|说了|回复|回应|答复|证实|表态|承认)|(?:客户|买方|对方|采购方)(?:有没|回应|回复|原话|答复|怎么说|说了|表态)|求证结果|没有可公开/.test(
      t,
    ) &&
    !/金额|美元|客户名|写明/.test(t)
  ) {
    if (!interview) return gap('buyer', '当时可见的材料中没有对方的直接答复。')
    return finding('buyer', '对方未提供可公开的信息', interview.detail, cite(interview, '采访原句'))
  }
  if (/量产|前景|有望|推测|观点|商业化|分析师|研报/.test(t)) {
    const opinion = r.use.findLast((e) => e.kind === '观点')
    const projection = r.use.find((e) => e.kind === '推测')
    if (!opinion && !projection) return gap('opinion', '该时点没有与本问题对应的研判原句。')
    return finding(
      'opinion',
      '行业判断不能证明订单成立',
      '预测有前提。确认这笔订单还需要直接披露。',
      cite(projection, '有条件的推测'),
      cite(opinion, '受访者观点'),
      cite(denial, '公司对具体传言的回应'),
    )
  }
  if (denial && /公告.*否认.*(?:特斯拉|客户).*单/.test(t) && !/金额|正式合同|币种/.test(t))
    return finding(
      'state',
      '公告否认的是大额订单传言',
      denial.detail + '无法据此判断其他业务往来。',
      cite(denial, '公告原句'),
      cite(claim, '传闻中的客户'),
    )
  if (
    /金额|多少钱|几亿|多少亿|美金|美元|港元|人民币|亿|汇率|折合|客户是谁|客户名称|哪[家个]客户|[谁哪家]下的单|合同额|公告.*(?:客户|特斯拉)|价格|价值/.test(
      t,
    )
  ) {
    const usd = claim?.quote
      .match(/[\d.]+\s*亿\s*美元/)?.[0]
      .replace(/\s/g, '')
      .replace('亿', ' 亿')
    if (!usd) return gap('amount', '没有找到可直接核对的原始金额。', cite(denial, '澄清范围'))
    const reason = denial
      ? denial.detail
      : reported
        ? '目前可核对的是媒体转述的否认。'
        : '尚无直接披露支持该交易金额。'
    return finding(
      'amount',
      usd + '仅为传闻',
      reason + (/人民币|汇率|折合|换算/.test(t) ? '保留原币，不作汇率换算。' : ''),
      cite(claim, '传闻金额'),
      cite(denial ?? reported, denial ? '公告原句' : '媒体转述'),
    )
  }
  if (denialTime) {
    if (!reported && !denial)
      return gap('denial', '所选时点没有可核实的否认。', cite(interview, '采访原句'))
    return finding(
      'denial',
      reported ? '最早收录的否认来自媒体转述' : '仅能确认公告收录日',
      [reported && reported.published + ' 有媒体转述', denial && denial.published + ' 收录公司原件']
        .filter(Boolean)
        .join('，') + '。公告仅有日期时，按日末计入。',
      cite(reported, '澄清报道'),
      cite(denial, '公司原件'),
    )
  }
  if (
    /变化|怎么变|变成|从传闻到|从传言到|先后|发展|时间线|进展|过程|凭什么|为什么|依据/.test(t) &&
    denial
  ) {
    return finding(
      'change',
      r.decision.status,
      reported?.family === denial.family
        ? '先有媒体转述，后有公告原件。二者指向同一份澄清。'
        : r.decision.summary,
      cite(interview, '向对方求证'),
      cite(reported, '媒体转述'),
      cite(denial, '公司原件'),
    )
  }
  if (denial && /(?:公司|到底|具体).*否认(?:了)?什|澄清范围|否认的是什么/.test(t))
    return finding(
      'state',
      r.decision.status,
      denial.detail + '不宜把澄清范围扩大到其他业务。',
      cite(denial, '公告原句'),
      cite(reported, '此前媒体转述'),
    )
  if (denial && claim)
    return finding(
      'state',
      r.decision.status,
      r.decision.summary,
      cite(denial, '公司原件'),
      cite(claim, '此前传闻'),
    )
  if (reported)
    return finding(
      'state',
      '媒体转述否认，原件待核',
      '当前可见的依据是媒体报道。具体否认范围仍需以公司原件核对。',
      cite(reported, '媒体转述'),
      cite(claim, '传闻原句'),
    )
  if (
    !denial &&
    !reported &&
    /(?:公司|三花(?:智控)?)(?:有没[有]?|是否|怎么|有)?(?:回应|回复|答复|说|表态)/.test(t)
  ) {
    const call = r.use.findLast((e) => e.role === 'rumor' && /核实/.test(e.quote))
    if (call)
      return finding(
        'response',
        '报道转述公司仍在核实',
        '这里能看到的是电话答复的转述。暂时没有公司正式公告。',
        cite(call, '电话核实'),
        cite(interview, '对方回应'),
      )
  }
  if (interview)
    return finding(
      'state',
      r.decision.status,
      r.decision.summary,
      cite(interview, '采访原句'),
      cite(claim, '传闻原句'),
    )
  return undefined
}

function installments(r: Review) {
  const payments = r.use.filter((e) => e.grade === 'A')
  const by = (re: RegExp) => payments.findLast((e) => !!field(e, re))
  const amount = (e: Evidence | undefined, re: RegExp) => field(e, re)?.match(re)?.[1]
  const one = /第一笔转让价款人民币([\d.]+)亿元/,
    two = /第二笔转让价款人民币([\d.]+)亿元/,
    three = /第三笔转让价款人民币([\d.]+)亿元/
  const agreement = /交易金额为人民币([\d.]+)亿元/
  const initial = by(one),
    second = by(two),
    third = by(three),
    price = by(agreement)
  return {
    a: amount(initial, one),
    b: amount(second, two),
    c: amount(third, three),
    total: amount(price, agreement),
    agreement: line(price, agreement, '协议对价'),
    first: line(initial, one, '前期付款'),
    second: line(second, two, '第二笔付款'),
    third: line(third, three, '末笔付款'),
  }
}
export function dealFinding(t: string, r: Review): Finding | undefined {
  const transfer = role(r, 'transfer'),
    complete = role(r, 'complete')
  const delivery = r.use.find((e) => e.quote.includes('交割日'))
  const filing = cite(transfer, '过户登记')
  const pending = line(transfer, /尚需.*支付/, '待付尾款')
  const registered = line(complete, /办理完毕.*过户/, '工商登记日期') ?? filing
  const { a, b, c, total, agreement, first, second, third } = installments(r)
  const register = /过户|工商|登记|名下/.test(t)
  const asksPaid =
    /结清|还差|欠|余额|余款|尾款|付清|付款|付完|付齐|款项|钱|还要付|未付|付没付|剩余|到位/.test(t)
  const wantsStatement = /公告|文件|原文|文中|进展|约定/.test(t)
  const asksDate = /哪天|哪日|时间|几号|日子|日期|\d月\d{1,2}[号日]/.test(t)
  const plan = role(r, 'plan')
  if (
    /投资额|投资金额|交易价|交易方式|定价|交易条件|总价/.test(t) &&
    (/最早|意向|提示性|打算|筹划|最初|一开始/.test(t) || !agreement)
  ) {
    const proposed = line(plan, /最终交易文件/, '筹划阶段的条件')
    if (!proposed) return gap('plan', '没有可核对的意向文件，无法确定最初披露的交易条件。')
    return finding('plan', '意向披露时交易条件尚未敲定', proposed.quote + '。', proposed)
  }
  const participants = /签约|谁签|谁跟谁|谁和谁|谁与谁|签署|哪几家|各方|交易双方|签了/.test(t)
  const conditions = /生效|附带条件|前置条件|附条件/.test(t)
  const terms = /比例|多大|总价|金额|多少股权|买多少|总对价|交易价|多少亿/.test(t)
  if (conditions || (participants && terms && !asksPaid)) {
    const contract = r.use.find((e) => e.grade === 'A' && field(e, /签署.*股权转让协议/))
    const signature = line(contract, /签署.*股权转让协议/, '签署方与生效条件')
    const price = line(contract, /股权.*交易金额/, '股权比例与对价')
    if (!signature || !price)
      return gap('agreement', '现有原句不足以同时核对签署方、股权比例与交易对价。', signature, price)
    const conditional = /附条件生效/.test(signature.quote)
    const signers = signature.quote.replace(/^同日[，,]/, '').split('签署')[0]
    const qualifier = conditional
      ? '协议附条件生效，签字本身不能证明条件已满足。'
      : '这段原文没有列出生效条件。'
    return finding(
      'agreement',
      price.quote.replace('交易金额为', '对价'),
      signers + '签署股权转让协议。' + qualifier,
      signature,
      price,
    )
  }
  if (
    /交割/.test(t) &&
    register &&
    (!transfer || /当时|交割时|这份进展|这份公告|同一份|交割当天/.test(t)) &&
    !asksPaid
  ) {
    const day = cite(delivery, '约定交割日')
    const registration = line(delivery, /尽快办理.*登记/, '同份公告中的登记进度')
    if (!day || !registration || !delivery?.occurred)
      return gap('delivery', '目前缺少能同时核对交割日和登记进度的原句。', day, registration)
    return finding(
      'delivery',
      '约定交割日为 ' + delivery.occurred,
      '同份公告只说“' + registration.quote + '”，不能认定届时已完成过户。',
      day,
      registration,
    )
  }
  if (
    register &&
    asksPaid &&
    transfer &&
    filing &&
    pending &&
    (!complete || /过户时|登记时|那一刻|当时|那天/.test(t)) &&
    !/页码|哪一?页|第几页/.test(t)
  ) {
    const rest = pending.quote.match(/剩余(第.{1,3}期).*?([\d.]+亿元)/)
    const holder = filing.quote.replace('标的公司', '').replace(/\.0+%/, '%')
    if (rest)
      return finding(
        'payment',
        '过户时仍有尾款待付',
        holder + '，' + rest[1] + '还需支付人民币 ' + rest[2].replace('亿元', ' 亿元') + '。',
        pending,
        filing,
      )
  }
  if (
    register &&
    asksPaid &&
    transfer &&
    (!pending || !/剩余第.{1,3}期.*?[\d.]+亿元/.test(pending.quote)) &&
    (!complete || /过户时|登记时|当时|那天/.test(t))
  )
    return gap(
      'payment',
      '已看到登记信息，但缺少过户时可比的剩余价款原句，无法确认当时是否结清。',
      filing,
      pending,
    )
  const breakdown = /三笔|分几笔|各笔|逐笔|每笔|前两笔.{0,8}尾款|分别|各是多少/.test(t)
  if (breakdown && (register || (asksDate && wantsStatement)) && !/页码|哪一?页|第几页|哪一期/.test(t)) {
    const registration = line(complete, /办理完毕.*过户/, '同份公告中的过户日')
    const day = registration?.quote.match(/\d{4}年\d{1,2}月\d{1,2}日/)?.[0]
    if (
      !complete ||
      !third ||
      !first ||
      !second ||
      !a ||
      !b ||
      !c ||
      !day ||
      !registration ||
      first.id !== complete.id ||
      first.quote !== second.quote
    )
      return gap('settlement', '当前没有能同时核实全部期款和过户日期的结清原文。', pending, filing)
    const stamp = t.match(/(\d{1,2}月\d{1,2}[号日])/)?.[1]?.replace('号', '日')
    if (stamp && !day.endsWith(stamp))
      return gap('documentDate', '问题中的日期与该公告列出的过户日不一致。', registration)
    const paid = /已支付完毕.*全部对价/.test(third.quote)
    const sum = Number((Number(a) + Number(b) + Number(c)).toFixed(8))
    return finding(
      'settlement',
      paid ? '三笔对价合计 ' + sum + ' 亿元，已付清' : '三笔对价合计 ' + sum + ' 亿元，是否付清待核',
      '依次为人民币 ' +
        [a, b, c].join('、') +
        ' 亿元。' +
        registration.quote +
        '。这一日期不能当作付清日。',
      { ...first, label: '前两笔转让款' },
      third,
      registration,
    )
  }
  if (first && a && !second && /支付完毕|全部对价|哪一笔/.test(t) && !/收款|打给|付给/.test(t)) {
    return finding(
      'payment',
      '仅能确认第一笔已付',
      '披露的第一笔为人民币 ' + a + ' 亿元，不能由此认定全部对价已结清。',
      first,
    )
  }
  // Match a date *in* a filing against a visible, dated statement. The
  // document date is not itself a request to move the replay clock.
  const mentionedDate =
    /(?:公告|原文|文件|材料).{0,8}?(\d{1,2})月(\d{1,2})[号日].{0,8}(?:指|是什么|哪一步|什么意思)/.exec(t)
  if (mentionedDate) {
    const sameDay = (d?: string | null) =>
      d &&
      Number(d.slice(5, 7)) === Number(mentionedDate[1]) &&
      Number(d.slice(8, 10)) === Number(mentionedDate[2])
    if (delivery && sameDay(delivery.occurred))
      return finding(
        'delivery',
        '这是约定的交割日',
        '交割日为 ' + delivery.occurred + '。这份公告仍写明工商变更登记待办，不能用交割日证明过户完成。',
        cite(delivery, '交割日'),
        line(delivery, /尽快办理/, '登记进度'),
      )
    if (transfer && sameDay(transfer.occurred))
      return finding(
        'transfer',
        '这是完成过户的日期',
        '办理日期为 ' + transfer.occurred + '，过户公告于 ' + transfer.published + ' 披露。',
        registered,
        filing,
      )
    return gap('documentDate', '当前材料无法将该日期对应到具体交割或过户步骤。请说明年份和所查公告。')
  }
  const asksRecipient =
    /收款(?:人|对象|方|的是)|(?:支付|打|付|汇|转账|转款)给(?:了)?谁|谁(?:收钱|收款)|谁拿到钱/.test(t)
  const namesRecipient = /(?:支付|打|付|汇|转账|转款)给(?:了)?(?:引望|转让方|华为)/.test(t)
  if (asksRecipient || (namesRecipient && !/几[笔期]|多少[笔期]|总共|一共|几次/.test(t))) {
    const row = r.use.find((e) => e.grade === 'A' && field(e, /受让方已向转让方支付/))
    const recipient = line(row, /受让方已向转让方支付/, '支付方向')
    if (!recipient) return gap('recipient', '现有原句没有交代付款对象，不能根据投资标的推断收款人。')
    if (/第[二三23][笔期]|尾款|末笔/.test(t) && !/第[一1][笔期]|首笔/.test(t))
      return gap(
        'recipient',
        '现有收款方向的原句只说明第一笔，无法据此确认其他期款的收款对象。',
        recipient,
      )
    return finding(
      'recipient',
      '首笔款项由受让方付给转让方',
      '原句只写“转让方”，没有给出收款人名称。不能把标的公司引望直接当成收款人。',
      recipient,
    )
  }
  const where = /第几页|哪一?页|页码|在哪查|哪一?处|哪一?段/.test(t)
  const finalFiling =
    /(?:最终|末次|最后|最终版|结清).{0,8}(?:公告|原件|文件)|(?:公告|原件).{0,6}(?:最终|末次|最后一份)/.test(
      t,
    )
  const earlyPayment = /前两笔|前两期|前[2二]笔|第[一二12][期笔]|首笔/.test(t)
  const lastPayment = /尾款|末笔|最后一笔|第三期|第三笔|第3[笔期]/.test(t)
  if ((where || finalFiling) && (earlyPayment || lastPayment || /各期|三笔|三期|每笔|付款/.test(t))) {
    if (finalFiling && !complete)
      return gap('paymentProof', '当前时点没有可用的结清公告，不能把前期进展当作末次公告。')
    const both = (earlyPayment && lastPayment) || /各期|三笔|三期|每笔/.test(t)
    const askFirst = both || /前[两二2][笔期]|第[一1][笔期]|首笔/.test(t)
    const askSecond = both || /前[两二2][笔期]|第[二2][笔期]/.test(t)
    const askThird = lastPayment || both || !earlyPayment
    const refs = [
      askFirst ? first : undefined,
      askSecond ? second : undefined,
      askThird ? (third ?? pending) : undefined,
    ].filter(
      (ref, i, all): ref is AskCitation =>
        !!ref &&
        all.indexOf(ref) === i &&
        all.findIndex((c) => c?.id === ref.id && c?.quote === ref.quote) === i,
    )
    if (
      !refs.length ||
      (complete && refs.some((ref) => ref.id !== complete.id)) ||
      (askFirst && !first) ||
      (askSecond && !second) ||
      (askThird && !third && !pending)
    )
      return gap('paymentProof', '这份材料缺少对应的付款原句，暂不能定位页码。')
    const locations = refs
      .map(
        (c) =>
          (/第一笔.*第二笔/.test(c.quote) ? '前两笔' : c.label) +
          (c.page ? '在第 ' + c.page + ' 页' : '见原句'),
      )
      .join('，')
    return finding(
      'paymentProof',
      complete ? '结清公告 ' + complete.number : '当时可见的付款披露',
      locations + '。' + (pending && !third && lastPayment ? '这里记录的仍是待付款项。' : ''),
      ...refs,
    )
  }
  if (/^过户时/.test(t) && !transfer)
    return gap(
      'transfer',
      '所选时点没有过户登记完成的披露，不能核对完成过户那一刻的付款情况。',
      line(delivery, /尽快办理/, '登记进度'),
    )
  if (/前两笔|前两期|前二笔|第一笔.*第二笔/.test(t) && !/全款|付清|交割|登记|过户/.test(t)) {
    if (!first || !second || !a || !b)
      return gap('subtotal', '该时点没有收齐前两笔支付凭据。', first ?? agreement)
    const one = line(
      r.use.find((e) => e.quote.includes('第一笔转让价款')),
      /第一笔/,
      '第一笔付款',
    )
    const two = line(delivery, /第二笔/, '第二笔付款')
    return finding(
      'subtotal',
      '两笔合计 ' + (Number(a) + Number(b)) + ' 亿元',
      '第一笔 ' + a + ' 亿元，第二笔 ' + b + ' 亿元，均为人民币。',
      one ?? first,
      two ?? second,
    )
  }
  if (/交割/.test(t) && !/过户|登记|付|钱|价款|尾款/.test(t)) {
    if (!delivery) return gap('delivery', '所选时点没有找到交割日原句。', agreement)
    return finding(
      'delivery',
      '约定交割日为 ' + delivery.occurred,
      '这份公告明确交割日，工商过户和分期付款需要另外核对。',
      cite(delivery, '交割日'),
    )
  }
  if (
    /交割.*(?:过户|登记)|(?:过户|登记).*交割|(?:何时|哪天|什么时候|哪一年).{0,8}(?:过户|登记)|过户日期|过户日是|登记日|交割日|过户.{0,6}(?:哪[天日]|何时|什么时候)/.test(
      t,
    )
  ) {
    const day = delivery?.occurred
    if (!day || !transfer?.occurred)
      return gap(
        'transfer',
        '交割日和完成登记日需要分别核对。',
        cite(delivery, '交割日'),
        registered,
        line(delivery, /尽快办理/, '登记进度'),
      )
    return finding(
      'transfer',
      day === transfer.occurred ? '交割和过户在同一天' : '先交割，后办妥过户',
      '约定交割日为 ' +
        day +
        '，工商过户完成于 ' +
        transfer.occurred +
        '。两项按各自原文的事项日期比较。',
      cite(delivery, '约定交割日'),
      registered,
    )
  }
  if (/过户公告|登记公告/.test(t) && !/付|尾款|钱|价款|剩余|还差/.test(t)) {
    return transfer
      ? finding('transfer', '过户公告 ' + transfer.number, transfer.title, filing, pending)
      : gap('transfer', '在该时点没有找到过户完成公告。')
  }
  if (/登记|过户/.test(t) && !/付|欠|尾款|钱|价款|余款|结清|还差|转账/.test(t)) {
    if (!transfer)
      return gap(
        'transfer',
        '目前没有完成过户的原句。协议或付款披露不能代替登记凭证，实际办理状态仍待核实。',
        line(delivery, /尽快办理/, '登记进度') ?? cite(delivery, '交割公告'),
      )
    return finding(
      'transfer',
      '过户完成于 ' + transfer.occurred,
      '过户公告披露于 ' + transfer.published + '。' + transfer.detail,
      registered,
      filing,
      pending,
    )
  }
  if (
    /谁给谁|受让方|出让方|转让方|交易双方|谁收购|谁买|谁签|哪家公司|从谁/.test(t) &&
    !/(?:付齐|付清|结清|欠|钱都|尾款|到位)/.test(t)
  ) {
    const contract = r.use.find((e) => e.role === 'update' && /签署.*股权转让协议/.test(e.quote))
    if (!contract) return gap('parties', '未找到协议签约方原句。')
    return finding(
      'parties',
      '受让方是赛力斯汽车',
      '协议签署方包括赛力斯汽车、华为和引望。' +
        (/出让方|转让方|从谁/.test(t)
          ? '仅凭签署方名单无法确定每一方的法律身份。'
          : '受让主体需与上市公司名称区分。'),
      cite(contract, '签署方'),
      filing,
    )
  }
  if (/多少股权|股权比例|总价|协议金额|收购价|交易金额|总对价|交易价格|对价.*变|多少比例|占比/.test(t)) {
    const contract = r.use.find((e) => e.role === 'update' && /协议/.test(e.quote))
    if (!agreement || !contract || !total)
      return gap('agreement', '缺少可以核对交易条件的协议原句。', cite(role(r, 'plan'), '筹划阶段'))
    const size = Number(a) + Number(b) + Number(c)
    const matches = size === Number(total) && complete && third
    return finding(
      'agreement',
      '协议对价 ' + total + ' 亿元人民币',
      agreement.quote.split('，')[0] +
        '。' +
        (matches ? '三笔合计与签署时一致。金额相同不能证明合同所有条款均未变化。' : contract.detail),
      agreement,
      ...(matches ? [first, third] : [cite(contract, '签约主体')]),
    )
  }
  const one = /(?:第[一1]|首)[期笔次款]|首付/.test(t),
    two = /第[二2][期笔次款]/.test(t)
  if (
    /付款时间|付款日|到账时间|到账日|(?:哪天|何时|什么时候|几时|哪日)(?:才|实际)?(?:打|结清|付清|付完|支付|付款)|(?:打款|付清|结清|付款)(?:是|在)?(?:哪天|何时|什么时候|几时|哪日)/.test(
      t,
    )
  )
    return gap(
      'paidAt',
      '能核对的是披露日，现有付款原句不足以确定实际打款时刻。',
      one ? first : two ? second : (third ?? pending ?? second ?? first),
    )
  if (one !== two && !/一共|合计|几期|分几|共付|付款进度/.test(t)) {
    const quote = one ? first : second
    return quote
      ? finding(
          'installment',
          (one ? '第一' : '第二') + '笔为 ' + (one ? a : b) + ' 亿元人民币',
          '单笔付款只说明这一期的支付情况。',
          quote,
        )
      : gap('installment', '没有找到该笔付款的披露。', agreement)
  }
  if (/(?:第[三3][笔期]|最后一笔)/.test(t) && !/几笔|合计|一共|多少钱付清/.test(t)) {
    if (c && third)
      return finding(
        'installment',
        '第三笔 ' + c + ' 亿元人民币已付',
        '该笔为最后一期，公告同时确认全部对价已付清。',
        third,
      )
    if (!pending)
      return gap('installment', '所选时点没有第三笔付款的直接披露。', second ?? first ?? agreement)
  }
  if (
    !complete &&
    !/支付|付款|付了|付清|付完|付的|付齐|付多少|付没|结清|钱|打给|打了|打完|最后一笔|转账|到账|尾款|股权款|交易款|给齐|几笔|几期|第[三3][笔期]|最后一笔|还差|剩余|还剩|价款|还欠|分期|付没付|全款|入股|进展|股权|结论|状态|引望/.test(
      t,
    )
  )
    return
  if (
    transfer &&
    pending &&
    /(?:过户|登记)(?:当时|当天|时|那天|那时|完|完成|以后|后还|的时候)/.test(t)
  ) {
    return finding('payment', '过户时仍有尾款待付', transfer.detail, pending, filing)
  }
  if (complete && third && a && b && c && first && second) {
    const sum = Number(a) + Number(b) + Number(c)
    return finding(
      'settlement',
      '三笔对价已付清',
      '三笔分别为 ' +
        a +
        '、' +
        b +
        '、' +
        c +
        ' 亿元人民币，合计 ' +
        sum +
        ' 亿元。' +
        (namesRecipient ? '这些付款原句未写明收款人名称。' : '') +
        (/还差|剩余|还欠|还剩/.test(t)
          ? '按本次交易对价计算，未付余额为 0。'
          : /哪天|何时|什么时候|日期/.test(t)
            ? '披露日不能代替实际打款日。'
            : ''),
      third,
      { ...first, label: '前两笔付款' },
      second,
    )
  }
  if (complete)
    return gap(
      'settlement',
      '已收录后续公告，但缺少逐笔核对所需的原句。不能沿用旧版待付金额。',
      cite(complete, '后续公告'),
    )
  if (transfer && pending) {
    return finding('payment', '过户时仍有尾款待付', transfer.detail, pending, filing)
  }
  if (first && a && second && b) {
    const paid = Number(a) + Number(b)
    return finding(
      'payment',
      '已披露前两笔，合计 ' + paid + ' 亿元',
      (total && agreement
        ? '按协议总额 ' + total + ' 亿元扣除前两笔，还差 ' + (Number(total) - paid) + ' 亿元人民币。'
        : '') + '尚不能据此确认全部付清。',
      first,
      second,
      agreement,
    )
  }
  if (first && a)
    return finding(
      'payment',
      '仅能确认第一笔 ' + a + ' 亿元',
      '目前仅有首笔转让款的支付依据，后续款项需要另核。',
      first,
      agreement,
    )
  if (agreement) return gap('payment', '协议约定交易金额，尚缺实际支付的披露。', agreement)
  return undefined
}

export function earningsFinding(t: string, r: Review): Finding | undefined {
  const initial = role(r, 'forecast'),
    change = role(r, 'correct'),
    final = role(r, 'final')
  function sign(row?: Evidence) {
    const range = ranges(row?.quote ?? '').at(-1)
    return range && numberValue(range[0]) > 0
      ? '盈利'
      : range && numberValue(range[1]) < 0
        ? '亏损'
        : '盈亏未定'
  }
  const before = sign(initial),
    after = sign(change)
  const reversal = before === '盈利' && after === '亏损'
  const original = cite(initial, '原预告 · 万元'),
    revised = cite(change, '修正前后 · 万元'),
    actual = cite(final, '年报原表 · 元')
  const annual = /年报|年度报告|年度财报/.test(t)
  const why = /税率|所得税|递延|原因|是因为|解释|为什么|为何/.test(t)
  // A statement in a guidance correction cannot be attributed to a later
  // annual report, even on days when both documents are in the archive.
  if (annual && why && !/修正公告(?:里|说|怎么|解释)|根据修正公告/.test(t)) {
    const source = line(final, /递延所得税|所得税税率/, '年报说明')
    if (!source)
      return gap(
        'annualReason',
        (!final ? '这个时点没有可核对的年报原文。' : '收录的年报摘句没有这项原因说明。') +
          (change ? '修正公告的解释不能代替年报表述。' : '无法核实这一说法。'),
      )
    return finding('annualReason', '年报中的原因说明', source.quote, source)
  }
  if (/非经常性损益/.test(t)) {
    if (!actual || !final)
      return gap('earningsScope', '该时点没有可核实的年报原表，也不能将预告当作扣非净利润。')
    return finding(
      'earningsScope',
      '这是归母净利润，扣非口径待核',
      '年报原表为 ' + final.mark + ' 元。收录原句没有给出扣除非经常性损益后的净利润。',
      actual,
    )
  }
  if (/换成元|折成元|按元|用元|换回元|多少元|以元计|以元为单位|换算成元|原始元数/.test(t)) {
    if (!actual || !final) return gap('unit', '目前没有可供核验的年报原表，不能用预告倒推实际元数。')
    return finding(
      'unit',
      '年报归母净利润 ' + final.mark + ' 元',
      '采用年报摘要原表的元数。以万元列示时存在四舍五入，不用近似值倒推。',
      actual,
    )
  }
  if (/换算|换成万元|从元到万元|单位怎么|单位是/.test(t)) {
    if (!final || !actual) return gap('unit', '目前没有可换算的年报原始金额。', revised ?? original)
    const value = Number(final.mark.replaceAll(',', '')) / 10000
    if (!Number.isFinite(value)) return gap('unit', '原表金额无法核实。', actual)
    return finding(
      'unit',
      '年报原表以元计',
      final.mark +
        ' 元除以 10,000，得到 ' +
        value.toFixed(6) +
        ' 万元。按两位小数列示为 ' +
        value.toFixed(2) +
        ' 万元。',
      actual,
    )
  }
  if (/回复|质询|复述|重新披露/.test(t)) {
    const reply = role(r, 'trace')
    if (!reply || !final) return gap('response', '还没有可与年报核对的后续回复。', actual)
    const agreed = Number(final.mark.replaceAll(',', '')) / 10000
    const restated = Number(reply.mark.replaceAll(',', '').replace('万元', ''))
    if (!Number.isFinite(restated) || Number(agreed.toFixed(2)) !== restated)
      return gap(
        'response',
        '回复与年报金额尚不能对应，需要查核统计口径。',
        cite(reply, '回复原句'),
        actual,
      )
    return finding(
      'response',
      '回复沿用年报数值',
      '年报原表以元计，换算为万元并保留两位小数后，与后续回复一致。',
      cite(reply, '回复 · 万元'),
      actual,
    )
  }
  if (/哪天|何时|什么时候|时间/.test(t) && /修正|修的|更正|改的/.test(t)) {
    return change
      ? finding(
          'revisedAt',
          '修正公告披露于 ' + change.published,
          '按公告披露日期记录。' + (change.occurred ? '本次修正对应 ' + change.occurred + '。' : ''),
          revised,
          original,
        )
      : gap('revisedAt', '目前没有可核对的修正公告。', original)
  }
  if (/原因|为什么|为何|怎么解释|怎么会|怎么就|怎么从|怎么回事|咋回事|咋会|税率|递延/.test(t)) {
    const explanation = line(change, /税率|递延所得税/, '公司说明')
    if (!explanation) return gap('reason', '缺少可直接核对的修正原因原句。', revised ?? original)
    return finding(
      'reason',
      reversal ? '公司解释了预告为何由盈转亏' : '公司说明了预告修正原因',
      '公司称，' + explanation.quote.replace(/。?$/, '。') + '这项说明仅涉及本次预告修正。',
      explanation,
      revised,
    )
  }
  if (
    /(?:原始|原先|原来|初版|起初|最初|最早|最开始|一开始|第一次|首份|预盈区间|首版|首次|当初)/.test(t) &&
    !/相比|对比|相差|变化|到年报|修正后|最终/.test(t)
  )
    return initial
      ? finding(
          'forecast',
          before === '盈利'
            ? '首次预告为预盈'
            : before === '亏损'
              ? '首次预告为预亏'
              : '首次预告尚不能确定盈亏',
          initial.detail,
          original,
        )
      : gap('forecast', '该时点没有初次预告的原文。')
  if (/年报|最终|实际|最后|审计|到底亏|相差|差多少/.test(t) && !final)
    return gap('range', '该时点仅能引用业绩预告，不能将预告当作年报实绩。', revised ?? original)
  if (
    final &&
    change &&
    /年报|最终|实际|最后|审计|相差|差多少|利润差|落在|区间|对上|一致|命中/.test(t)
  ) {
    const compare = focusFields('比较年报与修正的预告', r.use, r.decision)
    const profit = Number(final.mark.replaceAll(',', '')) / 10000
    const number = profit.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    return finding(
      'range',
      '年报归母净利润 ' + number + ' 万元',
      compare.explanation ?? final.detail,
      actual,
      revised,
    )
  }
  if (initial && change && /修正|由盈转亏|变亏|变了|预盈|预亏|预告|更正|前后|变脸|改了/.test(t))
    return finding(
      'revision',
      before === after ? '修正后仍预计' + after : '预告从' + before + '改为' + after,
      (change.occurred ?? '本期') +
        '归母净利润。初版 ' +
        initial.mark +
        ' 万元，修正为 ' +
        change.mark +
        ' 万元。' +
        (final ? '最终数据看年报。' : '尚待年报披露。'),
      revised,
      original,
      actual,
    )
  if (final) return finding('earnings', r.decision.status, final.detail, actual, revised)
  return undefined
}

export function buybackFinding(t: string, r: Review): Finding | undefined {
  const plan = role(r, 'plan'),
    first = r.use.find((x) => !!x.validThrough),
    complete = role(r, 'complete')
  const progress = r.use.filter((e) => e.role === 'update' || e.role === 'complete').at(-1)
  const limit = line(first, /不低于.*不超过/, '回购资金范围')
  const term = line(first, /实施期限/, '方案期限')
  const start = approvalDate(plan)
  const done = cite(complete, '终期结果')
  const expiry = first?.validThrough
  if (
    /披露|发布|公告|知道/.test(t) &&
    /何时|什么时候|哪天|几点/.test(t) &&
    /结果|完成|实施完毕/.test(t)
  ) {
    if (!done || !complete) return gap('published', '还没有能确认实施结果的公告原句。', term)
    return finding(
      'published',
      '实施结果披露于 ' + complete.published,
      '文件仅提供日期，按披露日结束时计入。无法确认具体时分。',
      done,
    )
  }
  if (/(?:首次|第一次|头一笔|第一笔|最早)(?:回购|购回|买回)?/.test(t)) {
    const initial = r.use.find((e) => e.role === 'update' && /首次回购/.test(e.quote))
    if (!initial) return gap('first', '该时点没有首次回购记录。', cite(plan, '已知方案'))
    return finding(
      'first',
      '首次回购 ' + initial.mark,
      initial.occurred + ' 为首次实施日，' + initial.published + ' 为披露日。股数不能用作成交金额。',
      cite(initial, '首次回购'),
    )
  }
  const interim = r.use.findLast((e) => e.role === 'update' && !!field(e, /交易费用/))
  const subtotal = line(interim, /交易费用/, '进展公告 · 累计')
  if (/手续费|交易费用?|佣金/.test(t)) {
    const money = line(progress, /不含交易费用/, '交易费用口径')
    const price = money?.quote.match(/[\d,]+\.\d+元/)?.[0]
    if (!money || !price) return gap('fees', '当前金额原句没有说明是否包含交易费用。')
    if (/(?:手续费|佣金|交易费用?)(?:是|有|为|收了|花了|一共)?(?:多少|几元)/.test(t))
      return gap('fees', '披露的是不含交易费用的成交金额，原句未给出费用金额。', money)
    return finding(
      'fees',
      '成交金额不含交易费用',
      '公告列示 ' +
        price +
        '，原句明确写明“不含交易费用”。' +
        (/佣金|手续费/.test(t) ? '没有单列佣金或手续费。' : ''),
      money,
    )
  }
  const volume = /这个量|单日|最后一天|某一天|当天买|单独买|单天|单笔|当日买|单独购|总股数/.test(t)
  if (!volume && /相加|加起来|叠加|重复计算|可以累加/.test(t) && complete) {
    const final = line(complete, /交易费用/, '终期公告 · 累计')
    if (!subtotal || !final)
      return gap('cumulative', '尚缺少两份可互相比较的累计金额原句。', subtotal ?? final)
    return finding(
      'cumulative',
      '两份金额不能相加',
      '两份公告的金额均为累计值，统计区间重叠。以终期公告记载的累计成交额为准。',
      subtotal,
      final,
    )
  }
  if (/(?:达[到标]|够了|超过).*下限.*(?:完|结束|达标)/.test(t)) {
    if (!subtotal || !limit) return gap('threshold', '需要先核对资金范围和已披露的累计成交额。', limit)
    const min = Number(limit.quote.match(/不低于[^\d]*([\d,]+)万/)?.[1].replaceAll(',', '')) * 10000
    const issued = Number(subtotal.quote.match(/[\d,]+\.\d+元/)?.[0].replace(/,|元/g, ''))
    if (!(issued >= min)) return gap('threshold', '缺少已达到资金下限的依据。', limit, subtotal)
    return finding(
      'threshold',
      '达到下限仅说明金额达标',
      '这份进展公告统计到 ' + interim?.occurred + '。确认整个方案已经完成，还需要终期披露。',
      limit,
      subtotal,
      done,
    )
  }
  if (/下限|上限|预算|最低|最多|至少|不低于|不超过|资金范围|达标/.test(t)) {
    if (!limit) return gap('budget', '暂时没有可核对的资金范围。', cite(plan, '方案'))
    const amount = line(progress, /交易费用/, '累计成交额')
    const low = Number(limit.quote.match(/不低于[^\d]*([\d,]+)万/)?.[1].replaceAll(',', '')) * 10000
    const paid = Number(amount?.quote.match(/[\d,]+\.\d+元/)?.[0].replace(/,|元/g, ''))
    const met = Number.isFinite(low) && Number.isFinite(paid) && paid >= low
    const budget = limit.quote.match(/不低于人民币([\d,]+)万元.*不超过人民币([\d,]+)万元/)
    const title =
      met && /达到|达标|够不够/.test(t)
        ? '披露的累计金额达到下限'
        : budget
          ? '预算 ' + budget[1] + ' 万至 ' + budget[2] + ' 万元'
          : '方案列出资金范围'
    const detail =
      (met ? '已披露的累计金额达到资金下限。' : '金额以人民币计。') +
      (done ? '是否实施完毕由终期公告确认。' : '仅凭预算或达到下限，还无法确认实施完毕。')
    return finding('budget', title, detail, limit, amount, done)
  }
  if (
    volume ||
    /买了|买回|购回|成交|几股|多少股|股数|多少[万钱]|累计|金额|费用|花了|花费|一共|合计|加起来|相加/.test(
      t,
    )
  ) {
    const shares = line(progress, /回购.*[\d,]+股/, '股数')
    const amount = line(progress, /交易费用/, '金额口径')
    const needsMoney = /金额|成交额|多少[钱万]|费用|花了|花费/.test(t)
    if (!progress || (!shares && !amount) || (!amount && needsMoney))
      return gap('quantity', '该时点缺少相应的成交字段。', shares ?? cite(plan, '方案'))
    const cumulative = !!shares?.quote.includes('累计')
    const count = shares?.quote.match(/[\d,]+股/)?.[0]
    const price = amount?.quote.match(/[\d,]+\.\d+元/)?.[0]
    const info =
      (cumulative ? '累计' : '首次') +
      (count ? ' ' + count : '') +
      (price ? '，成交 ' + price + '，不含交易费用' : '') +
      '。'
    const detail = r.decision.expiry
      ? '到期后的实施结果仍待核实。'
      : cumulative
        ? '累计数已包含此前执行量，不能相加。'
        : '首次回购数量不代表最终数量。'
    if (volume && cumulative && count)
      return finding(
        'quantity',
        count.replace('股', ' 股') + '为累计回购股数',
        '统计截至 ' + progress.occurred + '。累计数据无法说明最后一个交易日单独买了多少。',
        shares,
      )
    return finding('quantity', '截至 ' + progress.occurred, info + detail, shares, amount, done)
  }
  if (
    /期限|到期|截止|到哪天|结束|时间|多久|实施期|期满|届满|过期|失效|算起|个月/.test(t) ||
    r.decision.expiry
  ) {
    if (!term || !start || !expiry)
      return gap('deadline', '缺少期限或起算日的对应依据。', term, start ?? cite(plan, '方案'))
    const state = r.decision.expiry
      ? '已到期，待核实'
      : done
        ? '终期公告确认实施完毕'
        : '尚未看到终期披露'
    return finding(
      'deadline',
      state,
      '从董事会通过日 ' +
        plan?.occurred +
        ' 起算，推算至 ' +
        expiry +
        '。' +
        (complete ? '档案在 ' + complete.published + ' 收录实施结果。' : '期限本身无法证明完成或失败。'),
      term,
      start,
      done,
    )
  }
  if (complete)
    return finding(
      'state',
      r.decision.status,
      complete.detail,
      done,
      line(complete, /累计回购/, '累计股数'),
      line(complete, /交易费用/, '累计金额'),
    )
  return undefined
}
