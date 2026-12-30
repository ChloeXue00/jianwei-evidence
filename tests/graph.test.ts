import { describe, expect, it } from 'vitest'
import { ask } from '../src/core/ask'
import { buildGraph, paths, type Relation } from '../src/core/evidenceGraph'
import { explanationPlan } from '../src/core/generatedExplanation'
import { extendSearch } from '../src/core/graphSearch'
import { retrieve } from '../src/core/retrieval'
import { quoteVector } from '../src/core/quoteVector'
import { publicSnapshot, storyAt } from '../src/core/temporal'
import { decide } from '../src/core/engine'
import { report } from '../src/core/export'
import { visibleKey } from '../src/core/time'
import { stories } from '../src/data/stories'
import { archive, evidence, after } from './fixtures'
import type { Evidence } from '../src/core/types'

const chains = [
  {
    text: '三花智控从传闻到公司公告，媒体的说法怎么变的？',
    keys: ['cls:0', 'tp2:0', 'sanhua:0'],
    omit: 'tp2',
    cut: '2025-10-15 22:32',
    later: 'sanhua',
    gap: '媒体对公司',
    labels: ['转述否认', '转引'],
  },
  {
    text: '赛力斯从协议到最终付清，过户时还剩多少钱？',
    keys: ['se2:1', 'se5:0', 'se5:1', 'finaldoc:0'],
    omit: 'se5',
    cut: '2025-04-01',
    later: 'finaldoc',
    gap: '过户登记',
    labels: ['过户', '余款待付', '付清'],
  },
  {
    text: '林州重机从最初预告到修正再到年报，数字怎么变的？',
    keys: ['lin1:0', 'lin2:0', 'lin3:0'],
    omit: 'lin2',
    cut: '2026-01-31',
    later: 'lin2',
    gap: '修正预告',
    labels: ['更正', '替代'],
  },
  {
    text: '国科微从董事会通过、回购期限到结果公告，分别是哪天？',
    keys: ['plan:1', 'first:1', 'guo3:0'],
    omit: 'first',
    cut: '2025-02-05',
    later: 'guo3',
    gap: '实施期限',
    labels: ['期限', '实施结果'],
  },
]
function reply(i: number, text: string, at = '', records = archive) {
  return ask({ text, at, stories, story: stories[i], records })
}
function change(id: string, edit: Partial<Evidence>) {
  return archive.map((e) => (e.id === id ? { ...e, ...edit } : e))
}

