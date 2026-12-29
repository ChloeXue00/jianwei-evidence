import { readFileSync } from 'node:fs'
import type { Evidence } from '../src/core/types'
export const archive = JSON.parse(readFileSync('public/evidence.json', 'utf8')) as Evidence[]
export const evidence = (id: string) => archive.find((e) => e.id === id)!
export const event = (s: string) => archive.filter((e) => e.story === s)
export const [order, deal, results, repurchase] = [
  'sanhua-order',
  'seres-yinwang',
  'lin-earnings',
  'guoke-buyback',
].map(event)
export const after = '2026-12-01 19:00:00'
