/**
 * A media headline and a dollar-denominated rumor are separate leads.
 * Compare units within one currency using decimal digits. No FX rate or
 * equivalence between currencies is inferred. Unclear large sums abstain.
 */
const money =
  /(人民币|美元|美金|欧元|日元|港元|港币|美刀|英镑|usd|cny|rmb|us\$|[$¥€£])?([0-9〇零一二两三四五六七八九十百千]+(?:[点.][0-9〇零一二两三四五六七八九]+)?)(个?亿|个?万|(?=人民币|美[元金]|欧元|日元|港元|港币|元|美元|英镑|usd|cny|rmb))(元人民币|人民币|美元|美金|欧元|日元|港元|港币|美刀|英镑|元|usd|cny|rmb)?/gi
const dollar = /^(?:美元|美金|usd|us\$|\$)$/
function dollars(number: string, unit: string) {
  const raw = number
    .replace(/[〇零一二两三四五六七八九]/gu, (c) =>
      String('零一二三四五六七八九'.indexOf(c === '两' ? '二' : c === '〇' ? '零' : c)),
    )
    .replace('点', '.')
  // A phrase like “十个亿” is a material difference even without a
  // currency. Do not silently treat Chinese multipliers as decimal digits.
  if (!/^\d+(?:\.\d+)?$/.test(raw)) return false
  const [whole, part = ''] = raw.split('.')
  const places = unit.endsWith('亿') ? 8 : unit.endsWith('万') ? 4 : 0
  const value = whole + part.padEnd(places, '0')
  return (
    !/[1-9]/.test(part.slice(places)) &&
    value.slice(0, whole.length + places).replace(/^0+/, '') === '685000000'
  )
}
export function orderAmounts(text: string) {
  const raw = text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\s/g, '')
    .replace(/(?<=\d),(?=\d{3}(?:\D|$))/g, '')
  return Array.from(raw.matchAll(money), ([exact, left, n, unit, right]) => {
    if (/^50亿元?$/.test(exact)) return 'headline'
    const usd = dollar.test(left || right || '') && (!right || dollar.test(right))
    return usd && dollars(n, unit) ? 'usd' : 'unverified'
  })
}
