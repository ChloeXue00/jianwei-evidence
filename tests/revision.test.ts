import { describe, expect, it } from 'vitest'
import { addLocal, blankDraft } from '../src/core/input'
import { analyze, classify } from '../src/core/analyze'
import { lookupReference } from '../src/core/lookup'
import { empty, isRecord, readLedger, citationLink } from '../src/core/data'
import { atTime, decide, stepsFor, rootGroups, kindLabel } from '../src/core/engine'
import { reviewEvidence, askedTime } from '../src/core/review'
import { report } from '../src/core/export'
import { changeNote, follow } from '../src/core/ledger'
import { stories } from '../src/data/stories'
import { compact } from '../src/core/compact'
import { visibleKey } from '../src/core/time'
import { after, archive, evidence, order, deal, repurchase, results } from './fixtures'
import cases from '../tools/boundary.json'
import type { Evidence, Role } from '../src/core/types'

const run = (s: string) => analyze(s, stories, archive, compact(s, stories), '轻量模型')
describe('定向回归 · 同事件与相近话题', () => {
  it.each(cases.routing)('%s %s', (id, q, expected) => {
    const hit = run(q!)
    expect(hit.match?.id ?? null, id!).toBe(expected)
  })
  it.each([
    '三花智控接到了丰田的人形机器人订单吗？',
    '三花智控获福特汽车人形机器人订单',
    '三花智控接到丰田6.85亿美元的人形机器人订单',
    '福特把机器人订单给了三花智控',
    '三花智控的机器人订单来自百度吗？',
    '三花智控和三星签署机器人订单了吗',
    '国科微回购员工期权',
    '赛力斯支付华为其他子公司的股权尾款了吗？',
    '林州重机2025年的现金流情况？',
    '截至2026年4月28日，林州重机2026年度业绩预告修正了吗？',
  ])('不以相似话题顶替所问事项 %s', (text) => expect(run(text).match).toBeUndefined())
  it.each([
    '三花智控接到了特斯拉的人形机器人订单吗？',
    '三花智控被传获得特斯拉机器人订单',
    '我想知道三花智控是不是否认了特斯拉的机器人订单。',
    '三花智控对特斯拉的机器人订单有否认吗',
    '三花智控接了特斯拉的机器人大单',
  ])('保留同一客户的口语问法 %s', (text) => expect(run(text).match?.id).toBe('sanhua-order'))
  it('问到日期重合的否认或采访时，直接声明优先，采访另列', () => {
    const r = reviewEvidence(
      '截至2025年10月27日，三花智控在2025年10月15日接到特斯拉机器人订单了吗？',
      order,
    )
    expect(r.excerpt).toBe(evidence('sanhua').quote)
    const q = reviewEvidence('三花智控有没有就机器人大单接受过采访？', order)
    expect(q.excerpt).toContain('不属实')
    expect(q.supplement).toContain('采访')
  })
})
describe('定向回归 · 截止时间和所问年份分开', () => {
  it.each(cases.timing)('%s %s', (id, prefix, original) => {
    const text = prefix + cases.question
    // The original diagnostic set treated “之前” as inclusive. At a strict
    // boundary test the prior second as well as the original disclosure set.
    const at = id === 'T08' ? '2025-10-15 17:29:59' : original
    const r = reviewEvidence(text, order)
    expect(r.at).toBe(at)
    expect(r.use).toEqual(atTime(order, original))
    expect(r.use.every((x) => visibleKey(x.published) <= visibleKey(at))).toBe(true)
    expect(r.decision.status).toBe(decide(order, original).status)
    expect(run(text).match?.id).toBe('sanhua-order')
  })
  it.each([
    ['2025年10月15日17:30，三花智控接到特斯拉机器人订单了吗？', '2025-10-15 17:30'],
    ['截至2025年10月15日，下午五点半', '2025-10-15 17:30'],
    ['截至2025年10月15日当晚9点', '2025-10-15 21:00'],
    ['截至2025年10月15日上午九点一刻', '2025-10-15 09:15'],
    ['2025年10月15日之前', '2025-10-14 23:59:59'],
    ['回到2025年10月15日下午三点零三分五十二秒之前', '2025-10-15 15:03:51'],
  ])('不丢失时间 %s', (text, expectTime) => expect(askedTime(text)).toBe(expectTime))
  it.each([
    '截至2025年10月15日下午',
    '截至2025年10月15日收盘前',
    '截至2025-10-15 17:',
    '截至2025-10-15 17:30Z',
    '截至2025年10月15日早上9点至11点',
    '截至10月15日下午5点半',
    '截至2025年10月15日17时许',
    '截至2025年10月15日大概17:00',
    '截至2025-10-15 24:01',
    '截至2025-10-15 17:65',
    '截至2025-10-15 17:30 CST',
    '截至2025-10-15或截至2025-10-16',
  ])('不确定时暂停 %s', (s) => expect(() => askedTime(s)).toThrow())
  it('结论边界的前一秒与包含首条时点不同', () => {
    expect(reviewEvidence('2025年10月15日15:03:52之前', order).decision.status).toBe('暂无依据')
    expect(reviewEvidence('截至2025年10月15日15:03:52', order).decision.status).toBe('传闻待核')
  })
  it.each(['截至2026年4月28日', '截至2026-04-28'])('排除截止时间后识别真正年度 %s', (prefix) => {
    const q = prefix + '，林州重机2025年度业绩预告修正了吗？'
    const event = run(q).match
    expect(event?.id).toBe('lin-earnings')
    expect(
      reviewEvidence(
        q,
        archive.filter((x) => x.story === event?.id),
      ).lead?.id,
    ).toBe('lin2')
  })
  it('没有写截至的付款问句使用当天可见的原件', () => {
    const q = '赛力斯2025年4月1日是否已经付清了引望115亿元？'
    expect(run(q).match?.id).toBe('seres-yinwang')
    const r = reviewEvidence(q, deal)
    expect(r.excerpt).toContain('尚需')
    expect(r.supplement).toContain('已登记')
    expect(r.lead?.id).toBe('se5')
  })
})
describe('陈述和证据分开', () => {
  it.each(['全部对价', '尾款'])('只有明确完成语气才给出完成角色 %s', (noun) => {
    const role = (w: string) => classify('截至2025-04-01，赛力斯' + w + '。').role
    expect(role('拟向华为支付引望股权转让的' + noun)).toBe('plan')
    expect(role('已向华为支付引望股权转让的' + noun)).toBe('complete')
    expect(role('尚未支付' + noun)).toBe('pending')
    expect(role('支付' + noun + '后')).not.toBe('complete')
    expect(role('支付' + noun)).not.toBe('complete')
  })
  it('未知披露时点只记录录入时间，不进入事实筛选，不能凭空勾选核对', () => {
    const draft = {
      ...blankDraft(),
      text: '三花智控刚刚发布公告，确认获得特斯拉机器人订单。',
      kind: '事实' as const,
      role: 'confirm' as const,
    }
    const item = addLocal(draft, stories[0], empty, archive, new Date('2026-09-01T07:02:13Z'))
    expect(item.record).toMatchObject({
      published: '2026-09-01 15:02:13',
      recordedOnly: true,
      checked: false,
    })
    expect(kindLabel(item.record)).toBe('待核说法')
    expect(isRecord({ ...item.record, checked: true }, true)).toBe(false)
    expect(readLedger({ getItem: () => JSON.stringify(item.ledger) }).extras[0]).toEqual(item.record)
    expect(() => addLocal({ ...draft, checked: true }, stories[0], empty, archive)).toThrow(/披露时间/)
    const rows = atTime([...order, item.record], after)
    const d = decide(rows, after)
    expect(d.status).toBe('公司已否认')
    const text = report(stories[0], rows, d, after)
    expect(text).toContain('披露待补 / 录入')
    expect(text).toContain('待核说法')
  })
  it('已移走或删除的记录不可被另一页的过时动作复活', () => {
    const local = addLocal(
      { ...blankDraft(), name: '示例企业', short: '试产', text: '试产进度仍待核对' },
      undefined,
      empty,
      archive,
    )
    const base = follow(local.ledger, local.dest.id, true)
    const moved = changeNote(base, local.record, stories[0].id)
    expect(moved.own).toHaveLength(0)
    expect(moved.follows).toHaveLength(0)
    expect(() => changeNote(moved, local.record)).toThrow()
    const gone = changeNote(moved, moved.extras[0])
    expect(() => follow(gone, local.dest.id, true)).toThrow()
    expect(gone).toEqual(empty)
  })
})
describe('同一事项的有效版本', () => {
  const row = (role: Role, day: string, patch: Partial<Evidence> = {}): Evidence => ({
    ...evidence('sanhua'),
    id: role + day,
    family: role + day,
    role,
    published: day,
    ...patch,
  })
  it('一般进展不能掩盖冲突，报告列出相反双方，明确替代后解除', () => {
    const a = row('confirm', '2025-01-01'),
      b = row('deny', '2025-01-02'),
      c = row('update', '2025-01-03')
    const d = decide([a, b, c], after)
    expect(d).toMatchObject({ status: '证据冲突', lead: b, affected: a })
    expect(report(stories[0], [a, b, c], d, after)).toContain('第 1 条与第 2 条')
    expect(decide([a, b, c, row('confirm', '2025-01-04', { replaces: b.id })], after).status).toBe(
      '已确认',
    )
  })
  it.each([undefined, '2025-02-28', '2025-03-31'])('更正生效，期限继续或延期 %s', (date) => {
    const a = row('plan', '2025-01-15', { validThrough: '2025-02-28' })
    const b = row('correct', '2025-02-01', { validThrough: date, replaces: a.id })
    const expired = date === '2025-03-31' ? '2025-04-01' : '2025-03-01'
    const rows = [a, b]
    expect(
      stepsFor(rows, after)
        .filter((p) => p.type === 'expiry')
        .map((p) => p.at),
    ).toEqual([expired + ' 00:00:00'])
    const d = decide(rows, expired)
    expect(d.status).toBe('已到期，待核实')
    expect(report(stories[0], rows, d, expired)).toContain('有效期至 ' + (date ?? a.validThrough))
    const done = [...rows, row('complete', '2025-02-03')]
    expect(stepsFor(done, after).some((p) => p.type === 'expiry')).toBe(false)
    expect(decide(done, after).status).toBe('已完成')
  })
})

