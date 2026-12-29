import { it, describe, expect, vi } from 'vitest'
import { getNotices } from '../tools/fuyao.mjs'

const input = { key: 'test-only', thscode: '002050.SZ' }
const item = {
  title: '测试主体公告',
  date: '2025-10-15',
  seq: '10001',
  pc_url: 'http://news.10jqka.com.cn/field/sn/20251015/10001.shtml?temporary=demo#part',
}
const response = (data) => Response.json({ code: 0, data })
const list = (items = [item], next_ctime) => response({ items, next_ctime })
describe('扶摇本地适配器 · 模拟 HTTP，不代表获得授权数据', () => {
  it('无密钥不发起请求，错误不包含入参', async () => {
    const fetcher = vi.fn()
    await expect(getNotices({ ...input, fetcher, key: '' })).rejects.toThrow(/未向服务器/)
    await expect(getNotices({ ...input, fetcher, thscode: 'bad' })).rejects.toThrow(/完整股票代码/)
    expect(fetcher).not.toHaveBeenCalled()
  })
  it.each([2001, 2003, 3001, 1002, 9000])('HTTP 200 业务码 %s 不显示成功', async (code) => {
    await expect(
      getNotices({
        ...input,
        fetcher: async () => Response.json({ code, message: 'do not echo ' + input.key }),
      }),
    ).rejects.toThrow(String(code))
  })
  it('429、超时、错误 JSON、缺 data、空记录不能下结论', async () => {
    const cases = [
      [async () => new Response('', { status: 429 }), /限流/],
      [
        async () => {
          throw Error('timeout')
        },
        /未完成/,
      ],
      [async () => new Response('Not JSON'), /格式/],
      [async () => response(null), /缺少数据/],
      [async () => list([]), /不能据此/],
    ]
    for (const [fetcher, pattern] of cases)
      await expect(getNotices({ ...input, fetcher })).rejects.toThrow(pattern)
  })
  it('原样传递科学计数法游标，清除 URL 参数并核对首项，不向网页写入凭据', async () => {
    const cursor = '1.792685248233885E9'
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(list([item], cursor))
      .mockResolvedValueOnce(list([item, { ...item, seq: '10002', title: '另一项公告' }]))
      .mockResolvedValueOnce(response(item))
    const result = await getNotices({ ...input, fetcher, pages: 2, checkFirst: true })
    expect(result.items).toHaveLength(2)
    expect(result.items[0].url).toBe('https://news.10jqka.com.cn/field/sn/20251015/10001.shtml')
    expect(JSON.stringify(result)).not.toContain(input.key)
    expect(new URL(fetcher.mock.calls[1][0]).searchParams.get('ctime')).toBe(cursor)
    expect(new URL(fetcher.mock.calls[2][0]).searchParams.get('seq')).toBe(item.seq)
    for (const [url, opts] of fetcher.mock.calls) {
      expect(new URL(url).origin).toBe('https://fuyao.aicubes.cn')
      expect(url).not.toContain(input.key)
      expect(opts.redirect).toBe('error')
      expect(opts.headers['X-api-key']).toBe(input.key)
    }
  })
  it.each([
    { seq: '..' },
    { title: '' },
    { pc_url: 'https://10jqka.com.cn.example.org' },
    { pc_url: 'file:///test' },
    { date: '2025-02-31' },
  ])('异常公告拒绝导出 %#', async (bad) => {
    await expect(
      getNotices({ ...input, fetcher: async () => list([{ ...item, ...bad }]) }),
    ).rejects.toThrow()
  })
  it('重复游标、重复序号异文、标题详情不一致', async () => {
    await expect(
      getNotices({ ...input, pages: 2, fetcher: async () => list([item], '0') }),
    ).rejects.toThrow(/游标重复/)
    await expect(
      getNotices({ ...input, fetcher: async () => list([item, { ...item, title: '后改内容' }]) }),
    ).rejects.toThrow(/不同版本/)
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(list())
      .mockResolvedValueOnce(response({ ...item, title: '别的公司' }))
    await expect(getNotices({ ...input, checkFirst: true, fetcher })).rejects.toThrow(/详情与列表不一致/)
  })
})
