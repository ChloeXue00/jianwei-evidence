import { describe, it, expect } from 'vitest'
import { archive, evidence } from './fixtures'
import { ask } from '../src/core/ask'
import { publicSnapshot, storyAt } from '../src/core/temporal'
import { integrityIssue } from '../src/core/integrity'
import { decide, stepsFor } from '../src/core/engine'
import { report } from '../src/core/export'
import { isRecord, validateSet, pageFor } from '../src/core/data'
import { stories } from '../src/data/stories'
import type { Evidence } from '../src/core/types'

const change = (patch: Record<string, Partial<Evidence>>) =>
  archive.map((r) => (patch[r.id] ? { ...r, ...patch[r.id] } : r))
const without = (...ids: string[]) => archive.filter((r) => !ids.includes(r.id))
const late = '2026-11-30'
const registered = '2025-04-01'
const early = '2025-10-15 17:15'
const remainder = '赛力斯过户时还欠多少？'
const payoff = '赛力斯已经付清引望全部的转让款了吗？'
const compare = '林州重机修正预告与年报的归母净利润分别是多少？'

function replay(index: number, text: string, at: string, records: Evidence[]) {
  const story = stories[index]
  const rows = publicSnapshot(records, at).filter((e) => e.story === story.id)
  const direct = decide(
    records.filter((e) => e.story === story.id),
    at,
  )
  const verdict = decide(rows, at)
  const out = report(story, rows, verdict, at)
  const answer = ask({ story, stories, records, at, text })
  expect(direct.status).toBe(verdict.status)
  expect(publicSnapshot(rows, at)).toEqual(rows)
  expect(out).toContain(verdict.summary)
  for (const c of answer.citations) {
    const r = rows.find((e) => e.id === c.id)!
    expect([r.quote, ...(r.also ?? [])]).toContain(c.quote)
    expect(c.page).toBe(pageFor(r, c.quote))
  }
  return { rows, verdict, direct, answer, out }
}
type Result = ReturnType<typeof replay>
function stopped({ verdict, answer, rows, out }: Result) {
  expect(verdict.status).toBe('证据冲突')
  expect(verdict.missing).toBeUndefined()
  expect(answer).toMatchObject({ kind: 'insufficient', title: '证据冲突', detail: verdict.summary })
  expect(answer.citations.length).toBeGreaterThan(0)
  expect(out).toContain('## 证据冲突')
  expect(() => JSON.stringify(integrityIssue(rows))).not.toThrow()
}