for (const [i, c] of chains.entries())
  describe(stories[i].name + '的可核对原句', () => {
    const subject = stories[i]
    it('每个节点、每条可追溯边、引用和时点能逐一还原', () => {
      const a = reply(i, c.text)
      expect(a.kind).toBe('answer')
      expect(a.proof?.steps.map((x) => x.key)).toEqual(c.keys)
      expect(a.proof?.steps.flatMap((x) => x.edge?.relation ?? [])).toEqual(c.labels)
      expect(a.proof?.hops).toBe(c.keys.length - 1)
      const graph = buildGraph(subject, archive, a.at)
      expect(new Set([...graph.nodes.values()].map((n) => n.kind)).size).toBe(6)
      for (const edge of graph.edges) {
        expect(edge.refs.length).toBeGreaterThan(0)
        expect(graph.nodes.has(edge.from) && graph.nodes.has(edge.to)).toBe(true)
        expect(['人工标注', '原句规则']).toContain(edge.via)
        expect(visibleKey(edge.knownAt) <= visibleKey(a.at)).toBe(true)
        expect(
          edge.refs
            .map((k) => visibleKey(graph.atoms.get(k)!.p.row.published))
            .sort()
            .at(-1),
        ).toBe(visibleKey(edge.knownAt))
      }
      for (const key of c.keys) {
        const p = graph.atoms.get(key)!.p
        expect(a.citations.find((r) => r.id === p.row.id && r.quote === p.quote)).toMatchObject({
          page: p.page,
          source: p.row.source,
          published: p.row.published,
        })
      }
      const retrieval = retrieve(c.text, subject, archive, a.at)
      const expanded = extendSearch(c.text, graph, retrieval)
      expect(expanded.path?.keys).toEqual(c.keys)
      expect(expanded.path!.seeds.some((k) => c.keys.includes(k))).toBe(true)
    })
    it('删掉中间材料会说明缺口并停止，不能用共同主体绕过', () => {
      const records = archive.filter((e) => e.id !== c.omit)
      const a = reply(i, c.text, '', records)
      expect(a.kind).toBe('insufficient')
      expect(a.proof?.missing).toContain(c.gap)
      expect(a.citations.every((r) => r.id !== c.omit)).toBe(true)
      expect(explanationPlan(subject, records, a.at, c.keys)).toBeUndefined()
      const g = buildGraph(subject, records, a.at)
      expect(paths(g, c.keys, new Set<Relation>(['归属', '载明', '披露']))).toHaveLength(0)
    })
    it('新增未来版本不会改变已知的概括、词表、图、问答、导出和缓存', () => {
      const filtered = archive.filter((e) => visibleKey(e.published) <= visibleKey(c.cut))
      const fake = {
        ...evidence(c.later),
        id: 'late-test',
        occurred: '2020-01-01',
        label: '未来摘录',
        title: '未来版本',
        detail: '未披露测试文案',
        published: '2026-11-30',
      }
      const latest = [...archive, fake]
      const a = reply(i, c.text, c.cut, filtered)
      expect(a.kind).toBe('insufficient')
      // Populate the vector cache at a later edition before asking about the past.
      retrieve(c.text, subject, archive, after, { compact: true })
      const q = reply(i, c.text, c.cut, latest)
      expect(q).toEqual(a)
      expect(q.citations.every((r) => visibleKey(r.published) <= visibleKey(c.cut))).toBe(true)
      const digest = (rows: Evidence[]) => {
        const pool = publicSnapshot(rows, c.cut).filter((e) => e.story === subject.id)
        const decision = decide(pool, c.cut)
        return {
          visible: storyAt(subject, pool),
          index: retrieve(c.text, subject, rows, c.cut, { compact: true }),
          graph: buildGraph(subject, rows, c.cut),
          report: report(subject, rows, decision, c.cut).replace(/整理于 [0-9: -]+/g, ''),
        }
      }
      const past = digest(filtered)
      expect(digest(latest)).toEqual(past)
      expect(past.report).not.toContain(evidence(c.later).quote)
      expect(explanationPlan(subject, latest, c.cut, c.keys)).toBeUndefined()
    })
  })

