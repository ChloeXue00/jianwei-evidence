import { readLedger, STORAGE } from './data.ts'
import type { Evidence, Ledger } from './types.ts'
import { stories } from '../data/stories.ts'
import { trackedRows } from './navigation.ts'
import { stepsFor } from './engine.ts'
import { wall } from './time.ts'

export type Edit = (fresh: Ledger) => Ledger

// Web Locks serialize writers but do not invalidate a different process's
// localStorage cache. Keep a single monotonic revision in IndexedDB, never a
// second copy of the user's text. The ledger remains readable by older builds.
async function openFence(): Promise<IDBDatabase | undefined> {
  if (location.protocol === 'file:' || !globalThis.indexedDB) return
  return new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open(STORAGE + ':sync', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('versions')
    open.onsuccess = () => resolve(open.result)
    open.onerror = () => reject(open.error)
  })
}
function fence(db: IDBDatabase, revision?: number) {
  return new Promise<number>((resolve, reject) => {
    const tx = db.transaction('versions', revision === undefined ? 'readonly' : 'readwrite')
    const versions = tx.objectStore('versions')
    const request = revision === undefined ? versions.get('latest') : versions.put(revision, 'latest')
    tx.oncomplete = () => resolve(Number(request.result) || 0)
    tx.onabort = () => reject(tx.error)
  })
}
function currentLedger() {
  try {
    return readLedger(localStorage)
  } catch {
    throw Error('无法读取本机记录，已暂停写入。本次修改未保存。')
  }
}
async function commit(edit: Edit, db?: IDBDatabase) {
  const version = db ? await fence(db).catch(() => 0) : 0
  let current = currentLedger()
  // A missing revision after an old install/explicit storage clear is allowed.
  // In a just-written document it can also indicate a stale process cache.
  const start = performance.now()
  while ((current.revision ?? 0) < version && (current.revision || Date.now() - version < 10000)) {
    if (performance.now() - start > 2400)
      throw Error('其他页面的记录尚未同步，本次修改未保存。请刷新后重试。')
    await new Promise((resolve) => setTimeout(resolve, 24))
    current = currentLedger()
  }
  const revision = Math.max(Date.now(), (current.revision ?? 0) + 1, version + 1)
  const next = { ...edit(current), revision }
  const raw = JSON.stringify(next)
  readLedger({ getItem: () => raw })
  try {
    localStorage.setItem(STORAGE, raw)
  } catch {
    throw Error('本机保存失败，请检查存储空间与权限。本次修改未保存。')
  }
  if (db) await fence(db, revision).catch(() => undefined)
  return next
}

export async function updateLedger(edit: Edit): Promise<Ledger> {
  // Restricted browsers still have single-tab storage. Only make the
  // cross-process guarantee when both coordination APIs are available.
  if (!navigator.locks?.request) return commit(edit)
  return navigator.locks.request(STORAGE, async () => {
    const db = await openFence().catch(() => undefined)
    try {
      return await commit(edit, db)
    } finally {
      db?.close()
    }
  })
}

export function requireStory(l: Ledger, id: string) {
  const dest = stories.find((s) => s.id === id) ?? l.own.find((s) => s.id === id)
  if (!dest) throw Error('该事件已在其他页面删除，请重新选择归属。')
  return dest
}

export function follow(l: Ledger, id: string, desired: boolean): Ledger {
  requireStory(l, id)
  const follows = new Set(l.follows)
  if (desired) follows.add(id)
  else follows.delete(id)
  if (!desired && l.marks?.[id]) {
    const marks = { ...l.marks }
    delete marks[id]
    return { ...l, marks, follows: [...follows] }
  }
  return { ...l, follows: [...follows] }
}

// Positions are explicit. A star or a visit never creates a checkpoint.
export function setCheckpoint(
  l: Ledger,
  id: string,
  at: string | null,
  archive: Evidence[],
  date = wall().slice(0, 10),
): Ledger {
  const target = requireStory(l, id)
  if (!l.follows.includes(id)) throw Error('已在另一页面取消关注，未更改阅读位置。')
  const marks = { ...l.marks }
  if (at === null) delete marks[id]
  else {
    const rows = trackedRows(target, target.own ? l.extras : archive)
    if (!stepsFor(rows, date).some((x) => x.at === at))
      throw Error('该节点已不可用，请重新选择阅读位置。')
    marks[id] = at
  }
  return { ...l, marks }
}

export function changeNote(l: Ledger, e: Evidence, destination?: string): Ledger {
  const original = l.extras.find((x) => x.id === e.id)
  if (!e.local || !original || original.story !== e.story || original.updatedAt !== e.updatedAt)
    throw Error('另一页面已更改这条记录，请重新查看。')
  if (destination) requireStory(l, destination)
  const extras: Evidence[] = []
  for (const r of l.extras) {
    if (r.id === e.id) {
      if (destination)
        extras.push({
          ...r,
          story: destination,
          askedAt: undefined,
          checked: false,
          replaces: undefined,
          family: r.id,
          updatedAt: new Date().toISOString(),
        })
    } else {
      extras.push(r.replaces === e.id ? { ...r, replaces: undefined } : r)
    }
  }
  if (extras.some((r) => r.story === e.story) || !l.own.some((s) => s.id === e.story))
    return { ...l, extras }
  return {
    ...follow(l, e.story, false),
    extras,
    own: l.own.filter((s) => s.id !== e.story),
  }
}

// A reload can abort an outstanding lock request. Persist only the requested
// star state inside this tab, never the question, its answer or a stale ledger.
const pendingKey = STORAGE + ':follow:'
type Intent = { id: string; desired: boolean; created: number }

export function queueFollow(id: string, desired: boolean) {
  const key = pendingKey + id
  const raw = JSON.stringify({ id, desired, created: Date.now() })
  try {
    sessionStorage.setItem(key, raw)
  } catch {
    // The normal ledger write still works if only session storage is blocked.
  }
  return () => {
    try {
      if (sessionStorage.getItem(key) === raw) sessionStorage.removeItem(key)
    } catch {
      // Best effort. Recovery is idempotent and short lived.
    }
  }
}

export function interruptedFollows(): Intent[] {
  const intents: Intent[] = []
  try {
    const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined
    const reload = nav ? nav.type === 'reload' : performance.navigation?.type === 1
    for (const key of Object.keys(sessionStorage).filter((k) => k.startsWith(pendingKey))) {
      try {
        const item: Intent = JSON.parse(sessionStorage.getItem(key) ?? 'null')
        const age = Date.now() - item.created
        if (
          reload &&
          typeof item.id === 'string' &&
          key === pendingKey + item.id &&
          typeof item.desired === 'boolean' &&
          Number.isFinite(item.created) &&
          age >= 0 &&
          age < 60_000
        ) {
          intents.push(item)
          continue
        }
      } catch {
        // Ignore damaged or incomplete intent data.
      }
      sessionStorage.removeItem(key)
    }
  } catch {
    return []
  }
  return intents
}
