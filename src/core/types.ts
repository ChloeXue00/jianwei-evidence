export const kinds = ['事实', '观点', '推测', '传闻'] as const
export type Kind = (typeof kinds)[number]
// Questions can be saved as personal prompts, never as public evidence.
export const noteKinds = [...kinds, '提问'] as const
export type NoteKind = (typeof noteKinds)[number]
export const grades = ['A', 'B', 'C', 'D', 'U'] as const
export type Grade = (typeof grades)[number]
export const roles = [
  'rumor',
  'context',
  'pending',
  'reported-deny',
  'deny',
  'plan',
  'update',
  'transfer',
  'complete',
  'forecast',
  'correct',
  'final',
  'trace',
  'confirm',
] as const
export type Role = (typeof roles)[number]
export interface Evidence {
  id: string
  story: string
  family: string
  source: string
  channel?: string
  title: string
  number?: string
  url: string
  location: string
  page?: number
  format: 'PDF' | '网页' | '摘录' | '扶摇'
  quote: string
  mark: string
  also?: string[]
  /** PDF page of each additional quotation, if different from the main one. */
  alsoPages?: number[]
  label: string
  kind: NoteKind
  grade: Grade
  role: Role
  detail: string
  occurred: string | null
  published: string
  capturedAt: string
  updatedAt: string
  timeNote?: string
  validThrough?: string
  quarantined?: boolean
  origin?: string
  requires?: string[]
  replaces?: string
  sha256?: string
  local?: boolean
  checked?: boolean
  /** Sorting fallback for personal notes whose disclosure time is unknown. */
  recordedOnly?: boolean
  /** Personal question only. Never use this as a disclosure timestamp. */
  askedAt?: string
}
export interface Relation {
  name: string
  code: string
  basis: string
  role: string
  detail: string
}
export interface Pair {
  a: string
  b: string
  title: string
  analysis: string
  left?: string
  right?: string
}
export interface Story {
  id: string
  name: string
  code: string
  short: string
  question: string
  terms: string[]
  description: string
  links: Relation[]
  comparisons: Pair[]
  own?: boolean
}
export interface Ledger {
  /** Securities chosen on this device. Subscribing to individual events is separate. */
  stocks?: string[]
  revision?: number
  marks?: Record<string, string>
  follows: string[]
  extras: Evidence[]
  own: Story[]
}
export interface Decision {
  status: string
  tone: 'blue' | 'amber' | 'muted' | 'green' | 'warning'
  summary: string
  reason: string
  lead?: Evidence
  affected?: Evidence
  expiry?: string
  missing?: string[]
}
export type Step = { at: string; type: 'expiry' | 'source'; key: string }
export type SourceResult = { records: Evidence[]; issues: string[] }