describe('证据图和混合检索的保守边界', () => {
  it('公告号在日期日末之前不可用，之后不参与相似度竞争', () => {
    const query = '公告2025-093澄清范围'
    const early = retrieve(query, stories[0], archive, '2025-10-16 23:59:58')
    expect(early.hits).toHaveLength(0)
    const late = retrieve(query, stories[0], archive, '2025-10-16')
    expect(late.exact).toBe(true)
    expect(late.hits.map((x) => x.chunk.row.id)).toEqual(['sanhua', 'sanhua'])
    expect(extendSearch(query, buildGraph(stories[0], archive, '2025-10-16'), late).path).toBeUndefined()
  })
  it('三份转述只作一组计，复制80次不提高排序或改变结论', () => {
    const q = '多家报道算几组来源？'
    const rows = [
      ...archive,
      ...Array.from({ length: 80 }, (_, i) => ({
        ...evidence('cls'),
        id: 'copy-' + i,
        source: '副本' + i,
      })),
    ]
    const a = reply(0, q)
    const b = reply(0, q, '', rows)
    expect(b.proof?.groups).toBe(a.proof?.groups)
    expect(b.proof?.origin).toBe(evidence('cls').origin)
    expect(b.proof?.repeats).toBe(83)
    const rank = (r: Evidence[]) =>
      retrieve(q, stories[0], r, after).hits.map((h) => [h.chunk.quote, h.score])
    expect(rank(rows)).toEqual(rank(archive))
    const claim = '三花智控机器人订单属实吗？'
    expect(reply(0, claim, '', rows).title).toBe(reply(0, claim).title)
    const g = buildGraph(stories[0], rows, after)
    expect(g.roots.get('cls')).toBe(g.roots.get('south'))
    const walks = paths(g, ['cls:0', 'cls:0', 'south:0'], new Set<Relation>(['转引', '转述否认']))
    expect(walks.length).toBeGreaterThan(0)
    const unique = new Set<string>()
    for (const w of walks) {
      expect(w.keys.length).toBeLessThanOrEqual(4)
      expect(w.keys.length).toEqual(new Set(w.keys).size)
      unique.add([w.keys.join('/'), w.keys.slice().reverse().join('/')].sort()[0])
    }
    expect(walks.length).toBe(unique.size)
  })
  it('交易对手或业务变了，不能用旧的否认跨案推论', () => {
    for (const [key, from, to] of [
      ['cls', '特斯拉', '不同客户甲'],
      ['sanhua', '三花智控', '其他主体乙'],
      ['sanhua', '机器人', '家电零件'],
    ]) {
      const rows = change(key, { quote: evidence(key).quote.replace(from, to) })
      const a = reply(0, chains[0].text, '', rows)
      expect(a.kind).toBe('insufficient')
      expect(a.title).toBe('证据冲突')
      expect(buildGraph(stories[0], rows, after).atoms.get(key + ':0')?.field).toBe('unknown')
      expect(explanationPlan(stories[0], rows, after, chains[0].keys)).toBeUndefined()
    }
  })
  it('相反的高等级披露不能被检索顺序或否认原件压掉', () => {
    const rows = [
      ...archive,
      {
        ...evidence('sanhua'),
        origin: '独立主张',
        family: 'second',
        id: 'opposite',
        published: '2025-10-21',
        number: '2025-551',
        quote: '本次测试的传言属实',
        mark: '属实',
        role: 'confirm' as const,
      },
    ]
    const a = reply(0, chains[0].text, '', rows)
    expect(a.title).toBe('证据冲突')
    expect(a.citations.map((c) => c.id).sort()).toEqual(['opposite', 'sanhua'])
  })
  it('缺失余款原文时不能用差额代替，矛盾核算可回查全部操作数', () => {
    const bare = change('se5', { also: undefined })
    const q = '股权过户时，钱付清了吗？'
    expect(reply(1, q, '2025-04-01', bare).kind).toBe('insufficient')
    const altered = change('se5', { also: [evidence('se5').also![0].replace('34.50亿元', '64.50亿元')] })
    const a = reply(1, q, '2025-04-01', altered)
    expect(a.kind).toBe('insufficient')
    expect(a.proof?.steps.map((s) => s.key).sort()).toEqual(['se2:1', 'se3:0', 'se4:1', 'se5:1'])
  })
  it('财报预告上下限改为同号时不沿用预亏结论', () => {
    const { quote, mark } = evidence('lin2')
    const replacement = '4,500 ～ 4,900'
    const modified = change('lin2', { quote: quote.replace(mark, replacement), mark: replacement })
    const a = reply(2, '林州重机预告修正了什么？', '', modified)
    expect(a.title).toMatch(/盈利/)
    expect(a.title + a.detail).not.toMatch(/转亏|亏损|预亏/)
    expect(a.detail).toContain(replacement)
  })
  it('原句索引必须精确匹配当前版本，损坏向量降级，模型相似度不取代事实', () => {
    const name = stories[0].name,
      raw = evidence('cls').quote
    const query = '有没有公司原件确认订单金额？'
    const vector = quoteVector(name, 'cls:0', raw)!
    expect(vector.length).toBe(512)
    expect(quoteVector(name, 'cls:0', raw + '已证实')).toBeUndefined()
    vector[0] = NaN
    expect(Number.isFinite(quoteVector(name, 'cls:0', raw)![0])).toBe(true)
    expect(retrieve(query, stories[0], archive, after, { vector }).mode).toBe('BM25')
    const correct = quoteVector(name, 'cls:0', raw)!
    const edited = change('cls', { quote: raw + '。' })
    expect(retrieve(query, stories[0], edited, after, { vector: correct }).mode).toBe('BM25')
    const a = ask({ text: query, at: '', story: stories[0], stories, records: archive, vector: correct })
    expect(a.proof?.mode).toBe('BGE 融合')
    expect(a.detail + a.title).toMatch(/未提及|传闻/)
  })
})
