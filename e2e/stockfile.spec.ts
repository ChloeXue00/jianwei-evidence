import { test, expect } from '@playwright/test'
import { zipSync, strToU8 } from 'fflate'

// The active first tab is sheet2. Its code column contains text, a numeric value
// with leading zeros, a formula with a cached result and an independent HK listing.
function workbook() {
  const ns = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
  const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
  const tag = (kind: string, body: string) =>
    strToU8('<' + kind + ' xmlns="' + ns + '" xmlns:r="' + rel + '">' + body + '</' + kind + '>')
  return Buffer.from(
    zipSync({
      'xl/workbook.xml': tag(
        'workbook',
        '<sheets><sheet name="自选" sheetId="2" r:id="rId2"/><sheet name="忽略" sheetId="1" r:id="rId1"/></sheets>',
      ),
      'xl/_rels/workbook.xml.rels': strToU8(
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Target="/xl/worksheets/sheet2.xml"/></Relationships>',
      ),
      'xl/sharedStrings.xml': tag('sst', '<si><t>证券代码</t></si><si><t>601127</t></si>'),
      'xl/worksheets/sheet1.xml': tag(
        'worksheet',
        '<sheetData><row r="1"><c r="A1"><v>600519</v></c></row></sheetData>',
      ),
      'xl/worksheets/sheet2.xml': tag(
        'worksheet',
        `<sheetData>
   <row r="1"><c r="A1" t="inlineStr"><is><t>持仓量</t></is></c><c r="B1" t="s"><v>0</v></c><c r="C1" t="inlineStr"><is><t>市场</t></is></c></row>
   <row r="2"><c r="A2"><v>300672</v></c><c r="B2" t="s"><v>1</v></c></row>
   <row r="3"><c r="B3"><v>2050</v></c><c r="C3" t="inlineStr"><is><t>SZ</t></is></c></row>
   <row r="4"><c r="B4"><f>2534+1</f><v>2535</v></c></row>
   <row r="5"><c r="B5"><v>2050</v></c><c r="C5" t="inlineStr"><is><t>HK</t></is></c></row>
   <row r="6"><c r="B6" t="inlineStr"><is><t>TSLA</t></is></c></row>
  </sheetData>`,
      ),
    }),
  )
}
test('S01 表格按首个标签和代码列匹配，忽略公式和数量，不留原表', async ({ page }) => {
  await page.goto('./')
  await page.locator('.pick-action').click()
  const file = page.getByLabel('选择自选股文件')
  await file.setInputFiles({
    name: '未曾上传.xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: workbook(),
  })
  await expect(page.locator('.stock-results')).toContainText('已匹配 4 / 4 只')
  await expect(page.locator('.stock-results')).toContainText('共 2 个事件')
  await expect(page.locator('.stock-error')).toContainText('1 项未识别')
  await expect(page.locator('.stock-error')).toContainText('第 4 行')
  await page.locator('.stock-submit .primary').click()
  await expect(page.locator('.library .case-button')).toHaveCount(2)
  await expect(page.locator('.issuer')).toContainText('赛力斯')
  await page.reload()
  await expect(page.locator('.library .case-button')).toHaveCount(2)
  const stored = await page.evaluate(() => localStorage.getItem('jianwei:ledger:1')!)
  expect(JSON.parse(stored).stocks).toEqual(['601127.SH', '002050.SZ', '02050.HK', 'TSLA'])
  expect(stored).not.toMatch(/未曾上传|持仓量|300672|002535|600519/)
})
test('S02 损坏表格不沿用上次预览，换回有效清单后可继续', async ({ page }) => {
  await page.goto('./')
  await page.locator('.pick-action').click()
  const file = page.getByLabel('选择自选股文件')
  await page.locator('#pickedlist').fill('002050')
  await expect(page.locator('.stock-submit .primary')).toBeEnabled()
  await file.setInputFiles({
    name: '错误.xlsx',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from([1, 2, 3]),
  })
  await expect(page.locator('.stock-error')).toContainText('XLSX')
  await expect(page.locator('.stock-previews')).toHaveCount(0)
  await expect(page.locator('.stock-submit .primary')).toBeDisabled()
  await file.setInputFiles({
    name: '测试.tsv',
    mimeType: 'text/tab-separated-values',
    buffer: Buffer.from('\ufeff数量\t代码\r\n002050\t300672', 'utf16le'),
  })
  await expect(page.locator('.stock-previews')).toContainText('300672.SZ')
  await expect(page.locator('.stock-previews')).not.toContainText('002050')
  await page.locator('.stock-submit .primary').click()
  await expect(page.locator('.issuer')).toContainText('国科微')
})