describe('模拟用户复测 · 金额与归属', () => {
  const orderWith = (v: string) => run('群里说三花智控特斯拉机器人订单有' + v + '，消息靠谱吗？')
  it.each([
    '10亿元',
    '十亿元人民币',
    '10个亿',
    '十个亿',
    '十亿美元',
    '12亿欧元',
    '6.85亿元',
    '685亿美元',
    '6.85亿',
    '6.85000001亿美元',
    '50亿元人民币',
    '¥6.85亿',
  ])('币种不明或金额有别，历史档案只供比对 %s', (value) => {
    const candidate = orderWith(value)
    expect(candidate.match).toBeUndefined()
    expect(candidate.nearby?.id).toBe('sanhua-order')
    expect(candidate.reason).toContain('币种')
  })
  it.each([
    '6.85 亿美元',
    '六点八五亿美元',
    '68500万美元',
    '68,500万美元',
    '685,000,000美元',
    '６．８５亿美金',
    '美元6.85亿',
  ])('只在相同币种下换算单位 %s', (value) => {
    expect(orderWith(value).match?.id).toBe('sanhua-order')
    expect(orderWith(value).kind).toBe('传闻')
  })
  it('标题里的 50 亿须有可见出处，禁止反推等值外币', () => {
    const text = '群里说三花智控特斯拉机器人订单有50亿元，消息靠谱吗？'
    expect(orderWith('50亿元').headlineOnly).toBe(true)
    expect(
      analyze(
        text,
        stories,
        archive.filter((x) => x.id !== 'jie'),
      ).match,
    ).toBeUndefined()
  })
  it('金额相同也不越过客户和新单校验', () => {
    expect(run('三花智控今年新接到了特斯拉68500万美元机器人订单吗？').match).toBeUndefined()
    expect(run('三花智控接到丰田68500万美元人形机器人订单了吗？').match).toBeUndefined()
  })
})
describe('独立复测 · 近似问法和反例', () => {
  it.each([
    ['（下午五点半）', '17:30'],
    ['，17：01：42', '17:01:42'],
    [' p.m. 5:30', '17:30'],
    ['5:30 pm', '17:30'],
    ['17:30:00+08:00', '17:30:00'],
    [' 17:01:43 以前', '17:01:42'],
  ])('日期与时刻连接方式 %s', (clock, time) => {
    const q = '截至2025年10月15日' + clock + '，三花智控的特斯拉机器人订单是否已被否认？'
    const r = reviewEvidence(q, order)
    expect(r.at).toBe('2025-10-15 ' + time)
    expect(r.intraday).toBe(true)
    expect(r.use.some((e) => ['tp2', 'sanhua'].includes(e.id))).toBe(false)
  })
  it.each(['（收盘前）', ' （下午五点半左右）', '17:30+07:00', '（下午五点半', '17:30:00-05:00'])(
    '时刻读不完整时暂停 %s',
    (clock) => {
      expect(() => askedTime('截至2025年10月15日' + clock + '，三花智控机器人订单是否属实？')).toThrow()
    },
  )
  it('提及文件编号不会提前找到后续文件', () => {
    const q = '截至2025年10月15日下午五点半，三花智控 2025-093 澄清公告中写了金额吗？'
    const until = askedTime(q)!
    const result = lookupReference(q, atTime(archive, until), until)
    expect(result).toMatchObject({ issuer: '三花智控', matches: [], cutoff: '2025-10-15 17:30' })
    expect(lookupReference(q, atTime(archive, '2025-10-16'))?.matches.map((e) => e.id)).toEqual([
      'sanhua',
    ])
    expect(
      lookupReference('两个编号 2025-093 和 2025-023 是否是三花智控的公告？', archive),
    ).toBeUndefined()
  })
  it('分开合并归母和母公司个别利润表', () => {
    expect(run('林州重机2025年度归属于母公司股东的净利润最终是多少？').match?.id).toBe('lin-earnings')
    expect(run('林州重机2025年母公司利润表里的净利润为多少元？').match).toBeUndefined()
  })
  it('回购进展取指定月份原件', () => {
    const r = reviewEvidence('国科微2025年1月披露的股份回购进展中，累计成交了多少钱？', repurchase)
    expect(r.lead?.id).toBe('guo2')
    expect(r.excerpt).toContain('56,719,528.06元')
    expect(r.use.some((e) => e.id === 'guo3')).toBe(false)
  })
  it('对价后续转让和收购款不混同', () => {
    expect(run('赛力斯汽车从华为受让引望10%股权，之后转让款有没有全部到位？').match?.id).toBe(
      'seres-yinwang',
    )
    expect(
      run('赛力斯拟将所持引望10%股份出售给另一家车企，这笔交易对价付清了吗？').match,
    ).toBeUndefined()
    expect(run('赛力斯持有的引望10%股权办理了解除质押登记吗？').match).toBeUndefined()
  })
  it.each(['尾款是多少', '还有多少钱没给', '还差多少没付', '剩余价款是多少'])('过户后问余额 %s', (s) => {
    const r = reviewEvidence('截至2025年4月1日，赛力斯引望股权转让款' + s + '？', deal)
    expect(r.lead?.id).toBe('se5')
    expect(r.excerpt).toContain('尚需')
    expect(r.excerpt).toContain('34.50亿元')
  })
  it('问句、部分支付和全部付清的角色独立', () => {
    expect(classify('请核实赛力斯收购引望股权的尾款是不是已经付清了。').role).not.toBe('complete')
    expect(classify('赛力斯已结清引望股权收购的第二期价款57.5亿元。').role).toBe('update')
    expect(classify('赛力斯已向华为付清了受让引望10%股权的全部款项。').role).toBe('complete')
  })
  it('纯问题允许本机保存，绝不能作为已核对事实', () => {
    const d = {
      ...blankDraft(),
      kind: '提问' as const,
      text: '赛力斯引望股权的尾款支付给谁了？',
      role: 'complete' as const,
    }
    const item = addLocal(d, stories[1], empty, archive)
    expect(item.record.role).toBe('context')
    expect(isRecord(item.record, true)).toBe(true)
    expect(isRecord({ ...item.record, checked: true }, true)).toBe(false)
    expect(isRecord({ ...item.record, role: 'complete' }, true)).toBe(false)
    expect(readLedger({ getItem: () => JSON.stringify(item.ledger) }).extras[0].kind).toBe('提问')
  })
})

