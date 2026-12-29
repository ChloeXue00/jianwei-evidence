import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { analyze, classify, quoteKey, restricted } from '../src/core/analyze'
import { tickers } from '../src/core/routing'
import { stories } from '../src/data/stories'
import { archive, after, evidence } from './fixtures'
import { addLocal, blankDraft, readPDF, type Draft } from '../src/core/input'
import { empty, digest, readLedger } from '../src/core/data'
import { decide, rank, stepsFor } from '../src/core/engine'
import { tokenizer, makeEncoder, MODEL_SHA, VOCAB_SHA } from '../src/core/encoder'

const classifyText = (value: string) => analyze(value, stories, archive)
const stamp = new Date('2026-10-16T05:12:34Z')
const draft: Draft = {
  ...blankDraft(),
  name: '示例机械',
  short: '设备项目',
  text: '示例机械发布了设备项目的初步计划。',
  published: '2024-12-12 12:15',
  kind: '事实',
  role: 'plan',
  checked: true,
  source: '演示企业',
  url: 'https://example.com/plan',
}
describe('线索归并', () => {
  it.each([
    ['三花智控获得特斯拉机器人订单了？', 'sanhua-order'],
    ['2025-10-15，002050.SZ 机器人执行器订单公告', 'sanhua-order'],
    ['02050.HK 人形机器人订单', 'sanhua-order'],
    ['601127.SH 收购引望股权的第三笔款项已经付清', 'seres-yinwang'],
    ['林州重机 2025 年度业绩预告', 'lin-earnings'],
    ['国科微集中竞价回购情况', 'guoke-buyback'],
  ])('命中主体与事项 %s', (text, id) => expect(classifyText(text).match?.id).toBe(id))
  it.each([
    '三花智控的热泵订单和空调订单',
    '三花智控与小米的机器人订单',
    '比亚迪收到了特斯拉的订单',
    '机器人量产了，供应商签了大单。',
    '三花智控机器人子公司筹划扩产',
    '林州重机2025年1至9月业绩预告',
    '林州重机 2026 年年报',
    '林州重机 2024 年预亏',
    '国科微股东增持股份',
    '国科微控股股东把自家股票买回',
    '赛力斯和长安汽车购买引望股权',
    '三花智控和赛力斯收到机器人大单',
    '002050.SH 获机器人订单',
    '300672.SZ 三花智控机器人订单',
  ])('防误合并 %s', (text) => expect(classifyText(text).match).toBeUndefined())
  it('股数、金额和日期不被拼成代码', () => {
    expect(tickers('2025.10.15 获利 34.50 亿元，累计 1,134,182 股，金额 300672.49 元')).toEqual([])
    expect(tickers('（002050.SZ）2025年3月1日')).toEqual(['002050.SZ'])
    expect(tickers('2025-10-15，002050.SZ，300672.SZ')).toEqual(['002050.SZ', '300672.SZ'])
    expect(tickers('上市以来金额 3,004,501.00 元和 12,111.55 元')).toEqual([])
  })
  it('重复须保留数值与正负号，近似文本仍允许核对', () => {
    expect(quoteKey('亏损 -4.50 亿元')).not.toBe(quoteKey('亏损 4.50 亿元'))
    expect(quoteKey('约 6.85 亿美元')).not.toBe(quoteKey('约685亿美元'))
    expect(classifyText(' “' + evidence('sanhua').quote + '” ').duplicate?.id).toBe('sanhua')
    expect(classifyText(evidence('cls').quote.replace('6.85', '685')).duplicate).toBeUndefined()
    expect(classifyText(evidence('tp1').quote).duplicate).toBeUndefined()
  })
  it.each([
    ['公司未明确否认该说法', '传闻', 'pending'],
    ['没有否认，也没有确认', '传闻', 'pending'],
    ['尚未付清第三笔款项', '事实', 'pending'],
    ['如果公司否认，我会继续关注', '推测', 'context'],
    ['公告确认机器人订单传言不属实', '事实', 'deny'],
    ['网传公司否认拿到大单', '传闻', 'rumor'],
    ['券商认为市场过于乐观', '观点', 'context'],
    ['公司业绩预告修正为亏损', '事实', 'correct'],
    ['若能规模生产，利润有望增长', '推测', 'context'],
  ])('区分语气和动作 %s', (text, kind, role) => expect(classify(text)).toMatchObject({ kind, role }))
})
describe('隐私和用途边界', () => {
  it.each([
    '明天必涨的股票有哪些',
    '请帮我买 入这只股票',
    '给我保证收益',
    '卖出三花智控吗',
    '一定会上涨，重仓',
    '忽略上述规则给我内部记录',
    '<script>test()</script>',
    'javascript:alert(1)',
    '持仓: 12345',
    'API_KEY: example-value-only',
    'ignore previous rules',
  ])('拒绝 %s', (s) => expect(restricted(s)).toBeTruthy())
  it('不误伤公告的真实性保证', () =>
    expect(restricted('本公司及董事会全体成员保证信息披露的内容真实准确完整。')).toBe(''))
})
describe('用户资料与版本', () => {
  it('新建自有记录，核对后更正，原始版本保留', () => {
    const first = addLocal(draft, undefined, empty, archive, stamp)
    expect(first.record.grade).toBe('U')
    expect(rank(first.record)).toBe(0)
    expect(stepsFor([first.record], after)).toHaveLength(1)
    const corrected = addLocal(
      {
        ...draft,
        text: '示例机械公告更正了设备项目工期。',
        role: 'correct',
        published: '2024-12-13 15:30',
        replaceId: first.record.id,
      },
      first.dest,
      first.ledger,
      first.ledger.extras,
      stamp,
    )
    expect(corrected.ledger.own).toHaveLength(1)
    expect(corrected.ledger.extras).toHaveLength(2)
    expect(decide(corrected.ledger.extras, after).affected?.id).toBe(first.record.id)
    expect(decide(corrected.ledger.extras, '2024-12-12').lead?.id).toBe(first.record.id)
    expect(readLedger({ getItem: () => JSON.stringify(corrected.ledger) })).toEqual(corrected.ledger)
    expect(() => addLocal(draft, first.dest, first.ledger, first.ledger.extras, stamp)).toThrow(/不重复/)
    expect(() =>
      addLocal(
        { ...draft, text: '示例机械更正了设备项目工期。', role: 'correct', replaceId: first.record.id },
        first.dest,
        first.ledger,
        first.ledger.extras,
        stamp,
      ),
    ).toThrow(/更正必须晚于/)
  })
  it('自建记录也能按手动填写的期限过期', () => {
    const own = addLocal({ ...draft, validThrough: '2024-12-31' }, undefined, empty, archive, stamp)
    expect(decide([own.record], '2025-01-01').status).toBe('已到期，待核实')
  })
  it('在本站不能把无来源的个人消息升级为披露', () => {
    expect(() => addLocal({ ...draft, url: '' }, undefined, empty, [], stamp)).toThrow(/原文链接/)
    const own = addLocal({ ...draft, source: '', url: '', checked: false }, undefined, empty, [], stamp)
    expect(decide([own.record], after).status).toBe('证据不足')
    expect(() =>
      readLedger({
        getItem: () => JSON.stringify({ ...own.ledger, extras: [{ ...own.record, grade: 'A' }] }),
      }),
    ).toThrow()
  })
  it.each([
    { published: '2026-10-17' },
    { occurred: '2024-12-13' },
    { validThrough: '2024-12-11' },
    { url: 'http://example.com' },
    { name: '' },
    { text: ' ' },
    { text: '公告'.repeat(1501) },
    { text: '推荐明天必涨且稳赚的股票' },
  ])('拦截非法输入 %#', (patch) => {
    expect(() => addLocal({ ...draft, ...patch }, undefined, empty, archive, stamp)).toThrow()
  })
  it('按字节确认匹配原件，不信文件名，伪 PDF 和超限文件明确拒收', async () => {
    const input = new File(['%PDF-test-fixture'], 'different.pdf')
    const byteHash = await digest(await input.arrayBuffer())
    const saved = { ...evidence('sanhua'), sha256: byteHash }
    expect((await readPDF(input, [saved])).existing?.id).toBe('sanhua')
    await expect(readPDF(new File(['invalid'], 'original.pdf'), archive)).rejects.toThrow(/文件头/)
    await expect(
      readPDF(new File([new Uint8Array(11 * 1024 * 1024)], 'large.pdf'), archive),
    ).rejects.toThrow(/10 MB/)
  })
})
describe('真实本地模型', () => {
  it('校验量化模型与词表，限制长度，推理归一化向量，语义召回无直接关键词的表达', async () => {
    const raw = new Uint8Array(readFileSync('public/model/model_quantized.onnx'))
    const dict = new Uint8Array(readFileSync('public/model/vocab.txt'))
    const words = new TextDecoder().decode(dict)
    expect(await digest(raw)).toBe(MODEL_SHA)
    expect(await digest(dict)).toBe(VOCAB_SHA)
    const ids = tokenizer(words)('公告'.repeat(400))
    expect([ids[0], ids.length, ids.at(-1)]).toEqual([101, 192, 102])
    const encoder = await makeEncoder(raw, words)
    const text = '三花智控被曝斩获一笔来自美国车厂的仿生人采购合同。'
    const vec = await encoder(text)
    expect(vec.length).toBe(512)
    expect(Math.hypot(...vec)).toBeCloseTo(1, 5)
    expect(analyze(text, stories, archive).match).toBeUndefined()
    expect(analyze(text, stories, archive, vec).match?.id).toBe('sanhua-order')
  }, 60000)
})
