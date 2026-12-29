import type { Story } from './types.ts'
import { examples } from '../data/exemplars.ts'
import { topics } from '../data/topics.ts'
import { normalize } from './routing.ts'
import vectors from '../data/vectors.json' with { type: 'json' }

/**
 * Small, offline student of the BGE index. Learn a multi-output ridge regression
 * from character TF-IDF to BGE space, using only the four event descriptions,
 * scope probes and example statements. No held-out queries, documents or user
 * content are part of training. The kernel is linear; solve in the dual because
 * there are many more n-grams than anchors. Fit once per browser tab.
 */
type Bag = Map<string, number>
const anchors: Record<string, number[]> = vectors.index
const grams = (s: string) => {
  const raw = Array.from(normalize(s)).slice(0, 190)
  const bag: Bag = new Map()
  for (let i = 0; i < raw.length; i++) {
    for (const n of [1, 2]) {
      if (i + n > raw.length) break
      const g = raw.slice(i, i + n).join('')
      bag.set(g, (bag.get(g) ?? 0) + 1)
    }
  }
  return bag
}
function dot(x: Bag, y: Bag) {
  let total = 0
  x.forEach((v, k) => {
    total += v * (y.get(k) ?? 0)
  })
  return total
}
function fit(stories: Story[]) {
  const texts = [
    ...stories.filter((s) => !s.own && anchors[s.id]).map((s) => [s.id, s.description]),
    ...Object.entries(topics).flatMap(([key, group]) =>
      Object.entries(group).flatMap(([tag, lines]) => lines.map((t, i) => [key + tag + i, t])),
    ),
    ...Object.entries(examples).flatMap(([tag, lines]) => lines.map((t, i) => [tag + i, t])),
  ]
  const bags = texts.map(([, v]) => grams(v))
  const N = bags.length
  const freq: Bag = new Map()
  for (const b of bags) b.forEach((_, g) => freq.set(g, 1 + (freq.get(g) ?? 0)))
  function features(bag: Bag) {
    let norm = 0
    const weighted: Bag = new Map()
    bag.forEach((count, g) => {
      const n = freq.get(g)
      if (!n) return
      const w = (1 + Math.log(count)) * (1 + Math.log((N + 1) / (n + 1))) * (g.length === 2 ? 1.15 : 1)
      norm += w * w
      weighted.set(g, w)
    })
    if (norm > 0) weighted.forEach((w, g) => weighted.set(g, w / Math.sqrt(norm)))
    return weighted
  }
  const X = bags.map(features)
  // Cholesky factorization of X Xᵀ + λ I.
  const L = Array.from({ length: N }, () => new Float64Array(N))
  for (let i = 0; i < N; i++) {
    for (let j = 0; j <= i; j++) {
      let v = dot(X[i], X[j]) + (i === j ? 0.15 : 0)
      for (let k = 0; k < j; k++) v -= L[i][k] * L[j][k]
      L[i][j] = i === j ? Math.sqrt(v) : v / L[j][j]
    }
  }
  const Y = texts.map(([id]) => anchors[id])
  return (text: string): number[] | undefined => {
    const x = features(grams(text))
    if (x.size < 3) return
    const a = X.map((b) => dot(b, x))
    if (Math.max(...a) < 0.095) return
    for (let i = 0; i < N; i++) {
      for (let j = 0; j < i; j++) a[i] -= L[i][j] * a[j]
      a[i] /= L[i][i]
    }
    for (let i = N - 1; i >= 0; i--) {
      for (let j = i + 1; j < N; j++) a[i] -= L[j][i] * a[j]
      a[i] /= L[i][i]
    }
    const out = new Array<number>(512).fill(0)
    for (let i = 0; i < N; i++) for (let j = 0; j < out.length; j++) out[j] += a[i] * Y[i][j]
    const norm = Math.hypot(...out)
    return norm > 0 && Number.isFinite(norm) ? out.map((v) => v / norm) : undefined
  }
}
let project: ReturnType<typeof fit> | undefined
export function compact(text: string, stories: Story[]) {
  project ??= fit(stories)
  return project(text)
}
