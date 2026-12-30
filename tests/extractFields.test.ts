import { describe, expect, it } from 'vitest'
import { extractFields, joinPDFPages, pdfHeader, type FieldType } from '../src/core/extractFields'
import { readPDF } from '../src/core/input'

const values = (text: string, type: FieldType) =>
  extractFields(text)
    .filter((x) => x.type === type)
    .map((x) => x.raw)

describe('核对本机原文字段', () => {
  it('只返回可逐字选中的片段，保留全角编号、主体和期间', () => {
    const text = '📌证券代码：002535.SZ 证券简称：林州重机 公告编号：2026－031\n2025 年度业绩预告。'
    const fields = extractFields(text, { names: ['林州重机', '赛力斯'] })
    expect(fields.map((x) => [x.type, x.raw])).toEqual([
      ['代码', '002535.SZ'],
      ['主体', '林州重机'],
      ['编号', '2026－031'],
      ['报告期', '2025 年度'],
    ])
    for (const x of fields) {
      expect(text.slice(x.start, x.end)).toBe(x.raw)
      expect(x.page).toBeUndefined()
    }
  })
  it('区分文字日期、期间与公告编号，不指定披露时间', () => {
    const text = '报告期为2025年1月1日至2025年12月31日。2026-01-15 18:20:15。2025 年三季度。'
    expect(values(text, '报告期')).toEqual(['2025年1月1日至2025年12月31日', '2025 年三季度'])
    expect(values(text, '日期')).toEqual(['2026-01-15 18:20:15'])
    expect(values(text, '编号')).toEqual([])
  })
  it('传闻美元金额不换算、不补客户，保留同句限定词', () => {
    const text = '这是上一句。传闻有 6.85 亿 美元订单，尚未确认。另有公司澄清。'
    const fields = extractFields(text, { names: ['三花智控'] })
    expect(fields.map((x) => x.raw)).toEqual(['传闻', '6.85 亿 美元', '尚未确认'])
    const money = fields[1]
    expect(text.slice(money.contextStart, money.contextEnd)).toBe('传闻有 6.85 亿 美元订单，尚未确认。')
  })
  it('拆开标题单位和两列范围，保留负号和千位分隔符', () => {
    const text = '单位：万元\n归母净利润 850 ～ 1,200  -4,900 ～ -4,500（未经审计）。'
    expect(values(text, '金额')).toEqual([])
    expect(values(text, '表头单位')).toEqual(['单位：万元'])
    expect(values(text, '区间')).toEqual(['850 ～ 1,200', '-4,900 ～ -4,500'])
    expect(values(text, '限定')).toContain('未经审计')
  })
  it('遇到单列裸数字仅提示核对，不把无单位的金额改写为元', () => {
    const text = '净利润：−1,234.56。尾款 6800。'
    expect(values(text, '待核单位')).toEqual(['−1,234.56', '6800'])
    expect(values(text, '金额')).toEqual([])
  })
  it('保留币种、每股口径、括号、负号和原始空格', () => {
    const text = '人民币 23 亿元，USD -18.25；（90,000.50）万元；-0.001 元 / 股。−８．７０％。'
    expect(values(text, '金额')).toEqual([
      '人民币 23 亿元',
      'USD -18.25',
      '（90,000.50）万元',
      '-0.001 元 / 股',
    ])
    expect(values(text, '比例')).toEqual(['−８．７０％'])
  })
  it('两个区间端点保留独立原单位和符号', () => {
    const text = '人民币1,000.00万元至人民币2,800.00万元。-1.5%～+2.5%。10万股至30万股。'
    expect(values(text, '区间')).toEqual([
      '人民币1,000.00万元至人民币2,800.00万元',
      '-1.5%～+2.5%',
      '10万股至30万股',
    ])
  })
  it('保留单位口径与付款前提，不能用数量字段替代金额', () => {
    const text =
      '累计回购 125,000 股，成交额 10，000，000.00 元（不含交易费用）。股权已登记，尚需支付剩余 2.4 亿元。'
    expect(values(text, '数量')).toEqual(['125,000 股'])
    expect(values(text, '金额')).toEqual(['10，000，000.00 元', '2.4 亿元'])
    expect(values(text, '限定')).toEqual(['累计', '不含交易费用', '已登记', '尚需', '剩余'])
  })
  it('千分位或小数写坏时，不误截取尾数', () => {
    const text = '订单金额 1,23.45 万元。成交额 2.3.4 亿元。'
    expect(values(text, '金额')).toEqual([])
    expect(values(text, '待核单位')).toEqual([])
  })
  it('不为未提及的主体和未识别的文字虚构字段', () => {
    expect(extractFields('朋友说这家企业最近拿下一笔大订单。', { names: ['三花智控'] })).toEqual([])
  })
})
describe('文字 PDF 分页和异常', () => {
  it('仅以原始首页抬头定位，忽略正文列举的旧公告号和多个日期', () => {
    const text =
      '1\n证券代码：002535 证券简称：林州重机 公告编号：2026－0016\n报告期 2025年1月1日至2025年12月31日。前次公告编号：2026-0002。'
    const parsed = joinPDFPages([text], 1)
    expect(pdfHeader(text, parsed.pageRanges)).toEqual({
      code: '002535',
      name: '林州重机',
      number: '2026-0016',
    })
    expect(pdfHeader(text, undefined)).toBeUndefined()
    const second = joinPDFPages(['', text], 2)
    expect(pdfHeader(text, second.pageRanges)).toBeUndefined()
    const many = joinPDFPages([text, text], 2)
    expect(pdfHeader(many.text, many.pageRanges)).toBeUndefined()
  })
  it('忽略空白页或纯页码，后续页码、原句定位不偏移', () => {
    const parsed = joinPDFPages(['   ', '- 2 -', '证券简称：测试公司\r\n订单金额 8 亿元。'], 3)
    expect(parsed.unreadablePages).toEqual([1, 2])
    expect(parsed.pageRanges).toEqual([{ page: 3, start: 0, end: parsed.text.length }])
    const fields = extractFields(parsed.text, parsed)
    expect(fields.map((x) => [x.page, x.raw])).toEqual([
      [3, '测试公司'],
      [3, '8 亿元'],
    ])
    expect(parsed.truncated).toBe(false)
  })
  it('不跨两页拼接金额，选中字段的上下文不越界', () => {
    const parsed = joinPDFPages(['甲公司未披露订单金额 6.85', '亿美元。另有独立订单 20 万元。'], 2)
    const fields = extractFields(parsed.text, parsed)
    expect(fields.filter((f) => f.type === '金额').map((f) => f.raw)).toEqual(['20 万元'])
    expect(fields.find((f) => f.type === '待核单位')?.page).toBe(1)
    const found = fields.find((f) => f.page === 2)!
    expect(parsed.text.slice(found.contextStart, found.contextEnd)).toBe('另有独立订单 20 万元。')
  })
  it('字数边界不截断数值或否定词', () => {
    const first = '甲公司本阶段股权登记已完成。'
    const parsed = joinPDFPages([first + '转让协议尚需支付剩余 123,456.78 万元。'], 1, first.length + 17)
    expect(parsed.text).toBe(first)
    expect(parsed.truncated).toBe(true)
    expect(values(parsed.text, '金额')).toEqual([])
  })
  it('长文件和无句界的页面不会伪装成全文', () => {
    const parsed = joinPDFPages(['甲公司本阶段股权登记已完成。'], 7)
    expect(parsed.truncated).toBe(true)
    expect(() => joinPDFPages(['甲'.repeat(3001)], 1)).toThrow('完整原句')
    expect(() => joinPDFPages(['- 1 -', ' ', '　', '——'], 4)).toThrow('扫描件')
  })
  it('无效分页范围不回落到全篇匹配', () => {
    expect(extractFields('成交额 125 元。', { pageRanges: [{ page: 1, start: -1, end: 999 }] })).toEqual(
      [],
    )
  })
  it('伪装成 PDF 的文件和过大文件在解析前停止', async () => {
    await expect(readPDF(new File(['<html>blocked</html>'], 'x.pdf'), [])).rejects.toThrow('文件头')
    await expect(readPDF({ size: 10 * 1024 * 1024 + 1 } as File, [])).rejects.toThrow('10 MB')
  })
})