describe('原句、版本与状态一致', () => {
  it.each(['尚未支付完毕', '没有支付完毕', '计划支付完毕', '并非已支付完毕'])(
    '终期出现“%s”时停止肯定付款',
    (phrase) => {
      const q = evidence('finaldoc').quote.replace('已支付完毕', phrase)
      const input = change({ finaldoc: { quote: q, mark: phrase } })
      const result = replay(1, payoff, late, input)
      stopped(result)
      expect(result.answer.citations[0]).toMatchObject({ quote: q, page: 63 })
      expect(result.out).not.toMatch(/三笔对价已付清|第三笔付清|第三笔已付|确认第三笔已付/)
      expect(integrityIssue(input, registered)).toBeUndefined()
    },
  )
  it('删掉过户时余款原句不倒推当时的付款情况', () => {
    const r = replay(1, remainder, registered, change({ se5: { also: undefined } }))
    expect(r.answer.kind).toBe('insufficient')
    expect(r.verdict.summary).toContain('没有可供核实的余款原句')
    expect(r.answer.detail).not.toContain('34.5')
  })
  it('只有终期原件时仍能读终期原句，不补造过户日的余款', () => {
    const r = replay(1, payoff, late, without('se5'))
    expect(r.verdict.status).toBe('对价已付清')
    expect(r.verdict.summary).toContain('不能倒推')
    expect(r.answer.citations.some((c) => c.id === 'se5')).toBe(false)
  })
  it.each(['34.50万元', '64.50亿元', '11.80亿元', '34.50亿美元', '34.5000000001亿元'])(
    '不同余款“%s”只按对应原话展示，保留反证',
    (v) => {
      const q = evidence('se5').also![0].replace('34.50亿元', v)
      const r = replay(1, remainder, registered, change({ se5: { also: [q] } }))
      stopped(r)
      expect(r.answer.detail.replace(/\s/g, '')).toContain(v)
      expect(r.answer.citations[0].quote).toBe(q)
      expect(r.answer.citations.map((x) => x.id)).toContain('se2')
      expect(r.answer.detail).toContain('第三期')
      expect(r.out).not.toContain('34.50 亿元待付')
    },
  )
  it('余款冲突在短答保留三条，完整核算同时保留第一笔和第二笔原句', () => {
    const alt = change({ se5: { also: [evidence('se5').also![0].replace('34.50亿元', '64.50亿元')] } })
    const issue = integrityIssue(alt, registered)!
    expect(issue.refs.map((r) => r.row.id)).toEqual(['se5', 'se2', 'se4'])
    expect(issue.fullRefs.map((r) => r.row.id)).toEqual(['se5', 'se2', 'se4', 'se3'])
    expect(issue.fullRefs.map((r) => r.label)).toEqual([
      '过户时的余款',
      '协议总价',
      '第二笔价款',
      '第一笔价款',
    ])
    expect(issue.fullRefs.at(-1)?.quote).toBe(evidence('se3').quote)
    expect(
      issue.fullRefs.every(({ row, quote }) => [row.quote, ...(row.also ?? [])].includes(quote)),
    ).toBe(true)
    expect(JSON.parse(JSON.stringify(issue)).fullRefs).toHaveLength(4)
    expect(integrityIssue(alt, registered + ' 10:00')).toBeUndefined()
  })
  it('相同人民币单位可精确换算，保留原文万元，不把量纲变化直接当作冲突', () => {
    const alt = change({
      se5: { also: ['尚需根据《股权转让协议》的约定支付剩余第三期交易价款345,000万元'] },
    })
    const r = decide(
      alt.filter((item) => item.story === stories[1].id),
      registered,
    )
    expect(r.status).toBe('过户已完成')
    expect(r.summary).toContain('345,000 万元')
  })
  it('金额变化时用新数字重算，版本标识替换也能定位依赖', () => {
    const a = change({
      se2: { also: ['引望10%股权，交易金额为人民币92.30亿元'] },
      se5: { also: ['尚需根据《股权转让协议》的约定支付剩余第三期交易价款11.80亿元'] },
    })
    const input = a.map((r) => ({
      ...r,
      id: 'copy' + r.id,
      requires: r.requires?.map((k) => 'copy' + k),
      replaces: r.replaces ? 'copy' + r.replaces : undefined,
    }))
    const raw = input.filter((r) => r.story === stories[1].id)
    expect(decide(raw, registered).summary).toContain('11.80 亿元')
    expect(integrityIssue(raw, registered)).toBeUndefined()
    expect(integrityIssue(raw, late)?.summary).toContain('金额或单位不一致')
  })
  it('受让方变更后不能只按公司和数字相同归并', () => {
    const alt = change({ se5: { quote: evidence('se5').quote.replace('赛力斯汽车', '另一家企业') } })
    const r = replay(1, remainder, registered, alt)
    stopped(r)
    expect(r.verdict.summary).toContain('过户对象')
  })
  it('不同报告期必须显示冲突，不能把有矛盾的版本标为已替代', () => {
    const input = change({ lin2: { occurred: '2024 年度', title: '2024年度业绩预告修正公告' } })
    const r = replay(2, compare, late, input)
    stopped(r)
    expect(r.verdict.summary).toMatch(/2025.*2024.*报告期/)
    expect(r.answer.citations.map((x) => x.id)).toEqual(['lin3', 'lin2'])
    expect(r.out).not.toMatch(/替代第|落在修正区间内|同为 2025/)
    expect(storyAt(stories[2], r.rows).comparisons).toEqual([])
  })
  it('前版原件确实缺失时提示依据不全，不记成冲突', () => {
    const r = replay(2, compare, late, without('lin2'))
    expect(r.verdict.status).toBe('依据不全')
    expect(r.verdict.missing?.length).toBeGreaterThan(0)
    expect(integrityIssue(r.rows)).toBeUndefined()
    expect(r.out).not.toContain('落在修正区间内')
  })
  it('单位与正文数值相抵触时不直接使用换算值', () => {
    const r = replay(
      2,
      compare,
      late,
      change({ lin3: { location: evidence('lin3').location.replace('单位为元', '单位为万元') } }),
    )
    stopped(r)
    expect(r.answer.detail).toContain('-47,440,679.57 万元')
    expect(r.answer.detail).toMatch(/单位.*差异/)
  })
  it('同一年度数值一致更新后，导出对照不沿用旧的静态金额', () => {
    const updated = change({
      lin3: {
        quote: '归属于上市公司股东的净利润 -46,000,000.01',
        mark: '-46,000,000.01',
        also: ['净利润为-4,600.00万元'],
      },
    })
    const r = replay(2, compare, '2026-04-29', updated)
    expect(r.verdict.summary).toContain('-46,000,000.01 元')
    expect(r.out).not.toMatch(/4,744\.07|47,440,679\.57/)
  })
  it('按原文区分含费和不含费，前次累计口径不能替代终期口径', () => {
    const r = replay(
      3,
      '国科微终期回购成交金额包括手续费吗？',
      late,
      change({
        guo3: { also: evidence('guo3').also!.map((t) => t.replace('不含交易费用', '含交易费用')) },
      }),
    )
    expect(r.answer.detail).toContain('含交易费用')
    expect(r.verdict.summary).toContain('含交易费用')
    expect(r.verdict.summary).not.toContain('不含交易费用')
    expect(r.out.split('## 证据时间线')[1].split('### ').at(-1)).not.toContain('不含交易费用')
  })
  it('回购没有董事会起点时，状态和时间节点都不能沿用到期提示', () => {
    const input = without('plan').filter((r) => r.story === stories[3].id)
    expect(decide(input, '2025-02-05').expiry).toBeUndefined()
    expect(stepsFor(input, '2025-02-05').some((s) => s.type === 'expiry')).toBe(false)
  })
  it('去掉公告的否定词后，不采用预置的否认标记', () => {
    const input = change({
      sanhua: { quote: evidence('sanhua').quote.replace('不属实', '属实'), mark: '属实' },
    })
    const r = replay(0, '三花机器人订单是真的吗？', late, input)
    stopped(r)
    expect(r.verdict.summary).not.toContain('公司已否认')
    expect(r.out).not.toContain('公告否认了这笔大额订单')
  })
  it('历史摘要、问答和导出均从原文重建，不读取所有版本的编辑标签', () => {
    const sentinel = '事后整理的哨兵：后来才有结论'
    const changed = archive.map((r) => ({ ...r, label: sentinel, detail: sentinel, timeNote: sentinel }))
    const baseline = replay(0, '三花订单是真的吗？', early, archive)
    const r = replay(0, '三花订单是真的吗？', early, changed)
    expect(r.answer).toEqual(baseline.answer)
    expect(r.rows).toEqual(baseline.rows)
    expect(r.out).not.toContain(sentinel)
    expect(r.verdict.summary).toContain('既不确认')
    for (const story of stories) {
      const rows = publicSnapshot(changed, late).filter((e) => e.story === story.id)
      expect(JSON.stringify(rows)).not.toContain(sentinel)
      expect(report(story, rows, decide(rows, late), late)).not.toContain(sentinel)
    }
  })
  it('未来版本、本机材料、损坏和隔离记录均不能引入冲突', () => {
    const bad = {
      ...evidence('finaldoc'),
      quote: '第三笔转让价款尚未支付完毕本次交易的全部对价',
      mark: '尚未',
    }
    expect(integrityIssue([bad], registered)).toBeUndefined()
    expect(
      integrityIssue(
        [
          { ...bad, local: true },
          { ...bad, quarantined: true },
          { ...bad, sha256: '' },
        ],
        late,
      ),
    ).toBeUndefined()
    expect(isRecord({ ...bad, quarantined: 'false' as never })).toBe(false)
    expect(validateSet(change({ lin3: { replaces: 'guo2' } })).issues.join('')).toContain('版本关系')
    expect(validateSet(change({ lin3: { replaces: 'lin' } })).issues.join('')).toContain('版本关系')
  })
})
