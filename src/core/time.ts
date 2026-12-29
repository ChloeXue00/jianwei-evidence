/** All publication strings are Beijing wall time, to their original precision. */
export function wall(d = new Date()) {
  return new Date(d.valueOf() + 8 * 3600_000).toISOString().slice(0, 19).replace('T', ' ')
}
export function parseWall(s: unknown) {
  if (typeof s !== 'string' || !/^\d{4}-\d\d-\d\d(?: [0-2]\d:[0-5]\d(?::[0-5]\d)?)?$/.test(s))
    return false
  const date = new Date(s.replace(' ', 'T') + 'T00:00:00'.slice(s.length - 10) + '+08:00')
  return Number.isFinite(date.getTime()) && wall(date).slice(0, s.length) === s
}
export function visibleKey(s: string) {
  if (!parseWall(s)) throw new Error('披露时间缺失或格式错误')
  return s + ' 23:59:59'.slice(s.length - 10)
}
export function addDay(s: string) {
  return new Date(Date.parse(s.slice(0, 10) + 'T00:00:00Z') + 86400_000).toISOString().slice(0, 10)
}
export function shortAt(s: string) {
  return s.length > 10 ? s.slice(0, 16) : s
}
export function clockTime(s: string) {
  return wall(new Date(s)).slice(0, 16)
}
export function shortDate(s: string) {
  return s.slice(5, 10).replace('-', '.')
}
export function cutoffText(s: string) {
  return s.length === 10 ? s + '  日末' : shortAt(s)
}
