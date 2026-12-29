import { describe, expect, it, vi, afterEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { fetchSet, validateSet, isRecord, digest, httpsLink, readLedger } from '../src/core/data'
import { archive, evidence } from './fixtures'
import { notices } from '../src/core/notices'

afterEach(() => vi.unstubAllGlobals())
describe('材料安全和完整性', () => {
  it('核对全部档案、版本和按原句定位的对照', () => {
    const { records, issues } = validateSet(archive)
    expect(issues).toEqual([])
    expect(records).toHaveLength(26)
    expect(records.filter((r) => r.quarantined)).toHaveLength(1)
    expect(new Set(records.map((e) => e.url)).size).toBe(26)
    expect(records.filter((r) => r.grade === 'A').every((r) => !!r.page && !!r.number)).toBe(true)
  })
  it('档案与联网复核报告一致，允许原站页面动态变更', async () => {
    const content = new Uint8Array(readFileSync('public/evidence.json'))
    const check = JSON.parse(readFileSync('docs/source-check.json', 'utf8'))
    expect(await digest(content)).toBe(check.catalogSha256)
    expect(check.items.map((i: { id: string }) => i.id)).toEqual(archive.map((e) => e.id))
    for (const item of check.items) {
      expect(item.http).toBe(200)
      expect(item.checks.quotedPage).toBe(true)
      expect(item.ok).toBe(true)
      if (evidence(item.id).format === 'PDF') expect(item.checks.filingNumber).toBe(true)
    }
  })
  it('空数据和孤立版本不合格', () => {
    expect(() => validateSet([])).toThrow(/没有返回任何证据/)
    expect(validateSet([...archive, archive[0]]).issues.join('')).toMatch(/重复/)
    expect(validateSet(archive.filter((e) => e.id !== 'lin2')).issues.join('')).toMatch(/对照/)
    expect(validateSet(archive.filter((e) => e.id !== 'ths')).issues.join('')).toMatch(/关联主体/)
    expect(
      validateSet(archive.map((e) => (e.id === 'se5' ? { ...e, also: [] } : e))).issues.length,
    ).toBeGreaterThan(0)
  })
  it.each([
    { grade: 'Z' },
    { kind: '爆料' },
    { url: 'javascript:alert(1)' },
    { quote: null },
    { mark: '未出现在引文中的词' },
    { published: '2025-12-00' },
    { occurred: '昨天' },
    { capturedAt: '2026-02-29T01:01:01Z' },
    { updatedAt: '2000-10-01T01:00:00Z' },
    { sha256: '' },
    { validThrough: '2020-12-31' },
    { local: true },
  ])('无效字段使材料失效 %#', (patch) => {
    expect(isRecord({ ...evidence('sanhua'), ...patch } as (typeof archive)[number])).toBe(false)
  })
  it.each([
    'file:///folder',
    'http://example.com',
    'https://u:p@example.com',
    'javascript:alert(0)',
    'https://example.com/?access_token=redacted',
    'data:text/html,1',
    '//example.com',
  ])('拒绝不安全或携带令牌的链接 %s', (url) => expect(httpsLink(url)).toBe(''))
  it('完整、网络失败、数据调换与空响应', async () => {
    const raw = readFileSync('public/evidence.json', 'utf8')
    const sha = await digest(new TextEncoder().encode(raw))
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(new Response(raw))
        .mockResolvedValueOnce(new Response('error', { status: 502 }))
        .mockResolvedValueOnce(new Response('[]'))
        .mockResolvedValueOnce(new Response('[]')),
    )
    expect(await fetchSet('catalog', sha)).toHaveLength(26)
    await expect(fetchSet('catalog', sha)).rejects.toThrow(/502/)
    await expect(fetchSet('catalog', sha)).rejects.toThrow(/版本/)
    await expect(fetchSet('catalog', await digest(new TextEncoder().encode('[]')))).rejects.toThrow(
      /没有返回/,
    )
  })
  it.each(['{}', 'null', 'not json', '{"follows":[],"extras":[{}],"own":[]}'])(
    '保护受损的个人记录 %#',
    (raw) => expect(() => readLedger({ getItem: () => raw })).toThrow(),
  )
})
const filing = {
  seq: '123456',
  title: '示例公司关于设备的公告',
  date: '2025-01-01',
  url: 'https://news.10jqka.com.cn/field/sn/20250101/123456.shtml',
}
const sample = { provider: 'fuyao', schema: 1, thscode: '000001.SZ', items: [filing] }
describe('导入只接受有效的扶摇公告索引', () => {
  it('标题只生成线索，保留原发布日期', () => {
    expect(notices(JSON.stringify(sample))[0]).toMatchObject({
      published: '2025-01-01',
      text: sample.thscode + ' ' + filing.title,
      url: filing.url,
    })
  })
  it.each([
    { items: [] },
    { thscode: '1234' },
    { items: [{ ...filing, date: '2025-02-29' }] },
    { items: [{ ...filing, seq: '..' }] },
    { items: [{ ...filing, url: 'https://news.10jqka.com.cn.example.com/' }] },
    { items: [{ ...filing, title: '' }] },
    { provider: 'other' },
  ])('拒绝缺失或异常字段 %#', (patch) => {
    expect(() => notices(JSON.stringify({ ...sample, ...patch }))).toThrow()
  })
})
