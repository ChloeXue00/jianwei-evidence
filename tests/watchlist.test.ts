import { describe, expect, it } from 'vitest'
import { stories } from '../src/data/stories'
import { empty, readLedger, STORAGE } from '../src/core/data'
import {
  marketCode,
  parseStocks,
  byStocks,
  pickStocks,
  validList,
  stockHref,
} from '../src/core/watchlist'
import { stockFile } from '../src/core/listFile'

const parse = (text: string) => parseStocks(text, stories)
const [a, b, c, d] = stories.map((s) => s.code)
const many = Array.from({ length: 501 }, (_, i) => '600' + String(i).padStart(3, '0') + '.SH')
describe('自选代码与归属', () => {
  it('标准化证券市场、大小写和表格引号，沪深同号保留交易所', () => {
    expect(
      parse('ｓｚ００２０５０，SH601127、002535sz；"300672.SZ"|000001.SH\n000001  920045.bj').codes,
    ).toEqual([a, b, c, d, '000001.SH', '000001.SZ', '920045.BJ'])
    expect(stockHref('000001.SH', 'market')).toBe('')
    expect(stockHref('000001.SZ', 'market')).toBe('https://stockpage.10jqka.com.cn/000001/')
    expect(stockHref('sz002050', 'news')).toBe('https://stockpage.10jqka.com.cn/002050/news/')
    expect(stockHref('601127.SH', 'market', true)).toBe('https://m.10jqka.com.cn/stockpage/hs_601127/')
    expect(stockHref('300672.SZ', 'filings')).toBe('https://basic.10jqka.com.cn/300672/news.html')
  })
  it('不把错误市场、零代码、普通整数和不支持的股票当成已识别代码', () => {
    for (const s of [
      '000000',
      '230',
      '002050.SH',
      'sh300672',
      '601127.SZ',
      '920045.SH',
      'bj002050',
      'SH002050.SZ',
      'tsla.sz',
      '123456',
      '999999',
      '880000',
      '00000.HK',
      'GOOG',
      '600519.HK',
      'https://a.com/002050',
      '601127.00',
    ])
      expect(marketCode(s), s).toBe('')
  })
  it('简称、拼音、关联标的和重复代码并存，同一事件只显示一次', () => {
    const result = parse('三花智控、SHZK、HK02050、特斯拉、TSLA、SLS、林州重机、gkw、600519')
    expect(result).toEqual({
      codes: [a, '02050.HK', 'TSLA', b, c, d, '600519.SH'],
      repeated: 2,
      unknown: [],
    })
    const picked = byStocks(stories, result.codes)
    expect(picked.events).toEqual(stories)
    expect(picked.hit.length).toBe(6)
    expect(picked.miss).toEqual(['600519.SH'])
  })
  it('不把未识别名称关联到相邻公司，也不跳过中间的无效项', () => {
    expect(parse('002050、比亚迪、601127')).toEqual({ codes: [a, b], repeated: 0, unknown: ['第 1 行'] })
    expect(parse('三花智控,000000、601127；1234\n\n未知\t300672')).toEqual({
      codes: [a, b, d],
      repeated: 0,
      unknown: ['第 1 行', '第 1 行', '第 3 行'],
    })
  })
  it('空格和中英文逗号可混排，完整代码优先，错误市场不能靠旁边的公司名纠正', () => {
    expect(parse('002050, 比亚迪, 601127').codes).toEqual([a, b])
    expect(parse('三花智控 赛力斯 林州重机 国科微').codes).toEqual([a, b, c, d])
    expect(parse('三花智控, 赛力斯，林州重机, 国科微').codes).toEqual([a, b, c, d])
    expect(parse('002050 三花智控 601127 赛力斯').codes).toEqual([a, b])
    expect(parse('三花智控 02050.HK').codes).toEqual(['02050.HK'])
    expect(parse('300672.SH 国科微').codes).toEqual([])
    expect(parse("代码\n'002050'\n'601127\n").codes).toEqual([a, b])
  })
  it('去重后验收数量，保存只保留代码，清除代码不覆盖关注', () => {
    const original = { ...empty, follows: [stories[0].id] }
    const merged = pickStocks(original, [b, a])
    const next = pickStocks(merged, [a, c], [b])
    expect(next).toEqual({ ...original, stocks: [a, c] })
    expect(merged.stocks).toEqual([b, a])
    expect(validList([a, a])).toBe(false)
    expect(validList([a, '002535'])).toBe(false)
    expect(validList([a, '600519.SH'])).toBe(true)
    expect(
      readLedger({ getItem: (key: string) => (key === STORAGE ? JSON.stringify(next) : null) }),
    ).toEqual(next)
    expect(() => pickStocks(original, ['未识别股票'])).toThrow()
    expect(() => pickStocks({ ...original, stocks: many.slice(0, 500) }, many.slice(500))).toThrow()
    expect(parse([...many.slice(0, 500), many[0]].join(' ')).codes).toHaveLength(500)
    expect(() => parse(many.join('\n'))).toThrow(/500/)
    expect(() => parse(' '.repeat(160001))).toThrow()
  })
})
describe('自选股表格', () => {
  it('按表头取代码列，不把其他列的证券名称、价格、数量和备注当作代码', () => {
    const r = parse(
      '导出于 2026-01-01\r\n名称\t证券代码\t持仓量\t金额\r\n国科微\t300672\t601127\t2345\r\n\t002535\t002050\t23.45\r\n三花智控\t\t601127\t1.25\r\n002050',
    )
    expect(r).toEqual({ codes: [d, c], repeated: 0, unknown: ['第 5 行', '第 6 行'] })
    expect(parse('序号  证券代码  最新价  持仓量\n1  002050  45.32  601127').codes).toEqual([a])
  })
  it('处理 CSV 双引号内的分隔符、粘贴的文字代码和市场列', () => {
    const r = parse(
      '名称,证券代码,市场,备注\n"三花,智控","002050",深圳,"价格 1,000.00"\n赛力斯,601127,SH,001\n港股,02050,HK,三花智控\n国科微,300672,沪市,300672',
    )
    expect(r).toEqual({ codes: [a, b, '02050.HK'], repeated: 0, unknown: ['第 5 行'] })
    expect(parse('市场|代码\n上海|000001\nSZ|000001\n北交所|920045\nNYSE|601127').codes).toEqual([
      '000001.SH',
      '000001.SZ',
      '920045.BJ',
    ])
    expect(parse("code;qty\n'002050;601127\n300672;002050").codes).toEqual([a, d])
  })
  it('无表头含股名的行情行不误读后面的数量，只有持仓数量列时不猜', () => {
    expect(parse('002050\t三花智控\t601127\n林州重机\t002535\t11.05\t300672').codes).toEqual([a, c])
    expect(parse('002050 三花智控\n601127 赛力斯')).toEqual({ codes: [a, b], repeated: 0, unknown: [] })
    expect(parse('601127,1.25,300672\n002050,20.5,002535').codes).toEqual([b, a])
    expect(parse('600519\t贵州茅台\t601127').codes).toEqual(['600519.SH'])
    expect(() => parse('代码,持仓量\n002050,601127\n持仓量,代码\n300672,002535')).toThrow(/表头/)
    expect(() => parse('证券简称,持仓量\n三花智控,601127')).toThrow(/代码/)
    expect(() => parse('证券代码,股票代码\n002050,601127')).toThrow(/代码/)
  })
  it('不能通过错误交易所、公式或空字段取得旁边的代码', () => {
    const r = parse(
      '股票代码,证券名称,数量\n三花智控,三花智控,002050\n002050.SH,三花智控,300672\n=SUM(601127),赛力斯,601127\n,国科微,300672\n300672,国科微,600519',
    )
    expect(r.codes).toEqual([d])
    expect(r.unknown).toHaveLength(4)
  })
})
describe('本机清单读取', () => {
  it('保留 UTF-16 与 GB18030 表头，读取失败时不输出空成功', async () => {
    const file = (bytes: Uint8Array<ArrayBuffer>, name = 'list.txt') => new File([bytes], name)
    const t = Buffer.from('\ufeff代码\t数量\n002050\t601127', 'utf16le')
    for (const bytes of [t, Buffer.from(t).swap16()])
      expect(parse(await stockFile(file(new Uint8Array(bytes), '清单.tsv'))).codes).toEqual([a])
    const gb = Buffer.concat([Buffer.from('b4fac2eb', 'hex'), Buffer.from(',QTY\r\n300672,002050')])
    expect(parse(await stockFile(file(new Uint8Array(gb), 'list.csv'))).codes).toEqual([d])
    await expect(stockFile(file(new Uint8Array([0, 7, 0])))).rejects.toThrow()
    await expect(stockFile(file(new Uint8Array([1]), 'X.xls'))).rejects.toThrow()
    await expect(stockFile(file(new Uint8Array([1, 2, 3]), 'X.xlsx'))).rejects.toThrow()
    await expect(stockFile(file(new Uint8Array(2_000_001)))).rejects.toThrow(/2 MB/)
  })
})