describe('定向问答 · 摘录要能回答问题', () => {
  const check = (id: string, rows: Evidence[]) =>
    reviewEvidence(cases.routing.find((c) => c[0] === id)![1]!, rows)
  it('过户和交割不能由最终付款替代', () => {
    expect(check('Y02', deal).lead?.id).toBe('se5')
    expect(check('Y03', deal).secondQuote).toContain('115亿元')
    expect(check('Y04', deal).secondQuote).toContain('57.5亿元')
  })
  it('只在已见两笔付款原文时列出合计，不能以交割日为据', () => {
    const q = '赛力斯入股引望，2025年4月1日上午10点是否已经付清全部115亿元？'
    const r = reviewEvidence(q, deal)
    expect(r.excerpt).toContain('57.5亿元')
    expect(r.second?.id).toBe('se3')
    expect(r.secondQuote).toContain('23亿元')
    expect(r.explanation).toContain('80.5')
    const missing = reviewEvidence(
      q,
      deal.filter((x) => x.id !== 'se3'),
    )
    expect(missing.explanation).toBeUndefined()
  })
  it('区分原预告、修正、年报，金额差按万元计算', () => {
    expect(check('L01', results).lead?.id).toBe('lin1')
    const r = check('L03', results)
    expect(r.lead?.id).toBe('lin3')
    expect(r.second?.id).toBe('lin2')
    expect(r.explanation).toContain('155.93 万元')
    expect(r.explanation).toContain('244.07 万元')
    const early = reviewEvidence('截至2026年4月28日，林州重机2025年年报与预亏修正相差多少？', results)
    expect(early.lead?.id).toBe('lin2')
    expect(early.explanation).toBeUndefined()
  })
  it('回购预算、首次买入和年末累计分开，年末不偷用一月的披露', () => {
    expect(check('G01', repurchase).secondQuote).toContain('不低于人民币5,000万元')
    expect(check('G03', repurchase).excerpt).toContain('32,700股')
    const r = check('G04', repurchase)
    expect(r.at).toBe('2024-12-31')
    expect(r.lead?.id).toBe('gko')
    expect(r.explanation).toContain('2024-09-30')
    expect(r.use.some((e) => e.id === 'guo2')).toBe(false)
    expect(askedTime('截至2024年2月底，国科微的回购开始了吗')).toBe('2024-02-29')
  })
  it('问题有独立的核对时点，录入时间不能充当证据', () => {
    const question = addLocal(
      { ...blankDraft(), kind: '提问', text: '这笔股权款已经付清了吗？', askedAt: '2025-04-01 10:00' },
      stories[1],
      empty,
      archive,
    )
    expect(question.record.askedAt).toBe('2025-04-01 10:00')
    expect(isRecord({ ...question.record, askedAt: 'bad' }, true)).toBe(false)
    expect(decide([question.record], '2099-01-01').status).toBe('暂无依据')
    expect(rootGroups([question.record])).toHaveLength(0)
    expect(changeNote(question.ledger, question.record, stories[0].id).extras[0].askedAt).toBeUndefined()
  })
})
it('合订本按每个字段定位，补充页码必须与字段一一对应', () => {
  const last = evidence('finaldoc')
  expect(citationLink(last)).toMatch(/#page=63$/)
  for (const quote of last.also!) expect(citationLink(last, quote)).toMatch(/#page=62$/)
  expect(isRecord({ ...last, alsoPages: [62] })).toBe(false)
  expect(isRecord({ ...last, alsoPages: [62, 0] })).toBe(false)
  expect(isRecord({ ...last, alsoPages: [62, '63' as unknown as number] })).toBe(false)
  const text = report(stories[1], deal, decide(deal, after), after)
  expect(text.match(/#page=62/g)).toHaveLength(2)
  expect(text).toContain('#page=63')
})
